# Step 4D: honest pages in Supabase mode and the build mode lock

What Step 4D changed, how the lock works and where it stops, and what is still open. How Supabase mode works in general, the
test suites and the Live Guard are described in [STEP4C.md](STEP4C.md).
No project ref, key or URL belongs in this file or anywhere else in the repository.

**Status.** Steps 4D-1 to 4D-3 are finished and tested on demo data and against a local stand-in for Supabase.
The live suite has since passed on the real RESTO Development project, read-only: 142 of 142 ([results](STEP4C.md#results-so-far)). It
covers the lists and the detail pages, not the guest profile or the build mode lock. Production was not touched.
**No test has been run on a real hosting platform yet.** Demo mode looks and behaves as before.

1. [4D-1: guest profile](#1-4d-1-guest-profile)
2. [4D-2: restaurant and dish pages](#2-4d-2-restaurant-and-dish-pages)
3. [4D-3: build mode lock](#3-4d-3-build-mode-lock)
4. [Limits of the lock](#4-limits-of-the-lock)
5. [Not ready yet](#5-not-ready-yet)
6. [Tests](#6-tests)

## 1. 4D-1: guest profile

`/profile` used to answer HTTP 500 in Supabase mode, because it expected the demo user. There are no accounts in this mode, so
the visitor is now a guest:

| Part | Supabase mode |
|---|---|
| Header | "Guest" and "Your activity is stored in this browser only."; no handle or city |
| Followers, photos | 0 |
| Reviews, following, saved | what this visitor did in this browser |
| Tabs | the same five as in demo mode: Reviews, Photos, Following, Saved, Settings |
| Settings | "Reset local data" instead of "Reset demo data", and no "Demo mode" text |

"Reset local data" removes the Supabase-mode browser storage only. Demo data in the same browser stays as it is.

Code: `app/profile/page.tsx`, `components/profile/ProfileClient.tsx`.

## 2. 4D-2: restaurant and dish pages

| Topic | Behaviour |
|---|---|
| Unrated restaurant or dish | "No ratings yet" instead of stars and "0.0", also in the Reviews tab of a restaurant. The review count stays "0", which is true |
| Demo label | on the large photo when the row has `is_demo = true` |
| Unavailable label | on the large photo of a dish with `is_available = false` |
| Mobile header | names the cities the app has loaded instead of four fixed ones: as many whole names as fit in 34 characters |
| Own review | signed "Guest". Any other unknown author stays "RESTO member" |

The labels depend on the data, not on the mode. The built-in demo data has none of these flags and every item in it is rated, so
demo pages did not change.

Code: `components/restaurant/RestaurantStats.tsx`, `components/restaurant/RestaurantTabs.tsx`, `components/dish/DishStats.tsx`,
`components/reviews/ReviewCard.tsx`, `components/layout/AppShell.tsx`, `lib/format.ts` (`cityLine`), and the two pages in
`app/restaurant/[slug]/` and `app/dish/[id]/`.

## 3. 4D-3: build mode lock

**Why.** In a demo build `/`, `/feed` and `/rewards` are static. Started with Supabase settings, such a build used to show demo
restaurants on Discover and Supabase data in Search.

**How it works**

1. `next.config.mjs` works out the mode at build time and compiles it into the build as a marker (`RESTO_BUILD_DATA_SOURCE`).
2. When the build runs, `instrumentation.ts` compares the marker with the mode the runtime settings select
   (`buildModeProblem` in `lib/config.ts`).
3. If they differ, or the marker is missing or unknown, the build refuses to run.

| Build | Runtime settings select | Result |
|---|---|---|
| demo | demo | starts |
| Supabase | Supabase | starts |
| demo | Supabase | refused |
| Supabase | demo, nothing, or Supabase without permission | refused |
| demo | Supabase without permission | starts on demo data and logs one message, as before |

"Permission" is the rule in [STEP4C.md](STEP4C.md#2-demo-mode-and-supabase-mode): `RESTO_ENVIRONMENT=development` or
`RESTO_SUPABASE_PRODUCTION_ENABLED=true`. A variable called `RESTO_BUILD_DATA_SOURCE` in the environment changes nothing.

**Where it runs**

| Place | When | Refusal |
|---|---|---|
| Node.js server | once, at startup | the process ends with exit code 1 |
| Middleware | before a request that the middleware handles | the request fails with HTTP 500; middleware cannot end the process |

Next.js builds the second check into the middleware by itself. `middleware.ts` has no code for it, but **the file must stay**:
without it that check disappears. Middleware handles pages and their data requests. It does not handle `/_next/static`,
`/_next/image`, `/favicon.ico` or addresses that end in `.svg`, `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp` or `.ico`.

**If a start is refused** the log says:

```
[resto] Refusing to run: this build is made for "demo" data, but the runtime settings select "supabase". Rebuild with the same RESTO_* settings you start with (in development, restart the server).
```

Check which mode you want, set the variables for it, run the build again and start it with the same variables. The message
contains only the two modes, never a key or URL.

## 4. Limits of the lock

- **It does not check which Supabase project is used.** It compares two modes, nothing else. The project URL and anon key are
  fixed in the build by `NEXT_PUBLIC_*`. Only the live suite checks a project's identity ([Live Guard](STEP4C.md#4-live-guard-rules-and-limits)).
- **The port can be open for about 0.3 seconds.** Next.js opens it before it runs any app code. In that time no HTTP request gets
  an answer, and the process then ends. A health check that only tests whether the port is open could be fooled, so a host must
  check for an HTTP response.
- **On a host that runs middleware separately**, the wrong mode shows up as HTTP 500 on pages, not as a missing answer.
- **A separate CDN can bypass the lock.** A page it already holds never reaches Next.js. Static pages allow shared caches to keep
  them for a year (`s-maxage=31536000`). **Clear the CDN cache whenever the mode changes.**
- **The settings must match at build and at run time**: `RESTO_DATA_SOURCE`, `RESTO_ENVIRONMENT` and
  `RESTO_SUPABASE_PRODUCTION_ENABLED` must select the same mode. One build cannot serve both modes.
- **A host may restart a refused server again and again.** The log shows the reason each time.
- **Not verified:** any real hosting platform or CDN. Everything here was measured with `next start` on one machine.

## 5. Not ready yet

**Missing in Supabase mode**

- Accounts and sign-in: every visitor is a guest.
- Saving reviews, follows, saves and points on a server: they stay in one browser. A guest's own review changes a rating only for
  that guest, so an unrated place can look rated to them.
- Feed posts, loyalty cards, rewards and photos: there is no data for them yet. `/feed` and `/rewards` open, but are mostly empty.
- The restaurant page says "0 followers", although followers are not counted yet.

**Known problems**

- React error #418 (a hydration mismatch) appears now and then on dish pages. The cause is not known; to be investigated separately.

## 6. Tests

| File | Covers |
|---|---|
| `tests/e2e-supabase/profile.spec.ts` | guest header, all five tabs, local activity, settings, reset |
| `tests/e2e-supabase/detail-pages.spec.ts` | ratings, labels, "Guest", city names in the header |
| `tests/e2e-supabase/rewards.spec.ts` | `/rewards` without restaurants, without a loyalty card, and with one (Step 5B) |
| `tests/e2e-supabase/mode-lock.spec.ts` | a Supabase build refuses demo mode |
| `tests/e2e/mode-lock.spec.ts` | a demo build refuses Supabase mode, and still starts when Supabase is not permitted |
| `tests/e2e/restaurant-dish.spec.ts` | demo detail pages show none of the new labels |
| `tests/unit/build-mode.spec.ts` | the mode rule, the comparison, the refusal in both places |
| `tests/unit/cards.spec.ts`, `tests/unit/format.spec.ts`, `tests/unit/dist-dir.spec.ts` | label rules, the city line, the build configuration |

Both `mode-lock.spec.ts` files use real builds. They check the exit code, that no request is answered, that the compiled
middleware refuses by itself, and that nothing of the lock is in the files sent to browsers.

The new tests for each step were also run on the code from before it. Those that prove a change failed there; the ones that check
unchanged behaviour passed. Demo pages from before and after 4D-2 and 4D-3 were compared: 48 pages at two widths had the same
content, and 10 screenshots per step were identical. For 4D-1 the same was done with the five profile tabs.

Totals per suite are in [STEP4C.md](STEP4C.md#3-test-suites).
