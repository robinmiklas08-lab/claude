'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  INITIAL_FOLLOWING_RESTAURANTS,
  INITIAL_FOLLOWING_USERS,
  INITIAL_LOYALTY,
  INITIAL_POINTS,
  INITIAL_SAVED_DISHES,
  INITIAL_SAVED_RESTAURANTS,
  INITIAL_TRANSACTIONS,
} from '@/lib/data/seed';
import {
  matchCity,
  queryGeolocationPermission,
  requestCurrentPosition,
  type Coords,
} from '@/lib/location';
import type { City, Dish, LoyaltyCard, RedeemableReward, Restaurant, Review, ReviewTarget, RewardTransaction } from '@/lib/types';
import { rateDish, rateRestaurant } from '@/lib/ratings';
import type { DataSource } from '@/lib/config';

/**
 * Client-side app state for the demo. Persisted to localStorage.
 * Location status and coordinates are session-only (never persisted).
 * When Supabase is connected, replace the persistence and mutations here;
 * the consumer hooks can stay the same.
 */

/** 'off' = the user turned location sharing off in Settings (no browser request is made). */
export type LocationStatus = 'unknown' | 'requesting' | 'granted' | 'denied' | 'unavailable' | 'off';
/** Where the selected city came from. Auto-detection never overrides a manual choice. */
export type CitySource = 'default' | 'auto' | 'manual';

export interface AppState {
  hydrated: boolean;
  citySlug: string;
  citySource: CitySource;
  locationStatus: LocationStatus;
  /** Set when the browser reported permission denied. Stops automatic prompts until the user asks again. */
  locationDenied: boolean;
  userCoords: Coords | null;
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
  settings: { notifications: boolean; locationSharing: boolean; compactCards: boolean };
}

/** Demo and Supabase mode never share browser storage: each mode reads and writes only its own key. */
export const STORAGE_KEYS: Record<DataSource, string> = {
  demo: 'resto:state:v1',
  supabase: 'resto:state:supabase:v1',
};

const DEFAULT_STATE: AppState = {
  hydrated: false,
  citySlug: 'tallinn',
  citySource: 'default',
  locationStatus: 'unknown',
  locationDenied: false,
  userCoords: null,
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
  settings: { notifications: true, locationSharing: true, compactCards: false },
};

/**
 * Starting state per data source. Demo is the built-in demo state, unchanged.
 * Supabase mode starts empty: no demo saves, follows, points, loyalty cards or reviews.
 */
export function initialState(dataSource: DataSource, cities: City[]): AppState {
  if (dataSource === 'demo') return DEFAULT_STATE;
  return {
    ...DEFAULT_STATE,
    citySlug: cities[0]?.slug ?? '',
    followingRestaurants: [],
    followingUsers: [],
    savedRestaurants: [],
    savedDishes: [],
    likedPosts: [],
    bookmarkedPosts: [],
    points: 0,
    transactions: [],
    loyalty: [],
    userReviews: [],
  };
}

type ToggleKey = 'followingRestaurants' | 'followingUsers' | 'savedRestaurants' | 'savedDishes' | 'likedPosts' | 'bookmarkedPosts';

type Action =
  | { type: 'hydrate'; state: Partial<AppState> }
  | { type: 'toggle'; key: ToggleKey; id: string }
  | { type: 'setCity'; slug: string; source: CitySource }
  | { type: 'setLocationStatus'; status: LocationStatus }
  | { type: 'setUserCoords'; coords: Coords | null }
  | { type: 'setLocationDenied'; denied: boolean }
  | { type: 'setSetting'; key: keyof AppState['settings']; value: boolean }
  | { type: 'redeem'; reward: RedeemableReward; at: string }
  | { type: 'stamp'; restaurantId: string; rewardStamps: number }
  | { type: 'addReview'; review: Review; points: number; label: string };

