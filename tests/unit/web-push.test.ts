import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  encryptPayload,
  generateVapidKeys,
  isPushServiceEndpoint,
  sendWebPush,
  WEB_PUSH_HOSTS,
} from '../../supabase/functions/_shared/web-push.ts';
import { decryptLikeABrowser, newBrowserSubscription, verifyVapid } from '../integration/fake-web-push.ts';

// The Web Push sender: payload encryption (RFC 8291) and VAPID (RFC 8292).

describe('Web Push payload encryption', () => {
  it('matches the worked example in RFC 8291, Appendix A', async () => {
    const body = await encryptPayload(
      { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' },
      new TextEncoder().encode('When I grow up, I want to be a watermelon'),
      {
        serverPublicKey: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
        serverPrivateKey: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
        salt: 'DGv6ra1nlYgDCS1FRnbzlw',
      },
    );

    expect(Buffer.from(body).toString('base64url')).toBe(
      'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
    );
  });

  it('decrypts in a browser with fresh keys and salt each time', async () => {
    const browser = await newBrowserSubscription('https://push.test/a');
    const plaintext = new TextEncoder().encode('{"title":"Water Fern"}');

    const first = await encryptPayload(browser.subscription, plaintext);
    const second = await encryptPayload(browser.subscription, plaintext);

    expect(Buffer.from(first).equals(Buffer.from(second))).toBe(false);
    expect(new TextDecoder().decode(await decryptLikeABrowser(browser, first))).toBe('{"title":"Water Fern"}');
  });
});

describe('sending a Web Push', () => {
  async function sendTo(status: number | 'unreachable', endpoint = 'https://push.test/send/abc') {
    const vapid = { ...(await generateVapidKeys()), subject: 'mailto:plants@example.com' };
    const browser = await newBrowserSubscription(endpoint);
    const requests: { url: string; headers: Headers; body: Uint8Array<ArrayBuffer> }[] = [];
    const result = await sendWebPush(
      {
        vapid,
        hosts: ['push.test'],
        fetch: async (url, init) => {
          if (status === 'unreachable') throw new TypeError('fetch failed');
          requests.push({
            url: String(url),
            headers: new Headers(init?.headers),
            body: new Uint8Array(init?.body as Uint8Array<ArrayBuffer>),
          });
          return new Response(null, { status });
        },
      },
      browser.subscription,
      '{"title":"Water Fern"}',
    );
    return { result, request: requests[0], browser, vapid };
  }

  it('posts the encrypted payload with a VAPID authorisation the push service accepts', async () => {
    const { result, request, browser, vapid } = await sendTo(201);

    expect(result).toBe('delivered');
    expect(request.url).toBe('https://push.test/send/abc');
    expect(request.headers.get('content-encoding')).toBe('aes128gcm');
    expect(Number(request.headers.get('ttl'))).toBeGreaterThan(0);
    expect(request.headers.get('urgency')).toBe('high');
    expect(await verifyVapid(request.headers.get('authorization'), 'https://push.test', vapid.publicKey)).toEqual({
      ok: true,
    });
    expect(new TextDecoder().decode(await decryptLikeABrowser(browser, request.body))).toBe('{"title":"Water Fern"}');
  });

  it('says the subscription is gone when the push service answers 404 or 410', async () => {
    expect((await sendTo(404)).result).toBe('gone');
    expect((await sendTo(410)).result).toBe('gone');
  });

  it('says the push service could not be reached when the network fails or it answers 5xx', async () => {
    expect((await sendTo(500)).result).toBe('unreachable');
    expect((await sendTo(503)).result).toBe('unreachable');
    expect((await sendTo('unreachable')).result).toBe('unreachable');
  });

  it('says the push service refused the push when it answers any other 4xx', async () => {
    expect((await sendTo(400)).result).toBe('refused');
    expect((await sendTo(403)).result).toBe('refused');
    expect((await sendTo(413)).result).toBe('refused');
    expect((await sendTo(429)).result).toBe('refused');
  });

  it('does not send to an endpoint outside the allowed push services', async () => {
    const { result, request } = await sendTo(201, 'https://attacker.example/push');

    expect(result).toBe('refused');
    expect(request).toBeUndefined();
  });
});

describe('the push services a Web Push may go to', () => {
  it('are the browsers’ own push services', () => {
    for (const endpoint of [
      'https://fcm.googleapis.com/fcm/send/abc',
      'https://web.push.apple.com/QGx1',
      'https://updates.push.services.mozilla.com/wpush/v2/gAAA',
      'https://wns2-par02p.notify.windows.com/w/?token=BQYA',
    ]) {
      expect(isPushServiceEndpoint(endpoint), endpoint).toBe(true);
    }
  });

  it('are nothing else, however it is dressed up', () => {
    for (const endpoint of [
      'http://fcm.googleapis.com/fcm/send/abc',
      'https://fcm.googleapis.com:8443/fcm/send/abc',
      'https://me@fcm.googleapis.com/fcm/send/abc',
      'https://evilfcm.googleapis.com/fcm/send/abc',
      'https://fcm.googleapis.com.evil.com/fcm/send/abc',
      'https://evilfcm.googleapis.com.attacker.com/x',
      'https://push.apple.com/x',
      'https://127.0.0.1/x',
      'https://[::1]/x',
      'https://kong:8000/rest/v1/',
      'not a url',
    ]) {
      expect(isPushServiceEndpoint(endpoint), endpoint).toBe(false);
    }
  });
});

describe('the push services the database accepts', () => {
  /**
   * The hosts in the newest definition of private.is_push_service_endpoint, in WEB_PUSH_HOSTS's
   * form: `host in ('a', ...)` gives exact hosts, `host like '%_.b'` gives `.b`.
   */
  function databaseHosts(): string[] {
    const dir = join(__dirname, '../../supabase/migrations');
    const definition = readdirSync(dir)
      .filter((f) => f.endsWith('.sql'))
      .sort()
      .map((f) => readFileSync(join(dir, f), 'utf8'))
      .flatMap((sql) => [...sql.matchAll(/create (?:or replace )?function private\.is_push_service_endpoint[\s\S]*?\$\$([\s\S]*?)\$\$/g)])
      .map((m) => m[1])
      .at(-1);
    if (!definition) throw new Error('no private.is_push_service_endpoint in the migrations');
    const exact = [...definition.matchAll(/host in \(([^)]*)\)/g)].flatMap((m) =>
      [...m[1].matchAll(/'([^']+)'/g)].map((h) => h[1]),
    );
    const suffixes = [...definition.matchAll(/host like '%_(\.[^']+)'/g)].map((m) => m[1]);
    return [...exact, ...suffixes];
  }

  it('are the same as the ones the sender sends to (WEB_PUSH_HOSTS)', () => {
    const hosts = databaseHosts();
    expect(hosts.length).toBeGreaterThan(0);
    expect([...hosts].sort()).toEqual([...WEB_PUSH_HOSTS].sort());
  });
});
