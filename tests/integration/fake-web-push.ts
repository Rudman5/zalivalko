import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

// A browser's side of Web Push, and a fake push service built on it. The browser holds its
// subscription's private key and decrypts what it is sent (RFC 8291); the push service checks
// the sender's VAPID authorisation (RFC 8292) the way real ones do, then hands the message to
// the browser.

const encode = (s: string) => new TextEncoder().encode(s) as Uint8Array<ArrayBuffer>;
const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64url');
const unb64 = (text: string): Uint8Array<ArrayBuffer> => new Uint8Array(Buffer.from(text, 'base64url'));

/** A browser's push subscription, with the private key it keeps to itself. */
export type Browser = {
  subscription: { endpoint: string; p256dh: string; auth: string };
  privateKey: CryptoKey;
};

export async function newBrowserSubscription(endpoint: string): Promise<Browser> {
  const keys = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const p256dh = new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey));
  return {
    subscription: { endpoint, p256dh: b64(p256dh), auth: b64(crypto.getRandomValues(new Uint8Array(16))) },
    privateKey: keys.privateKey,
  };
}

/** Decrypts an aes128gcm message body (a single record) as the browser would. */
export async function decryptLikeABrowser(browser: Browser, body: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const salt = body.slice(0, 16);
  const idLength = body[20];
  const serverPublic = body.slice(21, 21 + idLength);
  const ciphertext = body.slice(21 + idLength);

  const serverKey = await crypto.subtle.importKey('raw', serverPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = await crypto.subtle.deriveBits({ name: 'ECDH', public: serverKey }, browser.privateKey, 256);
  const browserPublic = unb64(browser.subscription.p256dh);
  const keyInfo = concat(encode('WebPush: info\0'), browserPublic, serverPublic);
  const ikm = await hkdf(unb64(browser.subscription.auth), new Uint8Array(ecdh), keyInfo, 32);
  const cek = await hkdf(salt, ikm, encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, encode('Content-Encoding: nonce\0'), 12);

  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const padded = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, ciphertext));
  // The last record ends with 0x02 and then any zero padding.
  let end = padded.length - 1;
  while (end >= 0 && padded[end] === 0) end--;
  if (padded[end] !== 2) throw new Error('not a last record');
  return padded.slice(0, end);
}

/**
 * Checks a `vapid t=<JWT>, k=<public key>` authorisation as a push service does: signed with
 * ES256 by the key in `k`, which must be the one the subscription was made with, for this push
 * service's origin, not expired nor more than 24 hours out, with a contact.
 */
export async function verifyVapid(
  authorization: string | null,
  audience: string,
  publicKey: string,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const match = /^vapid t=([^,\s]+),\s*k=([^,\s]+)$/.exec(authorization ?? '');
  if (!match) return { ok: false, reason: 'no vapid authorisation' };
  const [, jwt, k] = match;
  if (k !== publicKey) return { ok: false, reason: 'wrong public key' };
  const [header, claims, signature] = jwt.split('.');
  const key = await crypto.subtle.importKey('raw', unb64(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const valid = await crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    unb64(signature),
    new TextEncoder().encode(`${header}.${claims}`),
  );
  if (!valid) return { ok: false, reason: 'bad signature' };
  if (JSON.parse(Buffer.from(header, 'base64url').toString()).alg !== 'ES256') return { ok: false, reason: 'not ES256' };
  const { aud, exp, sub } = JSON.parse(Buffer.from(claims, 'base64url').toString());
  const now = Date.now() / 1000;
  if (aud !== audience) return { ok: false, reason: 'wrong audience' };
  if (!(exp > now && exp <= now + 24 * 3600)) return { ok: false, reason: 'bad expiry' };
  if (typeof sub !== 'string' || !/^(mailto:|https:)/.test(sub)) return { ok: false, reason: 'no contact' };
  return { ok: true };
}

/** A message a browser received and decrypted. */
export type WebPushReceived = { endpoint: string; payload: unknown };

/** Where the fake pretends to be: a push service the database accepts endpoints for. */
export const FAKE_WEB_PUSH_ORIGIN = 'https://fcm.googleapis.com';

/**
 * A fake push service for browsers subscribed at `FAKE_WEB_PUSH_ORIGIN/fcm/send/<id>`, served
 * on a local port. Its `fetch` sends there what the sender addresses to that origin, and
 * refuses anything else, so nothing reaches the real service. Answers 410 Gone for
 * subscriptions in `gone`, 400 to subscriptions in `refusing` (a push it won't take), 503 to
 * everything while not `reachable`, and 403 to a bad VAPID authorisation.
 */
export async function startFakeWebPush(vapidPublicKey: string) {
  const browsers = new Map<string, Browser>();
  const state = {
    received: [] as WebPushReceived[],
    refused: [] as string[],
    gone: new Set<string>(),
    refusing: new Set<string>(),
    reachable: true,
  };
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', async () => {
      const endpoint = `${FAKE_WEB_PUSH_ORIGIN}${req.url}`;
      const browser = browsers.get(endpoint);
      if (!state.reachable) return void res.writeHead(503).end();
      if (!browser || state.gone.has(endpoint)) return void res.writeHead(410).end();
      if (state.refusing.has(endpoint)) return void res.writeHead(400).end();
      const vapid = await verifyVapid(req.headers.authorization ?? null, FAKE_WEB_PUSH_ORIGIN, vapidPublicKey);
      if (!vapid.ok || req.headers['content-encoding'] !== 'aes128gcm' || !req.headers.ttl) {
        state.refused.push(vapid.ok ? 'bad headers' : vapid.reason);
        return void res.writeHead(403).end();
      }
      const plaintext = await decryptLikeABrowser(browser, new Uint8Array(Buffer.concat(chunks)));
      state.received.push({ endpoint, payload: JSON.parse(new TextDecoder().decode(plaintext)) });
      res.writeHead(201).end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const local = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  return {
    state,
    /** A new browser subscribed with this push service. */
    async subscribe(id: string): Promise<Browser> {
      const browser = await newBrowserSubscription(`${FAKE_WEB_PUSH_ORIGIN}/fcm/send/${id}`);
      browsers.set(browser.subscription.endpoint, browser);
      return browser;
    },
    fetch: (async (url: string | URL | Request, init?: RequestInit) => {
      const address = String(url);
      if (!address.startsWith(`${FAKE_WEB_PUSH_ORIGIN}/`)) throw new TypeError(`not the fake push service: ${address}`);
      return fetch(local + address.slice(FAKE_WEB_PUSH_ORIGIN.length), init);
    }) as typeof fetch,
    reset() {
      state.received = [];
      state.refused = [];
      state.gone = new Set();
      state.refusing = new Set();
      state.reachable = true;
    },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

type Bytes = Uint8Array<ArrayBuffer>;

async function hkdf(salt: Bytes, ikm: Bytes, info: Bytes, length: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

function concat(...parts: Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
