'use client';

import { EmptyState } from '@/components/ui/EmptyState';

/** Load-failure panel with a retry button. Same look as the other empty states. */
export function ErrorPanel({ title, body, onRetry, actionLabel = 'Try again' }: { title: string; body: string; onRetry: () => void; actionLabel?: string }) {
  return (
    <div role="alert">
      <EmptyState
        title={title}
        body={body}
        action={
          <button type="button" onClick={onRetry} className="rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-canvas">
            {actionLabel}
          </button>
        }
      />
    </div>
  );
}
