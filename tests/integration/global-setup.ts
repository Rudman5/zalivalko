import { execFileSync } from 'node:child_process';
import type { TestProject } from 'vitest/node';

export type LocalSupabase = {
  url: string;
  publishableKey: string;
  secretKey: string;
  mailpitUrl: string;
};

/** Reads the running local Supabase's URLs and keys and hands them to the tests. */
export default function setup(project: TestProject) {
  let out: string;
  try {
    out = execFileSync('supabase', ['status', '-o', 'env'], {
      stdio: ['ignore', 'pipe', 'ignore'],
    }).toString();
  } catch {
    throw new Error('Local Supabase is not running. Run: pnpm db:start');
  }
  const env = Object.fromEntries(
    out
      .split('\n')
      .filter((line) => /^[A-Z_0-9]+=/.test(line))
      .map((line) => {
        const i = line.indexOf('=');
        return [line.slice(0, i), line.slice(i + 1).replace(/^"|"$/g, '')];
      }),
  );
  const supabase: LocalSupabase = {
    url: env.API_URL,
    publishableKey: env.PUBLISHABLE_KEY,
    secretKey: env.SECRET_KEY,
    mailpitUrl: env.MAILPIT_URL,
  };
  project.provide('supabase', supabase);
}

declare module 'vitest' {
  export interface ProvidedContext {
    supabase: LocalSupabase;
  }
}
