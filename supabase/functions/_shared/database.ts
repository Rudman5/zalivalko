// Calling the database's functions from an Edge Function's logic.
//
// Plain TypeScript with no imports, so the Edge Functions (Deno) and the integration tests
// (Node) run the same code.

/**
 * The database calls a job needs, by function name: supabase-js's `rpc`, with the secret key.
 * Loosely typed so that both a typed (Node) and an untyped (Deno) client fit.
 */
export type RpcDatabase<Fn extends string> = {
  // deno-lint-ignore no-explicit-any
  rpc(fn: Fn, args?: any): PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

/** A database function failed. Its message is the database's, which never sees an API key. */
export class DatabaseError extends Error {
  constructor(fn: string, message: string) {
    super(`${fn} failed: ${message}`);
    this.name = 'DatabaseError';
  }
}

/** Calls database function `fn` and returns its data. Throws DatabaseError if it fails. */
export async function call<Fn extends string>(db: RpcDatabase<Fn>, fn: Fn, args?: object): Promise<unknown> {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new DatabaseError(fn, error.message);
  return data;
}
