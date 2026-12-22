import { ProfileClient } from '@/components/profile/ProfileClient';
import { CURRENT_USER_ID } from '@/lib/data/seed';
import { repo } from '@/lib/repository';

export const metadata = { title: 'Profile — RESTO' };

const TABS = ['reviews', 'photos', 'following', 'saved', 'settings'] as const;

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const initialTab = (TABS as readonly string[]).includes(tab ?? '') ? (tab as (typeof TABS)[number]) : 'reviews';
  const [users, reviews, posts, restaurants, dishes, cities] = await Promise.all([
    repo.listUsers(),
    repo.listReviewsByAuthor(CURRENT_USER_ID),
    repo.listPosts(),
    repo.listRestaurants(),
    repo.listDishes(),
    repo.listCities(),
  ]);
  // No accounts exist in Supabase mode yet: the visitor sees a guest profile.
  const me = users.find((u) => u.id === CURRENT_USER_ID) ?? null;

  return (
    <ProfileClient
      me={me}
      seedReviews={reviews}
      posts={posts}
      restaurants={restaurants}
      dishes={dishes}
      users={users}
      cities={cities}
      initialTab={initialTab}
    />
  );
}
