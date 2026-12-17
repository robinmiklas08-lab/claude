'use client';

import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { useAppStore } from '@/lib/store';

export function RestaurantActions({ restaurantId, name }: { restaurantId: string; name: string }) {
  const { state, toggleFollowRestaurant, toggleSavedRestaurant, toast } = useAppStore();
  const following = state.followingRestaurants.includes(restaurantId);
  const saved = state.savedRestaurants.includes(restaurantId);

  const share = async () => {
    const url = typeof window !== 'undefined' ? window.location.href : '';
    try {
      if (navigator.share) await navigator.share({ title: name, url });
      else await navigator.clipboard.writeText(url);
      toast('Link ready to share');
    } catch {
      toast('Could not share right now');
    }
  };

  return (
    <div className="flex flex-wrap gap-2">
      <Button variant={following ? 'soft' : 'primary'} onClick={() => { toggleFollowRestaurant(restaurantId); toast(following ? `Unfollowed ${name}` : `Following ${name}`); }} aria-pressed={following}>
        {following ? 'Following' : 'Follow'}
      </Button>
      <Button variant="outline" onClick={() => { toggleSavedRestaurant(restaurantId); toast(saved ? 'Removed from saved' : 'Saved to your list'); }} aria-pressed={saved}>
        <Icon name={saved ? 'bookmarkFill' : 'bookmark'} size={16} className={saved ? 'text-accentText' : undefined} />
        {saved ? 'Saved' : 'Save'}
      </Button>
      <Button variant="ghost" onClick={share} aria-label="Share restaurant">
        <Icon name="share" size={16} />
      </Button>
    </div>
  );
}
