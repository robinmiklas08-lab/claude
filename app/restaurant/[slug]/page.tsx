import Link from 'next/link';
import { notFound } from 'next/navigation';
import { RestaurantActions } from '@/components/restaurant/RestaurantActions';
import { RestaurantHours } from '@/components/restaurant/RestaurantHours';
import { RestaurantTabs } from '@/components/restaurant/RestaurantTabs';
import { Icon } from '@/components/ui/Icon';
import { Photo } from '@/components/ui/Photo';
import { Stars } from '@/components/ui/Stars';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { formatCount, priceLabel } from '@/lib/format';
import { repo } from '@/lib/repository';

export default async function RestaurantPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const restaurant = await repo.getRestaurantBySlug(slug);
  if (!restaurant) notFound();

  const [city, dishes, posts, reviews, users] = await Promise.all([
    repo.getCity(restaurant.citySlug),
    repo.listDishesForRestaurant(restaurant.id),
    repo.listPostsForRestaurant(restaurant.id),
    repo.listReviewsFor('restaurant', restaurant.id),
    repo.listUsers(),
  ]);
  const usersById = Object.fromEntries(users.map((u) => [u.id, u]));

  return (
    <div className="flex flex-col gap-10">
      <nav aria-label="Breadcrumb" className="text-xs text-muted">
        <Link href="/" className="hover:text-ink">Discover</Link>
        <span className="mx-2">/</span>
        <span>{city?.name}</span>
        <span className="mx-2">/</span>
        <span className="text-ink">{restaurant.name}</span>
      </nav>

      {/* Hero */}
      <section className="grid gap-6 lg:grid-cols-[1.4fr_1fr] lg:gap-10">
        <Photo src={restaurant.cover} alt={`${restaurant.name} dining room`} aspect="aspect-[4/3] lg:aspect-[16/11]" className="rounded-[28px]" priority />
        <div className="flex flex-col gap-6">
          <div>
            <p className="text-[11px] uppercase tracking-[0.22em] text-accent">
              {restaurant.cuisine} · {city?.name}
            </p>
            <h1 className="mt-3 font-serif text-4xl leading-[1.05] md:text-5xl">{restaurant.name}</h1>
            <p className="mt-3 font-serif text-lg italic text-muted">{restaurant.tagline}</p>
          </div>

          <div className="grid grid-cols-3 divide-x divide-ink/10 rounded-3xl bg-card py-4">
            <Stat label="Rating"><Stars value={restaurant.rating} size={12} /></Stat>
            <Stat label="Reviews"><span className="font-serif text-xl">{formatCount(restaurant.reviewCount)}</span></Stat>
            <Stat label="Price"><span className="font-serif text-xl">{priceLabel(restaurant.priceLevel)}</span></Stat>
          </div>

          <RestaurantActions restaurantId={restaurant.id} name={restaurant.name} />

          <p className="flex items-center gap-2 text-sm text-muted">
            <Icon name="user" size={15} /> {formatCount(restaurant.followerCount)} followers
          </p>
        </div>
      </section>

      {/* Details */}
      <section className="grid gap-10 md:grid-cols-[1.3fr_1fr]">
        <div className="flex flex-col gap-6">
          <SectionHeader eyebrow="About" title="The story" />
          <p className="max-w-2xl text-[17px] leading-relaxed text-ink/85">{restaurant.description}</p>
          <div className="flex flex-wrap gap-2">
            {restaurant.tags.map((t) => (
              <span key={t} className="rounded-full border border-ink/15 px-3 py-1 text-xs text-muted">{t}</span>
            ))}
          </div>
          <div className="rounded-3xl bg-card p-5">
            <p className="text-[11px] uppercase tracking-[0.18em] text-muted">Loyalty</p>
            <p className="mt-2 font-serif text-lg">
              Collect {restaurant.loyalty.stampsForReward} stamps for {restaurant.loyalty.rewardLabel.toLowerCase()}.
            </p>
            <Link href="/rewards" className="mt-3 inline-flex items-center gap-2 text-sm text-accent hover:text-ink">
              See your card <Icon name="arrow" size={15} />
            </Link>
          </div>
        </div>
        <aside className="flex flex-col gap-6 rounded-3xl border border-ink/10 p-6">
          <div>
            <p className="text-[11px] uppercase tracking-[0.18em] text-muted">Address</p>
            <p className="mt-2 flex items-start gap-2 text-sm">
              <Icon name="pin" size={16} className="mt-0.5 shrink-0 text-accent" />
              {restaurant.address}
            </p>
          </div>
          <div>
            <p className="mb-3 text-[11px] uppercase tracking-[0.18em] text-muted">Opening hours</p>
            <RestaurantHours restaurant={restaurant} />
          </div>
        </aside>
      </section>

      <section className="flex flex-col gap-6">
        <SectionHeader eyebrow="Explore" title="Menu, posts & reviews" description="Tap any dish for its full story, customer photos and reviews." />
        <RestaurantTabs restaurant={restaurant} dishes={dishes} posts={posts} reviews={reviews} users={usersById} />
      </section>
    </div>
  );
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-1.5 px-2 text-center">
      <span className="text-[10px] uppercase tracking-[0.18em] text-muted">{label}</span>
      {children}
    </div>
  );
}
