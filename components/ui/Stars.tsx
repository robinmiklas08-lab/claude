import { formatRating } from '@/lib/format';

export function Stars({ value, size = 14 }: { value: number; size?: number }) {
  const full = Math.round(value);
  return (
    <span className="inline-flex items-center gap-1.5" aria-label={`Rated ${formatRating(value)} out of 5`}>
      <span className="inline-flex" aria-hidden="true">
        {Array.from({ length: 5 }, (_, i) => (
          <svg key={i} width={size} height={size} viewBox="0 0 20 20" className={i < full ? 'text-accentText' : 'text-muted/30'}>
            <path
              fill="currentColor"
              d="M10 1.5l2.6 5.6 6.1.7-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6L1.3 7.8l6.1-.7z"
            />
          </svg>
        ))}
      </span>
      <span className="text-sm font-medium text-ink">{formatRating(value)}</span>
    </span>
  );
}
