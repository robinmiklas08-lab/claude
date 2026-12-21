'use client';

import { cn } from '@/lib/cn';

/**
 * Segmented tabs. Labels never wrap inside a tab. With `wrapBelowMd`, tabs
 * flow onto more than one row on narrow screens, so none are hidden off-edge.
 */
export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
  label,
  className,
  wrapBelowMd = false,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  label: string;
  className?: string;
  /** Below md, tabs wrap onto extra rows instead of overflowing the screen edge. */
  wrapBelowMd?: boolean;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn(
        'bg-card p-1',
        wrapBelowMd ? 'flex flex-wrap rounded-3xl md:inline-flex md:rounded-full' : 'inline-flex rounded-full',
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
              'h-9 whitespace-nowrap rounded-full text-[13px] font-medium transition-all',
              wrapBelowMd ? 'flex-1 px-2 text-[12px] md:flex-none md:px-4 md:text-[13px]' : 'shrink-0 px-4',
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
