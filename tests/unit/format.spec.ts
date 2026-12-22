import { expect, test } from '@playwright/test';
import { CITIES } from '@/lib/data/seed';
import { cityLine, isOpenNow, todayIndex, todayWindow } from '@/lib/format';
import { hoursOn, restaurantFixture } from './fixtures';

// Mon-Sat 11:00-21:00, Sunday closed, evaluated on the Tallinn wall clock.
const tallinn = restaurantFixture({ timezone: 'Europe/Tallinn', hours: hoursOn([1, 2, 3, 4, 5, 6], '11:00', '21:00') });
const at = (iso: string) => new Date(iso);

test.describe('opening hours in the restaurant timezone', () => {
  test('summer (UTC+3): open and closed around the window edges', () => {
    expect(isOpenNow(tallinn, at('2026-06-15T08:30:00Z'))).toBe(true); // Mon 11:30
    expect(isOpenNow(tallinn, at('2026-06-15T08:00:00Z'))).toBe(true); // Mon 11:00 (opening minute is open)
    expect(isOpenNow(tallinn, at('2026-06-15T07:59:00Z'))).toBe(false); // Mon 10:59
    expect(isOpenNow(tallinn, at('2026-06-15T17:59:00Z'))).toBe(true); // Mon 20:59
    expect(isOpenNow(tallinn, at('2026-06-15T18:00:00Z'))).toBe(false); // Mon 21:00 (closing minute is closed)
  });

  test('winter (UTC+2)', () => {
    expect(isOpenNow(tallinn, at('2026-12-21T09:00:00Z'))).toBe(true); // Mon 11:00
    expect(isOpenNow(tallinn, at('2026-12-21T08:59:00Z'))).toBe(false); // Mon 10:59
    expect(isOpenNow(tallinn, at('2026-12-21T19:00:00Z'))).toBe(false); // Mon 21:00
  });

  test('the weekday follows the restaurant, not UTC', () => {
    // Sunday 21:30 UTC is already Monday 00:30 in Tallinn (summer).
    expect(todayIndex(tallinn, at('2026-06-14T21:30:00Z'))).toBe(1);
    // Monday 21:30 UTC is already Tuesday 00:30 in Tallinn.
    expect(todayIndex(tallinn, at('2026-06-15T21:30:00Z'))).toBe(2);
    // Sunday midday: closed all day.
    expect(todayIndex(tallinn, at('2026-06-14T10:00:00Z'))).toBe(0);
    expect(todayWindow(tallinn, at('2026-06-14T10:00:00Z'))).toBeNull();
    expect(isOpenNow(tallinn, at('2026-06-14T10:00:00Z'))).toBe(false);
  });

  test('spring-forward day: Tallinn skips 03:00-04:00 on 2026-03-29', () => {
    const sunday = restaurantFixture({ timezone: 'Europe/Tallinn', hours: hoursOn([0], '02:00', '03:00') });
    expect(isOpenNow(sunday, at('2026-03-29T00:30:00Z'))).toBe(true); // 02:30 EET
    expect(isOpenNow(sunday, at('2026-03-29T01:30:00Z'))).toBe(false); // 04:30 EEST
  });

  test('windows that close after midnight', () => {
    const late = restaurantFixture({ timezone: 'Europe/Tallinn', hours: hoursOn([1, 2], '22:00', '02:00') });
    expect(isOpenNow(late, at('2026-06-15T20:00:00Z'))).toBe(true); // Mon 23:00
    expect(isOpenNow(late, at('2026-06-15T21:30:00Z'))).toBe(true); // Tue 00:30 (Tue window)
    expect(isOpenNow(late, at('2026-06-15T23:30:00Z'))).toBe(false); // Tue 02:30
  });

  test('result does not depend on the viewer: another zone gives the same answer for the same instant', () => {
    const helsinki = restaurantFixture({ timezone: 'Europe/Helsinki', hours: tallinn.hours });
    const lisbon = restaurantFixture({ timezone: 'Europe/Lisbon', hours: tallinn.hours });
    const instant = at('2026-06-15T08:30:00Z'); // Mon 11:30 in Tallinn and Helsinki, 09:30 in Lisbon
    expect(isOpenNow(tallinn, instant)).toBe(true);
    expect(isOpenNow(helsinki, instant)).toBe(true);
    expect(isOpenNow(lisbon, instant)).toBe(false);
  });
});

test.describe('opening hours without a timezone (built-in demo data)', () => {
  const demo = restaurantFixture({ hours: hoursOn([0, 1, 2, 3, 4, 5, 6], '11:00', '21:00') });

  test('use the viewer clock exactly as before', () => {
    // Date components are local, so the expectation holds in any process timezone.
    expect(isOpenNow(demo, new Date(2026, 5, 15, 10, 59))).toBe(false);
    expect(isOpenNow(demo, new Date(2026, 5, 15, 11, 0))).toBe(true);
    expect(isOpenNow(demo, new Date(2026, 5, 15, 20, 59))).toBe(true);
    expect(isOpenNow(demo, new Date(2026, 5, 15, 21, 0))).toBe(false);
  });

  test('todayIndex equals the local weekday', () => {
    for (let d = 14; d <= 20; d++) {
      const now = new Date(2026, 5, d, 12, 0);
      expect(todayIndex(demo, now)).toBe(now.getDay());
    }
  });
});

test.describe('city line in the mobile header', () => {
  test('the built-in demo cities give exactly the original text', () => {
    expect(cityLine(CITIES.map((c) => c.name))).toBe('Tallinn · Helsinki · Riga · Lisbon');
  });

  test('no city, one city, and a first name that is too long on its own', () => {
    expect(cityLine([])).toBe('');
    expect(cityLine(['Pärnu'])).toBe('Pärnu');
    expect(cityLine(['Llanfairpwllgwyngyllgogerychwyrndrobwll', 'Riga'])).toBe('Llanfairpwllgwyngyllgogerychwyrndrobwll');
  });

  test('stops before the first name that no longer fits; names are never cut', () => {
    expect(cityLine(['Haapsalu', 'Kuressaare', 'Narva', 'Paide', 'Pärnu'])).toBe('Haapsalu · Kuressaare · Narva');
    expect(cityLine(['Aa', 'Bb'], 7)).toBe('Aa · Bb'); // exactly the limit
    expect(cityLine(['Aa', 'Bb'], 6)).toBe('Aa');
  });
});
