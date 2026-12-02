import { describe, expect, it } from 'vitest';

import { withCors } from '../../supabase/functions/_shared/cors.ts';

// The website calls identify, care-suggestion and leave-household straight from the browser, so
// they must answer the browser's CORS preflight and mark their answers as readable by the
// website's origin. Locally Supabase's gateway answers CORS itself, hiding the function's
// answer, so the function's part is tested by calling its handler directly.

const WEBSITE = 'https://zalivalko.netlify.app';
// What supabase-js sends with functions.invoke.
const REQUESTED_HEADERS = 'authorization, x-client-info, apikey, content-type';

function preflight(origin = WEBSITE) {
  return new Request('http://functions.test/identify', {
    method: 'OPTIONS',
    headers: {
      origin,
      'access-control-request-method': 'POST',
      'access-control-request-headers': REQUESTED_HEADERS,
    },
  });
}

const answer = async () => new Response(JSON.stringify({ ok: true }), { status: 201, headers: { 'content-type': 'application/json' } });

describe('An Edge Function the website calls', () => {
  it('answers the preflight for the website, allowing the headers supabase-js sends', async () => {
    let called = false;
    const handler = withCors(WEBSITE, async () => {
      called = true;
      return answer();
    });

    const response = await handler(preflight());

    expect(response.status).toBe(204);
    expect(response.headers.get('access-control-allow-origin')).toBe(WEBSITE);
    expect(response.headers.get('access-control-allow-methods')).toContain('POST');
    const allowed = response.headers.get('access-control-allow-headers')!.split(/,\s*/);
    expect(allowed).toEqual(expect.arrayContaining(REQUESTED_HEADERS.split(', ')));
    // The preflight never reaches the function's own handling.
    expect(called).toBe(false);
  });

  it("marks its answers as readable by the website, keeping the answer's status and headers", async () => {
    const handler = withCors(WEBSITE, answer);

    const response = await handler(new Request('http://functions.test/identify', { method: 'POST', headers: { origin: WEBSITE } }));

    expect(response.status).toBe(201);
    expect(response.headers.get('content-type')).toBe('application/json');
    expect(response.headers.get('access-control-allow-origin')).toBe(WEBSITE);
    expect(await response.json()).toEqual({ ok: true });
  });

  it('allows only the configured origin', async () => {
    const handler = withCors(WEBSITE, answer);

    const response = await handler(preflight('https://elsewhere.test'));

    expect(response.headers.get('access-control-allow-origin')).toBe(WEBSITE);
    expect(response.headers.get('vary')).toContain('Origin');
  });

  it('allows any origin when no website origin is set, as locally', async () => {
    const handler = withCors(undefined, answer);

    expect((await handler(preflight('http://localhost:8081'))).headers.get('access-control-allow-origin')).toBe('*');
    expect((await handler(new Request('http://functions.test/identify', { method: 'POST' }))).headers.get('access-control-allow-origin')).toBe('*');
  });
});
