/**
 * Wallet integration architecture.
 *
 * Each provider turns a loyalty card into a pass payload. The demo only
 * shows the buttons; when Apple/Google credentials exist, implement
 * `createPass` in a server route (pass signing must never run in the browser)
 * and keep this interface unchanged.
 */
import type { LoyaltyCard, Restaurant } from '@/lib/types';

export interface PassPayload {
  serialNumber: string;
  organizationName: string;
  title: string;
  stamps: number;
  stampsForReward: number;
  rewardLabel: string;
}

export interface WalletProvider {
  id: 'apple' | 'google';
  label: string;
  /** Demo flag: no pass is generated until the provider is configured. */
  configured: boolean;
  createPass(card: LoyaltyCard, restaurant: Restaurant): Promise<PassPayload>;
}

function buildPayload(card: LoyaltyCard, restaurant: Restaurant): PassPayload {
  const loyalty = restaurant.loyalty;
  if (!loyalty) throw new Error('This restaurant has no loyalty programme, so no pass can be created.');
  return {
    serialNumber: `RESTO-${restaurant.id}-DEMO`,
    organizationName: 'RESTO',
    title: restaurant.name,
    stamps: card.stamps,
    stampsForReward: loyalty.stampsForReward,
    rewardLabel: loyalty.rewardLabel,
  };
}

export const appleWallet: WalletProvider = {
  id: 'apple',
  label: 'Add to Apple Wallet',
  configured: false,
  async createPass(card, restaurant) {
    // TODO: POST to /api/wallet/apple (server route) that signs a .pkpass.
    return buildPayload(card, restaurant);
  },
};

export const googleWallet: WalletProvider = {
  id: 'google',
  label: 'Save to Google Wallet',
  configured: false,
  async createPass(card, restaurant) {
    // TODO: POST to /api/wallet/google (server route) that issues a Save JWT.
    return buildPayload(card, restaurant);
  },
};

export const WALLET_PROVIDERS: WalletProvider[] = [appleWallet, googleWallet];
