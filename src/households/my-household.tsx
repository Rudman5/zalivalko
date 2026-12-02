import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

import { useSession } from '@/auth/session';
import { getMyDisplayName, getMyHousehold, type Household, type Member } from '@/data/households';
import { supabase } from '@/lib/supabase';
import { offlineAgenda } from '@/offline-agenda/app';

type MyHouseholdState = {
  /** The signed-in person's display name, or null until they choose one. */
  displayName: string | null;
  household: Household | null;
  members: Member[];
  isLoading: boolean;
  /** True when the Household couldn't be loaded (e.g. no connection). */
  failed: boolean;
  /** Reloads the Household and display name, e.g. after creating, joining or leaving. */
  refresh: () => Promise<void>;
};

const MyHouseholdContext = createContext<MyHouseholdState>({
  displayName: null,
  household: null,
  members: [],
  isLoading: true,
  failed: false,
  refresh: async () => {},
});

/**
 * Provides the signed-in person's display name, Household and its Members, reloaded whenever
 * the person changes.
 */
export function MyHouseholdProvider({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const personId = session?.user.id ?? null;
  const [state, setState] = useState<Omit<MyHouseholdState, 'refresh'>>({
    displayName: null,
    household: null,
    members: [],
    isLoading: true,
    failed: false,
  });

  const refresh = useCallback(async () => {
    if (!personId) {
      setState({ displayName: null, household: null, members: [], isLoading: false, failed: false });
      return;
    }
    try {
      const [displayName, mine] = await Promise.all([
        getMyDisplayName(supabase),
        getMyHousehold(supabase),
      ]);
      // Left (here or on another device), or was removed: their last known Agenda goes too.
      if (!mine) void offlineAgenda.clear().catch(() => {});
      setState({
        displayName,
        household: mine?.household ?? null,
        members: mine?.members ?? [],
        isLoading: false,
        failed: false,
      });
    } catch {
      setState((s) => ({ ...s, isLoading: false, failed: true }));
    }
  }, [personId]);

  useEffect(() => {
    setState({ displayName: null, household: null, members: [], isLoading: true, failed: false });
    refresh();
  }, [refresh]);

  return (
    <MyHouseholdContext.Provider value={{ ...state, refresh }}>{children}</MyHouseholdContext.Provider>
  );
}

export function useMyHousehold(): MyHouseholdState {
  return useContext(MyHouseholdContext);
}
