import { ProfileClient } from '@/components/profile/ProfileClient';
import { signOut } from '@/lib/auth/actions';
import { CURRENT_USER_ID } from '@/lib/data/seed';
import { repo } from '@/lib/repository';
import { getAuthState } from '@/lib/supabase/server';

export const metadata = { title: 'Profile — RESTO' };

const TABS = ['reviews', 'photos', 'following', 'saved', 'settings'] as const;

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const initialTab = (TABS as readonly string[]).includes(tab ?? '') ? (tab as (typeof TABS)[number]) : 'reviews';
  const [users, reviews, posts, restaurants, dishes, cities, auth] = await Promise.all([
    repo.listUsers(),
    repo.listReviewsByAuthor(CURRENT_USER_ID),
    repo.listPosts(),
    repo.listRestaurants(),
    repo.listDishes(),
    repo.listCities(),
    getAuthState(),
  ]);
  // Profiles are not connected yet (Step 5B-2D): in Supabase mode everyone sees a guest profile, signed in or not.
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
      account={auth && { status: auth.status, email: auth.status === 'signed-in' ? auth.user.email : null, signOut }}
    />
  );
}
