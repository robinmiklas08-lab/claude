/**
 * Runtime configuration (server and client safe).
 *
 * Only reads environment variable NAMES documented in `.env.example`.
 * Never logs or returns secret values.
 */

export type DataSource = 'demo' | 'supabase';

/** Unknown, empty or missing values fall back to `demo`. */
export function parseDataSource(value: string | undefined): DataSource {
  return value?.trim().toLowerCase() === 'supabase' ? 'supabase' : 'demo';
}

type Env = Record<string, string | undefined>;

export interface DataSourceResolution {
  source: DataSource;
  /** Set when `supabase` was requested but not allowed. */
  blockedReason?: string;
}

/**
 * Pure resolver (testable). `supabase` is honoured only when:
 *  - RESTO_ENVIRONMENT is `development`, or
 *  - RESTO_SUPABASE_PRODUCTION_ENABLED is exactly `true` (set deliberately
 *    at Step 17, once migrations and configuration are ready).
 * Otherwise the app stays on `demo`, so a stray RESTO_DATA_SOURCE=supabase
 * in a production deploy cannot switch the data layer by accident.
 */
export function resolveDataSource(env: Env): DataSourceResolution {
  if (parseDataSource(env.RESTO_DATA_SOURCE) !== 'supabase') {
    return { source: 'demo' };
  }
  const isDevelopment = env.RESTO_ENVIRONMENT?.trim().toLowerCase() === 'development';
  const productionEnabled = env.RESTO_SUPABASE_PRODUCTION_ENABLED === 'true';
  if (!isDevelopment && !productionEnabled) {
    return {
      source: 'demo',
      blockedReason:
        'RESTO_DATA_SOURCE=supabase ignored: RESTO_ENVIRONMENT is not "development" and RESTO_SUPABASE_PRODUCTION_ENABLED is not "true". Staying on demo data.',
    };
  }
  return { source: 'supabase' };
}

let warned = false;

/** Data source for server code (server components, actions, middleware). */
export function getDataSource(): DataSource {
  const { source, blockedReason } = resolveDataSource(process.env);
  if (blockedReason && !warned) {
    warned = true;
    console.error(`[resto] ${blockedReason}`);
  }
  return source;
}

export type Environment = 'development' | 'production';

/** Anything other than an explicit `development` is treated as production. */
export function getEnvironment(): Environment {
  return process.env.RESTO_ENVIRONMENT?.trim().toLowerCase() === 'development'
    ? 'development'
    : 'production';
}

export interface SupabasePublicConfig {
  url: string;
  anonKey: string;
}

/**
 * Public Supabase settings. Throws a clear error (without echoing values)
 * when they are missing, so a misconfigured `supabase` mode fails loudly
 * instead of silently falling back.
 */
export function getSupabasePublicConfig(): SupabasePublicConfig {
  // Literal property access is required for Next.js to inline NEXT_PUBLIC_*.
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error(
      'Supabase is not configured: set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY (see .env.example).',
    );
  }
  return { url, anonKey };
}
