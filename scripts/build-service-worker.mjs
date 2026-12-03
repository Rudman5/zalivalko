#!/usr/bin/env node
// Bundles the website's service worker (src/notifications/service-worker.ts and the plain
// TypeScript it imports) into public/service-worker.js, which Expo serves at the site root in
// `expo start` and copies into the web export. The output is generated, so it isn't committed.
import { build } from 'rolldown';

await build({
  input: 'src/notifications/service-worker.ts',
  platform: 'browser',
  logLevel: 'warn',
  output: { file: 'public/service-worker.js', format: 'iife', minify: true },
});
console.log('Wrote public/service-worker.js');
