import { router } from 'expo-router';
import { useState } from 'react';

import { signOutThisDevice, useSession } from '@/auth/session';
import { Body, Button, Screen, Title } from '@/components/ui';
import { strings } from '@/strings';

const t = strings.noHousehold;

// A signed-in person with no Household lands here and chooses to create or join one.
export default function NoHouseholdScreen() {
  const { session } = useSession();
  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    setSigningOut(true);
    await signOutThisDevice();
  }

  return (
    <Screen>
      <Title>{t.title}</Title>
      <Body>{t.body}</Body>
      <Button title={t.create} onPress={() => router.push('/create-household')} />
      <Button title={t.join} onPress={() => router.push('/join-household')} />
      {session?.user.email ? <Body muted>{t.signedInAs(session.user.email)}</Body> : null}
      <Button title={t.signOut} variant="secondary" busy={signingOut} onPress={signOut} />
    </Screen>
  );
}
