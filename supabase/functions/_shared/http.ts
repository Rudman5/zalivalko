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

/** Whether `token` is the legacy service role key, or one of the project's secret keys. */
export function isServiceKey(token: string): boolean {
  if (token === Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')) return true;
  try {
    const secretKeys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
    return Object.values(secretKeys).includes(token);
  } catch {
    return false;
  }
}
