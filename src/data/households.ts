import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from './database.types.ts';

// Typed queries and mutations for Households and Members. Each takes the signed-in person's
// client, so the app and the integration tests go through the same code and the same
// row-level security.

export type Client = SupabaseClient<Database>;

export type Household = {
  id: string;
  name: string;
  inviteCode: string;
  creatorId: string | null;
};

export type Member = {
  id: string;
  email: string;
  /** Null until the Member chooses one. Show the email instead. */
  displayName: string | null;
  joinedAt: string;
};

/** Why creating or joining a Household was refused. */
export type HouseholdErrorReason =
  | 'household_name_invalid'
  | 'already_in_household'
  | 'invalid_invite_code'
  | 'display_name_invalid';

export class HouseholdError extends Error {
  constructor(readonly reason: HouseholdErrorReason) {
    super(reason);
    this.name = 'HouseholdError';
  }
}

const reasons: readonly HouseholdErrorReason[] = [
  'household_name_invalid',
  'already_in_household',
  'invalid_invite_code',
  'display_name_invalid',
];

function fail(error: { message: string }): never {
  const reason = reasons.find((r) => r === error.message);
  throw reason ? new HouseholdError(reason) : new Error(error.message);
}

type HouseholdRow = Database['public']['Tables']['households']['Row'];

function toHousehold(row: HouseholdRow): Household {
  return { id: row.id, name: row.name, inviteCode: row.invite_code, creatorId: row.created_by };
}

/** Creates a Household with the signed-in person as its first Member. */
export async function createHousehold(client: Client, name: string): Promise<Household> {
  const { data, error } = await client.rpc('create_household', { name });
  if (error) fail(error);
  return toHousehold(data);
}

/** Joins the Household with this invite code, as typed (case, spaces and dashes don't matter). */
export async function joinHousehold(client: Client, inviteCode: string): Promise<Household> {
  const { data, error } = await client.rpc('join_household', { invite_code: inviteCode });
  if (error) fail(error);
  return toHousehold(data);
}

/** The signed-in person's Household and its Members (oldest first), or null if they have none. */
export async function getMyHousehold(
  client: Client,
): Promise<{ household: Household; members: Member[] } | null> {
  const { data: household, error } = await client
    .from('households')
    .select('id, name, invite_code, created_by, created_at')
    .maybeSingle();
  if (error) fail(error);
  if (!household) return null;

  const { data: members, error: membersError } = await client
    .from('members')
    .select('user_id, email, joined_at')
    .eq('household_id', household.id)
    .order('joined_at');
  if (membersError) fail(membersError);

  const { data: profiles, error: profilesError } = await client
    .from('profiles')
    .select('user_id, display_name')
    .in(
      'user_id',
      members.map((m) => m.user_id),
    );
  if (profilesError) fail(profilesError);
  const displayNames = new Map(profiles.map((p) => [p.user_id, p.display_name]));

  return {
    household: toHousehold(household),
    members: members.map((m) => ({
      id: m.user_id,
      email: m.email,
      displayName: displayNames.get(m.user_id) ?? null,
      joinedAt: m.joined_at,
    })),
  };
}

/** The signed-in person's display name, or null if they haven't chosen one yet. */
export async function getMyDisplayName(client: Client): Promise<string | null> {
  const { data: auth } = await client.auth.getSession();
  const me = auth.session?.user.id;
  if (!me) return null;
  const { data, error } = await client
    .from('profiles')
    .select('display_name')
    .eq('user_id', me)
    .maybeSingle();
  if (error) fail(error);
  return data?.display_name ?? null;
}

/** Sets or changes the signed-in person's display name (trimmed, 1 to 40 characters). */
export async function setMyDisplayName(client: Client, displayName: string): Promise<string> {
  const { data, error } = await client.rpc('set_display_name', { display_name: displayName });
  if (error) fail(error);
  return data;
}
