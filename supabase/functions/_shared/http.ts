// What every Edge Function's handler needs: JSON answers, the caller's token, and telling the
// project's secret keys from a Member's. Deno only (reads the function's environment).

/** A JSON answer with `status`. */
export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

/** The bearer token the request was made with, if any. */
export function bearerToken(req: Request): string | null {
  return req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || null;
}

/** The project's secret keys (`sb_secret_...`), as the runtime injects them. */
function secretKeys(): string[] {
  try {
    const keys: unknown = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
    return Object.values(keys as Record<string, unknown>).filter((k): k is string => typeof k === 'string');
  } catch {
    return [];
  }
}

/**
 * The key a function uses for its own database calls: a secret key when the project has one,
 * else the legacy service role key. Newer hosted projects reject the legacy key outright.
 */
export function serviceKey(): string {
  return secretKeys()[0] ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
}

/** Whether `token` is the legacy service role key, or one of the project's secret keys. */
export function isServiceKey(token: string): boolean {
  return token === Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || secretKeys().includes(token);
}
