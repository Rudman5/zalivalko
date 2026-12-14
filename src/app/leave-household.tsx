import { router } from 'expo-router';
import { useState } from 'react';

import { Body, Button, ErrorText, Screen, Title } from '@/components/ui';
import { HouseholdError, leaveHousehold, listMyHouseholds } from '@/data/households';
import { useMyHousehold } from '@/households/my-household';
import { supabase } from '@/lib/supabase';
import { strings } from '@/strings';

const t = strings.leaveHousehold;

// Confirms leaving the open Household. The last Member is warned that the Household and all its
// data will be deleted. Once the person has left, their next Household opens on the Agenda, or,
// in none, the root layout shows the "not in a Household yet" screen.
export default function LeaveHouseholdScreen() {
  const { household, members, refresh } = useMyHousehold();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isLastMember = members.length <= 1;

  async function leave() {
    setBusy(true);
    setError(null);
    try {
      await leaveHousehold(supabase, { deleteHousehold: isLastMember });
      const others = await listMyHouseholds(supabase).catch(() => []);
      await refresh();
      if (others.length > 0) router.dismissTo('/');
    } catch (e) {
      setBusy(false);
      // Everyone else left in the meantime: reload, which turns this into the deletion warning.
      if (e instanceof HouseholdError && e.reason === 'household_would_be_deleted') await refresh();
      else if (e instanceof HouseholdError && e.reason === 'not_in_household') await refresh();
      else setError(t.failed);
    }
  }

  if (!household) return null;
  return (
    <Screen>
      <Title>{isLastMember ? t.lastMemberTitle(household.name) /* glossary-ok: a dialog title, not a Plant's Name */ : t.title(household.name)}</Title>
      <Body>{isLastMember ? t.lastMemberBody : t.body}</Body>
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Button
        title={isLastMember ? t.deleteAndLeave : t.leave}
        variant="danger"
        busy={busy}
        onPress={leave}
      />
      <Button title={t.cancel} variant="secondary" onPress={() => router.back()} />
    </Screen>
  );
}
