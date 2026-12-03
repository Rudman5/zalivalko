import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { signOutThisDevice, useSession } from '@/auth/session';
import { showDialog } from '@/components/dialog';
import { PauseReminders } from '@/components/mutes';
import { ReminderSettingsEditor, ReminderStyleChooser } from '@/components/reminders';
import {
  BigCode,
  Body,
  Button,
  Card,
  ErrorText,
  Field,
  Heading,
  Row,
  Screen,
  TextButton,
  Title,
  useColors,
} from '@/components/ui';
import {
  formatInviteCode,
  HouseholdError,
  removeMember,
  setMyDisplayName,
  setWinter,
  type Member,
} from '@/data/households';
import { useMyHousehold } from '@/households/my-household';
import { supabase } from '@/lib/supabase';
import { strings } from '@/strings';
import { daysInMonth, type MonthDay, type Winter } from '@/watering-rules';
import { WithReminders } from '@/web-app/gets-reminders';
import { thisDeviceGets } from '@/web-app/this-device';

const t = strings.settings;

function nameOf(member: Member): string {
  return member.displayName ?? member.email;
}

export default function SettingsScreen() {
  const { session } = useSession();
  const { displayName, household, members, failed, refresh } = useMyHousehold();
  const [signingOut, setSigningOut] = useState(false);
  const me = session?.user.id;
  const iAmCreator = household !== null && household.creatorId === me;

  // Pick up Members who joined, left or changed their name since the screen was last shown.
  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  async function signOut() {
    setSigningOut(true);
    await signOutThisDevice();
  }

  // Opened without a signal (the Agenda shows the last known one): the usual offline error.
  if (!household && failed) {
    return (
      <Screen>
        <ErrorText>{strings.householdErrors.loadFailed}</ErrorText>
        <Button title={strings.householdErrors.retry} onPress={refresh} />
      </Screen>
    );
  }
  if (!household) return null;
  return (
    <Screen>
      <Title>{t.title}</Title>

      <Heading>{t.yourName}</Heading>
      <DisplayNameEditor current={displayName ?? ''} onSaved={refresh} />

      <WithReminders>
        <Heading>{t.reminders}</Heading>
        <ReminderSettingsEditor />
        <ReminderStyleChooser />
        <PauseReminders />
      </WithReminders>
      {thisDeviceGets === 'reminders need iOS update' ? (
        <>
          <Heading>{t.reminders}</Heading>
          <Body muted>{t.remindersNeedIOSUpdate}</Body>
        </>
      ) : null}

      <Heading>{t.householdName}</Heading>
      <Body>{household.name}</Body>

      <Heading>{t.inviteCode}</Heading>
      <Card>
        <BigCode>{formatInviteCode(household.inviteCode)}</BigCode>
        <Body muted>{t.inviteCodeHelp}</Body>
      </Card>

      <Heading>{t.winter}</Heading>
      <WinterEditor current={household.winter} onSaved={refresh} />

      <Heading>{t.members}</Heading>
      <Card>
        {members.map((member) => (
          <MemberRow
            key={member.id}
            member={member}
            isMe={member.id === me}
            isCreator={member.id === household.creatorId}
            canRemove={iAmCreator && member.id !== me}
            onRemoved={refresh}
          />
        ))}
      </Card>

      <Button title={t.leave} variant="secondary" onPress={() => router.push('/leave-household')} />
      <Button title={t.signOut} variant="secondary" busy={signingOut} onPress={signOut} />
      <Button title={t.back} variant="secondary" onPress={() => router.back()} />
    </Screen>
  );
}

function DisplayNameEditor({ current, onSaved }: { current: string; onSaved: () => Promise<void> }) {
  const [name, setName] = useState(current);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 40) return setMessage({ error: true, text: t.nameRequired });
    setBusy(true);
    setMessage(null);
    try {
      setName(await setMyDisplayName(supabase, trimmed));
      await onSaved();
      setMessage({ error: false, text: t.nameSaved });
    } catch (e) {
      const invalid = e instanceof HouseholdError && e.reason === 'display_name_invalid';
      setMessage({ error: true, text: invalid ? t.nameRequired : strings.householdErrors.network });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Field
        label={t.yourName}
        value={name}
        onChangeText={(text) => {
          setName(text);
          setMessage(null);
        }}
        autoCapitalize="words"
        autoComplete="name"
        maxLength={40}
        returnKeyType="done"
        onSubmitEditing={save}
      />
      {message?.error ? <ErrorText>{message.text}</ErrorText> : null}
      {message && !message.error ? <Body muted>{message.text}</Body> : null}
      {name.trim() !== current ? <Button title={t.saveName} busy={busy} onPress={save} /> : null}
    </>
  );
}

