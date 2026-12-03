#!/usr/bin/env node
// The house rules a script can check. `pnpm check:rules`; part of `pnpm check` and the
// pre-commit hook. Every finding names file:line, the rule and the fix. Judgement calls a
// script can't make are in CODING_STANDARDS.md.
//
// Rules:
//   glossary     no GLOSSARY.md `_Avoid_:` word in src/, supabase/, tests/
//   pure-rules   src/watering-rules/ imports only relative .ts files inside itself
//   migrations   14-digit timestamps, unique, new ones after every committed one; committed
//                migrations are never modified, deleted or renamed
//   functions    supabase/functions never logs a raw error, request or URL, and reads request
//                bodies only through _shared/read-at-most.ts
//   dialogs      src/ uses React Native's Alert only in src/components/dialog.tsx; everything
//                else calls showDialog, which also works in the browser
//
// Committed migrations are compared with CHECK_BASE (a git ref), else origin/main, else main.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { relative, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);

const findings = [];
const report = (file, line, rule, message, fix) => findings.push({ file, line, rule, message, fix });

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

/** Tracked and untracked (not ignored) files under `dirs`, as they are on disk now. */
function filesUnder(...dirs) {
  return git('ls-files', '-co', '--exclude-standard', '--', ...dirs)
    .split('\n')
    .filter((f) => f && existsSync(f));
}

const lineAt = (text, index) => text.slice(0, index).split('\n').length;

// ---------------------------------------------------------------------------------------------
// glossary: GLOSSARY.md's _Avoid_ words.

// Avoid words that are also everyday programming vocabulary (a TypeScript `type`, a screen
// `title`, an `accessibilityLabel`, a list `item`). They are flagged only right after a domain
// noun in the same identifier or phrase: `plantType`, `Plant title`, `roomArea`.
const GENERIC = new Set([
  'type', 'kind', 'title', 'label', 'item', 'group', 'area', 'space', 'task', 'summary', 'ignore',
  'alert', 'schedule',
]);
const DOMAIN_NOUNS = new Set(['household', 'member', 'room', 'plant', 'species', 'watering', 'reminder']);

// Outside APIs whose names contain an avoid word. Matched spans are blanked before checking.
const API_NAMES = [
  /\bauth\.users\b/g, // Supabase Auth's table
  /\b\w*user_id\w*\b/g, // columns referencing auth.users
  /\.users?\b/g, // Supabase Auth results: data.user, session.user, data.users
  /\{ user: null \}/g, // the same shape, when there is no token
  /\b(get|create|delete|update)User\w*\b/g,
  /\blistUsers\b/g,
  /\bshouldCreateUser\b/g,
  /\buser-agent\b/gi,
  /\bcron\.schedule\b/g,
  /\bscheduleNotificationAsync\b/g,
  /\.unsubscribe\b/g, // listener teardown, not Muting
  /\bHome Screen\b/g, // iOS's Home Screen, where the web app is installed (not the Agenda)
  /\buserAgent\b/g, // navigator.userAgent
  /\buserVisibleOnly\b/g, // the Push API's subscribe option
  /\bwindow\.location\b/g, // the browser page's address
];

// Migrations up to this one predate the check and can't change (see migrations).
const GLOSSARY_MIGRATIONS_FROM = '20261021020001';

const GLOSSARY_FILES = /\.(ts|tsx|mjs|js|sql|html)$/;

