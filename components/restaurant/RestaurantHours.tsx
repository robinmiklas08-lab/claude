'use client';

import { useEffect, useState } from 'react';
import { formatHours, isOpenNow, todayIndex } from '@/lib/format';
import type { Restaurant } from '@/lib/types';
import { cn } from '@/lib/cn';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
// Display Monday first.
const ORDER = [1, 2, 3, 4, 5, 6, 0];

export function RestaurantHours({ restaurant }: { restaurant: Restaurant }) {
  const [now, setNow] = useState<{ day: number; open: boolean } | null>(null);
  useEffect(() => {
    const d = new Date();
    setNow({ day: todayIndex(restaurant, d), open: isOpenNow(restaurant, d) });
  }, [restaurant]);

  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <span className={cn('h-2 w-2 rounded-full', now?.open ? 'bg-emerald-600' : 'bg-muted')} aria-hidden="true" />
        <p className="text-sm">
          {now === null ? 'Checking hours…' : now.open ? 'Open now' : 'Closed right now'}
        </p>
      </div>
      <ul className="divide-y divide-ink/10 text-sm">
        {ORDER.map((d) => {
          const isToday = now?.day === d;
          return (
            <li key={d} className={cn('flex justify-between py-2.5', isToday && 'font-medium text-ink')}>
              <span className={cn(!isToday && 'text-muted')}>{DAYS[d]}</span>
              <span className={cn(!isToday && 'text-muted')}>{formatHours(restaurant.hours[d] as [string, string] | null)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
