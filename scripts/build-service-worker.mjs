#!/usr/bin/env node
// Bundles the website's service worker (src/notifications/service-worker.ts and the plain
// TypeScript it imports). The output is generated, so it isn't committed.
//
//   node scripts/build-service-worker.mjs               public/service-worker.js, which Expo
//                                                       serves in `expo start`; caches nothing
//   node scripts/build-service-worker.mjs --export dist dist/service-worker.js, run after the
//                                                       web export, with the export's files
//
// For an export the worker gets every exported file and a version hashed from their contents
// (src/web-app/app-cache.ts). A deploy that changes any file changes the worker, so browsers
// install it and replace the old cache.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { build } from 'rolldown';

const WORKER = 'service-worker.js';

const exportFlag = process.argv.indexOf('--export');
const exportDir = exportFlag === -1 ? null : process.argv[exportFlag + 1];
if (exportFlag !== -1 && !exportDir) throw new Error('--export needs the export directory');

const appFiles = exportDir ? exportedFiles(exportDir) : { version: 'dev', paths: [] };
const file = join(exportDir ?? 'public', WORKER);

await build({
  input: 'src/notifications/service-worker.ts',
  platform: 'browser',
  logLevel: 'warn',
  transform: { define: { __APP_FILES__: JSON.stringify(appFiles) } },
  output: { file, format: 'iife', minify: true },
});
console.log(`Wrote ${file}${exportDir ? ` (version ${appFiles.version}, ${appFiles.paths.length} files)` : ''}`);

/** The export's files as site paths (index.html as `/`), and a hash of their contents. */
function exportedFiles(dir) {
  const files = readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .filter((name) => name !== WORKER)
    .sort();
  const hash = createHash('sha256');
  for (const name of files) hash.update(name).update('\0').update(readFileSync(join(dir, name))).update('\0');
  // Netlify can redirect /index.html to /, and a redirected answer can't open a page.
  const paths = files.map((name) => (name === 'index.html' ? '/' : encodeURI(`/${name}`)));
  return { version: hash.digest('hex').slice(0, 16), paths };
}
