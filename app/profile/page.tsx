import { ProfileClient } from '@/components/profile/ProfileClient';
import { createProfile, signOut, updateProfile } from '@/lib/auth/actions';
import { loadProfile } from '@/lib/auth/profile';
import { CURRENT_USER_ID } from '@/lib/data/seed';
import { repo } from '@/lib/repository';
import { getAuthState, requestCookieJar } from '@/lib/supabase/server';

export const metadata = { title: 'Profile — RESTO' };

const TABS = ['reviews', 'photos', 'following', 'saved', 'settings'] as const;

/** The sign-in state and, for a signed-in visitor, their own profile. Null while sign-in is switched off. */
async function getAccount() {
  const auth = await getAuthState();
  if (auth?.status !== 'signed-in') return auth && { status: auth.status };
  const profile = await loadProfile(await requestCookieJar());
  return { status: auth.status, userId: auth.user.id, email: auth.user.email, profile };
}

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams;
  const initialTab = (TABS as readonly string[]).includes(tab ?? '') ? (tab as (typeof TABS)[number]) : 'reviews';
  const [users, reviews, posts, restaurants, dishes, cities, account] = await Promise.all([
    repo.listUsers(),
    repo.listReviewsByAuthor(CURRENT_USER_ID),
    repo.listPosts(),
    repo.listRestaurants(),
    repo.listDishes(),
    repo.listCities(),
    getAccount(),
  ]);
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
      account={account && { ...account, signOut, createProfile, updateProfile }}
    />
  );
}
