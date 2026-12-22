'use client';

import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { Icon } from '@/components/ui/Icon';
import { Photo } from '@/components/ui/Photo';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/format';
import { useAppStore } from '@/lib/store';
import { WALLET_PROVIDERS, type WalletProvider } from '@/lib/wallet';
import type { LoyaltyCard as LoyaltyCardType, RedeemableReward, Restaurant, RewardTransaction } from '@/lib/types';
import { QrVerify } from './QrVerify';

const TIERS = [
  { name: 'Regular', min: 0 },
  { name: 'Insider', min: 1000 },
  { name: 'Connoisseur', min: 2500 },
];

export function RewardsClient({
  restaurants,
  rewards,
}: {
  restaurants: Restaurant[];
  rewards: RedeemableReward[];
}) {
  const { state, redeem, stamp, toast } = useAppStore();
  const restaurantsById = useMemo(() => new Map(restaurants.map((r) => [r.id, r])), [restaurants]);
  const tier = [...TIERS].reverse().find((t) => state.points >= t.min) ?? TIERS[0];
  const next = TIERS.find((t) => t.min > state.points);
  // A pass needs a loyalty programme. Supabase mode has none yet, and there may be no restaurants at all.
  const walletRestaurant = restaurants.find((restaurant) => restaurant.loyalty);
  const progress = next ? ((state.points - tier.min) / (next.min - tier.min)) * 100 : 100;

  return (
    <div className="flex flex-col gap-12">
      {/* Balance */}
      <section className="grid gap-6 md:grid-cols-[1.3fr_1fr]">
        <div className="relative overflow-hidden rounded-[28px] bg-ink p-7 text-canvas md:p-10">
          <p className="text-[11px] uppercase tracking-[0.24em] text-accentText">RESTO points</p>
          <p className="mt-4 font-serif text-6xl md:text-7xl">{state.points.toLocaleString('en-GB')}</p>
          <p className="mt-3 text-sm text-canvas/70">
            Earn by reviewing, checking in and posting photos. Spend at any partner venue.
          </p>
          <div className="mt-8">
            <div className="flex justify-between text-xs text-canvas/70">
              <span>{tier.name}</span>
              <span>{next ? `${(next.min - state.points).toLocaleString('en-GB')} to ${next.name}` : 'Top tier'}</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-canvas/15">
              <div className="h-full rounded-full bg-accent transition-all duration-700" style={{ width: `${Math.min(100, progress)}%` }} />
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-4 rounded-[28px] bg-card p-7">
          <p className="font-serif text-xl">How to earn</p>
          <ul className="flex flex-col gap-3 text-sm">
            <EarnRow label="Write a review" points="+50" />
            <EarnRow label="Check in at a venue" points="+80–120" />
            <EarnRow label="Publish a guest photo" points="+30" />
            <EarnRow label="Rate a dish" points="+20" />
          </ul>
          <p className="mt-auto text-xs text-muted">Points expire after 24 months of inactivity.</p>
        </div>
      </section>

      {/* Loyalty cards */}
      <section className="flex flex-col gap-6">
        <SectionHeader eyebrow="Loyalty" title="Your cards" description="One card per venue. Stamps are added when staff verify your visit." />
        <div className="grid gap-5 md:grid-cols-2">
          {state.loyalty.map((card) => {
            const r = restaurantsById.get(card.restaurantId);
            const loyalty = r?.loyalty;
            if (!r || !loyalty) return null;
            return (
              <LoyaltyCardView
                key={card.restaurantId}
                card={card}
                restaurant={r}
                onStamp={() => {
                  if (card.stamps + 1 >= loyalty.stampsForReward) toast(`Reward unlocked: ${loyalty.rewardLabel}`);
                  stamp(r.id, loyalty.stampsForReward);
                }}
              />
            );
          })}
        </div>
      </section>

      {/* Redemption */}
      <section className="flex flex-col gap-6">
        <SectionHeader eyebrow="Redeem" title="Spend your points" description="Redeem on your next visit. Show the code at the table." />
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {rewards.map((rw) => {
            const r = restaurantsById.get(rw.restaurantId);
            const affordable = state.points >= rw.cost;
            return (
              <article key={rw.id} className="flex flex-col gap-4 rounded-3xl bg-card p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.16em] text-muted">{r?.name}</p>
                    <p className="mt-1 font-serif text-lg">{rw.title}</p>
                    <p className="mt-1 text-sm text-muted">{rw.description}</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-canvas px-3 py-1 text-xs font-medium">{rw.cost} pts</span>
                </div>
                <div className="mt-auto flex items-center justify-between gap-3">
                  <span className="text-xs text-muted">{affordable ? 'Ready to redeem' : `Need ${(rw.cost - state.points).toLocaleString('en-GB')} more`}</span>
                  <Button size="sm" disabled={!affordable} onClick={() => redeem(rw)}>
                    Redeem
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Wallet + history */}
      <div className="grid gap-10 lg:grid-cols-[1fr_1.2fr]">
        <section className="flex flex-col gap-6">
          <SectionHeader eyebrow="Wallet" title="Keep it in your pocket" description="Save a card to Apple or Google Wallet for quick scanning at the door." />
          {walletRestaurant ? (
            <div className="flex flex-col gap-3">
              {WALLET_PROVIDERS.map((p) => (
                <WalletButton key={p.id} provider={p} restaurant={walletRestaurant} />
              ))}
            </div>
          ) : (
            <EmptyState title="No wallet cards yet" body="They will appear here when a restaurant offers a loyalty card." />
          )}
        </section>

        <section className="flex flex-col gap-6">
          <SectionHeader eyebrow="Activity" title="Transaction history" />
          <TransactionList transactions={state.transactions} restaurantsById={restaurantsById} />
        </section>
      </div>
    </div>
  );
}

function EarnRow({ label, points }: { label: string; points: string }) {
  return (
    <li className="flex items-center justify-between border-b border-ink/10 pb-3 last:border-0 last:pb-0">
      <span>{label}</span>
      <span className="font-medium text-accentText">{points}</span>
    </li>
  );
}

function LoyaltyCardView({ card, restaurant, onStamp }: { card: LoyaltyCardType; restaurant: Restaurant; onStamp: () => void }) {
  const goal = restaurant.loyalty?.stampsForReward ?? 0;
  return (
    <article className="flex flex-col gap-5 overflow-hidden rounded-3xl bg-card p-5 shadow-soft md:flex-row md:items-center">
      <Photo src={restaurant.cover} alt="" aspect="aspect-[4/3] md:aspect-square" className="w-full rounded-2xl md:w-28 md:shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <div>
          <p className="truncate font-serif text-xl">{restaurant.name}</p>
          <p className="text-xs text-muted">Reward: {restaurant.loyalty?.rewardLabel}</p>
        </div>
        <div className="grid grid-cols-8 gap-1.5 md:grid-cols-4" aria-label={`${card.stamps} of ${goal} stamps`}>
          {Array.from({ length: goal }, (_, i) => (
            <span
              key={i}
              className={cn(
                'flex aspect-square items-center justify-center rounded-full border text-[10px]',
                i < card.stamps ? 'border-accent bg-accent text-canvas' : 'border-ink/15 text-muted',
              )}
            >
              {i < card.stamps ? <Icon name="check" size={12} /> : i + 1}
            </span>
          ))}
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs text-muted">
            {card.stamps}/{goal} stamps
          </span>
          <div className="flex gap-2">
            <QrVerify restaurantName={restaurant.name} restaurantId={restaurant.id} />
            <Button size="sm" variant="soft" onClick={onStamp}>
              <Icon name="plus" size={14} /> Stamp
            </Button>
          </div>
        </div>
      </div>
    </article>
  );
}

function WalletButton({ provider, restaurant }: { provider: WalletProvider; restaurant: Restaurant }) {
  const { state, toast } = useAppStore();
  const card = state.loyalty.find((c) => c.restaurantId === restaurant.id) ?? { restaurantId: restaurant.id, stamps: 0 };
  return (
    <button
      type="button"
      onClick={async () => {
        const payload = await provider.createPass(card, restaurant);
        toast(`${provider.label} preview only (${payload.stamps}/${payload.stampsForReward}) · pass is not signed or installed`);
      }}
      aria-describedby={`wallet-${provider.id}-note`}
      className="flex items-center justify-between rounded-2xl border border-ink/15 bg-canvas px-5 py-4 text-left transition-colors hover:border-ink/40"
    >
      <span className="flex items-center gap-3">
        <Icon name="gift" size={18} className="text-accentText" />
        <span>
          <span className="block text-sm font-medium">{provider.label}</span>
          <span className="block text-xs text-muted">
            {restaurant.name} card ·{' '}
            <span id={`wallet-${provider.id}-note`} className="font-medium text-accentText">prototype, not signed</span>
          </span>
        </span>
      </span>
      <Icon name="chevron" size={18} className="text-muted" />
    </button>
  );
}

function TransactionList({ transactions, restaurantsById }: { transactions: RewardTransaction[]; restaurantsById: Map<string, Restaurant> }) {
  return (
    <ul className="divide-y divide-ink/10 overflow-hidden rounded-3xl bg-card">
      {transactions.map((t) => (
        <li key={t.id} className="flex items-center justify-between gap-4 px-5 py-4">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{t.label}</p>
            <p className="text-xs text-muted">
              {formatDate(t.createdAt)}
              {t.restaurantId ? ` · ${restaurantsById.get(t.restaurantId)?.name ?? ''}` : ''}
            </p>
          </div>
          <span className={cn('shrink-0 font-serif text-lg', t.points < 0 ? 'text-muted' : 'text-accentText')}>
            {t.points > 0 ? '+' : ''}
            {t.points}
          </span>
        </li>
      ))}
    </ul>
  );
}

