import { expect, test } from '@playwright/test';
import { POSTS } from '@/lib/data/seed';
import { postAgeLabel, rankForYou, wallClock } from '@/lib/feed';
import { waitForApp } from './helpers';

// /feed is prerendered at build time, so the visitor's clock and timezone always differ from the server's.
// The first browser render must still match the server HTML; after that the page follows the visitor's clock.
const DAY = 86_400_000;
const CASES = [
  { name: 'Tallinn, one day after the build', timezoneId: 'Europe/Tallinn', days: 1 },
  { name: 'UTC+14, same moment', timezoneId: 'Pacific/Kiritimati', days: 0 },
  { name: 'Los Angeles, same moment', timezoneId: 'America/Los_Angeles', days: 0 },
  { name: 'UTC, 45 days after the build', timezoneId: 'UTC', days: 45 },
];

for (const c of CASES) {
  test.describe(c.name, () => {
    test.use({ timezoneId: c.timezoneId });

    test('/feed hydrates without a mismatch, then shows the order and ages for the visitor\'s clock', async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      const now = Date.now() + c.days * DAY;
      await page.clock.setFixedTime(now);
      await page.goto('/feed');
      await waitForApp(page);

      const offset = await page.evaluate(() => new Date().getTimezoneOffset());
      const clock = wallClock(now, offset);
      const expected = rankForYou(POSTS, clock);
      const cards = page.locator('article');
      await expect(cards).toHaveCount(expected.length);
      for (const [i, post] of expected.entries()) {
        await expect(cards.nth(i)).toContainText(post.caption);
        await expect(cards.nth(i).locator('header p').nth(1)).toHaveText(new RegExp(` · ${postAgeLabel(post.createdAt, clock)}$`));
      }
      expect(errors).toEqual([]);
    });
  });
}