const splitWords = (text) =>
  text
    .replace(/'s\b/g, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

function avoidPhrases() {
  const glossary = readFileSync('GLOSSARY.md', 'utf8');
  const phrases = new Map();
  for (const match of glossary.matchAll(/^\*\*(.+?)\*\*:\n[\s\S]*?^_Avoid_:\s*(.+)$/gm)) {
    for (const word of match[2].split(',')) {
      const parts = splitWords(word);
      if (parts.length) phrases.set(parts.join(' '), match[1]);
    }
  }
  return phrases;
}

function checkGlossary() {
  const phrases = avoidPhrases();
  const files = filesUnder('src', 'supabase', 'tests').filter(
    (f) =>
      GLOSSARY_FILES.test(f) &&
      f !== 'src/data/database.types.ts' &&
      !(f.startsWith('supabase/migrations/') && f.split('/').pop() < GLOSSARY_MIGRATIONS_FROM),
  );
  for (const file of files) {
    readFileSync(file, 'utf8')
      .split('\n')
      .forEach((text, i) => {
        if (text.includes('glossary-ok:')) return;
        let line = text;
        for (const api of API_NAMES) line = line.replace(api, (m) => ' '.repeat(m.length));
        // A chunk is one identifier or one run of prose: phrases don't span `.`, `=`, `(`...
        for (const chunk of line.split(/[^A-Za-z0-9 _'-]+/)) {
          const words = splitWords(chunk);
          for (const [phrase, term] of phrases) {
            const parts = phrase.split(' ');
            for (let j = 0; j + parts.length <= words.length; j++) {
              const hit = parts.every((p, k) =>
                k === parts.length - 1 ? new RegExp(`^${p}(s|es)?$`).test(words[j + k]) : words[j + k] === p,
              );
              if (!hit) continue;
              const generic = parts.length === 1 && GENERIC.has(parts[0]);
              if (generic && !DOMAIN_NOUNS.has(words[j - 1]?.replace(/s$/, ''))) continue;
              report(
                file,
                i + 1,
                'glossary',
                `"${phrase}" is an _Avoid_ word for ${term} in GLOSSARY.md`,
                `say ${term} (or reword), or add "glossary-ok: <reason>" in a comment on the line if it isn't about ${term}`,
              );
            }
          }
        }
      });
  }
}

// ---------------------------------------------------------------------------------------------
// pure-rules: src/watering-rules/ stays importable by Deno and free of I/O.

const IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"]([^'"]+)['"]/g;

function checkPureRules() {
  const dir = resolve('src/watering-rules');
  for (const file of filesUnder('src/watering-rules').filter((f) => /\.tsx?$/.test(f))) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(IMPORT)) {
      const spec = match[1];
      const target = resolve(dirname(file), spec);
      const inside = spec.startsWith('.') && !relative(dir, target).startsWith('..');
      if (inside && spec.endsWith('.ts')) continue;
      if (spec === 'vitest' && file.endsWith('.test.ts')) continue; // tests aren't imported by functions
      report(
        file,
        lineAt(text, match.index),
        'pure-rules',
        `imports '${spec}'`,
        'Watering rules import only relative .ts files in src/watering-rules/ (no packages, no I/O); pass what they need in as arguments',
      );
    }
  }
}

// ---------------------------------------------------------------------------------------------
// migrations

function checkBase() {
  for (const ref of [process.env.CHECK_BASE, 'origin/main', 'main'].filter(Boolean)) {
    try {
      git('rev-parse', '--verify', '--quiet', `${ref}^{commit}`);
      return ref;
    } catch {}
  }
  return null;
}

function checkMigrations() {
  const dir = 'supabase/migrations';
  const names = filesUnder(dir).map((f) => f.slice(dir.length + 1)).sort();
  const seen = new Map();
  for (const name of names) {
    const stamp = /^(\d{14})_[a-z0-9_]+\.sql$/.exec(name)?.[1];
    if (!stamp) {
      report(`${dir}/${name}`, 1, 'migrations', 'not named <14-digit timestamp>_<snake_case>.sql', 'create it with `pnpm exec supabase migration new <name>`');
      continue;
    }
    if (seen.has(stamp))
      report(`${dir}/${name}`, 1, 'migrations', `same timestamp as ${seen.get(stamp)}`, 'give it a later, unused timestamp');
    seen.set(stamp, name);
  }

  const base = checkBase();
  if (!base) {
    report(dir, 1, 'migrations', 'no base to compare with (CHECK_BASE, origin/main or main)', 'set CHECK_BASE to the branch you will merge into');
    return;
  }
  const committed = git('ls-tree', '--name-only', base, `${dir}/`)
    .split('\n')
    .filter(Boolean)
    .map((f) => f.slice(dir.length + 1));
  const newestCommitted = committed.sort().at(-1) ?? '';
  for (const name of names) {
    if (!committed.includes(name) && name.slice(0, 14) <= newestCommitted.slice(0, 14))
      report(
        `${dir}/${name}`,
        1,
        'migrations',
        `new, but not after ${newestCommitted} on ${base}`,
        'rename it with a timestamp later than every committed migration',
      );
  }
  // Untracked files don't show in git diff; they can only be additions anyway.
  for (const row of git('diff', '--name-status', '-M', base, '--', dir).split('\n').filter(Boolean)) {
    const [status, path] = row.split('\t');
    if (!/^[MDR]/.test(status) || !committed.includes(path.slice(dir.length + 1))) continue;
    report(
      path,
      1,
      'migrations',
      `committed migration ${{ M: 'modified', D: 'deleted', R: 'renamed' }[status[0]]} since ${base}`,
      `restore it (git checkout ${base} -- ${path}) and put the change in a new migration`,
    );
  }
}

