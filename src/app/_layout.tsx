import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';

import { SessionProvider, useSession } from '@/auth/session';
import { DialogHost } from '@/components/dialog';
import { InstallGuide, OpenInSafari } from '@/components/install-guide';
import { Button, ErrorText, Screen } from '@/components/ui';
import { MyHouseholdProvider, useMyHousehold } from '@/households/my-household';
import { useReminderRegistration } from '@/notifications/reminders';
import { offlineAgenda } from '@/offline-agenda/app';
import { strings } from '@/strings';
import { thisDeviceGets } from '@/web-app/this-device';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  // iPhone Safari: only the guide to the Home Screen, never a sign-in that wouldn't carry over.
  if (thisDeviceGets === 'install guide') return <InstallGuide />;
  // Other iPhone browsers and in-app browsers can't add to the Home Screen: Safari can.
  if (thisDeviceGets === 'open in Safari') return <OpenInSafari />;
  return (
    <SessionProvider>
      <MyHouseholdProvider>
        <StatusBar style="auto" />
        <Routes />
        <DialogHost />
      </MyHouseholdProvider>
    </SessionProvider>
  );
}

/** Whether this device has a last known Agenda for the Member, checked only when asked. */
function useHasLastKnownAgenda(memberId: string | null): 'checking' | 'yes' | 'no' {
  const [checked, setChecked] = useState<{ memberId: string; has: boolean } | null>(null);
  useEffect(() => {
    if (!memberId) return;
    let current = true;
    void offlineAgenda
      .read(memberId)
      .catch(() => null)
      .then((lastKnown) => {
        if (current) setChecked({ memberId, has: lastKnown !== null });
      });
    return () => {
      current = false;
    };
  }, [memberId]);
  if (!memberId) return 'no';
  if (checked?.memberId !== memberId) return 'checking';
  return checked.has ? 'yes' : 'no';
}

function Routes() {
  const { session, isLoading: sessionLoading } = useSession();
  const { displayName, household, isLoading: householdLoading, failed, refresh } = useMyHousehold();
  const memberId = session?.user.id ?? null;
  const lastKnownAgenda = useHasLastKnownAgenda(failed && household === null ? memberId : null);
  const isLoading =
    sessionLoading || (session !== null && householdLoading) || lastKnownAgenda === 'checking';
  // Leaving a Household drops the device, so register again in a new one.
  useReminderRegistration(session && household ? `${session.user.id}/${household.id}` : null);

  // Keep the splash screen up until the stored session and the Household have been read.
  useEffect(() => {
    if (!isLoading) SplashScreen.hideAsync();
  }, [isLoading]);
  if (isLoading) return null;

  const signedIn = session !== null;
  // Opened without a signal: the Household can't be loaded, but this device knew it, so show
  // the last known Agenda. It reloads, and loads the Household, once the connection returns.
  const offline = failed && lastKnownAgenda === 'yes';
  const hasName = displayName !== null || offline;
  const inHousehold = household !== null || offline;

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
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="rooms" />
        <Stack.Screen name="plants/new" />
        <Stack.Screen name="plants/[id]/index" />
        <Stack.Screen name="plants/[id]/edit" />
        <Stack.Screen name="leave-household" />
        <Stack.Screen name="households" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && hasName && !inHousehold}>
        <Stack.Screen name="welcome" />
      </Stack.Protected>
      {/* The first Household, or another one. */}
      <Stack.Protected guard={signedIn && hasName}>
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
