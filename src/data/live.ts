import type { Client } from './households.ts';

// Live updates: hearing that another Member (or another device) changed the Household's Rooms,
// Plants or Waterings, so a screen can reload. Realtime checks each change against the
// listener's row-level security, so a Member only hears about their own Household.

export type HouseholdChange = {
  table: 'rooms' | 'plants' | 'waterings';
  event: 'INSERT' | 'UPDATE' | 'DELETE';
};

/**
 * 'live': changes are coming in. After any gap (just subscribed, reconnected after losing the
 * connection) changes may have been missed, so reload then too. 'failed': not listening,
 * and supabase-js keeps trying to reconnect.
 */
export type WatchStatus = 'live' | 'failed' | 'closed';

const tables = ['rooms', 'plants', 'waterings'] as const;
let watchers = 0;

/**
 * Calls `onChange` whenever a Room, Plant or Watering of the Household is added, changed or
 * removed. Treat it as "reload", not as the new data: removals don't say which Household they
 * were in (Realtime can't check them), so one may be another Household's. Returns a function
 * that stops watching.
 */
export function watchHousehold(
  client: Client,
  householdId: string,
  listeners: { onChange: (change: HouseholdChange) => void; onStatus?: (status: WatchStatus) => void },
): () => void {
  // A name of its own, so two screens watching at once don't share (and close) one channel.
  let channel = client.channel(`household:${householdId}:${++watchers}`);
  for (const table of tables) {
    channel = channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table, filter: `household_id=eq.${householdId}` },
      (payload) => listeners.onChange({ table, event: payload.eventType }),
    );
  }
  channel.subscribe((status) => {
    if (status === 'SUBSCRIBED') listeners.onStatus?.('live');
    else if (status === 'CLOSED') listeners.onStatus?.('closed');
    else listeners.onStatus?.('failed');
  });
  return () => {
    void client.removeChannel(channel);
  };
}
