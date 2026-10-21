#!/usr/bin/env bash
# Deploys this repo's backend to the hosted Supabase project linked with `supabase link`:
# migrations, auth settings and email templates from supabase/config.toml, and every Edge Function.
# Safe to re-run: migrations already applied are skipped and functions are redeployed.
# Secrets (PLANTNET_API_KEY, PERENUAL_API_KEY) and the cron's Vault secrets are set separately,
# see scripts/install-android.sh.
set -euo pipefail
cd "$(dirname "$0")/.."

supabase() { pnpm exec supabase "$@"; }

if [[ ! -s supabase/.temp/project-ref ]]; then
  echo "No hosted Supabase project is linked. Run: pnpm exec supabase link --project-ref <project-ref>" >&2
  exit 1
fi
ref="$(cat supabase/.temp/project-ref)"
echo "Deploying to Supabase project $ref"

echo
echo "1/3 Migrations"
supabase db push --linked

echo
echo "2/3 Auth settings and the sign-in code email template (confirm each change)"
supabase config push --project-ref "$ref"

echo
echo "3/3 Edge Functions"
supabase functions deploy --use-api --project-ref "$ref"

echo
echo "Done. Functions are at https://$ref.supabase.co/functions/v1/<name>"
