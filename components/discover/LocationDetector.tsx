'use client';

import { useEffect } from 'react';
import { useAppStore } from '@/lib/store';

/**
 * Location entry point for a page. Renders nothing.
 * - mode "discover" (default): may request location, at most once per page load.
 * - mode "silent": reads location only if the browser already grants it. Never prompts.
 */
export function LocationDetector({ mode = 'discover' }: { mode?: 'discover' | 'silent' }) {
  const { state, ensureLocation } = useAppStore();
  useEffect(() => {
    if (state.hydrated) ensureLocation(mode);
  }, [state.hydrated, ensureLocation, mode]);
  return null;
}
