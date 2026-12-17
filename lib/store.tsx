'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import {
  INITIAL_FOLLOWING_RESTAURANTS,
  INITIAL_FOLLOWING_USERS,
  INITIAL_LOYALTY,
  INITIAL_POINTS,
  INITIAL_SAVED_DISHES,
  INITIAL_SAVED_RESTAURANTS,
  INITIAL_TRANSACTIONS,
} from '@/lib/data/seed';
import type { LoyaltyCard, RedeemableReward, Review, RewardTransaction } from '@/lib/types';

/**
 * Client-side app state for the demo. Persisted to localStorage.
 * When Supabase is connected, replace the persistence layer with
 * server actions / realtime subscriptions; the consumer API can stay the same.
 */

export type LocationStatus = 'unknown' | 'granted' | 'denied' | 'unsupported';

export interface AppState {
  hydrated: boolean;
  citySlug: string;
  locationStatus: LocationStatus;
  followingRestaurants: string[];
  followingUsers: string[];
  savedRestaurants: string[];
  savedDishes: string[];
  likedPosts: string[];
  bookmarkedPosts: string[];
  points: number;
  transactions: RewardTransaction[];
  loyalty: LoyaltyCard[];
  userReviews: Review[];
  settings: { notifications: boolean; shareLocation: boolean; compactCards: boolean };
}

const STORAGE_KEY = 'resto:state:v1';

const DEFAULT_STATE: AppState = {
  hydrated: false,
  citySlug: 'tallinn',
  locationStatus: 'unknown',
  followingRestaurants: INITIAL_FOLLOWING_RESTAURANTS,
  followingUsers: INITIAL_FOLLOWING_USERS,
  savedRestaurants: INITIAL_SAVED_RESTAURANTS,
  savedDishes: INITIAL_SAVED_DISHES,
  likedPosts: ['p-3'],
  bookmarkedPosts: ['p-4'],
  points: INITIAL_POINTS,
  transactions: INITIAL_TRANSACTIONS,
  loyalty: INITIAL_LOYALTY,
  userReviews: [],
  settings: { notifications: true, shareLocation: false, compactCards: false },
};

type Action =
  | { type: 'hydrate'; state: Partial<AppState> }
  | { type: 'toggle'; key: 'followingRestaurants' | 'followingUsers' | 'savedRestaurants' | 'savedDishes' | 'likedPosts' | 'bookmarkedPosts'; id: string }
  | { type: 'setCity'; slug: string }
  | { type: 'setLocation'; status: LocationStatus; citySlug?: string }
  | { type: 'setSetting'; key: keyof AppState['settings']; value: boolean }
  | { type: 'redeem'; reward: RedeemableReward; at: string }
  | { type: 'stamp'; restaurantId: string; rewardStamps: number; at: string }
  | { type: 'addReview'; review: Review; points: number; at: string; label: string };

function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'hydrate':
      return { ...state, ...action.state, hydrated: true };
    case 'toggle': {
      const list = state[action.key];
      const next = list.includes(action.id) ? list.filter((x) => x !== action.id) : [...list, action.id];
      return { ...state, [action.key]: next };
    }
    case 'setCity':
      return { ...state, citySlug: action.slug };
    case 'setLocation':
      return { ...state, locationStatus: action.status, citySlug: action.citySlug ?? state.citySlug };
    case 'setSetting':
      return { ...state, settings: { ...state.settings, [action.key]: action.value } };
    case 'redeem':
      return {
        ...state,
        points: state.points - action.reward.cost,
        transactions: [
          { id: `t-${Date.now()}`, createdAt: action.at, label: `Redeemed: ${action.reward.title}`, points: -action.reward.cost, restaurantId: action.reward.restaurantId },
          ...state.transactions,
        ],
      };
    case 'stamp':
      return {
        ...state,
        loyalty: state.loyalty.map((c) =>
          c.restaurantId === action.restaurantId ? { ...c, stamps: (c.stamps + 1) % action.rewardStamps } : c,
        ),
      };
    case 'addReview':
      return {
        ...state,
        userReviews: [action.review, ...state.userReviews],
        points: state.points + action.points,
        transactions: [
          { id: `t-${Date.now()}`, createdAt: action.at, label: action.label, points: action.points },
          ...state.transactions,
        ],
      };
    default:
      return state;
  }
}

