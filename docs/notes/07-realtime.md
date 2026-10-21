# Realtime (postgres_changes)

Verified against local Supabase with Members of two Households.

- A table joins with `alter publication supabase_realtime add table …`; the RLS select policies decide who gets INSERT and UPDATE events, using the subscriber's JWT. supabase-js passes and refreshes the JWT itself.
- **DELETE events bypass RLS.** A Member of another Household received the DELETE. The payload's `old` has only the primary key, and filters don't apply to DELETE. Ignore deletes of unknown ids, and never put anything but ids in a DELETE you rely on.
- The RLS check reads the live row: if a row is changed or deleted before Realtime processes the INSERT, the subscriber may never get the INSERT. Tests wait between writes or assert on the final state.
- The first run after `supabase start` or `db reset` missed events: Realtime creates its replication slot on first use. The tests wait 500 ms after `SUBSCRIBED`; if a fresh stack still misses events, warm up with a throwaway subscription and write.
- UPDATE `old` has only the primary key unless the table has `replica identity full`.
- Events during a disconnect are lost: treat events as a signal to reload, and reload on every `SUBSCRIBED`.
