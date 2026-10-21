import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect, inject } from 'vitest';

import type { Database } from '../../src/data/database.types.ts';

export const localSupabase = inject('supabase');

// One client per person, with no shared session storage between them.
const clientOptions = { auth: { persistSession: false, autoRefreshToken: false } };

/** Bypasses row-level security. Use it to seed and clean up, never to assert. */
export const admin = createClient<Database>(localSupabase.url, localSupabase.secretKey, clientOptions);

/** A client as the app would have it: publishable key, subject to row-level security. */
export function newAppClient(): SupabaseClient<Database> {
  return createClient<Database>(localSupabase.url, localSupabase.publishableKey, clientOptions);
}

export function newEmail(): string {
  return `m-${crypto.randomUUID()}@example.test`;
}

/** Creates a person and signs them in with a real one-time code, skipping the email. */
export async function signInAsNewPerson(): Promise<{ client: SupabaseClient<Database>; id: string }> {
  const email = newEmail();
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (error) throw error;
  const { data: link, error: linkError } = await admin.auth.admin.generateLink({
    type: 'magiclink',
    email,
  });
  if (linkError) throw linkError;
  const client = newAppClient();
  const { error: verifyError } = await client.auth.verifyOtp({
    email,
    token: link.properties.email_otp,
    type: 'email',
  });
  if (verifyError) throw verifyError;
  return { client, id: data.user.id };
}

/** Reads the newest sign-in code emailed to `email` from the local Mailpit inbox. */
export async function readEmailedCode(email: string): Promise<string> {
  const base = localSupabase.mailpitUrl;
  for (let attempt = 0; attempt < 20; attempt++) {
    const search = await fetch(
      `${base}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`,
    ).then((r) => r.json() as Promise<{ messages: { ID: string }[] }>);
    const newest = search.messages[0];
    if (newest) {
      const message = await fetch(`${base}/api/v1/message/${newest.ID}`).then(
        (r) => r.json() as Promise<{ Text: string }>,
      );
      const code = message.Text.match(/\b(\d{6})\b/)?.[1];
      if (!code) throw new Error(`No 6-digit code in the email: ${message.Text}`);
      return code;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`No email arrived for ${email}`);
}

/** Deletes every photo, Household and everyone. Call from beforeEach in each integration test file. */
export async function resetData(): Promise<void> {
  // Storage first, through the Storage API: SQL can't delete Storage objects.
  await removeAllPhotos('');
  // Households cascade to their Members and everything else they own.
  const { error: householdsError } = await admin.from('households').delete().not('id', 'is', null);
  if (householdsError) throw householdsError;
  const { data, error } = await admin.auth.admin.listUsers({ perPage: 1000 });
  if (error) throw error;
  for (const person of data.users) await admin.auth.admin.deleteUser(person.id);
}

async function removeAllPhotos(prefix: string): Promise<void> {
  const bucket = admin.storage.from('plant-photos');
  const { data: items, error } = await bucket.list(prefix, { limit: 1000 });
  if (error) throw error;
  const path = (name: string) => (prefix ? `${prefix}/${name}` : name);
  // list() is one level deep; folders come back with a null id.
  for (const folder of items.filter((i) => i.id === null)) await removeAllPhotos(path(folder.name));
  const files = items.filter((i) => i.id !== null).map((i) => path(i.name));
  if (files.length > 0) {
    const { error: removeError } = await bucket.remove(files);
    if (removeError) throw removeError;
  }
}

/**
 * How far the database's clock may be from this test runner's: they run on different machines
 * (Docker's VM and the host), and a loaded machine answers late.
 */
const CLOCK_TOLERANCE_MS = 60_000;

/** Asserts that an instant the server recorded as "now" is about now on the test runner's clock. */
export function expectAboutNow(instant: string): void {
  const ms = Date.parse(instant);
  expect(ms).toBeGreaterThan(Date.now() - CLOCK_TOLERANCE_MS);
  expect(ms).toBeLessThan(Date.now() + CLOCK_TOLERANCE_MS);
}
