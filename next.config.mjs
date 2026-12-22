import { existsSync, writeFileSync } from 'node:fs';

/**
 * Build output folder. The default (`.next`) is used unless RESTO_DIST_DIR names one of the folders below.
 * The test suites use their own folders so a build made for them (which inlines NEXT_PUBLIC_* values at build
 * time) can never overwrite the normal build. Anything else is rejected rather than silently ignored.
 */
const ALLOWED_DIST_DIRS = ['.next', '.next-stub', '.next-live'];
const requestedDistDir = process.env.RESTO_DIST_DIR?.trim();
if (requestedDistDir && !ALLOWED_DIST_DIRS.includes(requestedDistDir)) {
  throw new Error(`RESTO_DIST_DIR must be one of: ${ALLOWED_DIST_DIRS.join(', ')}.`);
}

/**
 * `next build` rewrites the tsconfig it type-checks with (it appends `<distDir>/types/**`). For a non-default
 * folder it therefore uses its own generated, git-ignored config, so the tracked tsconfig.json is never modified.
 * The generated file only extends the real one.
 */
function isolatedTsconfig(distDir) {
  const file = `tsconfig${distDir.replace(/^\.next/, '')}.json`; // .next-stub -> tsconfig-stub.json
  const path = new URL(`./${file}`, import.meta.url);
  if (!existsSync(path)) writeFileSync(path, `${JSON.stringify({ extends: './tsconfig.json' }, null, 2)}\n`);
  return file;
}

/**
 * The data source this build is made for. It is compiled into the build, and instrumentation.ts refuses to start the
 * server when the runtime settings ask for the other one. This is the rule of resolveDataSource() in lib/config.ts,
 * repeated because this file cannot import TypeScript; tests/unit/build-mode.spec.ts checks that both always agree.
 */
function buildDataSource(env) {
  const normalized = (name) => env[name]?.trim().toLowerCase();
  const allowed = normalized('RESTO_ENVIRONMENT') === 'development' || env.RESTO_SUPABASE_PRODUCTION_ENABLED === 'true';
  return normalized('RESTO_DATA_SOURCE') === 'supabase' && allowed ? 'supabase' : 'demo';
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  env: { RESTO_BUILD_DATA_SOURCE: buildDataSource(process.env) },
  images: {
    remotePatterns: [{ protocol: 'https', hostname: 'images.unsplash.com' }],
  },
  // Only set when a non-default folder is requested, so the default build config is unchanged.
  ...(requestedDistDir && requestedDistDir !== '.next'
    ? { distDir: requestedDistDir, typescript: { tsconfigPath: isolatedTsconfig(requestedDistDir) } }
    : {}),
};

export default nextConfig;