// ---------------------------------------------------------------------------------------------
// functions: what Edge Functions log, and how they read request bodies.

const BOUNDED_READER = 'supabase/functions/_shared/read-at-most.ts';

/** The argument text of the call whose `(` is at `open`, with string literal text blanked. */
function callArguments(text, open) {
  let depth = 0;
  let out = '';
  for (let i = open; i < text.length; i++) {
    const c = text[i];
    if (c === "'" || c === '"') {
      const end = text.indexOf(c, i + 1);
      out += c + c;
      i = end < 0 ? text.length : end;
      continue;
    }
    if (c === '`') {
      // Keep only the ${...} expressions of a template literal.
      let j = i + 1;
      out += '`';
      while (j < text.length && text[j] !== '`') {
        if (text[j] === '\\') j += 2;
        else if (text[j] === '$' && text[j + 1] === '{') {
          let d = 1;
          let k = j + 2;
          while (k < text.length && d > 0) {
            if (text[k] === '{') d++;
            else if (text[k] === '}') d--;
            k++;
          }
          out += ' ' + text.slice(j + 2, k - 1).replace(/'[^']*'|"[^"]*"/g, "''") + ' ';
          j = k;
        } else j++;
      }
      out += '`';
      i = j;
      continue;
    }
    if (c === '(') depth++;
    if (c === ')' && --depth === 0) return out.slice(1);
    out += c;
  }
  return out.slice(1);
}

// A caught error, request or URL used as itself rather than a chosen safe property.
const RAW_VALUE = /(?<![.\w$])(e|err|error|caught|req|request)\b(?!\s*(\.|instanceof\b|\?\.))|\.url\b/;

function checkFunctions() {
  const files = filesUnder('supabase/functions').filter((f) => /\.tsx?$/.test(f));
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(/\bconsole\.(log|error|warn|info|debug)\s*\(/g)) {
      const args = callArguments(text, match.index + match[0].length - 1);
      const raw = RAW_VALUE.exec(args);
      if (!raw) continue;
      report(
        file,
        lineAt(text, match.index),
        'functions',
        `console.${match[1]} logs \`${raw[0].trim()}\` as is`,
        "log a known-safe message (e.message of an OutsideServiceError or DatabaseError, or e.name), never a raw error, request or URL: they can carry API keys",
      );
    }
    if (file === BOUNDED_READER) continue;
    for (const match of text.matchAll(/\b(req|request)\.(arrayBuffer|json|text|formData|blob)\s*\(/g)) {
      report(
        file,
        lineAt(text, match.index),
        'functions',
        `reads the request body with ${match[1]}.${match[2]}(), which has no size limit`,
        `use readJson or readAtMost from ${BOUNDED_READER} with a limit`,
      );
    }
  }
}

// ---------------------------------------------------------------------------------------------
// dialogs: Alert shows nothing in the browser, so every dialog goes through showDialog.

const DIALOG_MODULE = 'src/components/dialog.tsx';

function checkDialogs() {
  const files = filesUnder('src').filter((f) => /\.tsx?$/.test(f) && f !== DIALOG_MODULE);
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    const uses = [
      ...text.matchAll(/\bimport\s*(?:type\s*)?\{[^}]*\bAlert\b[^}]*\}\s*from\s*['"]react-native['"]/g),
      ...text.matchAll(/\bAlert\s*\.\s*(alert|prompt)\b/g),
    ];
    for (const match of uses) {
      report(
        file,
        lineAt(text, match.index),
        'dialogs',
        "uses React Native's Alert, which shows nothing in the browser",
        `call showDialog from ${DIALOG_MODULE.replace('src/', '@/').replace(/\.tsx$/, '')} instead`,
      );
    }
  }
}

// ---------------------------------------------------------------------------------------------

checkGlossary();
checkPureRules();
checkMigrations();
checkFunctions();
checkDialogs();

if (findings.length) {
  for (const f of findings) console.error(`${f.file}:${f.line}: [${f.rule}] ${f.message}.\n    Fix: ${f.fix}.`);
  console.error(`\n${findings.length} house rule finding${findings.length === 1 ? '' : 's'} (scripts/check-rules.mjs).`);
  process.exit(1);
}
console.log('House rules: OK');
