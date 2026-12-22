import { ageLabel } from '@/lib/format';
import type { Post } from '@/lib/types';

const DAY_MS = 86_400_000;

/**
 * "Now" as local wall-clock time in milliseconds. Post dates have no timezone, so their age is measured
 * against a wall clock. The server passes this one number to the browser, which then computes exactly the
 * same ages on its first render, whatever its own clock or timezone is.
 */
export function wallClock(now: number = Date.now(), timezoneOffsetMinutes: number = new Date(now).getTimezoneOffset()): number {
  return now - timezoneOffsetMinutes * 60_000;
}

/** Days since noon on the post's date; never negative. */
function ageInDays(createdAt: string, clock: number): number {
  return Math.max(0, (clock - Date.parse(`${createdAt}T12:00:00Z`)) / DAY_MS);
}

export function postAgeLabel(createdAt: string, clock: number): string {
  return ageLabel(Math.round(ageInDays(createdAt, clock)));
}

export function newestFirst(posts: Post[]): Post[] {
  return [...posts].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** For You: blend of popularity and recency, restaurant + customer mixed. */
export function rankForYou(posts: Post[], clock: number): Post[] {
  const score = (p: Post) => p.likes / (1 + ageInDays(p.createdAt, clock));
  return newestFirst(posts).sort((a, b) => score(b) - score(a));
}
