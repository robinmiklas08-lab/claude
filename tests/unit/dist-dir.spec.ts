import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';

const ROOT = path.resolve(__dirname, '../..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

type NextConfig = { reactStrictMode?: boolean; images?: unknown; distDir?: string; typescript?: { tsconfigPath?: string } };
let counter = 0;

/** Loads next.config.mjs fresh with RESTO_DIST_DIR set (or unset). */
async function loadConfig(distDir: string | undefined): Promise<NextConfig> {
  const before = process.env.RESTO_DIST_DIR;
  if (distDir === undefined) delete process.env.RESTO_DIST_DIR;
  else process.env.RESTO_DIST_DIR = distDir;
  try {
    const url = `${pathToFileURL(path.join(ROOT, 'next.config.mjs')).href}?case=${counter++}`;
    return ((await import(url)) as { default: NextConfig }).default;
  } finally {
    if (before === undefined) delete process.env.RESTO_DIST_DIR;
    else process.env.RESTO_DIST_DIR = before;
  }
}

test.describe.configure({ mode: 'serial' });

test.describe('environment-selected distDir', () => {
  test('default build config is unchanged: no distDir and no typescript override', async () => {
    for (const value of [undefined, '', '   ', '.next']) {
      const config = await loadConfig(value);
      expect(Object.keys(config).sort()).toEqual(['env', 'images', 'reactStrictMode']); // env: the build mode marker (build-mode.spec.ts)
      expect(config.distDir).toBeUndefined();
      expect(config.typescript).toBeUndefined();
    }
  });

  test('the stub and live folders are accepted and get their own generated tsconfig', async () => {
    for (const dir of ['.next-stub', '.next-live']) {
      const config = await loadConfig(dir);
      expect(config.distDir).toBe(dir);
      expect(config.typescript?.tsconfigPath).toBe(`tsconfig${dir.replace('.next', '')}.json`);
      // The tracked tsconfig.json is never the one Next rewrites.
      expect(config.typescript?.tsconfigPath).not.toBe('tsconfig.json');
      expect(JSON.parse(read(config.typescript!.tsconfigPath!)).extends).toBe('./tsconfig.json');
    }
  });

  test('any other value is rejected', async () => {
    for (const bad of ['build', '../out', '/tmp/x', '.next/..', '.next-other', 'out']) {
      await expect(loadConfig(bad), bad).rejects.toThrow(/RESTO_DIST_DIR must be one of/);
    }
  });

  test('generated tsconfigs and build folders are git-ignored; the tracked tsconfig.json never lists them', () => {
    for (const entry of ['.next-stub', '.next-live', 'tsconfig-stub.json', 'tsconfig-live.json']) {
      const out = execFileSync('git', ['check-ignore', entry], { cwd: ROOT, encoding: 'utf8' }).trim();
      expect(out).toBe(entry);
    }
    const tracked = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' }).split('\n');
    expect(tracked.filter((f) => /^tsconfig.+\.json$/.test(f))).toEqual([]);
    expect(read('tsconfig.json')).not.toMatch(/next-stub|next-live/);
  });
});
