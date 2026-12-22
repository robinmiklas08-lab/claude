'use client';

import { useRouter } from 'next/navigation';
import { startTransition, useEffect } from 'react';
import { ErrorPanel } from '@/components/ui/ErrorPanel';

/**
 * Catches errors in any page below the root layout (a failed data load, for example).
 * Errors in the root layout itself are handled by app/global-error.tsx.
 */
export default function RouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const router = useRouter();
  useEffect(() => {
    // Log the digest only: server error messages are not shown to visitors.
    console.error('[resto] page error', error.digest ?? '');
  }, [error]);
  return (
    <ErrorPanel
      title="We couldn’t load this page"
      body="Something went wrong while loading the data. Check your connection and try again."
      onRetry={() => startTransition(() => { router.refresh(); reset(); })}
    />
  );
}
