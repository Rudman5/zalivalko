import { describe, expect, it } from 'vitest';

import { encryptPayload, generateVapidKeys, sendWebPush } from '../../supabase/functions/_shared/web-push.ts';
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
  async function sendTo(status: number | 'unreachable') {
    const vapid = { ...(await generateVapidKeys()), subject: 'mailto:plants@example.com' };
    const browser = await newBrowserSubscription('https://push.test/send/abc');
    const requests: { url: string; headers: Headers; body: Uint8Array<ArrayBuffer> }[] = [];
    const result = await sendWebPush(
      {
        vapid,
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

  it('says it failed when the push service refuses or cannot be reached', async () => {
    expect((await sendTo(429)).result).toBe('failed');
    expect((await sendTo(500)).result).toBe('failed');
    expect((await sendTo('unreachable')).result).toBe('failed');
  });
});
