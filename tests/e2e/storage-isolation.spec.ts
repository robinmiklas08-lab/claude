import { expect, test } from '@playwright/test';
import { waitForApp } from './helpers';

// Demo mode reads and writes only its own browser-storage key. The Supabase key (used when the app runs on real data)
// is never read, never overwritten and never cleared. The other direction is covered by tests/e2e-supabase/storage-isolation.spec.ts.
const DEMO_KEY = 'resto:state:v1';
const SUPABASE_KEY = 'resto:state:supabase:v1';

test.describe('storage isolation (Demo mode)', () => {
  test('a Supabase-mode blob is ignored and never modified, even when the demo state changes', async ({ page }) => {
    await page.goto('/');
    await waitForApp(page);
    const foreign = { citySlug: 'parnu-demo', savedRestaurants: ['3c17a000-0000-4000-8000-000000000101'], points: 777, userReviews: [{ id: 'x' }] };
    await page.evaluate(([key, blob]) => localStorage.setItem(key as string, JSON.stringify(blob)), [SUPABASE_KEY, foreign]);
    await page.reload();
    await waitForApp(page);

    // The demo experience is untouched: its own default city, none of the foreign city or saves.
    await expect(page.getByRole('region', { name: 'Your location' })).not.toContainText('Pärnu');
    await expect(page.locator('body')).not.toContainText('Demo data: fictional restaurants');

    // A demo change writes the demo key only.
    const save = page.getByRole('button', { name: /^Save / }).first();
    await save.click();
    await expect(page.getByRole('button', { name: /^Remove .* from saved$/ }).first()).toBeVisible();
    const keys = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).sort().map((k) => [k, JSON.parse(localStorage.getItem(k) ?? 'null')])));
    expect(Object.keys(keys).sort()).toEqual([SUPABASE_KEY, DEMO_KEY].sort());
    expect(keys[SUPABASE_KEY]).toEqual(foreign);
    expect((keys[DEMO_KEY] as { points: number }).points).toBe(1240); // the demo default, not the foreign 777
  });

  test('"Reset demo data" undoes demo changes and leaves the Supabase key alone', async ({ page }) => {
    await page.goto('/');
    await waitForApp(page);
    const save = page.getByRole('button', { name: /^Save / }).first();
    const label = (await save.getAttribute('aria-label')) ?? '';
    expect(label).not.toBe('');
    await save.click();
    await expect(page.getByRole('button', { name: label.replace(/^Save /, 'Remove ') + ' from saved' })).toBeVisible();
    await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({ points: 5 })), SUPABASE_KEY);

    await page.goto('/profile?tab=settings');
    await waitForApp(page);
    await page.getByRole('button', { name: /Reset demo data/i }).click();
    await waitForApp(page);

    // The foreign key is untouched; the demo change is gone (the app rewrites its own defaults).
    expect(await page.evaluate((key) => localStorage.getItem(key), SUPABASE_KEY)).toBe(JSON.stringify({ points: 5 }));
    await page.goto('/');
    await waitForApp(page);
    await expect(page.getByRole('button', { name: label }).first()).toBeVisible();
  });
});