function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'hydrate': {
      // Only accept known keys so stale or malformed storage can't break the app.
      const safe: Partial<AppState> = {};
      const s = action.state as Partial<AppState>;
      if (typeof s.citySlug === 'string') safe.citySlug = s.citySlug;
      if (s.citySource === 'default' || s.citySource === 'auto' || s.citySource === 'manual') safe.citySource = s.citySource;
      for (const k of ['followingRestaurants', 'followingUsers', 'savedRestaurants', 'savedDishes', 'likedPosts', 'bookmarkedPosts'] as const) {
        if (Array.isArray(s[k])) safe[k] = s[k] as string[];
      }
      if (typeof s.points === 'number') safe.points = s.points;
      if (Array.isArray(s.transactions)) safe.transactions = s.transactions;
      if (Array.isArray(s.loyalty)) safe.loyalty = s.loyalty;
      if (Array.isArray(s.userReviews)) safe.userReviews = s.userReviews;
      if (s.settings && typeof s.settings === 'object') {
        const incoming = s.settings as Partial<AppState['settings']>;
        safe.settings = {
          notifications: typeof incoming.notifications === 'boolean' ? incoming.notifications : DEFAULT_STATE.settings.notifications,
          locationSharing: typeof incoming.locationSharing === 'boolean' ? incoming.locationSharing : DEFAULT_STATE.settings.locationSharing,
          compactCards: typeof incoming.compactCards === 'boolean' ? incoming.compactCards : DEFAULT_STATE.settings.compactCards,
        };
      }
      if (typeof s.locationDenied === 'boolean') safe.locationDenied = s.locationDenied;
      return { ...state, ...safe, hydrated: true };
    }
    case 'toggle': {
      const list = state[action.key];
      const next = list.includes(action.id) ? list.filter((x) => x !== action.id) : [...list, action.id];
      return { ...state, [action.key]: next };
    }
    case 'setCity':
      // Automatic detection must never override a city the user picked.
      if (action.source === 'auto' && state.citySource === 'manual') return state;
      return { ...state, citySlug: action.slug, citySource: action.source };
    case 'setLocationStatus':
      return { ...state, locationStatus: action.status };
    case 'setUserCoords':
      return { ...state, userCoords: action.coords };
    case 'setLocationDenied':
      return { ...state, locationDenied: action.denied };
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
          { id: `t-${Date.now()}`, createdAt: action.review.createdAt, label: action.label, points: action.points },
          ...state.transactions,
        ],
      };
    default:
      return state;
  }
}

export interface ReviewInput {
  target: ReviewTarget;
  rating: number;
  text: string;
  /** Human-readable name used in the transaction history, e.g. "Review: Hall & Hearth". */
  targetName: string;
}

interface StoreValue {
  state: AppState;
  cities: City[];
  dataSource: DataSource;
  /** The localStorage key this mode uses. */
  storageKey: string;
  toggleFollowRestaurant: (id: string) => void;
  toggleFollowUser: (id: string) => void;
  toggleSavedRestaurant: (id: string) => void;
  toggleSavedDish: (id: string) => void;
  toggleLike: (postId: string) => void;
  toggleBookmark: (postId: string) => void;
  /** Manual city selection. Stops automatic city changes for this user. */
  setCity: (slug: string) => void;
  /** User-initiated location request (button). Always allowed, even after a denial. */
  retryLocation: () => void;
  /** Settings toggles. Turning location sharing on requests location; off clears coordinates. */
  setSetting: (key: keyof AppState['settings'], value: boolean) => void;
  /**
   * Location entry point. 'discover' may prompt (once per page load). 'silent' only reads
   * a location the browser already grants, and never prompts.
   */
  ensureLocation: (mode?: 'discover' | 'silent') => void;
  redeem: (reward: RedeemableReward) => boolean;
  stamp: (restaurantId: string, rewardStamps: number) => void;
  addReview: (input: ReviewInput) => Review;
  toast: (message: string) => void;
  toastMessage: string | null;
}

const StoreContext = createContext<StoreValue | null>(null);