interface StoreValue {
  state: AppState;
  toggleFollowRestaurant: (id: string) => void;
  toggleFollowUser: (id: string) => void;
  toggleSavedRestaurant: (id: string) => void;
  toggleSavedDish: (id: string) => void;
  toggleLike: (postId: string) => void;
  toggleBookmark: (postId: string) => void;
  setCity: (slug: string) => void;
  setLocation: (status: LocationStatus, citySlug?: string) => void;
  setSetting: (key: keyof AppState['settings'], value: boolean) => void;
  redeem: (reward: RedeemableReward) => boolean;
  stamp: (restaurantId: string, rewardStamps: number) => void;
  addReview: (input: { target: Review['target']; rating: number; text: string }) => void;
  toast: (message: string) => void;
  toastMessage: string | null;
}

const StoreContext = createContext<StoreValue | null>(null);

export function AppStoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, DEFAULT_STATE);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);

  // Hydrate from localStorage after mount (avoids SSR mismatch).
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      dispatch({ type: 'hydrate', state: raw ? (JSON.parse(raw) as Partial<AppState>) : {} });
    } catch {
      dispatch({ type: 'hydrate', state: {} });
    }
  }, []);

  // Persist user-facing state.
  useEffect(() => {
    if (!state.hydrated) return;
    const { hydrated: _hydrated, locationStatus: _loc, ...persist } = state;
    void _hydrated;
    void _loc;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(persist));
    } catch {
      /* storage full or disabled: ignore in demo */
    }
  }, [state]);

  const toast = useCallback((message: string) => {
    setToastMessage(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMessage(null), 2400);
  }, []);

  const value = useMemo<StoreValue>(
    () => ({
      state,
      toggleFollowRestaurant: (id) => dispatch({ type: 'toggle', key: 'followingRestaurants', id }),
      toggleFollowUser: (id) => dispatch({ type: 'toggle', key: 'followingUsers', id }),
      toggleSavedRestaurant: (id) => dispatch({ type: 'toggle', key: 'savedRestaurants', id }),
      toggleSavedDish: (id) => dispatch({ type: 'toggle', key: 'savedDishes', id }),
      toggleLike: (postId) => dispatch({ type: 'toggle', key: 'likedPosts', id: postId }),
      toggleBookmark: (postId) => dispatch({ type: 'toggle', key: 'bookmarkedPosts', id: postId }),
      setCity: (slug) => dispatch({ type: 'setCity', slug }),
      setLocation: (status, citySlug) => dispatch({ type: 'setLocation', status, citySlug }),
      setSetting: (key, value) => dispatch({ type: 'setSetting', key, value }),
      redeem: (reward) => {
        if (state.points < reward.cost) {
          toast('Not enough points yet');
          return false;
        }
        dispatch({ type: 'redeem', reward, at: new Date().toISOString().slice(0, 10) });
        toast(`Redeemed “${reward.title}”`);
        return true;
      },
      stamp: (restaurantId, rewardStamps) => {
        dispatch({ type: 'stamp', restaurantId, rewardStamps, at: '' });
        toast('Stamp added to your card');
      },
      addReview: ({ target, rating, text }) => {
        const review: Review = {
          id: `rv-user-${Date.now()}`,
          authorId: 'u-you',
          target,
          rating,
          text,
          createdAt: new Date().toISOString().slice(0, 10),
          photos: [],
        };
        dispatch({ type: 'addReview', review, points: 50, at: review.createdAt, label: `Review: ${target.type}` });
        toast('Review posted · +50 points');
      },
      toast,
      toastMessage,
    }),
    [state, toast, toastMessage],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useAppStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useAppStore must be used inside <AppStoreProvider>');
  return ctx;
}
