'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { cityLine } from '@/lib/format';
import { useAppStore } from '@/lib/store';
import { Icon, type IconName } from '@/components/ui/Icon';

export const NAV_ITEMS: { href: string; label: string; icon: IconName }[] = [
  { href: '/', label: 'Discover', icon: 'discover' },
  { href: '/search', label: 'Search', icon: 'search' },
  { href: '/feed', label: 'Feed', icon: 'feed' },
  { href: '/rewards', label: 'Rewards', icon: 'rewards' },
  { href: '/profile', label: 'Profile', icon: 'profile' },
];

function isActive(pathname: string, href: string) {
  if (href === '/') return pathname === '/' || pathname.startsWith('/restaurant') || pathname.startsWith('/dish');
  return pathname.startsWith(href);
}

export function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="group flex items-baseline gap-3">
      <span className="font-serif text-2xl tracking-[0.18em] text-ink">RESTO</span>
      {!compact && (
        <span className="hidden text-[11px] uppercase tracking-[0.22em] text-muted lg:inline">Discover. Taste. Reward.</span>
      )}
    </Link>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { cities } = useAppStore();

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {/* Desktop header */}
      <header className="sticky top-0 z-30 hidden border-b border-ink/5 bg-canvas/85 backdrop-blur md:block">
        <div className="mx-auto flex h-20 max-w-7xl items-center justify-between px-8">
          <Wordmark />
          <nav aria-label="Main" className="flex items-center gap-1">
            {NAV_ITEMS.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex items-center gap-2 rounded-full px-4 py-2 text-sm transition-colors',
                    active ? 'bg-ink text-canvas' : 'text-muted hover:bg-card hover:text-ink',
                  )}
                >
                  <Icon name={item.icon} size={17} />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 border-b border-ink/5 bg-canvas/90 backdrop-blur md:hidden">
        <div className="flex h-14 items-center justify-between px-5">
          <Wordmark compact />
          <span className="text-[10px] uppercase tracking-[0.2em] text-muted">{cityLine(cities.map((c) => c.name))}</span>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-5 pb-32 pt-6 md:px-8 md:pb-16 md:pt-10">{children}</main>

      {/* Mobile bottom navigation */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-ink/5 bg-canvas/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <ul className="grid grid-cols-5">
          {NAV_ITEMS.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex flex-col items-center gap-1 py-3 text-[11px] font-medium transition-colors',
                    active ? 'text-ink' : 'text-muted',
                  )}
                >
                  <span className={cn('rounded-full px-4 py-1 transition-colors', active && 'bg-card')}>
                    <Icon name={item.icon} size={20} />
                  </span>
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
