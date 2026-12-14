import { FunctionsHttpError, type SupabaseClient } from '@supabase/supabase-js';

import type { Winter } from '../watering-rules/index.ts';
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
  /** When Plants use their winter Watering interval. */
  winter: Winter;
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
  | 'too_many_attempts'
  | 'display_name_invalid'
  | 'not_in_household'
  | 'household_would_be_deleted'
  | 'not_household_creator'
  | 'cannot_remove_yourself'
  | 'not_a_member'
  | 'winter_dates_invalid';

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
  'too_many_attempts',
  'display_name_invalid',
  'not_in_household',
  'household_would_be_deleted',
  'not_household_creator',
  'cannot_remove_yourself',
  'not_a_member',
  'winter_dates_invalid',
];

function fail(error: { message: string }): never {
  const reason = reasons.find((r) => r === error.message);
  throw reason ? new HouseholdError(reason) : new Error(error.message);
}

type HouseholdRow = Database['public']['Tables']['households']['Row'];

function toHousehold(row: HouseholdRow): Household {
  return {
    id: row.id,
    name: row.name,
    inviteCode: row.invite_code,
    creatorId: row.created_by,
    winter: {
      start: { month: row.winter_start_month, day: row.winter_start_day },
      end: { month: row.winter_end_month, day: row.winter_end_day },
    },
  };
}

/** An invite code as Members read it out: grouped in fours, e.g. `ABCD-EFGH`. */
export function formatInviteCode(inviteCode: string): string {
  return inviteCode.match(/.{1,4}/g)?.join('-') ?? inviteCode;
}

/** Creates a Household with the signed-in person as its first Member, and opens it. */
export async function createHousehold(client: Client, name: string): Promise<Household> {
  const { data, error } = await client.rpc('create_household', { name });
  if (error) fail(error);
  return toHousehold(data);
}

/**
 * Joins the Household with this invite code, as typed (case, spaces and dashes don't matter),
 * and opens it. Refused with `already_in_household` if the person is already one of its
 * Members. After 5 wrong codes within an hour, refuses with `too_many_attempts` whatever the code.
 */
export async function joinHousehold(client: Client, inviteCode: string): Promise<Household> {
  const { data, error } = await client.rpc('join_household', { invite_code: inviteCode });
  if (error) fail(error);
  // A wrong code comes back as an empty row rather than an error, so that the server can record
  // it towards the limit of wrong codes (an error would roll the record back).
  if (data?.id == null) throw new HouseholdError('invalid_invite_code');
  return toHousehold(data);
}

/**
 * The signed-in person's open Household and its Members (oldest first), or null if they belong
 * to none.
 */
export async function getMyHousehold(
  client: Client,
): Promise<{ household: Household; members: Member[] } | null> {
  const { data: household, error } = await client
    .from('households')
    .select('*')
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

/** One of the Households the signed-in person belongs to. `open` is the one they have open. */
export type MyHousehold = { id: string; name: string; open: boolean };

/** Every Household the signed-in person belongs to, A to Z. */
export async function listMyHouseholds(client: Client): Promise<MyHousehold[]> {
  const { data, error } = await client.rpc('my_households');
  if (error) fail(error);
  return data.map((h) => ({ id: h.id, name: h.name, open: h.open }));
}

/**
 * Opens another of the signed-in person's Households: from then on everything they see is that
 * Household's. Refused with `not_a_member` if they don't belong to it.
 */
export async function switchHousehold(client: Client, householdId: string): Promise<void> {
  const { error } = await client.rpc('switch_household', { household_id: householdId });
  if (error) fail(error);
}

/**
 * Which of the signed-in person's Households a Plant is in, or null if none (or it was deleted).
 * A Reminder can be for a Plant of a Household they don't have open.
 */
export async function householdOfPlant(client: Client, plantId: string): Promise<string | null> {
  const { data, error } = await client.rpc('household_of_plant', { plant_id: plantId });
  if (error) fail(error);
  return data ?? null;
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

/**
 * Takes the signed-in Member out of their open Household; the Household they joined most
 * recently of those left opens instead. If they are its last Member, this is
 * refused with `household_would_be_deleted` unless `deleteHousehold` confirms that the
 * Household and all its Rooms, Plants, photos and history should be deleted.
 */
export async function leaveHousehold(
  client: Client,
  options: { deleteHousehold?: boolean } = {},
): Promise<{ householdDeleted: boolean }> {
  const { data, error } = await client.functions.invoke<{ householdDeleted: boolean }>(
    'leave-household',
    { body: { deleteHousehold: options.deleteHousehold === true } },
  );
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const body = await (error.context as Response).json().catch(() => null);
      fail({ message: typeof body?.error === 'string' ? body.error : error.message });
    }
    fail(error);
  }
  return { householdDeleted: data?.householdDeleted === true };
}

/** Removes another Member from the Household. Only the Household's creator may. */
export async function removeMember(client: Client, memberId: string): Promise<void> {
  const { error } = await client.rpc('remove_member', { member_id: memberId });
  if (error) fail(error);
}

/**
 * Changes the signed-in Member's Household's Winter dates. Any Member may. Refused with
 * `winter_dates_invalid` if either day doesn't exist (29 February is allowed).
 */
export async function setWinter(client: Client, winter: Winter): Promise<Winter> {
  const { data, error } = await client.rpc('set_winter', {
    start_month: winter.start.month,
    start_day: winter.start.day,
    end_month: winter.end.month,
    end_day: winter.end.day,
  });
  if (error) fail(error);
  return toHousehold(data).winter;
}
