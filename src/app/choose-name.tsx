import { useState } from 'react';

import { Body, Button, ErrorText, Field, Screen, Title } from '@/components/ui';
import { HouseholdError, setMyDisplayName } from '@/data/households';
import { useMyHousehold } from '@/households/my-household';
import { supabase } from '@/lib/supabase';
import { strings } from '@/strings';

const t = strings.chooseName;

// Asked once, right after the first sign-in. Once the name is saved, the root layout moves on to
// creating or joining a Household.
export default function ChooseNameScreen() {
  const { refresh } = useMyHousehold();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    const trimmed = name.trim();
    if (trimmed.length < 1 || trimmed.length > 40) return setError(t.nameRequired);
    setBusy(true);
    setError(null);
    try {
      await setMyDisplayName(supabase, trimmed);
      await refresh();
    } catch (e) {
      setBusy(false);
      if (e instanceof HouseholdError && e.reason === 'display_name_invalid') setError(t.nameRequired);
      else setError(strings.householdErrors.network);
    }
  }

  return (
    <Screen>
      <Title>{t.title}</Title>
      <Body>{t.body}</Body>
      <Field
        label={t.nameLabel}
        placeholder={t.namePlaceholder}
        value={name}
        onChangeText={setName}
        autoCapitalize="words"
        autoComplete="name"
        maxLength={40}
        returnKeyType="done"
        onSubmitEditing={save}
      />
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Button title={t.save} busy={busy} onPress={save} />
    </Screen>
  );
}
