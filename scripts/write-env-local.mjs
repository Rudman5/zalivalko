// Points the app at the running local Supabase by writing .env.local.
// A phone can't reach the Mac's 127.0.0.1, so the URL uses the Mac's LAN address.
// Override the host with SUPABASE_HOST (e.g. 10.0.2.2 for an Android emulator).
// The website's Web Push public key is the local Edge Functions' (supabase/functions/.env). If
// they have no VAPID key pair yet, one is made and added there; restart Supabase to use it.
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';

import { generateVapidKeys } from '../supabase/functions/_shared/web-push.ts';

const status = execFileSync('supabase', ['status', '-o', 'env'], {
  stdio: ['ignore', 'pipe', 'ignore'],
}).toString();
const env = Object.fromEntries(
  status
    .split('\n')
    .filter((line) => /^[A-Z_0-9]+=/.test(line))
    .map((line) => {
      const i = line.indexOf('=');
      return [line.slice(0, i), line.slice(i + 1).replace(/^"|"$/g, '')];
    }),
);

const lanAddress = Object.values(networkInterfaces())
  .flat()
  .find((address) => address && address.family === 'IPv4' && !address.internal)?.address;
const host = process.env.SUPABASE_HOST ?? lanAddress ?? '127.0.0.1';
const url = new URL(env.API_URL);
url.hostname = host;
const apiUrl = url.toString().replace(/\/$/, '');

const FUNCTIONS_ENV = 'supabase/functions/.env';
const functionsEnv = existsSync(FUNCTIONS_ENV) ? readFileSync(FUNCTIONS_ENV, 'utf8') : '';
let vapidPublicKey = /^VAPID_PUBLIC_KEY=(.*)$/m.exec(functionsEnv)?.[1].trim().replace(/^"|"$/g, '');
if (!vapidPublicKey) {
  const keys = await generateVapidKeys();
  const separator = functionsEnv === '' || functionsEnv.endsWith('\n') ? '' : '\n';
  appendFileSync(FUNCTIONS_ENV, `${separator}VAPID_PUBLIC_KEY=${keys.publicKey}\nVAPID_PRIVATE_KEY=${keys.privateKey}\n`);
  vapidPublicKey = keys.publicKey;
  console.log(`Added a new VAPID key pair to ${FUNCTIONS_ENV}: run \`pnpm db:stop && pnpm db:start\` to use it.`);
}

writeFileSync(
  '.env.local',
  `# Written by scripts/write-env-local.mjs. Restart Metro with -c after changes.\n` +
    `EXPO_PUBLIC_SUPABASE_URL=${apiUrl}\n` +
    `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${env.PUBLISHABLE_KEY}\n` +
    `EXPO_PUBLIC_VAPID_PUBLIC_KEY=${vapidPublicKey}\n`,
);
console.log(`Wrote .env.local: the app will use Supabase at ${apiUrl}`);
