import { expect, test } from '@playwright/test';
import { POSTS } from '@/lib/data/seed';
import { postAgeLabel, rankForYou, wallClock } from '@/lib/feed';
import { timeAgo } from '@/lib/format';

const at = (iso: string) => Date.parse(iso);

test.describe('feed time (lib/feed.ts)', () => {
  test('regression: two posts swap places at 10:46 UTC on 22 Dec 2026, so the order depends on the exact moment', () => {
    const ids = (clock: number) => rankForYou(POSTS, clock).map((p) => p.id);
    const built = ids(at('2026-12-22T10:41:50Z'));
    const visited = ids(at('2026-12-22T10:50:00Z'));
    expect(built).not.toEqual(visited);
    expect(built.indexOf('p-9') - built.indexOf('p-5')).toBe(-(visited.indexOf('p-9') - visited.indexOf('p-5')));
  });

  test('ranking is likes / (1 + age in days), does not mutate its input, and breaks ties by newest first', () => {
    const post = (id: string, createdAt: string, likes: number) => ({ ...POSTS[0], id, createdAt, likes });
    const input = [post('old', '2026-12-10', 100), post('new', '2026-12-20', 100), post('hit', '2026-12-10', 900), post('zero-old', '2026-12-01', 0), post('zero-new', '2026-12-02', 0)];
    const before = input.map((p) => p.id);
    expect(rankForYou(input, at('2026-12-20T12:00:00Z')).map((p) => p.id)).toEqual(['new', 'hit', 'old', 'zero-new', 'zero-old']);
    expect(input.map((p) => p.id)).toEqual(before);
  });

  test('wallClock turns a moment and a timezone offset into local wall-clock time', () => {
    expect(wallClock(at('2026-12-22T22:30:00Z'), -120)).toBe(at('2026-12-23T00:30:00Z')); // Tallinn, winter
    expect(wallClock(at('2026-12-22T22:30:00Z'), 480)).toBe(at('2026-12-22T14:30:00Z')); // Los Angeles
  });

  test('age labels equal timeAgo() for the same local time', () => {
    for (let h = 0; h < 24 * 70; h += 5) {
      const now = new Date(at('2026-12-15T00:00:00Z') + h * 3_600_000);
      expect(postAgeLabel('2026-12-14', wallClock(now.getTime(), now.getTimezoneOffset()))).toBe(timeAgo('2026-12-14', now));
    }
  });
});
