import { router } from 'expo-router';
import { useState } from 'react';

import { Body, Button, ErrorText, Field, Screen, Title } from '@/components/ui';
import { createHousehold, HouseholdError } from '@/data/households';
import { useMyHousehold } from '@/households/my-household';
import { supabase } from '@/lib/supabase';
import { strings } from '@/strings';

const t = strings.createHousehold;

// On success the new Household is open. For a first Household the root layout switches to the
// Household's screens; for another one, this goes back to the Agenda.
export default function CreateHouseholdScreen() {
  const { household, refresh } = useMyHousehold();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function create() {
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 60) return setError(t.nameRequired);
    setBusy(true);
    setError(null);
    try {
      await createHousehold(supabase, trimmed);
      await refresh();
      if (household) router.dismissTo('/');
    } catch (e) {
      setBusy(false);
      if (e instanceof HouseholdError && e.reason === 'household_name_invalid') setError(t.nameRequired);
      else setError(strings.householdErrors.network);
    }
  }

  return (
    <Screen>
      <Title>{t.title}</Title>
      <Body>{t.body}</Body>
      <Field
        label={t.nameLabel}
        value={name}
        onChangeText={setName}
        autoCapitalize="sentences"
        maxLength={60}
        returnKeyType="done"
        onSubmitEditing={create}
      />
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Button title={t.create} busy={busy} onPress={create} />
      <Button title={t.back} variant="secondary" onPress={() => router.back()} />
    </Screen>
  );
}
