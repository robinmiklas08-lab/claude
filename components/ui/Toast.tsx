'use client';

import { useAppStore } from '@/lib/store';

export function Toast() {
  const { toastMessage } = useAppStore();
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-4 md:bottom-8"
    >
      <div
        className={
          'rounded-full bg-ink px-5 py-3 text-sm text-canvas shadow-soft transition-all duration-300 ' +
          (toastMessage ? 'translate-y-0 opacity-100' : 'translate-y-3 opacity-0')
        }
      >
        {toastMessage ?? ''}
      </div>
    </div>
  );
}
