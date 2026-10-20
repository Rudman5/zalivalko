// Points the app at the running local Supabase by writing .env.local.
// A phone can't reach the Mac's 127.0.0.1, so the URL uses the Mac's LAN address.
// Override the host with SUPABASE_HOST (e.g. 10.0.2.2 for an Android emulator).
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';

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

writeFileSync(
  '.env.local',
  `# Written by scripts/write-env-local.mjs. Restart Metro with -c after changes.\n` +
    `EXPO_PUBLIC_SUPABASE_URL=${apiUrl}\n` +
    `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${env.PUBLISHABLE_KEY}\n`,
);
console.log(`Wrote .env.local: the app will use Supabase at ${apiUrl}`);
