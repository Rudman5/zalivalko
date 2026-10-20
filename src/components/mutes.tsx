import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { Body, Button, Card, ErrorText, Heading, Row, TextButton } from '@/components/ui';
import { areMyRemindersPaused, listMyMutedPlantIds, setPlantMuted, setRemindersPaused } from '@/data/mutes';
import { supabase } from '@/lib/supabase';
import { strings } from '@/strings';

const tp = strings.plant;
const ts = strings.settings;

/** On the Plant page: whether this Member has Muted the Plant, with Mute / Unmute. */
export function MutePlant({ plantId, plantName }: { plantId: string; plantName: string }) {
  const [muted, setMuted] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useFocusEffect(
    useCallback(() => {
      listMyMutedPlantIds(supabase)
        .then((ids) => setMuted(ids.includes(plantId)))
        .catch(() => {});
    }, [plantId]),
  );

  async function change(next: boolean) {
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

  if (muted === null) return null;
  return (
    <>
      {muted ? (
        <Card>
          <Row>
            <View style={{ flex: 1, minWidth: 160 }}>
              <Heading>{tp.muted}</Heading>
              <Body muted>{tp.mutedHelp}</Body>
            </View>
            <TextButton
              title={busy ? '…' : tp.unmute}
              accessibilityLabel={tp.unmuteLabel(plantName)}
              onPress={busy ? () => {} : () => change(false)}
            />
          </Row>
        </Card>
      ) : (
        <Row>
          <View style={{ flex: 1, minWidth: 160 }}>
            <Body muted>{tp.muteHelp}</Body>
          </View>
          <TextButton
            title={busy ? '…' : tp.mute}
            accessibilityLabel={tp.muteLabel(plantName)}
            onPress={busy ? () => {} : () => change(true)}
          />
        </Row>
      )}
      {failed ? <ErrorText>{tp.muteFailed}</ErrorText> : null}
    </>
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
