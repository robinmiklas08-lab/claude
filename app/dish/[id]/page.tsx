import Link from 'next/link';
import { notFound } from 'next/navigation';
import { DishCard } from '@/components/dish/DishCard';
import { ReviewForm } from '@/components/dish/DishReviewForm';
import { ReviewCard } from '@/components/reviews/ReviewCard';
import { Icon } from '@/components/ui/Icon';
import { Photo } from '@/components/ui/Photo';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { Stars } from '@/components/ui/Stars';
import { formatCount, formatPrice } from '@/lib/format';
import { repo } from '@/lib/repository';
import { DishSaveButton } from '@/components/dish/DishSaveButton';

export default async function DishPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const dish = await repo.getDish(id);
  if (!dish) notFound();

  const [restaurant, reviews, users, sameMenu] = await Promise.all([
    repo.getRestaurantById(dish.restaurantId),
    repo.listReviewsFor('dish', dish.id),
    repo.listUsers(),
    repo.listDishesForRestaurant(dish.restaurantId),
  ]);
  if (!restaurant) notFound();
  const usersById = Object.fromEntries(users.map((u) => [u.id, u]));
  const more = sameMenu.filter((d) => d.id !== dish.id).slice(0, 3);

  return (
    <div className="flex flex-col gap-12">
      <nav aria-label="Breadcrumb" className="text-xs text-muted">
        <Link href="/search?type=dishes" className="hover:text-ink">Dishes</Link>
        <span className="mx-2">/</span>
        <Link href={`/restaurant/${restaurant.slug}`} className="hover:text-ink">{restaurant.name}</Link>
        <span className="mx-2">/</span>
        <span className="text-ink">{dish.name}</span>
      </nav>

      <section className="grid gap-8 lg:grid-cols-[1.1fr_1fr] lg:gap-14">
        <Photo src={dish.image} alt={dish.name} aspect="aspect-[4/5] lg:aspect-[5/6]" className="rounded-[28px]" priority />
        <div className="flex flex-col gap-6 lg:py-4">
          <div>
            <Link href={`/restaurant/${restaurant.slug}`} className="text-[11px] uppercase tracking-[0.22em] text-accent hover:text-ink">
              {restaurant.name} · {dish.category}
            </Link>
            <h1 className="mt-3 font-serif text-4xl leading-[1.05] md:text-5xl">{dish.name}</h1>
            <p className="mt-4 text-[17px] leading-relaxed text-ink/85">{dish.description}</p>
          </div>

          <div className="flex flex-wrap items-center gap-6 rounded-3xl bg-card p-5">
            <div>
              <p className="text-[11px] uppercase tracking-[0.18em] text-muted">Price</p>
              <p className="font-serif text-2xl">{formatPrice(dish.price)}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-[0.18em] text-muted">Rating</p>
              <Stars value={dish.rating} />
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-[0.18em] text-muted">Reviews</p>
              <p className="font-serif text-2xl">{formatCount(dish.reviewCount)}</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {dish.tags.map((t) => (
              <span key={t} className="rounded-full border border-ink/15 px-3 py-1 text-xs text-muted">{t}</span>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <DishSaveButton dishId={dish.id} />
            <Link href={`/restaurant/${restaurant.slug}`} className="inline-flex h-11 items-center gap-2 rounded-full border border-ink/15 px-5 text-sm hover:border-ink/40">
              View restaurant <Icon name="arrow" size={15} />
            </Link>
          </div>
        </div>
      </section>

      {dish.customerPhotos.length > 0 && (
        <section className="flex flex-col gap-6">
          <SectionHeader eyebrow="Guests" title="Customer photos" />
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {dish.customerPhotos.map((src, i) => (
              <Photo key={i} src={src} alt={`${dish.name} shared by a guest`} aspect="aspect-square" className="rounded-2xl" />
            ))}
          </div>
        </section>
      )}

      <section className="grid gap-10 lg:grid-cols-[1.2fr_1fr]">
        <div className="flex flex-col gap-6">
          <SectionHeader eyebrow="Reviews" title="What guests say" />
          {reviews.length === 0 && <p className="text-sm text-muted">No reviews yet.</p>}
          {reviews.map((r) => (
            <ReviewCard key={r.id} review={r} author={usersById[r.authorId]} targetName={dish.name} />
          ))}
        </div>
        <ReviewForm target={{ type: 'dish', id: dish.id }} label={dish.name} />
      </section>

      {more.length > 0 && (
        <section className="flex flex-col gap-6">
          <SectionHeader eyebrow="More from the menu" title={`More at ${restaurant.name}`} />
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
            {more.map((d) => (
              <DishCard key={d.id} dish={d} restaurantName={restaurant.name} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
