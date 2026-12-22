import type { Restaurant, Weekday } from '@/lib/types';

const EUR = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'EUR', maximumFractionDigits: 2 });

export function formatPrice(value: number): string {
  return EUR.format(value);
}

/** Price level as € symbols, e.g. 2 -> "€€". An unset level (null) shows an em dash. */
export function priceLabel(level: 1 | 2 | 3 | 4 | null): string {
  return level === null ? '—' : '€'.repeat(level);
}

export function formatRating(value: number): string {
  return value.toFixed(1);
}

export function formatCount(value: number): string {
  if (value >= 1000) return `${(value / 1000).toFixed(value >= 10000 ? 0 : 1)}k`;
  return String(value);
}

/** City names for the mobile header, e.g. "Tallinn · Riga". Only whole names that fit the width; the first always shows. */
export function cityLine(names: string[], maxLength = 34): string {
  let line = names[0] ?? '';
  for (const name of names.slice(1)) {
    const next = `${line} · ${name}`;
    if (next.length > maxLength) break;
    line = next;
  }
  return line;
}

export function formatDate(iso: string): string {
  return new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function timeAgo(iso: string, now: Date = new Date()): string {
  const diff = now.getTime() - new Date(`${iso}T12:00:00`).getTime();
  return ageLabel(Math.max(0, Math.round(diff / 86_400_000)));
}

/** Short label for an age in whole days. */
export function ageLabel(days: number): string {
  if (days === 0) return 'Today';
  if (days === 1) return '1d';
  if (days < 7) return `${days}d`;
  if (days < 30) return `${Math.round(days / 7)}w`;
  return `${Math.round(days / 30)}mo`;
}

/**
 * Weekday (0 = Sunday) and minutes since midnight for `now`. With a timezone, the values are those of the
 * venue's wall clock; without one, the viewer's local clock is used (built-in demo data has no timezone).
 */
function clockParts(timeZone: string | undefined, now: Date): { day: Weekday; minutes: number } {
  if (!timeZone) return { day: now.getDay() as Weekday, minutes: now.getHours() * 60 + now.getMinutes() };
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday')) as Weekday;
  return { day, minutes: Number(get('hour')) * 60 + Number(get('minute')) };
}

/** Today's weekday (0 = Sunday) at the restaurant, in its timezone when it has one. */
export function todayIndex(r: Restaurant, now: Date = new Date()): Weekday {
  return clockParts(r.timezone, now).day;
}

/** Returns today's opening window in minutes from midnight, or null when closed. */
export function todayWindow(r: Restaurant, now: Date = new Date()) {
  const window = r.hours[todayIndex(r, now)];
  if (!window) return null;
  const toMin = (t: string) => {
    const [h, m] = t.split(':').map(Number);
    return h * 60 + m;
  };
  return { open: toMin(window[0]), close: toMin(window[1]), raw: window };
}

/** Handles closing times after midnight, e.g. 16:00 -> 01:00. */
export function isOpenNow(r: Restaurant, now: Date = new Date()): boolean {
  const w = todayWindow(r, now);
  if (!w) return false;
  const current = clockParts(r.timezone, now).minutes;
  if (w.close > w.open) return current >= w.open && current < w.close;
  return current >= w.open || current < w.close;
}

export function formatHours(window: [string, string] | null): string {
  return window ? `${window[0]} – ${window[1]}` : 'Closed';
}
