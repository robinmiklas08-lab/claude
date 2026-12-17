import { RewardsClient } from '@/components/rewards/RewardsClient';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { repo } from '@/lib/repository';

export const metadata = { title: 'Rewards — RESTO' };

export default async function RewardsPage() {
  const [restaurants, rewards] = await Promise.all([repo.listRestaurants(), repo.listRedeemableRewards()]);
  return (
    <div className="flex flex-col gap-10">
      <SectionHeader eyebrow="Rewards" level="h1" title="Every visit adds up" />
      <RewardsClient restaurants={restaurants} rewards={rewards} />
    </div>
  );
}
