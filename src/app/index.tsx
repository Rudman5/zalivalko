import { router } from 'expo-router';

import { Body, Button, Screen, Title } from '@/components/ui';
import { useMyHousehold } from '@/households/my-household';
import { strings } from '@/strings';

const t = strings.household;

// The Household's main screen. The Agenda of Plants replaces the placeholder in a later ticket.
export default function HouseholdHomeScreen() {
  const { household } = useMyHousehold();

  return (
    <Screen>
      <Title>{household?.name ?? strings.appName}</Title>
      <Body muted>{t.comingSoon}</Body>
      <Button title={t.rooms} variant="secondary" onPress={() => router.push('/rooms')} />
      <Button title={t.settings} variant="secondary" onPress={() => router.push('/settings')} />
    </Screen>
  );
}