export function AppStoreProvider({ children, cities, dataSource = 'demo' }: { children: ReactNode; cities: City[]; dataSource?: DataSource }) {
  const storageKey = STORAGE_KEYS[dataSource];
  const [state, dispatch] = useReducer(reducer, undefined, () => initialState(dataSource, cities));
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  // Latest state for async callbacks (a location request can outlive a settings change).
  const stateRef = useRef(state);
  stateRef.current = state;

  // Hydrate from localStorage after mount (avoids SSR mismatch).
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      dispatch({ type: 'hydrate', state: raw ? (JSON.parse(raw) as Partial<AppState>) : {} });
    } catch {
      dispatch({ type: 'hydrate', state: {} });
    }
  }, []);

  // Persist user-facing state. Coordinates and live status are never persisted.
  useEffect(() => {
    if (!state.hydrated) return;
    const persist = {
      citySlug: state.citySlug,
      citySource: state.citySource,
      locationDenied: state.locationDenied,
      followingRestaurants: state.followingRestaurants,
      followingUsers: state.followingUsers,
      savedRestaurants: state.savedRestaurants,
      savedDishes: state.savedDishes,
      likedPosts: state.likedPosts,
      bookmarkedPosts: state.bookmarkedPosts,
      points: state.points,
      transactions: state.transactions,
      loyalty: state.loyalty,
      userReviews: state.userReviews,
      settings: state.settings,
    };
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(persist));
    } catch {
      /* storage full or disabled: ignore in demo */
    }
  }, [state, storageKey]);

  const toast = useCallback((message: string) => {
    setToastMessage(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMessage(null), 2400);
  }, []);

  /** Applies a location result to state. Shared by every request path. */
  const applyLocationResult = useCallback(
    (result: Awaited<ReturnType<typeof requestCurrentPosition>>) => {
      // The user may have turned sharing off while the browser was asking. Discard the result.
      if (!stateRef.current.settings.locationSharing) return;
      if (result.status === 'granted') {
        dispatch({ type: 'setLocationDenied', denied: false });
        dispatch({ type: 'setUserCoords', coords: result.coords });
        dispatch({ type: 'setLocationStatus', status: 'granted' });
        // No cities (Supabase mode before any city is published): nothing to match.
        const match = cities.length ? matchCity(cities, result.coords) : null;
        // Only auto-select inside our area. The reducer ignores this if the user chose a city manually.
        if (match?.inArea) dispatch({ type: 'setCity', slug: match.city.slug, source: 'auto' });
      } else if (result.status === 'denied') {
        dispatch({ type: 'setUserCoords', coords: null });
        dispatch({ type: 'setLocationDenied', denied: true });
        dispatch({ type: 'setLocationStatus', status: 'denied' });
      } else {
        dispatch({ type: 'setUserCoords', coords: null });
        dispatch({ type: 'setLocationStatus', status: 'unavailable' });
      }
    },
    [cities],
  );

  /**
   * Location flow. `userInitiated` is true only for explicit user actions
   * (Check again, turning sharing on). Automatic calls never prompt a user who denied.
   */
  const detectLocation = useCallback(
    async (userInitiated: boolean) => {
      if (typeof window === 'undefined') return;
      if (!userInitiated && !stateRef.current.settings.locationSharing) {
        dispatch({ type: 'setUserCoords', coords: null });
        dispatch({ type: 'setLocationStatus', status: 'off' });
        return;
      }
      if (!userInitiated && stateRef.current.locationDenied) {
        dispatch({ type: 'setLocationStatus', status: 'denied' });
        return;
      }

      dispatch({ type: 'setLocationStatus', status: 'requesting' });
      // Browser permission state comes first: a denied permission is never re-requested.
      const permission = await queryGeolocationPermission().catch(() => null);
      if (permission === 'denied') {
        dispatch({ type: 'setLocationDenied', denied: true });
        dispatch({ type: 'setLocationStatus', status: 'denied' });
        return;
      }
      applyLocationResult(await requestCurrentPosition());
    },
    [applyLocationResult],
  );

  /**
   * Reads location only when the browser ALREADY grants permission. No prompt is
   * ever shown from this path, so Search can use location the user already allowed.
   */
  const readLocationSilently = useCallback(async () => {
    const permission = await queryGeolocationPermission().catch(() => null);
    if (!stateRef.current.settings.locationSharing) return;
    if (permission === 'denied') {
      // Record what the browser already reports. This is not a prompt.
      dispatch({ type: 'setLocationDenied', denied: true });
      dispatch({ type: 'setLocationStatus', status: 'denied' });
      return;
    }
    if (permission !== 'granted') return;
    dispatch({ type: 'setLocationStatus', status: 'requesting' });
    applyLocationResult(await requestCurrentPosition());
  }, [applyLocationResult]);

  /**
   * Location is requested at most once per page load, from Discover.
   * Search calls the silent path, which never prompts.
   */
  const discoverAttempted = useRef(false);
  const ensureLocation = useCallback(
    (mode: 'discover' | 'silent' = 'discover') => {
      const s = stateRef.current;
      if (!s.hydrated) return;
      if (!s.settings.locationSharing) {
        if (s.locationStatus !== 'off') {
          dispatch({ type: 'setUserCoords', coords: null });
          dispatch({ type: 'setLocationStatus', status: 'off' });
        }
        return;
      }
      // Already have a fresh location, or a request is in flight: don't ask again.
      if (s.userCoords || s.locationStatus === 'requesting') return;

      if (mode === 'silent') {
        void readLocationSilently();
        return;
      }
      if (discoverAttempted.current) return;
      discoverAttempted.current = true;
      void detectLocation(false);
    },
    [detectLocation, readLocationSilently],
  );

  const setSetting = useCallback(
    (key: keyof AppState['settings'], value: boolean) => {
      dispatch({ type: 'setSetting', key, value });
      if (key !== 'locationSharing') return;
      if (value) {
        // Turning sharing on is an explicit user action, so a request is allowed.
        void detectLocation(true);
      } else {
        // Stop using coordinates immediately and remove them from memory.
        dispatch({ type: 'setUserCoords', coords: null });
        dispatch({ type: 'setLocationStatus', status: 'off' });
      }
    },
    [detectLocation],
  );

  const value = useMemo<StoreValue>(
    () => ({
      state,
      cities,
      dataSource,
      storageKey,
      toggleFollowRestaurant: (id) => dispatch({ type: 'toggle', key: 'followingRestaurants', id }),
      toggleFollowUser: (id) => dispatch({ type: 'toggle', key: 'followingUsers', id }),
      toggleSavedRestaurant: (id) => dispatch({ type: 'toggle', key: 'savedRestaurants', id }),
      toggleSavedDish: (id) => dispatch({ type: 'toggle', key: 'savedDishes', id }),
      toggleLike: (postId) => dispatch({ type: 'toggle', key: 'likedPosts', id: postId }),
      toggleBookmark: (postId) => dispatch({ type: 'toggle', key: 'bookmarkedPosts', id: postId }),
      setCity: (slug) => dispatch({ type: 'setCity', slug, source: 'manual' }),
      retryLocation: () => {
        if (!stateRef.current.settings.locationSharing) {
          setSetting('locationSharing', true);
          return;
        }
        void detectLocation(true);
      },
      setSetting,
      ensureLocation,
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
        dispatch({ type: 'stamp', restaurantId, rewardStamps });
        toast('Stamp added to your card');
      },
      addReview: ({ target, rating, text, targetName }) => {
        const review: Review = {
          id: `rv-user-${Date.now()}`,
          authorId: 'u-you',
          target,
          rating,
          text,
          createdAt: new Date().toISOString().slice(0, 10),
          photos: [],
        };
        dispatch({
          type: 'addReview',
          review,
          points: 50,
          label: target.type === 'restaurant' ? `Restaurant review: ${targetName}` : `Dish review: ${targetName}`,
        });
        toast('Review posted · +50 points');
        return review;
      },
      toast,
      toastMessage,
    }),
    [state, cities, dataSource, storageKey, toast, toastMessage, detectLocation, ensureLocation, setSetting],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useAppStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useAppStore must be used inside <AppStoreProvider>');
  return ctx;
}

/**
 * Returns functions that apply the user's own reviews to restaurant and dish stats.
 * Memoised on the review list, so every component on screen shows the same numbers.
 */
export function useRatingOverlay() {
  const { state } = useAppStore();
  return useMemo(
    () => ({
      restaurant: (r: Restaurant) => rateRestaurant(r, state.userReviews),
      dish: (d: Dish) => rateDish(d, state.userReviews),
    }),
    [state.userReviews],
  );
}
