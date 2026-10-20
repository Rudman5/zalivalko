import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, View } from 'react-native';

import { signOutThisDevice, useSession } from '@/auth/session';
import { ReminderSettingsEditor } from '@/components/reminders';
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
} from '@/components/ui';
import {
  formatInviteCode,
  HouseholdError,
  removeMember,
  setMyDisplayName,
  type Member,
} from '@/data/households';
import { useMyHousehold } from '@/households/my-household';
import { supabase } from '@/lib/supabase';
import { strings } from '@/strings';

const t = strings.settings;

function nameOf(member: Member): string {
  return member.displayName ?? member.email;
}

export default function SettingsScreen() {
  const { session } = useSession();
  const { displayName, household, members, refresh } = useMyHousehold();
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

  if (!household) return null;
  return (
    <Screen>
      <Title>{t.title}</Title>

      <Heading>{t.yourName}</Heading>
      <DisplayNameEditor current={displayName ?? ''} onSaved={refresh} />

      <Heading>{t.reminders}</Heading>
      <ReminderSettingsEditor />

      <Heading>{t.householdName}</Heading>
      <Body>{household.name}</Body>

      <Heading>{t.inviteCode}</Heading>
      <Card>
        <BigCode>{formatInviteCode(household.inviteCode)}</BigCode>
        <Body muted>{t.inviteCodeHelp}</Body>
      </Card>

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
    Alert.alert(t.removeTitle(name), t.removeBody(name), [
      { text: t.removeCancel, style: 'cancel' },
      { text: t.removeConfirm, style: 'destructive', onPress: remove },
    ]);
  }

  async function remove() {
    setBusy(true);
    try {
      await removeMember(supabase, member.id);
    } catch {
      Alert.alert(t.removeFailed);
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
