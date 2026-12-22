import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { connection } from 'next/server';
import { AppShell } from '@/components/layout/AppShell';
import { EmptyState } from '@/components/ui/EmptyState';
import { Toast } from '@/components/ui/Toast';
import { AppStoreProvider } from '@/lib/store';
import { getDataSource } from '@/lib/config';
import { repo } from '@/lib/repository';
import './globals.css';

export const metadata: Metadata = {
  title: 'RESTO — Discover. Taste. Reward.',
  description: 'Find the best restaurants, compare ratings, explore menus and discover the dishes worth ordering.',
  applicationName: 'RESTO',
};

export const viewport: Viewport = {
  themeColor: '#F5F1E9',
  width: 'device-width',
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const dataSource = getDataSource();
  // Supabase mode renders per request (the 60 s data cache keeps it cheap) so `next build` never needs a database.
  // Demo mode skips this and stays static.
  if (dataSource === 'supabase') await connection();
  // A failure here throws and is shown by app/global-error.tsx. There is no demo fallback.
  const cities = await repo.listCities();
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
        <AppStoreProvider cities={cities} dataSource={dataSource}>
          <AppShell>
            {cities.length === 0 ? (
              <EmptyState title="No cities yet" body="No city has been published yet. Please check back soon." />
            ) : (
              children
            )}
          </AppShell>
          <Toast />
        </AppStoreProvider>
      </body>
    </html>
  );
}
