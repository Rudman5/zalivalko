import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

import { useSession } from '@/auth/session';
import { forgetRemembered } from '@/components/remembered';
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
  // Whose Household `state` is: until it is the signed-in person's, it is still loading. Without
  // this, the first render after signing in (or restoring the session on start) would briefly
  // show the signed-out person's empty state, and the screen opened (e.g. on a reload) would be
  // swapped for one that is allowed without a Household.
  const [state, setState] = useState<Omit<MyHouseholdState, 'refresh'> & { personId: string | null }>({
    personId: null,
    displayName: null,
    household: null,
    members: [],
    isLoading: true,
    failed: false,
  });

  const refresh = useCallback(async () => {
    if (!personId) {
      setState({ personId, displayName: null, household: null, members: [], isLoading: false, failed: false });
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
        personId,
        displayName,
        household: mine?.household ?? null,
        members: mine?.members ?? [],
        isLoading: false,
        failed: false,
      });
    } catch {
      setState((s) => ({ ...s, personId, isLoading: false, failed: true }));
    }
  }, [personId]);

  useEffect(() => {
    setState({ personId: null, displayName: null, household: null, members: [], isLoading: true, failed: false });
    refresh();
  }, [refresh]);

  // What screens remember belongs to one person's Household.
  const rememberedFor = useRef<string | null>(null);
  const whose = `${state.personId}/${state.household?.id ?? ''}`;
  if (rememberedFor.current !== whose) {
    if (rememberedFor.current !== null) forgetRemembered();
    rememberedFor.current = whose;
  }

  const { personId: loadedFor, ...loaded } = state;
  const isLoading = loaded.isLoading || loadedFor !== personId;
  return (
    <MyHouseholdContext.Provider value={{ ...loaded, isLoading, refresh }}>{children}</MyHouseholdContext.Provider>
  );
}

export function useMyHousehold(): MyHouseholdState {
  return useContext(MyHouseholdContext);
}
