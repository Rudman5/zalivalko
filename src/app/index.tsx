import { useState } from 'react';

import { useSession } from '@/auth/session';
import { Body, Button, Screen, Title } from '@/components/ui';
import { supabase } from '@/lib/supabase';
import { strings } from '@/strings';

const t = strings.noHousehold;

// Until Households exist (ticket 02), every signed-in person lands here.
export default function NoHouseholdScreen() {
  const { session } = useSession();
  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    setSigningOut(true);
    // Ends this device's session only; the Member stays signed in on their other devices.
    // The session is cleared from the device even if the server can't be reached.
    await supabase.auth.signOut({ scope: 'local' });
  }

  return (
    <Screen>
      <Title>{t.title}</Title>
      <Body>{t.body}</Body>
      {session?.user.email ? <Body muted>{t.signedInAs(session.user.email)}</Body> : null}
      <Button title={t.signOut} variant="secondary" busy={signingOut} onPress={signOut} />
    </Screen>
  );
}
