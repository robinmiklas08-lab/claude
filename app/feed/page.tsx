import { FeedClient } from '@/components/feed/FeedClient';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { wallClock } from '@/lib/feed';
import { repo } from '@/lib/repository';

export const metadata = { title: 'Feed — RESTO' };

export default async function FeedPage() {
  const [posts, restaurants, users, dishes] = await Promise.all([
    repo.listPosts(),
    repo.listRestaurants(),
    repo.listUsers(),
    repo.listDishes(),
  ]);

  return (
    <div className="flex flex-col gap-8">
      <div className="mx-auto w-full max-w-xl">
        <SectionHeader eyebrow="Community" level="h1" title="The table, live" description="Venue updates and guest photos in one place. Tap a dish to see it in detail." />
      </div>
      <FeedClient posts={posts} restaurants={restaurants} users={users} dishes={dishes} renderedAt={wallClock()} />
    </div>
  );
}
