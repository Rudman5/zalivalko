import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

import { useSession } from '@/auth/session';
import { getMyHousehold, type Household, type Member } from '@/data/households';
import { supabase } from '@/lib/supabase';

type MyHouseholdState = {
  household: Household | null;
  members: Member[];
  isLoading: boolean;
  /** True when the Household couldn't be loaded (e.g. no connection). */
  failed: boolean;
  /** Reloads the Household, e.g. after creating or joining one. */
  refresh: () => Promise<void>;
};

const MyHouseholdContext = createContext<MyHouseholdState>({
  household: null,
  members: [],
  isLoading: true,
  failed: false,
  refresh: async () => {},
});

/** Provides the signed-in person's Household and its Members, reloaded whenever the person changes. */
export function MyHouseholdProvider({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const userId = session?.user.id ?? null;
  const [state, setState] = useState<Omit<MyHouseholdState, 'refresh'>>({
    household: null,
    members: [],
    isLoading: true,
    failed: false,
  });

  const refresh = useCallback(async () => {
    if (!userId) {
      setState({ household: null, members: [], isLoading: false, failed: false });
      return;
    }
    try {
      const mine = await getMyHousehold(supabase);
      setState({
        household: mine?.household ?? null,
        members: mine?.members ?? [],
        isLoading: false,
        failed: false,
      });
    } catch {
      setState((s) => ({ ...s, isLoading: false, failed: true }));
    }
  }, [userId]);

  useEffect(() => {
    setState({ household: null, members: [], isLoading: true, failed: false });
    refresh();
  }, [refresh]);

  return (
    <MyHouseholdContext.Provider value={{ ...state, refresh }}>{children}</MyHouseholdContext.Provider>
  );
}

export function useMyHousehold(): MyHouseholdState {
  return useContext(MyHouseholdContext);
}
