import { router } from 'expo-router';
import { useState } from 'react';

import { Body, Button, ErrorText, Field, Screen, Title } from '@/components/ui';
import { HouseholdError, joinHousehold } from '@/data/households';
import { useMyHousehold } from '@/households/my-household';
import { supabase } from '@/lib/supabase';
import { strings } from '@/strings';

const t = strings.joinHousehold;

// On success the person has a Household, and the root layout switches to the Household's screens.
export default function JoinHouseholdScreen() {
  const { household, refresh } = useMyHousehold();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function join() {
    // Same normalisation as the server: case, spaces and dashes don't matter.
    if (code.replace(/[\s-]/g, '').length !== 8) return setError(t.codeRequired);
    setBusy(true);
    setError(null);
    try {
      await joinHousehold(supabase, code);
      await refresh();
      // Another Household: back to the Agenda, now showing it. A first one switches screens by itself.
      if (household) router.dismissTo('/');
    } catch (e) {
      setBusy(false);
      if (e instanceof HouseholdError && e.reason === 'invalid_invite_code') setError(t.invalidCode);
      else if (e instanceof HouseholdError && e.reason === 'too_many_attempts') setError(t.tooManyAttempts);
      else if (e instanceof HouseholdError && e.reason === 'already_in_household') {
        setError(strings.householdErrors.alreadyInHousehold);
      } else setError(strings.householdErrors.network);
    }
  }

  return (
    <Screen>
      <Title>{t.title}</Title>
      <Body>{t.body}</Body>
      <Field
        label={t.codeLabel}
        value={code}
        onChangeText={(text) => setCode(text.toUpperCase())}
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="off"
        maxLength={9}
        returnKeyType="done"
        onSubmitEditing={join}
      />
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Button title={t.join} busy={busy} onPress={join} />
      <Button title={t.back} variant="secondary" onPress={() => router.back()} />
    </Screen>
  );
}
