import type { Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { supabase } from '@/lib/supabase';
import { unregisterThisDevice } from '@/notifications/reminders';
import { offlineAgenda } from '@/offline-agenda/app';

type SessionState = { session: Session | null; isLoading: boolean };

const SessionContext = createContext<SessionState>({ session: null, isLoading: true });

/** Provides the signed-in person's session, restored from the device on start. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({ session: null, isLoading: true });

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setState({ session: data.session, isLoading: false });
    });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setState({ session, isLoading: false });
    });
    return () => data.subscription.unsubscribe();
  }, []);

  return <SessionContext.Provider value={state}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionState {
  return useContext(SessionContext);
}

/**
 * Ends this device's session only; the Member stays signed in on their other devices.
 * The session is cleared from the device even if the server can't be reached.
 */
export async function signOutThisDevice(): Promise<void> {
  // Their Reminders stop reaching this device too. Offline, the token stays registered until
  // the next person signs in here and takes it over.
  await unregisterThisDevice().catch(() => {});
  await supabase.auth.signOut({ scope: 'local' });
  // After the session is gone, so the Agenda can't save it again meanwhile.
  await offlineAgenda.clear().catch(() => {});
}
