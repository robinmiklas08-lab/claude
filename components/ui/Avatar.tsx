import { cn } from '@/lib/cn';

export function Avatar({ name, hue, size = 40, className }: { name: string; hue: number; size?: number; className?: string }) {
  const initials = name
    .split(' ')
    .map((p) => [...p][0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return (
    <span
      aria-hidden="true"
      className={cn('inline-flex shrink-0 items-center justify-center rounded-full font-serif text-canvas', className)}
      style={{
        width: size,
        height: size,
        fontSize: size * 0.38,
        background: `linear-gradient(135deg, hsl(${hue} 28% 48%), hsl(${(hue + 30) % 360} 22% 34%))`,
      }}
    >
      {initials}
    </span>
  );
}
