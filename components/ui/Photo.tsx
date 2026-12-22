import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface PhotoProps {
  /** Photo URL. When missing, a neutral placeholder of the same size is shown (no image is invented). */
  src?: string | null;
  alt: string;
  className?: string;
  /** Tailwind aspect class, e.g. "aspect-[4/5]". */
  aspect?: string;
  priority?: boolean;
  /** Overlays (badges, labels) positioned inside the photo. */
  children?: ReactNode;
}

/** Editorial photo with a warm placeholder while loading. */
export function Photo({ src, alt, className, aspect = 'aspect-[4/3]', priority = false, children }: PhotoProps) {
  return (
    <div className={cn('relative overflow-hidden bg-card', aspect, className)}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={alt}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
        />
      ) : null}
      {children}
    </div>
  );
}
