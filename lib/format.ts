import type { Restaurant, Weekday } from '@/lib/types';

const EUR = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'EUR', maximumFractionDigits: 2 });

export function formatPrice(value: number): string {
  return EUR.format(value);
}

/** Price level as € symbols, e.g. 2 -> "€€". */
export function priceLabel(level: 1 | 2 | 3 | 4): string {
  return '€'.repeat(level);
}

export function formatRating(value: number): string {
  return value.toFixed(1);
}

export function formatCount(value: number): string {
  if (value >= 1000) return `${(value / 1000).toFixed(value >= 10000 ? 0 : 1)}k`;
  return String(value);
}

export function formatDate(iso: string): string {
  return new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function timeAgo(iso: string, now: Date = new Date()): string {
  const diff = now.getTime() - new Date(`${iso}T12:00:00`).getTime();
  const days = Math.max(0, Math.round(diff / 86_400_000));
  if (days === 0) return 'Today';
  if (days === 1) return '1d';
  if (days < 7) return `${days}d`;
  if (days < 30) return `${Math.round(days / 7)}w`;
  return `${Math.round(days / 30)}mo`;
}

/** Returns today's opening window in minutes from midnight, or null when closed. */
export function todayWindow(r: Restaurant, now: Date = new Date()) {
  const day = now.getDay() as Weekday;
  const window = r.hours[day];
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
  const current = now.getHours() * 60 + now.getMinutes();
  if (w.close > w.open) return current >= w.open && current < w.close;
  return current >= w.open || current < w.close;
}

export function formatHours(window: [string, string] | null): string {
  return window ? `${window[0]} – ${window[1]}` : 'Closed';
}
