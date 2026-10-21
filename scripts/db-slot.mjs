#!/usr/bin/env node
// Gives this worktree its own local Supabase, so several worktrees can run Supabase at once.
//
//   pnpm db:slot <1-9>   project zalivalko-s<n>, every 5432x port + 1000*n, inspector 8083 + 100*n
//   pnpm db:slot off     back to project zalivalko on the ports in config.toml
//   pnpm db:slot         which slot this worktree uses
//
// The Supabase CLI reads SUPABASE_<SECTION>_<KEY> overrides of config.toml from
// supabase/.env.local, which git ignores, so the slot never shows up in a commit and every
// command (pnpm dev, pnpm test, pnpm env:local) uses it unchanged. A running Supabase on the
// old slot is stopped first, or it would be left behind.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const envFile = resolve(root, 'supabase/.env.local');
const supabase = resolve(root, 'node_modules/.bin/supabase');
const BEGIN = '# db-slot begin (scripts/db-slot.mjs)';
const END = '# db-slot end';

// config.toml's ports, keyed by the variable that overrides each.
const PORTS = {
  SUPABASE_API_PORT: 54321,
  SUPABASE_DB_PORT: 54322,
  SUPABASE_DB_SHADOW_PORT: 54320,
  SUPABASE_DB_POOLER_PORT: 54329,
  SUPABASE_STUDIO_PORT: 54323,
  SUPABASE_LOCAL_SMTP_PORT: 54324,
  SUPABASE_ANALYTICS_PORT: 54327,
};
const INSPECTOR_PORT = 8083;

const current = existsSync(envFile) ? readFileSync(envFile, 'utf8') : '';
const block = new RegExp(`${BEGIN}\\n[\\s\\S]*?${END}\\n?`);
const currentProject = /^SUPABASE_PROJECT_ID=(.+)$/m.exec(current.match(block)?.[0] ?? '')?.[1] ?? 'zalivalko';

const arg = process.argv[2];
if (arg === undefined) {
  console.log(currentProject === 'zalivalko' ? 'No slot: project zalivalko on the default ports.' : `Project ${currentProject}.`);
  process.exit(0);
}
const slot = arg === 'off' ? 0 : Number(arg);
if (!Number.isInteger(slot) || slot < 0 || slot > 9) {
  console.error('Usage: pnpm db:slot <1-9> | off');
  process.exit(1);
}
const project = slot ? `zalivalko-s${slot}` : 'zalivalko';

if (project !== currentProject && running(currentProject)) {
  console.log(`Stopping ${currentProject} first.`);
  execFileSync(supabase, ['stop', '--project-id', currentProject], { stdio: 'inherit', cwd: root });
}

let rest = current.replace(block, '');
if (slot) {
  const lines = [
    BEGIN,
    `SUPABASE_PROJECT_ID=${project}`,
    ...Object.entries(PORTS).map(([name, port]) => `${name}=${port + 1000 * slot}`),
    `SUPABASE_EDGE_RUNTIME_INSPECTOR_PORT=${INSPECTOR_PORT + 100 * slot}`,
    END,
  ];
  rest = `${rest}${rest && !rest.endsWith('\n') ? '\n' : ''}${lines.join('\n')}\n`;
}
writeFileSync(envFile, rest);
console.log(
  slot
    ? `This worktree now uses project ${project}: API on 127.0.0.1:${PORTS.SUPABASE_API_PORT + 1000 * slot}, Mailpit on ${PORTS.SUPABASE_LOCAL_SMTP_PORT + 1000 * slot}.`
    : 'This worktree now uses project zalivalko on the default ports.',
);

function running(projectId) {
  const names = execFileSync('docker', ['ps', '--format', '{{.Names}}'], { encoding: 'utf8' });
  return names.split('\n').includes(`supabase_db_${projectId}`);
}
