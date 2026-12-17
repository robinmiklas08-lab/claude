'use client';

import { cn } from '@/lib/cn';

/**
 * Segmented tabs. Labels never wrap. With `scroll`, the row scrolls
 * horizontally on narrow screens instead of squeezing or clipping items.
 */
export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  label,
  className,
  scroll = false,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  label: string;
  className?: string;
  /** Scroll horizontally below md, for tab sets that may not fit a phone width. */
  scroll?: boolean;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn(
        'rounded-full bg-card p-1',
        scroll ? 'flex max-w-full overflow-x-auto scrollbar-none md:inline-flex md:overflow-visible' : 'inline-flex',
        className,
      )}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            role="tab"
            aria-selected={active}
            type="button"
            onClick={() => onChange(opt.value)}
            className={cn(
              'h-9 shrink-0 whitespace-nowrap rounded-full px-4 text-[13px] font-medium transition-all',
              active ? 'bg-ink text-canvas shadow-soft' : 'text-muted hover:text-ink',
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
