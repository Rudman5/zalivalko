#!/usr/bin/env node
// Stops every running local Supabase of this app (any zalivalko* project: each db slot, too),
// in any worktree, and nothing else. Data is kept, as with pnpm db:stop.
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const supabase = resolve(root, 'node_modules/.bin/supabase');

const names = execFileSync('docker', ['ps', '--format', '{{.Names}}'], { encoding: 'utf8' }).split('\n');
// Supabase names its containers supabase_<service>_<project_id>.
const projects = new Set(
  names.map((name) => /^supabase_[a-z_]+?_(zalivalko(?:-[a-z0-9-]+)?)$/.exec(name)?.[1]).filter(Boolean),
);
if (projects.size === 0) console.log('No local Supabase of this app is running.');
for (const project of projects) {
  console.log(`Stopping ${project}`);
  execFileSync(supabase, ['stop', '--project-id', project], { stdio: 'inherit', cwd: root });
}
