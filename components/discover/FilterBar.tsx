'use client';

import { useState } from 'react';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';
import { Toggle } from '@/components/ui/Toggle';
import { priceLabel } from '@/lib/format';
import {
  DISH_PRICE_BANDS,
  DISTANCE_OPTIONS_KM,
  SORT_OPTIONS,
  activeFilterCount,
  type DiscoveryFilters,
  type MinRating,
  type SortKey,
} from '@/lib/discovery';

type Mode = 'restaurants' | 'dishes';

interface Chip {
  key: string;
  label: string;
  onRemove: () => void;
}

/** Clears every filter group. Keeps the search text and the chosen sort. */
export function clearFilterGroups(f: DiscoveryFilters): DiscoveryFilters {
  return { ...f, cuisines: [], prices: [], dishPriceBands: [], minRating: 0, openNow: false, maxKm: null, area: null };
}

export function FilterBar({
  filters,
  onChange,
  mode,
  cuisines,
  resultCount,
  locationKnown,
  sharingOn,
  ratingsAvailable,
}: {
  filters: DiscoveryFilters;
  onChange: (next: DiscoveryFilters) => void;
  mode: Mode;
  cuisines: string[];
  resultCount: number;
  /** True only when the user's real location is known. Gates Nearest and distance filters. */
  locationKnown: boolean;
  sharingOn: boolean;
  /** False while nothing in this mode has a real rating: rating filters and rating sorts are disabled. */
  ratingsAvailable: boolean;
}) {
  const [open, setOpen] = useState(false);
  const activeCount = activeFilterCount(filters, mode);

  const toggleIn = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);

  const toggleCuisine = (c: string) => onChange({ ...filters, cuisines: toggleIn(filters.cuisines, c) });
  const togglePrice = (p: number) => onChange({ ...filters, prices: toggleIn(filters.prices, p) });
  const toggleBand = (i: number) => onChange({ ...filters, dishPriceBands: toggleIn(filters.dishPriceBands, i) });

  // Active filter chips, one per selected value, so the user can see and remove each one.
  const chips: Chip[] = [
    ...filters.cuisines.map((c) => ({ key: `c-${c}`, label: c, onRemove: () => toggleCuisine(c) })),
    ...(mode === 'restaurants'
      ? filters.prices.map((p) => ({ key: `p-${p}`, label: priceLabel(p as 1 | 2 | 3 | 4), onRemove: () => togglePrice(p) }))
      : filters.dishPriceBands.map((i) => ({ key: `b-${i}`, label: DISH_PRICE_BANDS[i].label, onRemove: () => toggleBand(i) }))),
    ...(filters.minRating
      ? [{ key: 'rating', label: `${filters.minRating.toFixed(1)}+ rating`, onRemove: () => onChange({ ...filters, minRating: 0 }) }]
      : []),
    ...(filters.openNow
      ? [{ key: 'open', label: mode === 'dishes' ? 'Restaurant open now' : 'Open now', onRemove: () => onChange({ ...filters, openNow: false }) }]
      : []),
    ...(filters.maxKm != null && locationKnown
      ? [{ key: 'km', label: `Within ${filters.maxKm} km`, onRemove: () => onChange({ ...filters, maxKm: null }) }]
      : []),
    ...(filters.area
      ? [{ key: 'area', label: 'Map area', onRemove: () => onChange({ ...filters, area: null }) }]
      : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      {/* Cuisine shortcuts: multi-select. "All" clears the selection. */}
      <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 md:mx-0 md:flex-wrap md:px-0" role="group" aria-label="Cuisine">
        <Chip1 label="All" active={filters.cuisines.length === 0} onClick={() => onChange({ ...filters, cuisines: [] })} />
        {cuisines.map((c) => (
          <Chip1 key={c} label={c} active={filters.cuisines.includes(c)} onClick={() => toggleCuisine(c)} />
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className={cn(
              'flex h-10 shrink-0 items-center gap-2 rounded-full border px-4 text-sm transition-colors',
              activeCount > 0 ? 'border-ink bg-ink text-canvas' : 'border-ink/15 hover:border-ink/40',
            )}
          >
            <Icon name="filter" size={16} />
            Filters
            {activeCount > 0 && (
              <span className="rounded-full bg-canvas px-2 text-[11px] font-medium text-ink" aria-label={`${activeCount} active`}>
                {activeCount}
              </span>
            )}
          </button>
          <p className="whitespace-nowrap text-sm text-muted" aria-live="polite">
            {resultCount} {mode === 'dishes' ? (resultCount === 1 ? 'dish' : 'dishes') : resultCount === 1 ? 'place' : 'places'}
          </p>
        </div>
        <label className="ml-auto flex shrink-0 items-center gap-2 text-sm text-muted">
          <span className="hidden sm:inline">Sort</span>
          <select
            aria-label="Sort by"
            value={filters.sort}
            onChange={(e) => onChange({ ...filters, sort: e.target.value as SortKey })}
            className="h-10 w-auto max-w-[11rem] rounded-full border border-ink/15 bg-canvas px-4 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value} disabled={(o.needsLocation && !locationKnown) || (o.needsRatings && !ratingsAvailable)}>
                {o.needsLocation && !locationKnown ? `${o.label} (location needed)` : o.needsRatings && !ratingsAvailable ? `${o.label} (no ratings yet)` : o.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {open && (
        <div className="grid gap-6 rounded-3xl bg-card p-5 md:grid-cols-2 md:p-6 xl:grid-cols-3">
          {mode === 'restaurants' ? (
            <Group label="Price">
              {[1, 2, 3, 4].map((p) => (
                <Pill key={p} on={filters.prices.includes(p)} onClick={() => togglePrice(p)} label={priceLabel(p as 1 | 2 | 3 | 4)} />
              ))}
            </Group>
          ) : (
            <Group label="Dish price" hint="Uses each dish’s menu price">
              {DISH_PRICE_BANDS.map((b, i) => (
                <Pill key={b.label} on={filters.dishPriceBands.includes(i)} onClick={() => toggleBand(i)} label={b.label} />
              ))}
            </Group>
          )}

          <Group label={mode === 'dishes' ? 'Dish rating' : 'Restaurant rating'} hint={ratingsAvailable ? undefined : 'Available once guests have rated'}>
            {([0, 4, 4.5] as MinRating[]).map((r) => (
              <Pill key={r} on={filters.minRating === r} disabled={r !== 0 && !ratingsAvailable} onClick={() => onChange({ ...filters, minRating: r })} label={r === 0 ? 'Any' : `${r.toFixed(1)}+`} />
            ))}
          </Group>

          <Group label="Distance" hint={locationKnown ? undefined : sharingOn ? 'Needs your location' : 'Turn on location sharing in Settings'}>
            <Pill
              on={filters.maxKm == null}
              onClick={() => onChange({ ...filters, maxKm: null })}
              label="Any"
            />
            {DISTANCE_OPTIONS_KM.map((km) => (
              <Pill
                key={km}
                on={filters.maxKm === km}
                disabled={!locationKnown}
                onClick={() => onChange({ ...filters, maxKm: km })}
                label={`${km} km`}
              />
            ))}
          </Group>

          <div className="md:col-span-2 xl:col-span-1">
            <p className="mb-3 text-[11px] uppercase tracking-[0.18em] text-muted">Availability</p>
            <div className="flex items-center justify-between rounded-full bg-canvas px-4 py-2">
              <span className="text-sm">{mode === 'dishes' ? 'Restaurant open now' : 'Open now'}</span>
              <Toggle checked={filters.openNow} onChange={(v) => onChange({ ...filters, openNow: v })} label="Show only places open now" />
            </div>
          </div>
        </div>
      )}

      {chips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2" aria-label="Active filters">
          {chips.map((c) => (
            <span key={c.key} className="inline-flex items-center gap-1 rounded-full bg-ink/90 py-1 pl-3.5 pr-1.5 text-[13px] text-canvas">
              {c.label}
              <button
                type="button"
                onClick={c.onRemove}
                aria-label={`Remove filter ${c.label}`}
                className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-canvas/15"
              >
                <Icon name="close" size={12} />
              </button>
            </span>
          ))}
          <button
            type="button"
            onClick={() => onChange(clearFilterGroups(filters))}
            className="ml-1 rounded-full px-3 py-1 text-[13px] text-accentText underline-offset-4 hover:underline"
          >
            Clear all
          </button>
        </div>
      )}
    </div>
  );
}

function Group({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-3 text-[11px] uppercase tracking-[0.18em] text-muted">{label}</legend>
      <div className="flex flex-wrap gap-2">{children}</div>
      {hint && <p className="mt-2 text-xs text-muted">{hint}</p>}
    </fieldset>
  );
}

function Pill({ on, onClick, label, disabled = false }: { on: boolean; onClick: () => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'h-10 rounded-full px-4 text-sm transition-colors',
        on ? 'bg-ink text-canvas' : 'bg-canvas hover:bg-ink/10',
        disabled && 'cursor-not-allowed opacity-45 hover:bg-canvas',
      )}
    >
      {label}
    </button>
  );
}

function Chip1({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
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
