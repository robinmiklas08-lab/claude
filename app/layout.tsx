import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { Toast } from '@/components/ui/Toast';
import { AppStoreProvider } from '@/lib/store';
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
        <AppStoreProvider cities={cities}>
          <AppShell>{children}</AppShell>
          <Toast />
        </AppStoreProvider>
      </body>
    </html>
  );
}
