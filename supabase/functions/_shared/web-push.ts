// Sending pushes to browsers through standard Web Push.
//
// Plain TypeScript with no imports, using only Web Crypto and fetch, so the Edge Functions
// (Deno) and the tests (Node, against a fake push service) run the same code.
// - Message encryption: RFC 8291 (aes128gcm content coding, RFC 8188), one record.
// - Sender authorisation: RFC 8292 (VAPID), an ES256 JWT for the push service's origin.

/** A browser's push subscription: where to send, and its keys (base64url, as the browser gives them). */
export type WebPushSubscription = { endpoint: string; p256dh: string; auth: string };

/**
 * The sender's VAPID key pair, base64url: `publicKey` is the raw 65-byte P-256 point the
 * browser subscribed with, `privateKey` its 32-byte secret. `subject` is a contact
 * (`mailto:` or `https:`) push services can use to reach the sender.
 */
export type Vapid = { publicKey: string; privateKey: string; subject: string };

/**
 * The push services browsers subscribe with: a host matches an entry exactly, or ends with an
 * entry that starts with a dot. The same list as register_web_device's in the database, so a
 * Member can't make the Reminder job post anywhere else.
 */
export const WEB_PUSH_HOSTS: readonly string[] = [
  'fcm.googleapis.com', // Chrome, Edge on Android, most Chromium browsers
  'web.push.apple.com', // Safari, and web apps on iOS
  '.push.apple.com',
  '.push.services.mozilla.com', // Firefox
  '.notify.windows.com', // Edge on Windows
];

export type WebPush = {
  vapid: Vapid;
  /** For tests: the push service hosts to allow instead of WEB_PUSH_HOSTS. */
  hosts?: readonly string[];
  /** How long a push service keeps a message for an offline browser. Default 12 hours. */
  ttlSeconds?: number;
  /** For tests: the fetch to send with. */
  fetch?: typeof fetch;
};

/**
 * delivered: the push service took the message. gone: the subscription no longer exists (404 or
 * 410). unreachable: a network error or a 5xx, worth trying again. refused: any other answer, or
 * not sent at all; trying again would be refused the same way.
 */
export type WebPushResult = 'delivered' | 'gone' | 'unreachable' | 'refused';

const RECORD_SIZE = 4096;
const DEFAULT_TTL_SECONDS = 12 * 3600;
const JWT_LIFETIME_SECONDS = 12 * 3600; // push services refuse more than 24 hours

/**
 * Encrypts `payload` and posts it to the subscription's push service. Never throws. An
 * endpoint outside the allowed push services is not sent to (refused, not gone).
 *
 * Raw fetch, not fetchJson: see CODING_STANDARDS.md, "Push senders". The endpoint is a secret
 * address, so no log line here ever names it.
 */
export async function sendWebPush(push: WebPush, subscription: WebPushSubscription, payload: string): Promise<WebPushResult> {
  if (!isPushServiceEndpoint(subscription.endpoint, push.hosts ?? WEB_PUSH_HOSTS)) {
    console.error('Not sending a Web Push to an endpoint outside the known push services');
    return 'refused';
  }
  let request: RequestInit;
  try {
    request = {
      method: 'POST',
      headers: {
        authorization: await vapidAuthorization(push.vapid, new URL(subscription.endpoint).origin),
        'content-encoding': 'aes128gcm',
        'content-type': 'application/octet-stream',
        ttl: String(push.ttlSeconds ?? DEFAULT_TTL_SECONDS),
        urgency: 'high',
      },
      body: await encryptPayload(subscription, new TextEncoder().encode(payload)),
    };
  } catch (e) {
    // Bad keys or too large a payload: the same again next time.
    console.error(`A Web Push couldn't be prepared: ${e instanceof Error ? e.message : 'unknown error'}`);
    return 'refused';
  }
  let response: Response;
  try {
    response = await (push.fetch ?? fetch)(subscription.endpoint, request);
  } catch (e) {
    console.error(`A Web Push service couldn't be reached: ${e instanceof Error ? e.name : 'unknown error'}`);
    return 'unreachable';
  }
  await response.body?.cancel();
  if (response.ok) return 'delivered';
  if (response.status === 404 || response.status === 410) return 'gone';
  console.error(`A Web Push service answered ${response.status}`);
  return response.status >= 500 ? 'unreachable' : 'refused';
}

/** Whether `endpoint` is an https address, with no port or credentials, at an allowed host. */
export function isPushServiceEndpoint(endpoint: string, hosts: readonly string[] = WEB_PUSH_HOSTS): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.port !== '' || url.username !== '' || url.password !== '') return false;
  const host = url.hostname;
  return hosts.some((h) => (h.startsWith('.') ? host.endsWith(h) && host.length > h.length : host === h));
}

