import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { SessionProvider, useSession } from '@/auth/session';
import { Button, ErrorText, Screen } from '@/components/ui';
import { MyHouseholdProvider, useMyHousehold } from '@/households/my-household';
import { useReminderRegistration } from '@/notifications/reminders';
import { strings } from '@/strings';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <SessionProvider>
      <MyHouseholdProvider>
        <StatusBar style="auto" />
        <Routes />
      </MyHouseholdProvider>
    </SessionProvider>
  );
}

function Routes() {
  const { session, isLoading: sessionLoading } = useSession();
  const { displayName, household, isLoading: householdLoading, failed, refresh } = useMyHousehold();
  const isLoading = sessionLoading || (session !== null && householdLoading);
  // Leaving a Household drops the device, so register again in a new one.
  useReminderRegistration(session && household ? `${session.user.id}/${household.id}` : null);

  // Keep the splash screen up until the stored session and the Household have been read.
  useEffect(() => {
    if (!isLoading) SplashScreen.hideAsync();
  }, [isLoading]);
  if (isLoading) return null;

  const signedIn = session !== null;
  const hasName = displayName !== null;
  const inHousehold = household !== null;

  // Without knowing whether the person has a name or a Household, don't ask for one.
  if (signedIn && (!hasName || !inHousehold) && failed) {
    return (
      <Screen>
        <ErrorText>{strings.householdErrors.loadFailed}</ErrorText>
        <Button title={strings.householdErrors.retry} onPress={refresh} />
      </Screen>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={signedIn && hasName && inHousehold}>
        <Stack.Screen name="index" />
        <Stack.Screen name="rooms" />
        <Stack.Screen name="plants/new" />
        <Stack.Screen name="plants/[id]/index" />
        <Stack.Screen name="plants/[id]/edit" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="leave-household" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && hasName && !inHousehold}>
        <Stack.Screen name="welcome" />
        <Stack.Screen name="create-household" />
        <Stack.Screen name="join-household" />
      </Stack.Protected>
      {/* Asked once, right after the first sign-in. Changed later in Settings. */}
      <Stack.Protected guard={signedIn && !hasName}>
        <Stack.Screen name="choose-name" />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
    </Stack>
  );
}
