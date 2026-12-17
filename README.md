# RESTO

Premium restaurant and food discovery, built as an interactive MVP demo.
Discover restaurants, compare ratings, explore menus and find the dishes worth ordering.
**Not a delivery app: there is no checkout.**

> Discover. Taste. Reward.

## Stack

- Next.js 15 (App Router) · React 19 · TypeScript (strict)
- Tailwind CSS 3 with the RESTO design tokens
- Playfair Display + DM Sans (Google Fonts)
- No backend. Data is seeded in `lib/data/seed.ts`; state persists to `localStorage`.

## Run it

Requirements: Node.js 18.18+ (tested on 22).

```bash
npm install
npm run dev        # http://localhost:3000
```

Production build:

```bash
npm run build
npm run start      # serves on http://localhost:3000
npm run lint       # TypeScript type-check (tsc --noEmit)
```

## What is in the demo

| Section   | Route                  | Highlights                                                                                  |
|-----------|------------------------|---------------------------------------------------------------------------------------------|
| Discover  | `/`                    | Location permission request + manual city picker, cuisine chips, filters, sort, list/map, restaurant/dish toggle |
| Search    | `/search`              | Large search across restaurants and dishes, `?type=dishes` and `?q=` deep links            |
| Restaurant| `/restaurant/[slug]`   | Photos, rating, review count, price, follow / save / share, hours, menu by category, posts, reviews |
| Dish      | `/dish/[id]`           | Photo, price, rating, customer photos, reviews, write-a-review form (+50 points)            |
| Feed      | `/feed`                | Mixed venue + guest posts, For You / Following tabs, like, comment, bookmark, dish links    |
| Rewards   | `/rewards`             | Points balance and tiers, loyalty cards with stamps, redemption, QR verification demo, wallet buttons, transaction history |
| Profile   | `/profile?tab=…`       | Reviews, photos, following, saved restaurants/dishes, settings (toggles, default city, reset demo) |

Location: "Use my location" asks the browser for permission and picks the nearest supported city. Denial falls back to the city picker.

## Project structure

```
app/                 Routes (App Router). Server components load data, client components handle interaction.
components/
  ui/                Primitives: Photo, Stars, Button, Icon, SegmentedControl, Toggle, Sheet, Toast …
  layout/            AppShell: desktop top nav + mobile bottom nav
  discover/          DiscoveryBrowser (shared by Discover & Search), FilterBar, MapView, LocationBanner
  restaurant/        RestaurantCard, RestaurantTabs, RestaurantActions, RestaurantHours
  dish/              DishCard, ReviewForm, DishSaveButton
  feed/              FeedClient, PostCard
  rewards/           RewardsClient, QrVerify
  profile/           ProfileClient (incl. settings)
  reviews/           ReviewCard
lib/
  types.ts           Domain types (Restaurant, Dish, Post, Review, User, …)
  data/seed.ts       Realistic demo data (4 cities, 10 restaurants, 34 dishes, 12 posts)
  repository.ts      Async data-access layer: the ONLY place pages read data from
  store.tsx          Client app state (follows, saves, likes, points, stamps, reviews) + persistence
  discovery.ts       Pure filter/sort logic for restaurants and dishes
  wallet.ts          Apple / Google Wallet provider interface (not yet signing passes)
  qr.ts              Demo QR-style matrix (decorative, not scannable)
  images.ts          Photo registry (Unsplash, hotlinked)
  format.ts, geo.ts  Formatting, opening-hours logic, distance and map projection
```

## Supabase readiness

- Every read goes through `lib/repository.ts`, and every method is already `async`. To connect Supabase, replace the bodies with `supabase.from(...)` queries and keep the signatures. Pages and components don't change.
- The `lib/types.ts` shapes map directly to tables: `restaurants`, `dishes`, `reviews` (polymorphic `target_type` + `target_id`), `posts`, `post_comments`, `users`, `follows`, `saves`, `likes`, `reward_transactions`, `loyalty_cards`, `redeemable_rewards`.
- Client mutations live in `lib/store.tsx`. Replace the reducer dispatches with server actions or mutations. Keep the consumer hooks (`useAppStore`).
- Auth: `app/profile` assumes the current user is `CURRENT_USER_ID` (`lib/data/seed.ts`). Swap that for the session user.
- Images: `lib/images.ts#photo()` is the single place to change URLs (e.g. Supabase Storage).

## Wallet integration (architecture)

`lib/wallet.ts` defines `WalletProvider` with `createPass(card, restaurant)`. Implement it in a server route (`/api/wallet/apple`, `/api/wallet/google`), where pass signing keys live. The Rewards screen already calls the provider, so only the implementation changes.

## Known limitations (demo)

- Map is a stylised, dependency-free projection of real coordinates. Swap in Mapbox or Google Maps behind `components/discover/MapView.tsx`.
- Photos are hotlinked from Unsplash. The venue and dish names are fictional. Photo-to-dish pairing is editorial, not verified against each dish.
- Open/closed status uses the viewer's local clock.
- QR verification is a visual demo and cannot be scanned.
- No authentication, no real payments, no delivery.
