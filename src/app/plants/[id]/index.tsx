import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { WikipediaCredit } from '@/components/care-suggestion';
import { showDialog } from '@/components/dialog';
import { useLiveData } from '@/components/live';
import { MuteButton, usePlantMute } from '@/components/mutes';
import { usePhotoUrls } from '@/components/photos';
import { DueBadge } from '@/components/plants';
import { PLANTS_AND_ROOMS, rememberedValue, useRemembered } from '@/components/remembered';
import { SpeciesName } from '@/components/species';
import {
  Body,
  Button,
  Card,
  ErrorText,
  Heading,
  IconButton,
  Row,
  Screen,
  TextButton,
  Title,
  TopBar,
  useColors,
} from '@/components/ui';
import { useWateringActions, WaterButton, wateredAgo, wateredByName } from '@/components/watering';
import { householdOfPlant, switchHousehold } from '@/data/households';
import { deletePlant, getPlant, PlantError, type Plant } from '@/data/plants';
import { listRooms, type Room } from '@/data/rooms';
import { listWaterings, type Watering } from '@/data/waterings';
import { useMyHousehold } from '@/households/my-household';
import { dayHere, formatDay, today } from '@/lib/days';
import { supabase } from '@/lib/supabase';
import { strings } from '@/strings';
import { withPending, withPendingHistory } from '@/watering-queue/pending';
import { DEFAULT_WINTER, dueDate, dueStatus, intervalInForce, isInWinter } from '@/watering-rules';
import { getsReminders } from '@/web-app/gets-reminders';

const t = strings.plant;

type Loaded = { plant: Plant; roomName: string; history: Watering[] };

/** The Plant as the Agenda or the Plants tab last loaded it, without its Waterings yet. */
function fromList(id: string): Loaded | null {
  const list = rememberedValue<{ plants: Plant[]; rooms: Room[] }>(PLANTS_AND_ROOMS);
  const plant = list?.plants.find((p) => p.id === id);
  if (!list || !plant) return null;
  return { plant, roomName: list.rooms.find((r) => r.id === plant.roomId)?.name ?? '', history: [] };
}