function sameDay(a: MonthDay, b: MonthDay): boolean {
  return a.month === b.month && a.day === b.day;
}

function WinterEditor({ current, onSaved }: { current: Winter; onSaved: () => Promise<void> }) {
  const [winter, setDraft] = useState(current);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const changed = !sameDay(winter.start, current.start) || !sameDay(winter.end, current.end);

  function change(next: Winter) {
    setDraft(next);
    setMessage(null);
  }

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      setDraft(await setWinter(supabase, winter));
      await onSaved();
      setMessage({ error: false, text: t.winterSaved });
    } catch {
      setMessage({ error: true, text: t.winterFailed });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Card>
        <Body muted>{t.winterHelp}</Body>
        <MonthDayPicker label={t.winterStart} value={winter.start} onChange={(start) => change({ ...winter, start })} />
        <MonthDayPicker label={t.winterEnd} value={winter.end} onChange={(end) => change({ ...winter, end })} />
      </Card>
      {message?.error ? <ErrorText>{message.text}</ErrorText> : null}
      {message && !message.error ? <Body muted>{message.text}</Body> : null}
      {changed ? <Button title={t.saveWinter} busy={busy} onPress={save} /> : null}
    </>
  );
}

/** A day of the year, chosen with month and day steppers that wrap around. */
function MonthDayPicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: MonthDay;
  onChange: (value: MonthDay) => void;
}) {
  const colors = useColors();
  const wrap = (n: number, size: number) => ((((n - 1) % size) + size) % size) + 1;

  function stepMonth(by: number) {
    const month = wrap(value.month + by, 12);
    onChange({ month, day: Math.min(value.day, daysInMonth(month)) });
  }

  function stepDay(by: number) {
    onChange({ month: value.month, day: wrap(value.day + by, daysInMonth(value.month)) });
  }

  return (
    <Row>
      <View style={{ minWidth: 70 }}>
        <Body>{label}</Body>
      </View>
      <View style={styles.stepper}>
        <TextButton title="‹" accessibilityLabel={t.previousDay(label)} onPress={() => stepDay(-1)} />
        <Text style={[styles.value, styles.day, { color: colors.text }]}>{value.day}</Text>
        <TextButton title="›" accessibilityLabel={t.nextDay(label)} onPress={() => stepDay(1)} />
      </View>
      <View style={styles.stepper}>
        <TextButton title="‹" accessibilityLabel={t.previousMonth(label)} onPress={() => stepMonth(-1)} />
        <Text style={[styles.value, styles.month, { color: colors.text }]}>{t.months[value.month - 1]}</Text>
        <TextButton title="›" accessibilityLabel={t.nextMonth(label)} onPress={() => stepMonth(1)} />
      </View>
    </Row>
  );
}

const styles = StyleSheet.create({
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  value: { fontSize: 17, fontWeight: '600', textAlign: 'center', fontVariant: ['tabular-nums'] },
  day: { minWidth: 32 },
  month: { minWidth: 100 },
});

function MemberRow({
  member,
  isMe,
  isCreator,
  canRemove,
  onRemoved,
}: {
  member: Member;
  isMe: boolean;
  isCreator: boolean;
  canRemove: boolean;
  onRemoved: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const name = nameOf(member);

  function confirmRemove() {
    showDialog({
      title: t.removeTitle(name),
      message: t.removeBody(name),
      buttons: [
        { text: t.removeCancel, style: 'cancel' },
        { text: t.removeConfirm, style: 'destructive', onPress: remove },
      ],
    });
  }

  async function remove() {
    setBusy(true);
    try {
      await removeMember(supabase, member.id);
    } catch {
      showDialog({ title: t.removeFailed });
    } finally {
      // Reload either way: the Member may already have left, or the list may be stale.
      await onRemoved();
      setBusy(false);
    }
  }

  return (
    <Row>
      <View style={{ flex: 1, minWidth: 120 }}>
        <Body>
          {name}
          {isMe ? ` ${t.you}` : ''}
        </Body>
        {isCreator ? <Body muted>{t.creator}</Body> : null}
      </View>
      {canRemove ? (
        <TextButton
          title={busy ? '…' : t.remove}
          accessibilityLabel={t.removeTitle(name)}
          danger
          onPress={busy ? () => {} : confirmRemove}
        />
      ) : null}
    </Row>
  );
}
