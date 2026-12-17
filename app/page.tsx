import { DiscoveryBrowser } from '@/components/discover/DiscoveryBrowser';
import { LocationBanner } from '@/components/discover/LocationBanner';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { loadBrowserData } from '@/lib/browser-data';
import { repo } from '@/lib/repository';

export default async function DiscoverPage() {
  const [data, cities] = await Promise.all([loadBrowserData(), repo.listCities()]);

  return (
    <div className="flex flex-col gap-10">
      <section className="grid gap-6 md:grid-cols-[1.2fr_1fr] md:items-end">
        <div>
          <p className="text-[11px] uppercase tracking-[0.24em] text-accent">Discover</p>
          <h1 className="mt-3 font-serif text-4xl leading-[1.05] md:text-6xl">
            Find the table <em className="text-accent">worth</em> the trip.
          </h1>
          <p className="mt-4 max-w-lg text-muted md:text-lg">
            Ratings you can trust, menus you can read before you go, and the single dish every place is known for.
          </p>
        </div>
      </section>

      <LocationBanner cities={cities} />

      <section className="flex flex-col gap-6">
        <SectionHeader eyebrow="Explore" title="Restaurants near you" description="Ranked by rating and review volume. Switch the view to see them on the map." />
        <DiscoveryBrowser data={data} variant="discover" />
      </section>
    </div>
  );
}
