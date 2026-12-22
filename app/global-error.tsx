'use client';

import { useEffect } from 'react';
import { ErrorPanel } from '@/components/ui/ErrorPanel';
import './globals.css';

/**
 * Last-resort error page. It replaces the root layout, which is why it renders its own <html> and <body>
 * and imports the global styles itself. It is what visitors see when the root layout cannot load its data
 * (for example the city list in Supabase mode). The response keeps its 500 status, and no demo data is shown.
 */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    console.error('[resto] root error', error.digest ?? '');
  }, [error]);
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600&family=Playfair+Display:wght@500;600;700&display=swap"
        />
      </head>
      <body className="font-sans antialiased">
        <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-8 bg-canvas px-6 text-ink">
          <p className="text-center font-serif text-2xl tracking-[0.18em]">RESTO</p>
          <ErrorPanel
            title="RESTO is unavailable right now"
            body="We couldn’t load the restaurant data. Please try again in a moment."
            actionLabel="Reload"
            onRetry={() => window.location.reload()}
          />
        </main>
      </body>
    </html>
  );
}
