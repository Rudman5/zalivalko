// Takes the signed-in Member out of their Household. If they are its last Member and have
// confirmed, deletes the Household, everything it owns and its photos.
//
// POST { deleteHousehold?: boolean } with the Member's access token.
// 200 { householdDeleted: boolean }
// 400 { error: 'not_in_household' | 'household_would_be_deleted' }
// 401 { error: 'not_signed_in' }
//
// Photos live in Storage, which SQL cannot delete from, so this runs with the secret key:
// leave_household decides and deletes the rows atomically, then the photos are removed through
// the Storage API.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

import { withCors } from '../_shared/cors.ts';
import { bearerToken, json } from '../_shared/http.ts';
import { readJson } from '../_shared/read-at-most.ts';

const PHOTOS_BUCKET = 'plant-photos';
const MAX_BODY_BYTES = 1024;
const KNOWN_ERRORS = ['not_in_household', 'household_would_be_deleted'];

const admin = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);

// The website calls this from the browser.
Deno.serve(withCors(Deno.env.get('ALLOWED_ORIGIN'), async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const token = bearerToken(req);
  const { data: auth } = token ? await admin.auth.getUser(token) : { data: { user: null } };
  if (!auth.user) return json({ error: 'not_signed_in' }, 401);

  const body = (await readJson(req.body, MAX_BODY_BYTES)) as { deleteHousehold?: unknown } | null;
  const { data: deletedHousehold, error } = await admin.rpc('leave_household', {
    member_id: auth.user.id,
    delete_household: body?.deleteHousehold === true,
  });
  if (error) {
    if (KNOWN_ERRORS.includes(error.message)) return json({ error: error.message }, 400);
    console.error(`leave_household failed: ${error.message}`);
    return json({ error: 'internal' }, 500);
  }

  if (deletedHousehold) {
    // The rows are gone; a photo left behind here is an orphan nobody can read, not a leak.
    try {
      await removeFolder(admin, `${deletedHousehold}`);
    } catch (e) {
      const reason = e instanceof Error ? e.message : 'unknown error';
      console.error(`Couldn't remove photos of deleted Household ${deletedHousehold}: ${reason}`);
    }
  }
  return json({ householdDeleted: deletedHousehold !== null });
}));

/** Removes every object under `prefix`, including subfolders. list() is one level deep. */
async function removeFolder(client: SupabaseClient, prefix: string): Promise<void> {
  const bucket = client.storage.from(PHOTOS_BUCKET);
  for (;;) {
    const { data: items, error } = await bucket.list(prefix, { limit: 1000 });
    if (error) throw error;
    const files = items.filter((i) => i.id !== null).map((i) => `${prefix}/${i.name}`);
    const folders = items.filter((i) => i.id === null).map((i) => `${prefix}/${i.name}`);
    for (const folder of folders) await removeFolder(client, folder);
    if (files.length > 0) {
      const { error: removeError } = await bucket.remove(files);
      if (removeError) throw removeError;
    }
    if (items.length < 1000) return;
  }
}