/** One Plant: its details, when it's due and its recent Waterings, with Water, Mute, edit and delete. */
export default function PlantScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors = useColors();
  const { household, members, refresh: refreshHousehold } = useMyHousehold();
  const openHouseholdId = household?.id ?? null;
  // Opened from a list, it shows the Plant as the list had it while its own details load.
  const [loaded, setLoaded] = useRemembered<Loaded | null>(`plant:${id}`, () => fromList(id));
  const [failure, setFailure] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const mute = usePlantMute(getsReminders ? id : null);
  const photoPath = loaded?.plant.photoPath ?? null;
  const photoUrl = usePhotoUrls([photoPath])[photoPath ?? ''];

  const load = useCallback(async () => {
    // Members who joined since can have watered: pick up their names.
    refreshHousehold();
    try {
      const [plant, rooms, history] = await Promise.all([
        getPlant(supabase, id),
        listRooms(supabase),
        listWaterings(supabase, id),
      ]);
      setLoaded({ plant, roomName: rooms.find((r) => r.id === plant.roomId)?.name ?? '', history });
      setFailure(null);
    } catch (e) {
      const notFound = e instanceof PlantError && e.reason === 'plant_not_found';
      // Opened from a Reminder for another of the Member's Households: open that one instead.
      const elsewhere = notFound ? await householdOfPlant(supabase, id).catch(() => null) : null;
      if (elsewhere && elsewhere !== openHouseholdId) {
        try {
          await switchHousehold(supabase, elsewhere);
          await refreshHousehold();
          return;
        } catch {
          // Shown as not loaded, below.
        }
      }
      setLoaded(null);
      setFailure(notFound && !elsewhere ? t.gone : t.loadFailed);
    }
  }, [id, refreshHousehold, setLoaded, openHouseholdId]);

  const { busyPlantId, water, undo, toast } = useWateringActions(load);
  // Other Members' changes, and Watered taps not sent yet.
  const pending = useLiveData(load);

  // Show edits made on the edit screen, or by other Members, when coming back.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  // Undoing an older Watering is a bigger step than Not watered, so ask first.
  function confirmUndo(plantId: string, watering: Watering) {
    const who = wateredByName(members, watering.memberId);
    const when = wateredAgo(watering);
    showDialog({
      title: t.confirmUndoTitle,
      message: t.confirmUndoBody(who, when),
      buttons: [
        { text: t.cancel, style: 'cancel' },
        { text: t.confirmUndo, style: 'destructive', onPress: () => undo(plantId, watering.id) },
      ],
    });
  }

  function confirmDelete(plant: Plant) {
    showDialog({
      title: t.confirmDeleteTitle(plant.name),
      message: t.confirmDeleteBody,
      buttons: [
        { text: t.cancel, style: 'cancel' },
        { text: t.delete, style: 'destructive', onPress: () => remove(plant) },
      ],
    });
  }

  async function remove(plant: Plant) {
    setDeleting(true);
    try {
      await deletePlant(supabase, plant.id);
      router.back();
    } catch (e) {
      setDeleting(false);
      // Already deleted by someone else: the Member got what they wanted.
      if (e instanceof PlantError && e.reason === 'plant_not_found') return router.back();
      showDialog({ title: strings.householdErrors.network });
    }
  }

  if (failure) {
    return (
      <Screen top={<TopBar />}>
        <ErrorText>{failure}</ErrorText>
        {failure === t.loadFailed ? <Button title={t.retry} variant="secondary" onPress={load} /> : null}
      </Screen>
    );
  }
  if (!loaded) return <Screen top={<TopBar />}>{null}</Screen>;

  const { roomName } = loaded;
  const [plant] = withPending([loaded.plant], pending);
  const history = withPendingHistory(plant.id, loaded.history, pending);
  const notSent = new Set(pending.map((w) => w.id));
  const { lastWatering, previousWatering } = plant;
  // The latest Watering can be undone unless it's the only one.
  const undoable = lastWatering !== null && previousWatering !== null;
  const wateredToday = undoable && dayHere(lastWatering.wateredAt) === today();
  const busy = busyPlantId === plant.id;
  const lastWateredOn = plant.lastWatering ? dayHere(plant.lastWatering.wateredAt) : null;
  const winter = household?.winter ?? DEFAULT_WINTER;
  const due = lastWateredOn ? dueDate(lastWateredOn, plant.intervals, winter) : null;
  const day = today();

  return (
    <View style={styles.fill}>
      <Screen
        top={
          <TopBar
            right={
              <IconButton
                icon="create-outline"
                label={t.edit}
                onPress={() => router.push({ pathname: '/plants/[id]/edit', params: { id: plant.id } })}
              />
            }
          />
        }>
        {photoPath && photoUrl === undefined ? (
          // Its photo is on its way: keep its space.
          <View style={[styles.photo, { backgroundColor: colors.chip }]} />
        ) : photoPath && photoUrl ? (
          <Image
            source={{ uri: photoUrl, cacheKey: photoPath }}
            accessible
            accessibilityLabel={strings.photo.alt(plant.name)}
            contentFit="cover"
            transition={150}
            style={styles.photo}
          />
        ) : null}
        {/* When it's due, Mute and Water on one line, so a long Name has the next to itself. */}
        <View style={styles.statusRow}>
          {due ? <DueBadge status={dueStatus(due, day)} /> : <View />}
          <View style={styles.buttons}>
            <MuteButton mute={mute} plantName={plant.name} />
            <WaterButton
              plantName={plant.name}
              watered={wateredToday}
              busy={busy}
              onPress={() => (wateredToday ? undo(plant.id, lastWatering.id) : water(plant))}
            />
          </View>
        </View>
        <Title>{plant.name}</Title>
        {mute.muted ? <Body muted>{t.mutedHelp}</Body> : null}
        {mute.failed ? <ErrorText>{t.muteFailed}</ErrorText> : null}
        {plant.description ? (
          <View style={styles.description}>
            <Body>{plant.description}</Body>
            {plant.descriptionSourceUrl ? <WikipediaCredit url={plant.descriptionSourceUrl} /> : null}
          </View>
        ) : null}
        <Card>
          {plant.species ? (
            <>
              <Heading>{t.species}</Heading>
              <SpeciesName species={plant.species} />
            </>
          ) : null}
          <Heading>{t.room}</Heading>
          <Body>{roomName}</Body>
          <Heading>{t.interval}</Heading>
          <Body>{t.intervalNow(intervalInForce(day, plant.intervals, winter), isInWinter(day, winter))}</Body>
        </Card>
        {history.length > 0 ? (
          <Card>
            <Heading>{t.history}</Heading>
            {history.map((watering, i) => {
              const who = wateredByName(members, watering.memberId);
              const when = wateredAgo(watering);
              return (
                <Row key={watering.id}>
                  <View style={styles.historyText}>
                    <Body>{who}</Body>
                    <Body muted>
                      {when} · {formatDay(dayHere(watering.wateredAt))}
                    </Body>
                    {notSent.has(watering.id) ? <Body muted>{strings.watering.notSentYet}</Body> : null}
                  </View>
                  {i === 0 && undoable && watering.id === lastWatering.id && !busy ? (
                    <TextButton
                      title={t.undoLatest}
                      accessibilityLabel={t.undoLatestLabel(who, when)}
                      onPress={() => confirmUndo(plant.id, watering)}
                    />
                  ) : null}
                </Row>
              );
            })}
          </Card>
        ) : null}
        {plant.photoPath && !plant.species ? (
          <Button
            title={t.identify}
            variant="secondary"
            onPress={() => router.push({ pathname: '/plants/[id]/edit', params: { id: plant.id, identify: '1' } })}
          />
        ) : null}
        <Button title={t.delete} variant="danger" busy={deleting} onPress={() => confirmDelete(plant)} />
      </Screen>
      {toast}
    </View>
  );
}

const styles = StyleSheet.create({
  photo: { width: '100%', maxWidth: 420, aspectRatio: 1, alignSelf: 'center', borderRadius: 16 },
  fill: { flex: 1 },
  historyText: { flex: 1, minWidth: 0 },
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  buttons: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  description: { gap: 4 },
});
