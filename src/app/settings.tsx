import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { signOutThisDevice, useSession } from '@/auth/session';
import { BigCode, Body, Button, Card, Heading, Screen, Title } from '@/components/ui';
import { useMyHousehold } from '@/households/my-household';
import { strings } from '@/strings';

const t = strings.settings;

export default function SettingsScreen() {
  const { session } = useSession();
  const { household, members, refresh } = useMyHousehold();
  const [signingOut, setSigningOut] = useState(false);

  // Pick up Members who joined since the screen was last shown.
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

      <Heading>{t.householdName}</Heading>
      <Body>{household.name}</Body>

      <Heading>{t.inviteCode}</Heading>
      <Card>
        <BigCode>{household.inviteCode}</BigCode>
        <Body muted>{t.inviteCodeHelp}</Body>
      </Card>

      <Heading>{t.members}</Heading>
      <Card>
        {members.map((member) => (
          <Body key={member.id}>
            {member.email}
            {member.id === session?.user.id ? ` ${t.you}` : ''}
          </Body>
        ))}
      </Card>

      <Button title={t.signOut} variant="secondary" busy={signingOut} onPress={signOut} />
      <Button title={t.back} variant="secondary" onPress={() => router.back()} />
    </Screen>
  );
}
