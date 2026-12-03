import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { useSession } from '@/auth/session';
import { showDialog } from '@/components/dialog';
import { Body, Button, Card, useColors } from '@/components/ui';
import type { Member } from '@/data/households';
import type { Plant } from '@/data/plants';
import { undoWatering, WateringError, type Watering } from '@/data/waterings';
import { dayHere, today } from '@/lib/days';
import { supabase } from '@/lib/supabase';
import { strings } from '@/strings';
import { wateringQueue } from '@/watering-queue/app';
import { daysBetween } from '@/watering-rules';

const t = strings.watering;

/** How long the "<Name> watered · Undo" toast stays up. */
const TOAST_MS = 5000;

/**
 * Watering and undoing from a screen, with the Undo toast. A Watered tap goes through the
 * offline Watering queue, so it works without a connection: show the queue's pending taps
 * (`useLiveData`). `afterChange` reloads whatever the screen shows of that Plant. Render
 * `toast` last, over the screen's content.
 */
export function useWateringActions(afterChange: (plantId: string) => Promise<void>): {
  busyPlantId: string | null;
  water: (plant: { id: string; name: string }) => Promise<void>;
  undo: (plantId: string, wateringId: string) => Promise<void>;
  toast: ReactNode;
} {
  const { session } = useSession();
  const [busyPlantId, setBusyPlantId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ plantId: string; plantName: string; wateringId: string } | null>(
    null,
  );

  async function water(plant: { id: string; name: string }) {
    if (!session) return;
    setBusyPlantId(plant.id);
    try {
      // Saved on the device and sent as soon as there's a connection.
      const watering = await wateringQueue.water(plant.id, session.user.id);
      setToast({ plantId: plant.id, plantName: plant.name, wateringId: watering.id });
      await afterChange(plant.id);
    } catch {
      showDialog({ title: t.failed });
    } finally {
      setBusyPlantId(null);
    }
  }

  async function undo(plantId: string, wateringId: string) {
    setToast((current) => (current?.wateringId === wateringId ? null : current));
    setBusyPlantId(plantId);
    try {
      // Not sent yet: it's enough to take it back on the device.
      if ((await wateringQueue.cancel(wateringId)) === 'sent') await undoWatering(supabase, wateringId);
    } catch (e) {
      // Someone else undid it or watered since: show them what the Plant looks like now.
      const stale =
        e instanceof WateringError && (e.reason === 'watering_not_found' || e.reason === 'not_latest_watering');
      showDialog({ title: stale ? t.alreadyUndone : t.undoFailed });
    }
    try {
      await afterChange(plantId);
    } finally {
      setBusyPlantId(null);
    }
  }

  return {
    busyPlantId,
    water,
    undo,
    toast: toast ? (
      <UndoToast
        plantName={toast.plantName}
        toastKey={toast.wateringId}
        onUndo={() => undo(toast.plantId, toast.wateringId)}
        onDismiss={() => setToast((current) => (current?.wateringId === toast.wateringId ? null : current))}
      />
    ) : null,
  };
}

/**
 * Watered all for the Plants of a digest whose Reminder was tapped on the website, where
 * notifications have no buttons. Lists the ones still to water; each gets a Watering by the
 * signed-in Member through the offline queue, as Watered all on an Android digest does.
 */
/** A Plant of a tapped digest that still needs Watering, as Watered all lists it. */
export type StillDuePlant = Pick<Plant, 'id' | 'name'>;

export function WateredAll({ plants, onWatered }: { plants: StillDuePlant[]; onWatered: () => void }) {
  const { session } = useSession();
  const [busy, setBusy] = useState(false);
  if (plants.length === 0) return null;

  async function waterAll() {
    if (!session) return;
    setBusy(true);
    try {
      for (const plant of plants) await wateringQueue.water(plant.id, session.user.id);
      onWatered();
    } catch {
      showDialog({ title: strings.agenda.wateredAllFailed });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <Body>{strings.agenda.wateredAllHelp(plants.map((p) => p.name))}</Body>
      <Button title={strings.agenda.wateredAll} busy={busy} onPress={waterAll} />
    </Card>
  );
}

/** Who did a Watering, as the Household knows them. */
export function wateredByName(members: Member[], memberId: string | null): string {
  const member = members.find((m) => m.id === memberId);
  return member ? (member.displayName ?? member.email) : t.formerMember;
}

/** "today", "yesterday", "3 days ago". */
export function wateredAgo(watering: Watering): string {
  return t.ago(daysBetween(dayHere(watering.wateredAt), today()));
}

/** "Watered by Ana, 2 days ago". */
export function describeWatering(members: Member[], watering: Watering): string {
  return t.wateredBy(wateredByName(members, watering.memberId), wateredAgo(watering));
}

/**
 * The round Watered button on an Agenda row: an outlined drop, solid once the Plant has been
 * watered today, when tapping it again means Not watered.
 */
export function RoundWaterButton({
  plantName,
  watered,
  busy,
  onPress,
}: {
  plantName: string;
  watered: boolean;
  busy: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={watered ? t.markNotWatered(plantName) : t.markWatered(plantName)}
      accessibilityState={{ checked: watered, busy }}
      disabled={busy}
      onPress={onPress}
      hitSlop={7}
      style={({ pressed }) => [
        styles.round,
        { borderColor: colors.water, backgroundColor: watered ? colors.water : 'transparent' },
        (pressed || busy) && { opacity: 0.6 },
      ]}>
      {busy ? (
        <ActivityIndicator size="small" color={watered ? colors.background : colors.water} />
      ) : (
        <Drop color={watered ? colors.background : colors.water} />
      )}
    </Pressable>
  );
}

/** A water drop: a square with three rounded corners, turned to point up. */
function Drop({ color }: { color: string }) {
  return <View style={[styles.drop, { backgroundColor: color }]} />;
}

/**
 * "<Name> watered · Undo" along the bottom of the screen, for 5 seconds. Changing `toastKey`
 * restarts the countdown.
 */
export function UndoToast({
  plantName,
  toastKey,
  onUndo,
  onDismiss,
}: {
  plantName: string;
  toastKey: string;
  onUndo: () => void;
  onDismiss: () => void;
}) {
  const colors = useColors();
  useEffect(() => {
    const timer = setTimeout(onDismiss, TOAST_MS);
    return () => clearTimeout(timer);
    // Only a new toast restarts the countdown, not a re-render.
  }, [toastKey]);
  return (
    <View pointerEvents="box-none" style={styles.toastArea}>
      <View
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        style={[styles.toast, { backgroundColor: colors.text }]}>
        <Text style={[styles.toastText, { color: colors.background }]} numberOfLines={2}>
          {t.toast(plantName)}
        </Text>
        <Pressable accessibilityRole="button" onPress={onUndo} hitSlop={10}>
          <Text style={[styles.toastUndo, { color: colors.waterOnDark }]}>{t.undo}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  round: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  drop: {
    width: 11,
    height: 11,
    marginTop: 3,
    borderTopLeftRadius: 0,
    borderTopRightRadius: 6,
    borderBottomLeftRadius: 6,
    borderBottomRightRadius: 6,
    transform: [{ rotate: '45deg' }],
  },
  toastArea: { position: 'absolute', left: 16, right: 16, bottom: 24, alignItems: 'center' },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    borderRadius: 14,
    paddingVertical: 12,
    paddingLeft: 16,
    paddingRight: 14,
    maxWidth: 520,
  },
  toastText: { flexShrink: 1, fontSize: 15 },
  toastUndo: { fontSize: 15, fontWeight: '700' },
});
