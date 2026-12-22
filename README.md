# RESTO

Premium restaurant and food discovery, built as an interactive **client-side demo**.
Discover restaurants, compare ratings, explore menus and find the dishes worth ordering.

**Not a delivery app: there is no checkout and there are no real accounts.** The app runs on demo data; a read-only Supabase
catalogue exists for development ([docs/STEP4C.md](docs/STEP4C.md), [docs/STEP4D.md](docs/STEP4D.md)).

> Discover. Taste. Reward.

## Stack

- Next.js 15 (App Router) · React 19 · TypeScript (strict) · Tailwind CSS 3
- Playfair Display + DM Sans (Google Fonts)
- Data: built-in demo data (`lib/data/seed.ts`) by default, or a read-only Supabase catalogue in development. App state is saved to the browser's `localStorage`.
- Test tooling: `@playwright/test` (pinned to 1.63.0).

## Getting started

Requirements: Node.js 22 or newer (`@supabase/supabase-js` requires it).

```bash
npm install
npm run dev            # http://localhost:3000
```

## Configuration and data source

The app runs on built-in demo data with no configuration. Nothing below is required to run it.

| Variable | Purpose |
|---|---|
| `RESTO_DATA_SOURCE` | `demo` (default) or `supabase`. Anything else means `demo`. |
| `RESTO_ENVIRONMENT` | `development` enables dev-only behaviour. Anything else is treated as production. |
| `RESTO_SUPABASE_PRODUCTION_ENABLED` | Must be exactly `true` for `supabase` to work outside development. Leave unset. |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL (public). |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon key (public; access is limited by Row Level Security). |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server only.** Bypasses RLS. Never prefix with `NEXT_PUBLIC_`, never commit it. |

**Local development.** Run `cp .env.example .env.local` and keep the defaults (`RESTO_DATA_SOURCE=demo`). `.env.local` is git-ignored. Never put real keys in `.env.example`.

**Demo data source.** With `demo`, pages read the seed data in `lib/data/seed.ts` through `lib/repository.ts`. Favourites, saves and similar state stay in the browser (`localStorage`). No network calls to Supabase are made.

