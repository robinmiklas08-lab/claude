'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { ProfileForm, type ProfileAction } from '@/components/profile/ProfileForm';
import { DishCard } from '@/components/dish/DishCard';
import { RestaurantCard } from '@/components/restaurant/RestaurantCard';
import { ReviewCard } from '@/components/reviews/ReviewCard';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Icon } from '@/components/ui/Icon';
import { Photo } from '@/components/ui/Photo';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Toggle } from '@/components/ui/Toggle';
import { cn } from '@/lib/cn';
import { CURRENT_USER_ID } from '@/lib/data/seed';
import { formatCount, timeAgo } from '@/lib/format';
import { useAppStore } from '@/lib/store';
import type { Profile, ProfileState } from '@/lib/profile';
import type { City, Dish, Post, Restaurant, Review, User } from '@/lib/types';

type Tab = 'reviews' | 'photos' | 'following' | 'saved' | 'settings';

/** Sign-in state for the Settings tab. `unavailable`: Auth did not answer, so nobody knows; the visitor is not signed out. */
type Account = ({ status: 'guest' | 'unavailable' } | { status: 'signed-in'; userId: string; email: string; profile: ProfileState }) & {
  signOut: () => Promise<void>;
  createProfile: ProfileAction;
  updateProfile: ProfileAction;
};

