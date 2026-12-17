'use client';

import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { useAppStore } from '@/lib/store';

export function DishSaveButton({ dishId }: { dishId: string }) {
  const { state, toggleSavedDish, toast } = useAppStore();
  const saved = state.savedDishes.includes(dishId);
  return (
    <Button
      variant={saved ? 'soft' : 'primary'}
      aria-pressed={saved}
      onClick={() => {
        toggleSavedDish(dishId);
        toast(saved ? 'Removed from saved dishes' : 'Saved to your dishes');
      }}
    >
      <Icon name={saved ? 'heartFill' : 'heart'} size={16} />
      {saved ? 'Saved dish' : 'Save dish'}
    </Button>
  );
}
