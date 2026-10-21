# Tooling

## Versions
- `pnpm exec expo install` picks the version SDK 58 pins; npm `latest` is often wrong for it. Pins that differ from npm `latest`: `react` 19.3.0, `@react-native-async-storage/async-storage` 2.2.0, TypeScript ~6.0.3 (the SDK 58 template's; don't move to TypeScript 7). `pnpm exec expo install --check` finds drift.
- The Supabase CLI is the `supabase` devDependency. Its postinstall downloads a Go binary; pnpm 10+ blocks it unless the package is in `pnpm.onlyBuiltDependencies`, which is why that entry exists.

## Broken watchman (dyld: libboost_system.dylib missing)
The Homebrew watchman on the dev Mac crashes. Leave it installed; nothing needs it:
- Metro: SDK 58 already defaults to no watchman; `metro.config.js` sets `useWatchman = false` as well. Expo CLI may print a harmless dyld error if it ever recovers from EMFILE.
- Vitest 5 / Vite 8 never use watchman.
- If jest is ever added: `watchman: false`.
- Real fix, if wanted: `brew reinstall boost folly watchman`.

## TypeScript and Vitest
- `allowImportingTsExtensions` is legal because `expo/tsconfig.base` sets `noEmit`; it lets app code use Deno-style `./x.ts` imports.
- `tsconfig.json` excludes `supabase/functions` (Deno globals, `npm:` specifiers). Deno isn't installed, so function code is only type-checked where tests import it, or when served or deployed.
- `vitest.config.mts`, not `.ts`: package.json has no `"type": "module"`, so a `.ts` config makes Vite 8 warn about ESM loaded as CommonJS.
- `test.projects` replaced the removed `vitest.workspace` file (Vitest 3.2+).
