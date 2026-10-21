#!/usr/bin/env node
// Makes the running local Supabase serve the Edge Functions as they are on disk now. Run by
// pnpm test before the tests.
//
// The edge runtime container is created by `supabase start` with the list of functions and a
// bind mount for each file outside supabase/functions they import (src/watering-rules/...),
// and an editor that saves by replacing a file leaves such a mount on the old copy. So:
// restarting the container re-reads every mounted file, and a new function or newly imported
// file, which needs a new container, restarts Supabase (data is kept).
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const functionsDir = join(root, 'supabase/functions');
const supabaseBin = join(root, 'node_modules/.bin/supabase');
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: 'utf8', cwd: root, ...opts });

const project = projectId();
const container = `supabase_edge_runtime_${project}`;

let inspected;
try {
  [inspected] = JSON.parse(run('docker', ['inspect', container], { stdio: ['ignore', 'pipe', 'ignore'] }));
} catch {}

if (!inspected?.State?.Running) {
  restartSupabase(`${container} isn't running`);
} else {
  const reason = staleness(inspected);
  if (reason) restartSupabase(reason);
  else if (newestChange() >= Date.parse(inspected.State.StartedAt)) {
    run('docker', ['restart', container]);
    console.log(`Restarted ${container}.`);
  }
}
await waitUntilServing();

/** The project id the Supabase CLI will use here: a db slot's override, else config.toml's. */
function projectId() {
  if (process.env.SUPABASE_PROJECT_ID) return process.env.SUPABASE_PROJECT_ID;
  for (const file of ['supabase/.env.local', 'supabase/.env']) {
    const path = join(root, file);
    const id = existsSync(path) && /^SUPABASE_PROJECT_ID=(.+)$/m.exec(readFileSync(path, 'utf8'))?.[1];
    if (id) return id.trim();
  }
  return /^project_id\s*=\s*"(.+)"/m.exec(readFileSync(join(root, 'supabase/config.toml'), 'utf8'))[1];
}

/** Why the container can't serve the functions on disk, or null if a restart is enough. */
function staleness(info) {
  const env = Object.fromEntries(info.Config.Env.map((e) => [e.slice(0, e.indexOf('=')), e.slice(e.indexOf('=') + 1)]));
  const served = Object.keys(JSON.parse(env.SUPABASE_INTERNAL_FUNCTIONS_CONFIG ?? '{}'));
  const missing = functionNames().filter((name) => !served.includes(name));
  if (missing.length) return `new function ${missing.join(', ')}`;
  const mounted = new Set(info.Mounts.map((m) => m.Destination));
  const unmounted = importedOutsideFunctions().filter((file) => !mounted.has(file));
  if (unmounted.length) return `newly imported ${unmounted.map((f) => relative(root, f)).join(', ')}`;
  return null;
}

/** When a function's file, or a file one imports, last changed (ms). */
function newestChange() {
  let newest = 0;
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const stat = statSync(join(dir, name));
      if (stat.isDirectory()) walk(join(dir, name));
      else newest = Math.max(newest, stat.mtimeMs);
    }
  };
  walk(functionsDir);
  for (const file of importedOutsideFunctions()) newest = Math.max(newest, statSync(file).mtimeMs);
  return newest;
}

function functionNames() {
  return readdirSync(functionsDir).filter(
    (name) => !name.startsWith('_') && !name.startsWith('.') && existsSync(join(functionsDir, name, 'index.ts')),
  );
}

/** Every file outside supabase/functions that a function imports, directly or not. */
function importedOutsideFunctions() {
  const seen = new Set();
  const outside = [];
  const visit = (file) => {
    if (seen.has(file) || !existsSync(file)) return;
    seen.add(file);
    if (relative(functionsDir, file).startsWith('..')) outside.push(file);
    for (const m of readFileSync(file, 'utf8').matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)['"](\.{1,2}\/[^'"]+)['"]/g))
      visit(resolve(dirname(file), m[1]));
  };
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.tsx?$/.test(name)) visit(path);
    }
  };
  walk(functionsDir);
  return outside;
}

function restartSupabase(reason) {
  console.log(`Restarting Supabase ${project} (${reason}) so the Edge Functions are current.`);
  run(supabaseBin, ['stop', '--project-id', project], { stdio: 'inherit' });
  run(supabaseBin, ['start'], { stdio: ['ignore', 'ignore', 'inherit'] });
}

/** Waits until the gateway reaches the edge runtime again. */
async function waitUntilServing() {
  const status = run(supabaseBin, ['status', '-o', 'env'], { stdio: ['ignore', 'pipe', 'ignore'] });
  const apiUrl = /^API_URL="?([^"\n]+)"?$/m.exec(status)[1];
  const url = `${apiUrl}/functions/v1/${functionNames()[0]}`;
  for (const deadline = Date.now() + 60_000; Date.now() < deadline; ) {
    try {
      if ((await fetch(url, { method: 'OPTIONS' })).status < 500) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  console.error(`Edge Functions didn't come back at ${url}.`);
  process.exit(1);
}
