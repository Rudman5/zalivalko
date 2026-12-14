import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { Body, Button, ErrorText, IconButton } from '@/components/ui';
import { areMyRemindersPaused, listMyMutedPlantIds, setPlantMuted, setRemindersPaused } from '@/data/mutes';
import { supabase } from '@/lib/supabase';
import { strings } from '@/strings';

const tp = strings.plant;
const ts = strings.settings;

export type PlantMute = { muted: boolean | null; busy: boolean; failed: boolean; change: (next: boolean) => void };

/**
 * Whether this Member has Muted a Plant, with a way to change it. Null `plantId` (a device
 * without Reminders) loads nothing.
 */
export function usePlantMute(plantId: string | null): PlantMute {
  const [muted, setMuted] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!plantId) return;
      listMyMutedPlantIds(supabase)
        .then((ids) => setMuted(ids.includes(plantId)))
        .catch(() => {});
    }, [plantId]),
  );

  async function change(next: boolean) {
    if (!plantId) return;
    setBusy(true);
    setFailed(false);
    try {
      await setPlantMuted(supabase, plantId, next);
      setMuted(next);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return { muted, busy, failed, change };
}

/** On the Plant page, beside Water: a bell, crossed out while the Plant is Muted for this Member. */
export function MuteButton({ mute, plantName }: { mute: PlantMute; plantName: string }) {
  if (mute.muted === null) return null;
  return (
    <IconButton
      icon={mute.muted ? 'notifications-off-outline' : 'notifications-outline'}
      label={mute.muted ? tp.unmuteLabel(plantName) : tp.muteLabel(plantName)}
      selected={mute.muted}
      busy={mute.busy}
      onPress={() => mute.change(!mute.muted)}
    />
  );
}

/** In Settings: pause or resume all of this Member's Reminders. */
export function PauseReminders() {
  const [paused, setPaused] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useFocusEffect(
    useCallback(() => {
      areMyRemindersPaused(supabase)
        .then(setPaused)
        .catch(() => {});
    }, []),
  );

  async function change(next: boolean) {
    setBusy(true);
    setFailed(false);
    try {
      await setRemindersPaused(supabase, next);
      setPaused(next);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  if (paused === null) return null;
  return (
    <>
      <Body muted>{paused ? ts.pausedHelp : ts.pauseHelp}</Body>
      <Button
        title={paused ? ts.resumeReminders : ts.pauseReminders}
        variant={paused ? 'primary' : 'secondary'}
        busy={busy}
        onPress={() => change(!paused)}
      />
      {failed ? <ErrorText>{ts.pauseFailed}</ErrorText> : null}
    </>
  );
}
