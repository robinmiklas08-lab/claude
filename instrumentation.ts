import { buildModeProblem } from '@/lib/config';

/**
 * Build mode lock: a demo build never runs in Supabase mode, and a Supabase build never runs in demo mode.
 *
 * Next.js calls this once per runtime before anything is served: in the Node.js server at startup, where the process
 * ends with code 1, and in the middleware runtime, which cannot end the process, so its requests fail (HTTP 500).
 * The second one needs middleware.ts to exist.
 */
export function register() {
  // Next.js replaces this expression at build time, so an environment variable of the same name cannot change it.
  const problem = buildModeProblem(process.env.RESTO_BUILD_DATA_SOURCE, process.env);
  if (!problem) return;
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    console.error(problem);
    process.exit(1);
  }
  throw new Error(problem);
}
