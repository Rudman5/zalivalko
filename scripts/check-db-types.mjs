#!/usr/bin/env node
// Fails if src/data/database.types.ts isn't what `pnpm db:types` generates from the running
// local Supabase (a migration landed without regenerating). Needs local Supabase with every
// migration applied; part of `pnpm check:all`.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const file = 'src/data/database.types.ts';

let generated;
try {
  generated = execFileSync(resolve(root, 'node_modules/.bin/supabase'), ['gen', 'types', 'typescript', '--local'], {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
} catch (e) {
  console.error(`${e.stderr ?? ''}Generating database types failed. Is local Supabase running? Run: pnpm db:start`);
  process.exit(1);
}

if (generated !== readFileSync(resolve(root, file), 'utf8')) {
  console.error(`${file} is stale: it doesn't match the local database's schema.\n    Fix: pnpm db:reset && pnpm db:types, then commit ${file}.`);
  process.exit(1);
}
console.log('Database types: fresh');
