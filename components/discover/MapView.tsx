'use client';

import { useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import type { AreaBounds } from '@/lib/discovery';
import type { City, Restaurant } from '@/lib/types';
import { projectRaw, unproject } from '@/lib/geo';
import { formatRating } from '@/lib/format';
import { hasRatings } from '@/lib/ratings';
import { cn } from '@/lib/cn';
import { Icon } from '@/components/ui/Icon';

interface View {
  cx: number; // centre, percentage space
  cy: number;
  scale: number; // 1 = whole city
}
const FULL: View = { cx: 50, cy: 50, scale: 1 };
const MIN_SCALE = 1;
const MAX_SCALE = 4;
/** Overlapping pins are fanned out: horizontal range in map percent, plus px sizes used for the fan. */
const CLUSTER_X = 14;
const MAP_HEIGHT_PX = 360;
const PILL_HEIGHT_PX = 36;
const FAN_STEP_PX = 36;

/**
 * Stylised, dependency-free map. Pins come from real coordinates.
 * Pan by dragging, zoom with the buttons, then "Search this area" to filter results to what is on screen.
 * Swap for Mapbox / Google Maps / Leaflet later by keeping the same props.
 */
export function MapView({
  city,
  restaurants,
  inListIds,
  selectedId,
  onSelect,
  onSearchArea,
}: {
  city: City;
  /** Pins to show. */
  restaurants: Restaurant[];
  /** Subset of pins that match the current list. Other pins are shown muted. */
  inListIds: Set<string>;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onSearchArea: (area: AreaBounds) => void;
}) {
  const [view, setView] = useState<View>(FULL);
  const [moved, setMoved] = useState(false);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  // Set when a pointer gesture ended as a drag, so the click that follows it is ignored.
  const justDragged = useRef(false);
  const surface = useRef<HTMLDivElement>(null);
  const pinRefs = useRef(new Map<string, HTMLButtonElement>());

  const points = useMemo(
    () =>
      restaurants.map((r) => {
        const p = projectRaw(city, r.lat, r.lng);
        return { r, x: (p.x - view.cx) * view.scale + 50, y: (p.y - view.cy) * view.scale + 50 };
      }),
    [city, restaurants, view],
  );

  const visiblePoints = useMemo(
    () => points.filter(({ x, y }) => !(x < -2 || x > 102 || y < -2 || y > 102)),
    [points],
  );

  /**
   * Pins that land on top of each other are fanned out downward (a few px per pin), so every
   * rating stays readable and tappable. Their positions are already labelled approximate.
   */
  const pinLayout = useMemo(() => {
    const placed: (typeof visiblePoints[number] & { rank: number })[] = [];
    for (const p of visiblePoints) {
      // Step down until this pin's pill clears every pill it would overlap (in px, on the mobile map height).
      const clashes = (k: number) =>
        placed.some((q) => {
          if (Math.abs(q.x - p.x) >= CLUSTER_X) return false;
          const dy = (q.y - p.y) * MAP_HEIGHT_PX / 100 + (q.rank - k) * FAN_STEP_PX;
          return Math.abs(dy) < PILL_HEIGHT_PX;
        });
      let rank = 0;
      while (clashes(rank)) rank++;
      placed.push({ ...p, rank });
    }
    return placed;
  }, [visiblePoints]);

  /** Arrow keys move focus to the nearest visible pin in that direction and select it. */
  const onPinKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>, id: string, x: number, y: number) => {
    const dir = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
    if (!dir) return;
    e.preventDefault();
    const [dx, dy] = dir;
    let best: { id: string; score: number } | null = null;
    for (const p of visiblePoints) {
      if (p.r.id === id) continue;
      const vx = p.x - x;
      const vy = p.y - y;
      const along = vx * dx + vy * dy;
      if (along <= 0) continue;
      const across = Math.abs(vx * dy) + Math.abs(vy * dx);
      const score = along + across * 2;
      if (!best || score < best.score) best = { id: p.r.id, score };
    }
    if (best) {
      pinRefs.current.get(best.id)?.focus();
      onSelect(best.id);
    }
  };

  const update = (next: View) => {
    setView(next);
    setMoved(true);
  };

  const zoom = (factor: number) => {
    const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, view.scale * factor));
    update({ ...view, scale, ...(scale === MIN_SCALE ? { cx: 50, cy: 50 } : {}) });
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    // Buttons (pins, zoom, search) handle their own clicks, so they never start a drag.
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
    drag.current = { x: e.clientX, y: e.clientY, moved: false };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || view.scale === MIN_SCALE) return;
    const el = surface.current;
    if (!el) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    if (!d.moved) {
      d.moved = true;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Capture is a nicety; the drag still works without it.
      }
    }
    const rect = el.getBoundingClientRect();
    const cx = view.cx - (dx / rect.width) * (100 / view.scale);
    const cy = view.cy - (dy / rect.height) * (100 / view.scale);
    d.x = e.clientX;
    d.y = e.clientY;
    const half = 50 / view.scale;
    update({ ...view, cx: Math.min(100 - half, Math.max(half, cx)), cy: Math.min(100 - half, Math.max(half, cy)) });
  };

  const endDrag = () => {
    justDragged.current = drag.current?.moved ?? false;
    drag.current = null;
  };

  // The visible box in real coordinates, used by "Search this area".
  const searchArea = (): AreaBounds => {
    const half = 50 / view.scale;
    const nw = unproject(city, view.cx - half, view.cy - half);
    const se = unproject(city, view.cx + half, view.cy + half);
    return { north: nw.lat, west: nw.lng, south: se.lat, east: se.lng };
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-muted">
        <span className="font-medium text-accentText">Prototype map</span> · not geographic, positions are approximate
      </p>
      <div
        ref={surface}
        role="group"
        aria-label="Prototype map · not geographic"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className={cn(
          'relative h-[360px] touch-none select-none overflow-hidden rounded-3xl bg-card shadow-soft md:h-[560px]',
          view.scale > MIN_SCALE ? 'cursor-grab active:cursor-grabbing' : 'cursor-default',
        )}
        onClick={(e) => {
          if (justDragged.current) {
            justDragged.current = false;
            return;
          }
          // Clicking empty map clears the selection.
          if (e.target === e.currentTarget) onSelect(null);
        }}
      >
        <svg className="pointer-events-none absolute inset-0 h-full w-full text-ink/10" preserveAspectRatio="none" viewBox="0 0 100 100" aria-hidden="true">
          <g transform={`translate(50 50) scale(${view.scale}) translate(${-view.cx} ${-view.cy})`}>
            {Array.from({ length: 9 }, (_, i) => (
              <line key={`h${i}`} x1="-100" x2="200" y1={(i + 1) * 10} y2={(i + 1) * 10} stroke="currentColor" strokeWidth={0.15 / view.scale} />
            ))}
            {Array.from({ length: 9 }, (_, i) => (
              <line key={`v${i}`} x1={(i + 1) * 10} x2={(i + 1) * 10} y1="-100" y2="200" stroke="currentColor" strokeWidth={0.15 / view.scale} />
            ))}
            <path d="M-5 70 C 25 60, 40 85, 70 72 S 110 40, 105 20" fill="none" stroke="#A58B68" strokeOpacity="0.35" strokeWidth={1.4 / view.scale} />
            <path d="M20 -5 C 30 30, 15 55, 35 105" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth={1 / view.scale} />
            <path d="M60 -5 C 55 25, 75 60, 66 105" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth={1 / view.scale} />
          </g>
        </svg>

        <span className="pointer-events-none absolute left-4 top-4 rounded-full bg-canvas/90 px-3 py-1 text-[11px] uppercase tracking-[0.18em] text-muted">
          {city.name} · {inListIds.size} in list
        </span>

        {pinLayout.map(({ r, x, y, rank }) => {
          const selected = r.id === selectedId;
          const inList = inListIds.has(r.id);
          return (
            // The button is a 44×44px hit area; the visible pill is its child.
            <button
              key={r.id}
              ref={(el) => {
                if (el) pinRefs.current.set(r.id, el);
                else pinRefs.current.delete(r.id);
              }}
              type="button"
              data-pin={r.id}
              onClick={(e) => {
                if (justDragged.current) {
                  justDragged.current = false;
                  return;
                }
                // Tapping a pin selects it. Tapping empty map clears the selection.
                onSelect(r.id);
              }}
              onKeyDown={(e) => onPinKeyDown(e, r.id, x, y)}
              aria-label={`${r.name}, ${hasRatings(r) ? `rated ${formatRating(r.rating)}` : 'no ratings yet'}${inList ? '' : ', outside the current list'}`}
              aria-pressed={selected}
              style={{ left: `${x}%`, top: `calc(${y}% + ${rank * FAN_STEP_PX}px)` }}
              className={cn(
                'group/pin absolute z-10 flex h-11 min-w-11 -translate-x-1/2 -translate-y-full items-center justify-center rounded-full bg-transparent',
                selected ? 'z-20' : 'hover:z-30 focus-visible:z-30',
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-medium shadow-soft transition-[transform,background-color,opacity] duration-200',
                  selected ? 'scale-110 bg-ink text-canvas' : 'bg-canvas text-ink group-hover/pin:scale-105 group-focus-visible/pin:ring-2 group-focus-visible/pin:ring-accent group-focus-visible/pin:ring-offset-2',
                  !inList && !selected && 'opacity-50',
                )}
              >
                {hasRatings(r) ? formatRating(r.rating) : '–'}
              </span>
            </button>
          );
        })}

        {moved && (
          <button
            type="button"
            onClick={(e) => {
              onSearchArea(searchArea());
              setMoved(false);
            }}
            className="absolute left-1/2 top-4 z-30 -translate-x-1/2 rounded-full bg-ink px-4 py-2 text-xs font-medium text-canvas shadow-soft"
          >
            Search this area
          </button>
        )}

        <div className="absolute bottom-4 right-4 z-30 flex flex-col overflow-hidden rounded-full bg-canvas shadow-soft" role="group" aria-label="Map zoom">
          <button type="button" onClick={(e) => { zoom(1.6); }} aria-label="Zoom in" disabled={view.scale >= MAX_SCALE} className="flex h-10 w-10 items-center justify-center hover:bg-ink/10 disabled:opacity-40">
            <Icon name="plus" size={16} />
          </button>
          <button type="button" onClick={(e) => { zoom(1 / 1.6); }} aria-label="Zoom out" disabled={view.scale <= MIN_SCALE} className="flex h-10 w-10 items-center justify-center border-t border-ink/10 hover:bg-ink/10 disabled:opacity-40">
            <span aria-hidden="true" className="block h-px w-4 bg-ink" />
          </button>
          <button type="button" onClick={(e) => { setView(FULL); setMoved(false); }} aria-label="Reset map view" className="flex h-10 w-10 items-center justify-center border-t border-ink/10 text-[11px] hover:bg-ink/10">
            Fit
          </button>
        </div>
      </div>
    </div>
  );
}
