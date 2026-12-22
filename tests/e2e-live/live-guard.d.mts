export type Env = Record<string, string | undefined>;
export interface PinnedRefs { readonly development: string; readonly production: string }
export interface LiveTarget { url: string; anonKey: string }
export const LIVE_APP_PORT: number;
export const LIVE_APP_URL: string;
export const LIVE_DIST_DIR: string;
export const REQUIRED_CITY: string;
export const READABLE_TABLES: string[];
export const PINNED_REFS: PinnedRefs;
export class LiveGuardError extends Error { reasons: string[]; constructor(reasons: string[]) }
export function hashRef(ref: string): string;
export function checkLiveEnv(env: Env, pins?: PinnedRefs): { ok: boolean; reasons: string[]; target: LiveTarget | null };
export function assertLiveAllowed(env: Env, pins?: PinnedRefs): LiveTarget;
export function effectiveEnv(dir?: string, base?: Env): Record<string, string>;
export function assertReadOnlyRequest(url: string, method: string | undefined, origin: string): void;
export function createReadOnlyFetch(base: typeof fetch, origin: string): typeof fetch;
export function installReadOnlyFetch(origin: string): void;
export function verifyFingerprint(target: LiveTarget, baseFetch?: typeof fetch): Promise<{ restaurants: number }>;
export function buildLiveEnv(base: Env, modulePath: string, pins?: PinnedRefs): Record<string, string>;
