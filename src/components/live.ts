import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { watchHousehold } from '@/data/live';
import { useMyHousehold } from '@/households/my-household';
import { supabase } from '@/lib/supabase';
import { wateringQueue, type QueuedWatering } from '@/watering-queue/app';

/** Several changes in a row (watering a few Plants) cause one reload. */
const RELOAD_AFTER_MS = 300;

/**
 * Keeps a screen up to date while it's shown: calls `reload` when another Member changes the
 * Household's Rooms, Plants or Waterings, and returns the Watered taps still waiting on the
 * device, for the screen to show as Waterings (see `withPending`).
 */
export function useLiveData(reload: () => Promise<void>): QueuedWatering[] {
  const { household } = useMyHousehold();
  const householdId = household?.id ?? null;
  const [pending, setPending] = useState(() => wateringQueue.pending());
  const reloadRef = useRef(reload);
  reloadRef.current = reload;

  useEffect(() => {
    let current = wateringQueue.pending();
    setPending(current);
    return wateringQueue.subscribe(() => {
      const next = wateringQueue.pending();
      const shown = new Set(current.map((w) => w.id));
      current = next;
      if (next.some((w) => !shown.has(w.id))) {
        // A new tap: show it straight away.
        setPending(next);
      } else {
        // Sent, or taken back: stop showing it once the screen has the server's view, so the
        // Plant doesn't jump back for a moment.
        void reloadRef.current().finally(() => setPending(wateringQueue.pending()));
      }
    });
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!householdId) return;
      let timer: ReturnType<typeof setTimeout> | null = null;
      const reloadSoon = () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          timer = null;
          void reloadRef.current();
        }, RELOAD_AFTER_MS);
      };
      // Changes made before the subscription was up would be missed: reload once it is.
      let connected = false;
      const stop = watchHousehold(supabase, householdId, {
        onChange: reloadSoon,
        onStatus: (status) => {
          if (status !== 'live') {
            connected = false;
            return;
          }
          // Live again after a gap: changes may have been missed, and taps can be sent.
          if (!connected) reloadSoon();
          connected = true;
          void wateringQueue.flush();
        },
      });
      return () => {
        if (timer) clearTimeout(timer);
        stop();
      };
    }, [householdId]),
  );

  return pending;
}
