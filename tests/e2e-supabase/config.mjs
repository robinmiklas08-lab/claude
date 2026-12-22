/**
 * Constants shared by the Supabase stub suite (stub server, launcher, Playwright config, fixtures).
 * Everything here is fake and local: loopback addresses and a placeholder key. Nothing points at a real project.
 */
export const STUB_PORT = 3291;
export const APP_PORT = 3101;
export const STUB_URL = `http://127.0.0.1:${STUB_PORT}`;
export const APP_URL = `http://127.0.0.1:${APP_PORT}`;
/** Fake anon key. It is not a credential: it only lets the stub check which key the app sends. */
export const STUB_ANON_KEY = 'stub-anon-key-not-a-credential';
/** Isolated build output for this suite (see next.config.mjs). */
export const STUB_DIST_DIR = '.next-stub';
