import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

// Static source guards. They read files only; no network and no database.
const ROOT = path.resolve(__dirname, '..', '..');
const SOURCE_DIRS = ['app', 'components', 'lib'];
const EXTRA_FILES = ['middleware.ts', 'next.config.mjs', 'playwright.config.ts', 'playwright.unit.config.ts', '.env.example', 'README.md'];

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx|mjs)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const sourceFiles = SOURCE_DIRS.flatMap((d) => walk(path.join(ROOT, d)));
const rel = (f: string) => path.relative(ROOT, f).split(path.sep).join('/');
const read = (f: string) => fs.readFileSync(f, 'utf8');

test('the guards see the real source tree', () => {
  expect(sourceFiles.length).toBeGreaterThan(40);
  expect(sourceFiles.map(rel)).toContain('lib/store.tsx');
});

test('no select("*"): queries must list their columns', () => {
  const offenders = sourceFiles.filter((f) => /\.select\(\s*(['"`])\s*\*/.test(read(f))).map(rel);
  expect(offenders).toEqual([]);
});

test('no select() without columns (it means every column)', () => {
  const offenders = sourceFiles.filter((f) => /\.select\(\s*\)/.test(read(f))).map(rel);
  expect(offenders).toEqual([]);
});

test('the Supabase data layer never mentions demo seed columns', () => {
  const files = sourceFiles.filter((f) => /^lib\/(data\/supabase-|supabase\/)/.test(rel(f)));
  expect(files.map(rel)).toContain('lib/data/supabase-repository.ts');
  const offenders = files.filter((f) => /_seed\b/.test(read(f).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''))).map(rel);
  expect(offenders).toEqual([]);
});

test('only lib/repository.ts wires the Supabase repository and the public client', () => {
  const importers = (target: RegExp) => sourceFiles.filter((f) => target.test(read(f))).map(rel).sort();
  expect(importers(/from '@\/lib\/data\/supabase-repository'/)).toEqual(['lib/repository.ts']);
  expect(importers(/from '@\/lib\/supabase\/public'/)).toEqual(['lib/data/supabase-repository.ts', 'lib/repository.ts']);
});

test('browser storage keys live only in lib/store.tsx (STORAGE_KEYS) and are used through the store', () => {
  const literal = sourceFiles.filter((f) => /['"`]resto:state:/.test(read(f))).map(rel);
  expect(literal).toEqual(['lib/store.tsx']);
  expect(read(path.join(ROOT, 'lib/store.tsx')).match(/resto:state:/g)).toHaveLength(2);
});

test('the root layout only goes dynamic in Supabase mode, and a global error page exists', () => {
  const layout = read(path.join(ROOT, 'app/layout.tsx'));
  expect(layout.match(/connection\(\)/g)).toHaveLength(1);
  expect(layout).toMatch(/if \(dataSource === 'supabase'\) await connection\(\);/);
  expect(layout).not.toMatch(/catch\s*[({]/); // a failing city load must reach global-error, never be swallowed or replaced by demo data
  const globalError = read(path.join(ROOT, 'app/global-error.tsx'));
  expect(globalError).toMatch(/^'use client';/);
  expect(globalError).toMatch(/<html[\s>]/);
  expect(globalError).toMatch(/<body[\s>]/);
  expect(globalError).toMatch(/import '\.\/globals\.css';/);
  expect(fs.existsSync(path.join(ROOT, 'app/error.tsx'))).toBe(true);
});

test('the service-role key is read only in lib/supabase/admin.ts and never exposed to the client', () => {
  const files = [...sourceFiles, ...EXTRA_FILES.map((f) => path.join(ROOT, f))].filter((f) => fs.existsSync(f));
  const readers = files.filter((f) => /SUPABASE_SERVICE_ROLE_KEY/.test(read(f)) && !/\.(md|example)$/.test(f)).map(rel);
  expect(readers).toEqual(['lib/supabase/admin.ts']);
  const prefixed = files.filter((f) => /NEXT_PUBLIC_[A-Z_]*SERVICE_ROLE/.test(read(f))).map(rel);
  expect(prefixed).toEqual([]);
  expect(read(path.join(ROOT, 'lib/supabase/admin.ts'))).toMatch(/^import 'server-only';/m);
});

test('no page or component imports the service-role client', () => {
  const importers = sourceFiles
    .filter((f) => /from '@\/lib\/supabase\/admin'/.test(read(f)))
    .map(rel);
  expect(importers).toEqual([]);
});

test('no hardcoded Supabase host or project reference', () => {
  const files = [...sourceFiles, ...EXTRA_FILES.map((f) => path.join(ROOT, f))].filter((f) => fs.existsSync(f));
  const offenders = files.filter((f) => /[a-z0-9]{12,}\.supabase\.(co|in|com)|https?:\/\/[^\s'"`]*supabase\.(co|in)/i.test(read(f))).map(rel);
  expect(offenders).toEqual([]);
});

test('sign-in stays on the server, creates no accounts and never trusts an unverified session', () => {
  const code = (f: string) => read(f).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
  const files = [...sourceFiles, path.join(ROOT, 'middleware.ts')];
  const using = (pattern: RegExp) => files.filter((f) => pattern.test(code(f))).map(rel).sort();
  expect(using(/lib\/supabase\/browser/)).toEqual([]); // the browser client would need tokens that scripts can read
  expect(using(/createServerClient/)).toEqual(['lib/auth/session.ts']); // the only place that sets cookie options and time limits
  expect(using(/\.auth\.|\bauth\.(?!user|status)\w+\(/)).toEqual(['lib/auth/actions.ts', 'lib/auth/google.ts', 'lib/auth/session.ts']);
  expect(using(/getSession\(|signUp\(|signInAnonymously\(|auth\.admin|shouldCreateUser: true/)).toEqual([]);
  expect(code(path.join(ROOT, 'lib/auth/actions.ts')).match(/signInWithOtp\(/g)).toHaveLength(1);
  expect(code(path.join(ROOT, 'lib/auth/actions.ts'))).toContain('shouldCreateUser: false');
  // Every action checks the switch first, because a server action can be called without opening its page.
  const actions = code(path.join(ROOT, 'lib/auth/actions.ts')).split(/export async function /).slice(1);
  expect(actions.map((a) => a.slice(0, a.indexOf('(')))).toEqual(['requestCode', 'confirmCode', 'confirmLink', 'signInWithGoogle', 'signOut', 'createProfile', 'updateProfile']);
  for (const action of actions) expect(action).toMatch(/^[^{]*(\{[^}]*\}[^{]*)?\{\s*requireAuth\(\);/);
  expect(using(/NEXT_PUBLIC_\w*AUTH/)).toEqual([]);
  // Profiles: one module, always as the visitor. Its requests run inside withAuth, and nothing is upserted or deleted.
  expect(using(/from\('profiles'\)/)).toEqual(['lib/auth/profile.ts']);
  expect(using(/lib\/auth\/profile'/)).toEqual(['app/profile/page.tsx', 'lib/auth/actions.ts']);
  expect(using(/\.upsert\(|\.delete\(\)|\.rpc\(/)).toEqual([]);
  expect(using(/\.(insert|update)\(/)).toEqual(['lib/auth/profile.ts']);
  expect(code(path.join(ROOT, 'lib/auth/profile.ts'))).not.toMatch(/auth_user_id\b(?!_)|service|createClient|admin/i);
  expect(using(/saveOwnProfile\(/)).toEqual(['lib/auth/actions.ts', 'lib/auth/profile.ts']);
  // The account check comes before anything is saved.
  expect(code(path.join(ROOT, 'lib/auth/actions.ts'))).toMatch(/visitor\.user\.id !== text\(form, 'account'\)\) return refuse\([\s\S]+saveOwnProfile\(jar, values\)/);
  // Google: one start, one end, both behind the switch; the way back never comes from the request.
  expect(using(/signInWithOAuth\(|exchangeCodeForSession\(/)).toEqual(['lib/auth/google.ts']);
  expect(using(/startGoogle\(/)).toEqual(['lib/auth/actions.ts', 'lib/auth/google.ts']);
  expect(using(/finishGoogle\(/)).toEqual(['app/auth/callback/route.ts', 'lib/auth/google.ts']);
  expect(code(path.join(ROOT, 'lib/auth/actions.ts'))).toMatch(/signInWithGoogle\(\): Promise<void> \{\s*requireAuth\(\);\s*if \(!isGoogleEnabled\(process\.env\)\) throw/);
  const callback = code(path.join(ROOT, 'app/auth/callback/route.ts'));
  expect(callback).toMatch(/GET\(request: NextRequest\) \{\s*if \(!isGoogleEnabled\(process\.env\)\) notFound\(\);/);
  expect(callback.match(/export /g)).toHaveLength(1);
  expect(using(/(?:nextUrl|request)\.(?:origin|host|url)\b|['"`](?:x-forwarded-host|host|origin)['"`]/i)).toEqual([]);
  expect(using(/provider_token|provider_refresh_token/)).toEqual(['lib/auth/session.ts']); // only to throw them away
  expect(using(/GOOGLE_\w*SECRET|client_secret/i)).toEqual([]); // the secret lives in Supabase only
});

// Import graph: nothing a 'use client' file reaches may be server-only or the data layer.
function resolveImport(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith('@/')) base = path.join(ROOT, spec.slice(2));
  else if (spec.startsWith('.')) base = path.resolve(path.dirname(from), spec);
  else return null; // package import
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')]) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  return null;
}

function importsOf(file: string): { specs: string[]; packages: string[] } {
  const code = read(file);
  const specs: string[] = [];
  const packages: string[] = [];
  const re = /(?:^|\n)\s*(?:import|export)\s+(type\s+)?(?:[^'"\n;]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  for (const m of code.matchAll(re)) {
    if (m[1]) continue; // type-only imports are erased at build time
    const resolved = resolveImport(file, m[2]);
    if (resolved) specs.push(resolved);
    else if (!m[2].startsWith('.') && !m[2].startsWith('@/')) packages.push(m[2]);
  }
  return { specs, packages };
}

test('client bundles never reach server-only code or the data layer', () => {
  const clientFiles = sourceFiles.filter((f) => /^\s*['"]use client['"]/.test(read(f)));
  expect(clientFiles.length).toBeGreaterThan(10);
  const forbiddenFiles = new Set([
    'lib/repository.ts', 'lib/supabase/server.ts', 'lib/supabase/admin.ts', 'lib/supabase/public.ts', 'lib/browser-data.ts',
    'lib/data/supabase-repository.ts', 'lib/auth/session.ts', 'lib/auth/actions.ts', 'lib/auth/google.ts', 'lib/auth/profile.ts',
  ]);
  const forbiddenPackages = new Set(['server-only', 'next/headers', '@supabase/supabase-js']);
  const problems: string[] = [];
  for (const entry of clientFiles) {
    const seen = new Set<string>();
    const stack = [entry];
    while (stack.length) {
      const file = stack.pop()!;
      if (seen.has(file)) continue;
      seen.add(file);
      if (file !== entry && forbiddenFiles.has(rel(file))) problems.push(`${rel(entry)} -> ${rel(file)}`);
      const { specs, packages } = importsOf(file);
      for (const p of packages) if (forbiddenPackages.has(p)) problems.push(`${rel(entry)} -> ${rel(file)} imports ${p}`);
      stack.push(...specs);
    }
  }
  expect(problems).toEqual([]);
});
