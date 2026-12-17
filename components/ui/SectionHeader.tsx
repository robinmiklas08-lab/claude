import type { ReactNode } from 'react';

export function SectionHeader({
  eyebrow,
  title,
  action,
  description,
  level = 'h2',
}: {
  eyebrow?: string;
  title: string;
  action?: ReactNode;
  description?: string;
  level?: 'h1' | 'h2';
}) {
  const Heading = level;
  return (
    <div className="flex items-end justify-between gap-4">
      <div>
        {eyebrow && <p className="text-[11px] font-medium uppercase tracking-[0.22em] text-accentText">{eyebrow}</p>}
        <Heading className="mt-1 font-serif text-2xl leading-tight text-ink md:text-3xl">{title}</Heading>
        {description && <p className="mt-1.5 max-w-xl text-sm text-muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}