**Supabase data source (development only).** Discover, Search and the restaurant and dish pages can read the catalogue from Supabase. Set `RESTO_DATA_SOURCE=supabase`, `RESTO_ENVIRONMENT=development` and the two `NEXT_PUBLIC_SUPABASE_*` values in `.env.local`, then rebuild. Outside development the switch is ignored (demo data stays in use) unless `RESTO_SUPABASE_PRODUCTION_ENABLED=true` is also set, which is meant to happen only at production launch. In this mode the visitor is a guest, activity stays in the browser, and Feed and Rewards have no data yet. What works and what does not: [docs/STEP4C.md](docs/STEP4C.md#page-by-page-in-supabase-mode).

**One build, one mode.** A demo build refuses to start with Supabase settings, and a Supabase build refuses to start in demo mode (exit code 1). Build and start with the same `RESTO_*` settings, and rebuild after changing them. The lock does not check which Supabase project is used. Its limits, including the port, health checks and CDN caches: [docs/STEP4D.md](docs/STEP4D.md#4-limits-of-the-lock).

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Development server with hot reload |
| `npm run build` | Production build (type-checks and compiles all routes) |
| `npm run start` | Serves the production build on http://localhost:3000 (run `build` first, with the same `RESTO_*` settings) |
| `npm run lint` | TypeScript type-check only (`tsc --noEmit`). There is no ESLint config. |
| `npm run test:e2e` | Browser tests against an existing production build (see below) |
| `npm run test:e2e:build` | Runs `npm run build`, then the browser tests |
| `npm run test:e2e:ui` | Opens the Playwright UI runner |
| `npm run test:unit` | Unit tests (no browser, no build) |
| `npm run build:stub`, `npm run test:e2e:stub` | Builds for, then runs, the Supabase-mode browser tests against a local stand-in |

## Testing

There are four suites: unit, demo, stub and live. [docs/STEP4C.md](docs/STEP4C.md#3-test-suites) compares them. **The live suite reads a real
Supabase project: run it only as described [there](docs/STEP4C.md#5-running-the-live-test-on-development), after explicit approval.** The rest of this section is about the demo suite.

The end-to-end suite lives in `tests/e2e/` and runs in two viewport projects: **mobile** (390 × 844) and **desktop** (1440 × 900).

```bash
npm run test:e2e:build                     # build, then test (recommended)
npm run test:e2e                           # test only; needs an up-to-date .next build
```

- The Playwright config starts `next start -p 3100` automatically. If a server is already listening on port 3100 it is reused (outside CI), so stop a stale server first or it will test an old build.
- The suite needs a demo build. If `.env.local` selects Supabase, run `RESTO_DATA_SOURCE=demo npm run test:e2e:build`; otherwise the server refuses to start.
- Base URL: set `RESTO_E2E_BASE_URL` to test a server you started yourself (the automatic server is then not started).
- Browser: by default Playwright uses its own browser, installed with `npx playwright install chromium`. To use an existing Chromium binary, set `CHROMIUM_PATH=/path/to/chromium`. The suite then adds `--no-sandbox`.

What the suite covers (88 tests over 2 projects, 1 of them skipped):

- **Routes**: every page returns 200, renders an `h1`, throws no page errors, and does not overflow horizontally; unknown restaurant returns 404.
- **Discover**: search narrows the list, cuisine chips, filter panel `aria-expanded`, prototype map label, pin selection by click and arrow keys, pin size, compact-cards effect (desktop).
- **Search**: `?q=` pre-fills and filters, `?type=dishes` opens the dishes tab.
- **Restaurant details**: follow toggle, save appears in Profile → Saved, share button and copied link.
- **Dish details**: heading and layout. Restaurant and dish pages show no Demo, Unavailable or "No ratings yet" label on demo data.
- **Feed**: heading and layout; hydration in four visitor timezones and dates. These need internet access (images and fonts).
- **Profile**: Edit profile disabled with a note, Notifications disabled with a note, Compact cards toggles and persists after reload, Settings tab fits.
- **Rewards**: wallet buttons marked as prototype, wallet preview message, demo QR sheet says it is not scannable.
- **Browser storage**: demo mode never touches Supabase-mode data; "Reset demo data" undoes demo changes only.
- **Build mode lock**: a demo build refuses Supabase mode.

Not covered by this suite: location permission flows, the full filter and map interaction matrix, and review submission. The stub suite covers a granted location (near, far and out of area) and posting a review, in Supabase mode. A denied location was only checked by hand.

## Feature status

### Working (client-side, stored in this browser)

- **Discover** (`/`): location request (once per load, respects denial) with manual city fallback; search; multi-select cuisine chips; filters for rating, open now, distance (only with location), restaurant price and dish price band; sort (including Nearest, which uses real distances); list view and map view; "Search this area".
- **Search** (`/search`): same engine as Discover, silent about location, `?q=` and `?type=dishes` deep links.
- **Restaurant** (`/restaurant/[slug]`): photos, rating and review averages, hours, menu by category, posts and reviews, follow, save.
- **Dish** (`/dish/[id]`): photo, price, rating, reviews, write a review (adds 50 points).
- **Reviews**: restaurant and dish reviews are stored separately, and both are saved locally.
- **Feed** (`/feed`): posts from venues and guests, For You / Following tabs, like and bookmark (saved locally).
- **Rewards** (`/rewards`): points balance, redeemable rewards (deducts points), loyalty cards with stamps, transaction history. Stamps are added with a demo button that stands in for staff verification.
- **Profile** (`/profile?tab=…`): reviews, photos, following, saved restaurants and dishes. Settings: Location sharing (clears the location in this session), Default city, Compact cards (shows more results per row in the Discover and Search list), Reset demo data.

### Prototype (works for the demo, not the real thing)

- **Map** (Discover, map view): a dependency-free SVG projection. It is labelled "Prototype map · not geographic" on screen and to assistive tech. Pins are approximate, not real geography.
- **Wallet buttons** (Rewards): build a preview payload and show a message. No pass is signed, saved or installed.
- **QR code** (Rewards → Show demo code): a decorative code. It cannot be scanned and does not verify anything. Scanning and staff verification are not implemented.
- **Share** (restaurant page): uses the Web Share API, or copies the link to the clipboard where it is available.
- **Feed comments**: work on screen only and are not saved. Comment authors are fixed demo names.

### Not implemented

- Notifications (Profile → Settings): the switch is disabled. It needs a notification service.
- Edit profile: the button is disabled in demo mode. Profiles exist only for signed-in visitors in Supabase mode, which is switched off ([docs/STEP5B.md](docs/STEP5B.md)).
- Accounts and cloud sync. Sign-in by e-mail or with Google exists for Supabase mode, but it is switched off and not connected to a real project ([docs/STEP5B.md](docs/STEP5B.md)).
- Real wallet pass signing and installation.
- Real QR scanning or staff verification.
- Real maps (Mapbox, Google Maps, or similar).
- Payments, delivery and checkout.
- Daily Deals, campaigns, premium subscriptions, and native mobile apps.

## Known limitations

- In demo mode all data is demo data. Venues and dishes are fictional. Photos are hotlinked from Unsplash, and photo-to-dish pairing is editorial, not checked against each dish.
- Data lives in one browser's `localStorage`. Clearing site data resets the demo; "Reset demo data" in Profile does the same.
- In demo mode, open/closed status uses the viewer's local clock.
- Map pins are approximate and the map is not geographic.
- Location is used only on Discover (for the initial request) and Search (silently, if already granted). Changing the browser setting does not update the app until the next load or "Check again".
- Feed comments are not persisted.

## Architecture

```
app/                 Routes (App Router). Server components load data; client components handle interaction.
components/
  ui/                Primitives: Photo, Stars, Button, Icon, SegmentedControl, Toggle, Sheet, Toast, EmptyState …
  layout/            AppShell: desktop top nav and mobile bottom nav
  discover/          DiscoveryBrowser (shared by Discover and Search), FilterBar, LocationBar,
                     LocationDetector, MapView (SVG prototype), ResultsHeading
  restaurant/        RestaurantCard, RestaurantTabs, RestaurantActions, RestaurantStats, RestaurantHours
  dish/              DishCard, DishReviews, DishSaveButton, DishStats
  reviews/           ReviewComposer, ReviewCard, TargetReviews
  feed/              FeedClient, PostCard
  rewards/           RewardsClient, QrVerify (demo)
  profile/           ProfileClient (tabs and settings), ProfileForm (own profile, Supabase mode)
lib/
  types.ts           Domain types (Restaurant, Dish, Post, Review, User …)
  data/seed.ts       Demo data: 4 cities, 10 restaurants, 33 dishes, posts and users
  config.ts          Chooses the data source (demo or Supabase) and compares it with the build
  repository.ts      Async data-access layer. The only place pages read data from.
  data/              Demo and Supabase repositories, column lists and row mappers
  supabase/          Supabase clients: public.ts reads the catalogue, server.ts gives pages the sign-in state
  auth/              Sign-in, sessions, sign-out and the visitor's own profile on the server (off by default)
  store.tsx          Client state (follows, saves, likes, points, stamps, reviews), persisted to localStorage
  discovery.ts       Pure filter and sort logic for restaurants and dishes
  location.ts        Browser geolocation, nearest-city matching
  geo.ts             Distance (haversine) and map projection
  wallet.ts          Wallet provider interface (preview only, no signing)
  qr.ts              Demo QR-style matrix (decorative)
  images.ts          Photo registry
  format.ts          Formatting and opening-hours helpers
tests/e2e/           Browser tests on demo data (mobile and desktop projects)
tests/unit/          Unit tests
tests/e2e-supabase/  Browser tests in Supabase mode against a local stand-in
tests/e2e-live/      Live Guard and read-only tests for the Development project
docs/STEP4C.md       Supabase mode, test suites, Live Guard and live-test instructions
docs/STEP4D.md       Guest profile, detail pages, build mode lock and its limits
docs/STEP5B.md       Sign-in by e-mail and with Google, own profile: switch, behaviour, Supabase settings, limits
instrumentation.ts   Build mode lock: refuses to run a build in the other mode
middleware.ts        Refreshes a session when sign-in is on; Next.js also runs the build mode lock here, so keep the file
playwright.config.ts Test configuration (base URL, Chromium path, web server)
```

Data flow: pages call `lib/repository.ts` on the server. Client components read and change state through `useAppStore()` (`lib/store.tsx`), which saves to `localStorage` after the page mounts.

## Path to a real backend

- Every read goes through `lib/repository.ts`. Cities, restaurants and dishes already have a read-only Supabase version; users, reviews, posts and rewards do not.
- `lib/types.ts` maps closely to tables: restaurants, dishes, reviews, posts, comments, users, follows, saves, likes, reward transactions, loyalty cards and redeemable rewards. Migrations exist for cities, cuisines, restaurants, opening hours, dishes and restaurant media (`supabase/migrations/`).
- Client mutations live in `lib/store.tsx`. They would become server actions or API calls, keeping the `useAppStore` hook.
- The current user is `CURRENT_USER_ID` in `lib/data/seed.ts`. This would come from a session once auth exists.
- Images: `lib/images.ts` is the single place to change photo URLs.
- Wallet: `lib/wallet.ts` defines `createPass`. Signing would live in a server route, where the keys stay. The Rewards screen would not change.
- Maps: `components/discover/MapView.tsx` is the only map component. A real map provider would replace it.

No payment or database write features are active. Sign-in is switched off by default.
