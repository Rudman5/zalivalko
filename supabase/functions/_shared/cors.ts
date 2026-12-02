// CORS for the Edge Functions the website calls straight from the browser (identify,
// care-suggestion, leave-household). Plain TypeScript, so the integration tests run it too.
//
// The allowed origin is the website's, from the ALLOWED_ORIGIN function secret. Unset (as
// locally) any origin may call.

// What supabase-js sends with functions.invoke.
const ALLOWED_HEADERS = 'authorization, x-client-info, apikey, content-type';

type Handler = (req: Request) => Response | Promise<Response>;

/** `handler`, answering CORS preflights itself and marking its answers readable by `allowedOrigin`. */
export function withCors(allowedOrigin: string | undefined, handler: Handler): Handler {
  const origin = allowedOrigin || '*';
  const headers: Record<string, string> = { 'access-control-allow-origin': origin };
  if (origin !== '*') headers.vary = 'Origin';

  return async (req) => {
    if (req.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          ...headers,
          'access-control-allow-methods': 'POST, OPTIONS',
          'access-control-allow-headers': ALLOWED_HEADERS,
          'access-control-max-age': '86400',
        },
      });
    }
    const response = await handler(req);
    const withHeaders = new Response(response.body, response);
    for (const [name, value] of Object.entries(headers)) withHeaders.headers.set(name, value);
    return withHeaders;
  };
}
