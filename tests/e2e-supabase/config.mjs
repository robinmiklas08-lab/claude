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
/** Fake accounts and one-time secrets of the Auth stand-in. The first account signs in, the second was only invited. */
export const STUB_AUTH = {
  accounts: ['tester@example.test', 'invited@example.test'],
  code: '123456',
  linkHash: 'stub-link-hash-0000000000000001',
  inviteHash: 'stub-invite-hash-00000000000001',
  googleToken: 'stub-google-token', // Google's own token, which the app must never keep
};
/** Isolated build output for this suite (see next.config.mjs). */
export const STUB_DIST_DIR = '.next-stub';