/** A new VAPID key pair, in the form `Vapid` takes. */
export async function generateVapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  const keys = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey));
  const jwk = await crypto.subtle.exportKey('jwk', keys.privateKey);
  return { publicKey: toBase64Url(raw), privateKey: jwk.d! };
}

/**
 * The aes128gcm message body for a subscription (RFC 8291 section 3). `fixed` replaces the
 * random sender key pair and salt, only to check against the RFC's worked example.
 */
export async function encryptPayload(
  subscription: Pick<WebPushSubscription, 'p256dh' | 'auth'>,
  plaintext: Uint8Array,
  fixed?: { serverPublicKey: string; serverPrivateKey: string; salt: string },
): Promise<Uint8Array<ArrayBuffer>> {
  const browserPublic = fromBase64Url(subscription.p256dh);
  const authSecret = fromBase64Url(subscription.auth);
  const ecdh = { name: 'ECDH', namedCurve: 'P-256' } as const;

  let serverPrivate: CryptoKey;
  let serverPublic: Uint8Array<ArrayBuffer>;
  if (fixed) {
    serverPublic = fromBase64Url(fixed.serverPublicKey);
    serverPrivate = await crypto.subtle.importKey('jwk', privateJwk(serverPublic, fixed.serverPrivateKey), ecdh, false, [
      'deriveBits',
    ]);
  } else {
    const keys = (await crypto.subtle.generateKey(ecdh, true, ['deriveBits'])) as CryptoKeyPair;
    serverPrivate = keys.privateKey;
    serverPublic = new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey));
  }
  const salt = fixed ? fromBase64Url(fixed.salt) : crypto.getRandomValues(new Uint8Array(16));

  const browserKey = await crypto.subtle.importKey('raw', browserPublic, ecdh, false, []);
  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: browserKey }, serverPrivate, 256),
  );
  const keyInfo = concat(text('WebPush: info\0'), browserPublic, serverPublic);
  const ikm = await hkdf(authSecret, ecdhSecret, keyInfo, 32);
  const cek = await hkdf(salt, ikm, text('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, text('Content-Encoding: nonce\0'), 12);

  // One record: the plaintext, then the last-record delimiter.
  const record = concat(plaintext, new Uint8Array([2]));
  if (record.length + 16 > RECORD_SIZE) throw new Error('Web Push payload too large');
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, record));

  // Header: salt, record size, key id length, key id (the sender's public key).
  const recordSize = new Uint8Array(4);
  new DataView(recordSize.buffer).setUint32(0, RECORD_SIZE);
  return concat(salt, recordSize, new Uint8Array([serverPublic.length]), serverPublic, ciphertext);
}

/** `vapid t=<JWT>, k=<public key>` for a push service's origin (RFC 8292 section 3). */
async function vapidAuthorization(vapid: Vapid, audience: string): Promise<string> {
  const publicKey = fromBase64Url(vapid.publicKey);
  const key = await crypto.subtle.importKey(
    'jwk',
    privateJwk(publicKey, vapid.privateKey),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const header = toBase64Url(text(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = toBase64Url(
    text(JSON.stringify({ aud: audience, exp: Math.floor(Date.now() / 1000) + JWT_LIFETIME_SECONDS, sub: vapid.subject })),
  );
  // Web Crypto's ECDSA signature is r || s, which is what JWS ES256 wants.
  const signature = new Uint8Array(
    await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, text(`${header}.${claims}`)),
  );
  return `vapid t=${header}.${claims}.${toBase64Url(signature)}, k=${vapid.publicKey}`;
}

/** A P-256 private key as a JWK, from its raw public point and base64url secret. */
function privateJwk(publicKey: Uint8Array, d: string): JsonWebKey {
  if (publicKey.length !== 65 || publicKey[0] !== 4) throw new Error('not an uncompressed P-256 public key');
  return {
    kty: 'EC',
    crv: 'P-256',
    x: toBase64Url(publicKey.slice(1, 33)),
    y: toBase64Url(publicKey.slice(33, 65)),
    d,
    ext: true,
  };
}

async function hkdf(
  salt: Uint8Array<ArrayBuffer>,
  ikm: Uint8Array<ArrayBuffer>,
  info: Uint8Array<ArrayBuffer>,
  length: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

function text(s: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(s) as Uint8Array<ArrayBuffer>;
}

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(s: string): Uint8Array<ArrayBuffer> {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  const binary = atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, '='));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}
