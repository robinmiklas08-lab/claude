import { expect, expectCleanLogs, test } from './fixtures';

// Infrastructure smoke test: proves the stub, the stub build and the fixtures work together.
// The real Discover and Search tests come in the next sub-step.
test.describe('stub infrastructure', () => {
  test('the app renders stub data in Supabase mode and sends only clean requests', async ({ page, stub, appServer }) => {
    await appServer.restart(); // cold cache, so the stub is certain to be asked
    await stub.reset();
    await page.goto('/');
    await expect(page.getByText('Demo data: fictional restaurants')).toBeVisible();
    await expect(page.getByText('Tide & Timber').first()).toBeVisible();
    // Cached after the first load: a second visit does not reach the stub again.
    const hitsAfterFirst = await stub.log();
    expect(hitsAfterFirst.hits.cities).toBe(1);
    expect(hitsAfterFirst.hits.restaurants).toBe(1);
    await page.reload();
    expect((await stub.log()).hits).toEqual(hitsAfterFirst.hits);
    await stub.expectNoFlags();
    expectCleanLogs(appServer.logs());
  });

  test('control endpoints change what the app sees', async ({ page, stub, appServer }) => {
    await appServer.restart();
    await stub.mode('restaurants', 'empty');
    await page.goto('/');
    await expect(page.getByText('No restaurants yet')).toBeVisible();
  });
});
