'use client';

import { useState } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';
import { Toggle } from '@/components/ui/Toggle';
import { priceLabel } from '@/lib/format';
import { SORT_OPTIONS, type DiscoveryFilters, type MinRating, type SortKey } from '@/lib/discovery';

export function FilterBar({
  filters,
  onChange,
  cuisines,
  resultCount,
  nearbyAvailable,
}: {
  filters: DiscoveryFilters;
  onChange: (next: DiscoveryFilters) => void;
  cuisines: string[];
  resultCount: number;
  nearbyAvailable: boolean;
}) {
  const [open, setOpen] = useState(false);
  const activeCount =
    (filters.prices.length ? 1 : 0) + (filters.minRating ? 1 : 0) + (filters.openNow ? 1 : 0) + (filters.cuisine ? 1 : 0);

  const togglePrice = (p: number) =>
    onChange({
      ...filters,
      prices: filters.prices.includes(p) ? filters.prices.filter((x) => x !== p) : [...filters.prices, p],
    });

  return (
    <div className="flex flex-col gap-4">
      {/* Cuisine categories */}
      <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 md:mx-0 md:flex-wrap md:px-0" role="group" aria-label="Cuisine">
        <CuisineChip label="All" active={!filters.cuisine} onClick={() => onChange({ ...filters, cuisine: null })} />
        {cuisines.map((c) => (
          <CuisineChip key={c} label={c} active={filters.cuisine === c} onClick={() => onChange({ ...filters, cuisine: c })} />
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="flex h-10 items-center gap-2 rounded-full border border-ink/15 px-4 text-sm hover:border-ink/40"
          >
            <Icon name="filter" size={16} />
            Filters
            {activeCount > 0 && <span className="rounded-full bg-accent px-2 text-[11px] text-canvas">{activeCount}</span>}
          </button>
          <p className="text-sm text-muted" aria-live="polite">
            {resultCount} {resultCount === 1 ? 'result' : 'results'}
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm text-muted">
          Sort
          <select
            value={filters.sort}
            onChange={(e) => onChange({ ...filters, sort: e.target.value as SortKey })}
            className="h-10 rounded-full border border-ink/15 bg-canvas px-4 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value} disabled={o.needsLocation && !nearbyAvailable}>
                {o.needsLocation && !nearbyAvailable ? `${o.label} (location needed)` : o.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {open && (
        <div className="grid gap-6 rounded-3xl bg-card p-5 md:grid-cols-3 md:p-6">
          <fieldset>
            <legend className="mb-3 text-[11px] uppercase tracking-[0.18em] text-muted">Price</legend>
            <div className="flex gap-2">
              {[1, 2, 3, 4].map((p) => {
                const on = filters.prices.includes(p);
                return (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={on}
                    onClick={() => togglePrice(p)}
                    className={cn('h-10 w-14 rounded-full text-sm transition-colors', on ? 'bg-ink text-canvas' : 'bg-canvas hover:bg-ink/10')}
                  >
                    {priceLabel(p as 1 | 2 | 3 | 4)}
                  </button>
                );
              })}
            </div>
          </fieldset>
          <fieldset>
            <legend className="mb-3 text-[11px] uppercase tracking-[0.18em] text-muted">Minimum rating</legend>
            <div className="flex flex-wrap gap-2">
              {([0, 4, 4.5] as MinRating[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={filters.minRating === r}
                  onClick={() => onChange({ ...filters, minRating: r })}
                  className={cn(
                    'h-10 rounded-full px-4 text-sm transition-colors',
                    filters.minRating === r ? 'bg-ink text-canvas' : 'bg-canvas hover:bg-ink/10',
                  )}
                >
                  {r === 0 ? 'Any' : `${r.toFixed(1)}+`}
                </button>
              ))}
            </div>
          </fieldset>
          <div>
            <p className="mb-3 text-[11px] uppercase tracking-[0.18em] text-muted">Open status</p>
            <div className="flex items-center justify-between rounded-full bg-canvas px-4 py-2">
              <span className="text-sm">Open now</span>
              <Toggle checked={filters.openNow} onChange={(v) => onChange({ ...filters, openNow: v })} label="Show only places open now" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function CuisineChip({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-[13px] transition-colors',
        active ? 'bg-ink text-canvas' : 'bg-card text-ink hover:bg-ink/10',
      )}
    >
      {label}
    </button>
  );
}
