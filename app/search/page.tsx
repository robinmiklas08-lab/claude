import { DiscoveryBrowser } from '@/components/discover/DiscoveryBrowser';
import { LocationDetector } from '@/components/discover/LocationDetector';
import { loadBrowserData } from '@/lib/browser-data';

export const metadata = { title: 'Search — RESTO' };

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string; type?: string }> }) {
  const params = await searchParams;
  const data = await loadBrowserData();
  const initialMode = params.type === 'dishes' ? 'dishes' : 'restaurants';

  return (
    <div className="flex flex-col gap-8">
      <LocationDetector mode="silent" />
      <header>
        <p className="text-[11px] uppercase tracking-[0.24em] text-accentText">Search</p>
        <h1 className="mt-3 font-serif text-4xl leading-tight md:text-5xl">What are you craving?</h1>
        <p className="mt-3 max-w-xl text-muted">Search by restaurant, cuisine or the single dish you already have in mind.</p>
      </header>
      <DiscoveryBrowser key={`${initialMode}-${params.q ?? ''}`} data={data} variant="search" initialQuery={params.q ?? ''} initialMode={initialMode} />
    </div>
  );
}
