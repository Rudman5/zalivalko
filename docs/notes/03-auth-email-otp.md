# Sign-in with a 6-digit email code

- Supabase's default email has only a magic link, no code. The templates in `supabase/templates/` render `{{ .Token }}`. `content_path` in `config.toml` is relative to the project root, so it starts with `./supabase/`.
- Auth config changes need `supabase stop && supabase start`. A plain `stop` keeps data; `stop --no-backup` wipes it.
- `verifyOtp({ email, token, type: 'email' })` works for both new and existing people (verified).
- Locally, `[auth.rate_limit] email_sent` applies only with custom SMTP; repeated sends to Mailpit work. Hosted, the built-in SMTP is heavily rate-limited and sends only to the organization's team members, hence custom SMTP in `pnpm install:android` (unverified from memory; see https://supabase.com/docs/guides/auth/auth-smtp).
- Mailpit's API, for scripts: `GET $MAILPIT_URL/api/v1/search?query=to:<email>` → `messages[0].ID`, then `GET $MAILPIT_URL/api/v1/message/<ID>` → `.Text`. The config section is `[local_smtp]` (formerly `[inbucket]`).

## supabase-js in React Native
- No `react-native-url-polyfill`: Expo ships a URL implementation and Supabase's own Expo example dropped it. Add it only on URL/`searchParams` errors.
- Don't pass `lock: processLock`: deprecated in auth-js 2.118 ("has no effect").
- Register the `AppState` listener that starts and stops auto-refresh once, at module scope.
- Both the publishable key and the legacy anon JWT work with supabase-js (verified); the app uses the publishable key.

## Phone to local Supabase
`127.0.0.1` on the phone is the phone: `pnpm env:local` writes the Mac's LAN address (Kong binds `0.0.0.0`, verified). Android release builds block cleartext HTTP; debug and dev-client builds allow it. `EXPO_PUBLIC_*` values are inlined at bundle time, so restart Metro with `--clear` after changing them.
