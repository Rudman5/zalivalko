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
  joinedAt: string;
};

/** Why creating or joining a Household was refused. */
export type HouseholdErrorReason =
  | 'household_name_invalid'
  | 'already_in_household'
  | 'invalid_invite_code';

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

  return {
    household: toHousehold(household),
    members: members.map((m) => ({ id: m.user_id, email: m.email, joinedAt: m.joined_at })),
  };
}