export function ProfileClient({
  me,
  seedReviews,
  posts,
  restaurants,
  dishes,
  users,
  cities,
  initialTab,
  account,
}: {
  /** The demo user, or null in Supabase mode. */
  me: User | null;
  seedReviews: Review[];
  posts: Post[];
  restaurants: Restaurant[];
  dishes: Dish[];
  users: User[];
  cities: City[];
  initialTab: Tab;
  /** Null while sign-in is switched off (always so in demo mode). */
  account: Account | null;
}) {
  const { state } = useAppStore();
  const [tab, setTab] = useState<Tab>(initialTab);

  const restaurantsById = useMemo(() => new Map(restaurants.map((r) => [r.id, r])), [restaurants]);
  const dishesById = useMemo(() => new Map(dishes.map((d) => [d.id, d])), [dishes]);
  const usersById = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);

  const myReviews = [...state.userReviews, ...seedReviews];
  const myPosts = posts.filter((p) => p.authorId === CURRENT_USER_ID);
  const photos = [...myPosts.map((p) => p.image), ...seedReviews.flatMap((r) => r.photos)].slice(0, 12);

  const followingCount = state.followingUsers.length + state.followingRestaurants.length;
  const followingUsers = users.filter((u) => state.followingUsers.includes(u.id));
  const followingRestaurants = restaurants.filter((r) => state.followingRestaurants.includes(r.id));
  const savedRestaurants = restaurants.filter((r) => state.savedRestaurants.includes(r.id));
  const savedDishes = dishes.filter((d) => state.savedDishes.includes(d.id));

  const reviewCount = (me?.reviewCount ?? 0) + state.userReviews.length;

  return (
    <div className="flex flex-col gap-10">
      {account?.status === 'signed-in' ? (
        <OwnHeader key={account.userId} account={account} cities={cities} /> // another account starts with nothing of the previous one
      ) : (
        <section className={HEADER}>
          <Avatar name={me?.name ?? 'Guest'} hue={me?.hue ?? 30} size={96} className="shadow-soft" />
          <div className="flex flex-1 flex-col gap-3">
            <div>
              <h1 className="font-serif text-3xl md:text-4xl">{me?.name ?? 'Guest'}</h1>
              {me && <p className="text-sm text-muted">@{me.handle} · {me.city}</p>}
            </div>
            <p className="max-w-lg text-[15px] text-ink/85">{me?.bio ?? 'Your activity is stored in this browser only.'}</p>
          </div>
          <NoEditing>{account ? EDIT_NOTE[account.status] : 'Profile editing isn’t available yet.'}</NoEditing>
        </section>
      )}

      <section className="grid grid-cols-4 divide-x divide-ink/10 rounded-3xl bg-card py-5" aria-label="Profile statistics">
        <Stat label="Reviews" value={reviewCount} />
        <Stat label="Photos" value={me?.photoCount ?? 0} />
        <Stat label="Followers" value={me?.followerCount ?? 0} />
        <Stat label="Following" value={followingCount} />
      </section>

      <SegmentedControl
        label="Profile sections"
        value={tab}
        onChange={setTab}
        wrapBelowMd
        options={[
          { value: 'reviews', label: `Reviews · ${myReviews.length}` },
          { value: 'photos', label: 'Photos' },
          { value: 'following', label: 'Following' },
          { value: 'saved', label: 'Saved' },
          { value: 'settings', label: 'Settings' },
        ]}
      />

      {tab === 'reviews' && (
        <div className="grid gap-4 md:grid-cols-2">
          {myReviews.length === 0 && <EmptyState title="No reviews yet" body="Rate a dish or restaurant to start your food diary." />}
          {myReviews.map((r) => {
            const name = r.target.type === 'restaurant' ? restaurantsById.get(r.target.id)?.name : dishesById.get(r.target.id)?.name;
            return <ReviewCard key={r.id} review={r} author={me ?? undefined} targetName={name} />;
          })}
        </div>
      )}

      {tab === 'photos' && (
        photos.length === 0 ? (
          <EmptyState title="No photos yet" body="Share a dish from your visit to build your photo journal." />
        ) : (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {photos.map((src, i) => (
              <Photo key={i} src={src} alt="Your photo" aspect="aspect-square" className="rounded-2xl" />
            ))}
          </div>
        )
      )}

      {tab === 'following' && (
        <div className="grid gap-10 lg:grid-cols-2">
          <section className="flex flex-col gap-4">
            <h2 className="font-serif text-2xl">Restaurants</h2>
            {followingRestaurants.length === 0 && <p className="text-sm text-muted">You’re not following any restaurants yet.</p>}
            {followingRestaurants.map((r) => (
              <Link key={r.id} href={`/restaurant/${r.slug}`} className="flex items-center gap-4 rounded-2xl bg-card p-3 pr-5 hover:bg-card/70">
                <Photo src={r.cover} alt="" aspect="aspect-square" className="h-14 w-14 rounded-xl" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{r.name}</p>
                  <p className="text-xs text-muted">{r.cuisine} · {formatCount(r.followerCount)} followers</p>
                </div>
                <Icon name="chevron" size={18} className="text-muted" />
              </Link>
            ))}
          </section>
          <section className="flex flex-col gap-4">
            <h2 className="font-serif text-2xl">People</h2>
            {followingUsers.length === 0 && <p className="text-sm text-muted">Find food people in Search.</p>}
            {followingUsers.map((u) => (
              <div key={u.id} className="flex items-center gap-4 rounded-2xl bg-card p-4">
                <Avatar name={u.name} hue={u.hue} size={44} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{u.name}</p>
                  <p className="text-xs text-muted">@{u.handle} · {u.city} · {u.reviewCount} reviews</p>
                </div>
                <FollowUserButton userId={u.id} />
              </div>
            ))}
          </section>
        </div>
      )}

      {tab === 'saved' && (
        <div className="flex flex-col gap-10">
          <section className="flex flex-col gap-4">
            <h2 className="font-serif text-2xl">Saved restaurants</h2>
            {savedRestaurants.length === 0 ? (
              <EmptyState title="Nothing saved" body="Tap the bookmark on any restaurant to keep it here." />
            ) : (
              <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {savedRestaurants.map((r) => (
                  <RestaurantCard key={r.id} restaurant={r} cityName={cities.find((c) => c.slug === r.citySlug)?.name} compact />
                ))}
              </div>
            )}
          </section>
          <section className="flex flex-col gap-4">
            <h2 className="font-serif text-2xl">Saved dishes</h2>
            {savedDishes.length === 0 ? (
              <EmptyState title="No dishes saved" body="Heart a dish to remember what to order next time." />
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {savedDishes.map((d) => (
                  <DishCard key={d.id} dish={d} restaurantName={restaurantsById.get(d.restaurantId)?.name ?? ''} layout="row" />
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'settings' && <SettingsPanel cities={cities} account={account} />}
    </div>
  );
}

const HEADER = 'flex flex-col gap-6 md:flex-row md:items-center md:gap-10';
const EDIT_NOTE = { guest: 'Sign in under Settings to set up a profile.', unavailable: 'Not available right now.' };

function NoEditing({ children }: { children: string }) {
  return (
    <div className="flex flex-col gap-1 self-start md:self-center">
      <Button variant="outline" disabled aria-describedby="edit-profile-note">
        Edit profile
      </Button>
      <p id="edit-profile-note" className="text-xs text-muted">{children}</p>
    </div>
  );
}

/** The header of a signed-in visitor: their profile, the form to set it up or change it, or a note that it cannot be read. */
function OwnHeader({ account, cities }: { account: Extract<Account, { status: 'signed-in' }>; cities: City[] }) {
  const router = useRouter();
  const { toast } = useAppStore();
  const loaded = account.profile;
  // What was just saved counts until the server sends something newer.
  const [saved, setSaved] = useState<{ profile: Profile; before: ProfileState } | null>(null);
  const profile = loaded.status === 'ready' && loaded !== saved?.before ? loaded.profile : saved?.profile ?? null;
  const [editing, setEditing] = useState(false);
  const [wasEditing, setWasEditing] = useState(false);
  // Only a clear "there is none" opens this form. It then stays, with the typed text, if a later answer fails.
  const [setup] = useState(loaded.status === 'none');

  const close = () => {
    setEditing(false);
    setWasEditing(true);
  };
  if (profile ? editing : loaded.status === 'none' || setup) {
    return (
      <ProfileForm
        key={profile ? 'edit' : 'create'}
        profile={profile}
        userId={account.userId}
        cities={cities}
        action={profile ? account.updateProfile : account.createProfile}
        onSaved={(next, existed) => {
          setSaved({ profile: next, before: loaded });
          toast(existed ? 'Your profile was already set up' : 'Profile saved');
          close();
          router.refresh(); // otherwise the Back button would bring back the page from before the save
        }}
        onCancel={profile ? close : undefined}
      />
    );
  }
  return (
    <section className={HEADER}>
      <Avatar name={profile?.name ?? ''} hue={profile?.hue ?? 30} size={96} className="shadow-soft" />
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div>
          <h1 className="break-words font-serif text-3xl md:text-4xl">{profile?.name ?? 'Your profile'}</h1>
          {profile && <p className="break-words text-sm text-muted">@{profile.handle}{profile.city && ` · ${profile.city.name}`}</p>}
        </div>
        {profile ? (
          profile.bio && <p className="max-w-lg whitespace-pre-line break-words text-[15px] text-ink/85">{profile.bio}</p>
        ) : (
          <p role="status" className="max-w-lg text-[15px] text-ink/85">We can’t load your profile right now. Nothing is lost: reload the page in a moment.</p>
        )}
      </div>
      {profile ? (
        <Button variant="outline" autoFocus={wasEditing} className="self-start md:self-center" onClick={() => setEditing(true)}>Edit profile</Button>
      ) : (
        <NoEditing>{EDIT_NOTE.unavailable}</NoEditing>
      )}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex flex-col items-center gap-1 text-center">
      <span className="font-serif text-2xl">{formatCount(value)}</span>
      <span className="text-[11px] uppercase tracking-[0.16em] text-muted">{label}</span>
    </div>
  );
}

function FollowUserButton({ userId }: { userId: string }) {
  const { state, toggleFollowUser, toast } = useAppStore();
  const following = state.followingUsers.includes(userId);
  return (
    <Button
      size="sm"
      variant={following ? 'soft' : 'primary'}
      aria-pressed={following}
      onClick={() => {
        toggleFollowUser(userId);
        toast(following ? 'Unfollowed' : 'Following');
      }}
    >
      {following ? 'Following' : 'Follow'}
    </Button>
  );
}

const ACCOUNT_TEXT: Record<Account['status'], string> = {
  guest: 'Your activity is stored in this browser only. You can sign in, but cloud sync isn’t available yet.',
  'signed-in': 'Your activity is still stored in this browser only, and it stays here when you sign out.',
  unavailable: 'We can’t check your sign-in right now. You haven’t been signed out: reload the page in a moment.',
};

function SettingsPanel({ cities, account }: { cities: City[]; account: Account | null }) {
  const { state, setCity, setSetting, toast, storageKey, dataSource } = useAppStore();
  const isDemo = dataSource === 'demo';
  const rows: { key: 'notifications' | 'locationSharing' | 'compactCards'; label: string; hint: string; unavailable?: string }[] = [
    {
      key: 'notifications',
      label: 'Notifications',
      hint: 'New posts from places you follow, reward updates.',
      unavailable: 'Not available yet · needs a notification service.',
    },
    {
      key: 'locationSharing',
      label: 'Location sharing',
      hint: 'Lets RESTO use your device location for “Nearest to me”. Turning it off clears your location from this session. Your browser’s permission still applies.',
    },
    { key: 'compactCards', label: 'Compact cards', hint: 'Show more restaurants per screen.' },
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="flex flex-col gap-1 rounded-3xl bg-card p-5 md:p-6">
        <h2 className="mb-3 font-serif text-xl">Preferences</h2>
        {rows.map((row) => (
          <div key={row.key} className="flex items-center justify-between gap-6 border-b border-ink/10 py-4 last:border-0">
            <div>
              <p className="text-sm font-medium">{row.label}</p>
              <p className="text-xs text-muted">{row.hint}</p>
              {row.unavailable && <p className="mt-1 text-xs font-medium text-accentText">{row.unavailable}</p>}
            </div>
            <Toggle
              checked={state.settings[row.key]}
              onChange={(v) => setSetting(row.key, v)}
              label={row.label}
              disabled={Boolean(row.unavailable)}
            />
          </div>
        ))}
        <div className="flex items-center justify-between gap-6 border-t border-ink/10 pt-4">
          <div>
            <p className="text-sm font-medium">Default city</p>
            <p className="text-xs text-muted">Used on Discover and Search.</p>
          </div>
          <select
            aria-label="Default city"
            value={state.citySlug}
            onChange={(e) => {
              setCity(e.target.value);
              toast('City updated');
            }}
            className="h-10 rounded-full border border-ink/15 bg-canvas px-4 text-sm"
          >
            {cities.map((c) => (
              <option key={c.slug} value={c.slug}>{c.name}</option>
            ))}
          </select>
        </div>
      </section>

      <section className="flex flex-col gap-4 rounded-3xl bg-card p-5 md:p-6">
        <h2 className="font-serif text-xl">Account</h2>
        {account?.status === 'signed-in' && (
          <p className="text-sm">Signed in as <span className="break-all font-medium">{account.email || 'your account'}</span></p>
        )}
        <p className="text-sm text-muted">
          {account
            ? ACCOUNT_TEXT[account.status]
            : isDemo
            ? 'Demo mode. Your activity is stored in this browser only. Sign-in and cloud sync arrive with Supabase Auth.'
            : 'Your activity is stored in this browser only. Sign-in and cloud sync aren’t available yet.'}
        </p>
        <div className="mt-auto flex flex-wrap gap-2 pt-4">
          <Button
            variant="outline"
            onClick={() => {
              window.localStorage.removeItem(storageKey);
              window.location.reload();
            }}
          >
            {isDemo ? 'Reset demo data' : 'Reset local data'}
          </Button>
          {account?.status === 'guest' ? (
            <Link href="/sign-in" className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-ink px-5 text-sm font-medium text-canvas transition-colors hover:bg-ink/85">
              Sign in
            </Link>
          ) : account ? (
            <form action={account.signOut}>
              <Button type="submit" variant="ghost">
                <Icon name="lock" size={16} /> Sign out
              </Button>
            </form>
          ) : (
            <Button variant="ghost" disabled>
              <Icon name="lock" size={16} /> Sign out
            </Button>
          )}
        </div>
      </section>
    </div>
  );
}

