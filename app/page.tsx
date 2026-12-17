import { DiscoveryBrowser } from '@/components/discover/DiscoveryBrowser';
import { LocationBar } from '@/components/discover/LocationBar';
import { LocationDetector } from '@/components/discover/LocationDetector';
import { loadBrowserData } from '@/lib/browser-data';
import { repo } from '@/lib/repository';

export default async function DiscoverPage() {
  const [data, cities] = await Promise.all([loadBrowserData(), repo.listCities()]);

  return (
    <div className="flex flex-col gap-6 md:gap-8">
      <LocationDetector mode="discover" />
      <header className="hidden md:block">
        <p className="text-[11px] uppercase tracking-[0.24em] text-accentText">Discover</p>
        <h1 className="mt-2 font-serif text-3xl leading-[1.08] md:text-5xl">
          Find the table <em className="text-accentText">worth</em> the trip.
        </h1>
        <p className="mt-3 hidden max-w-lg text-muted md:block md:text-lg">
          Ratings you can trust, menus you can read before you go, and the single dish every place is known for.
        </p>
      </header>

      <DiscoveryBrowser data={data} variant="discover" locationSlot={<LocationBar cities={cities} />} />
    </div>
  );
}
