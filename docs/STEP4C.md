# Step 4C: Discover and Search on Supabase

What was built, how the two data modes differ, how the live test is protected and how to run it, and what is still open.
The guest profile, the detail pages and the build mode lock came later: see [STEP4D.md](STEP4D.md).
No project ref, key or URL belongs in this file or anywhere else in the repository.

**Status.** Discover (`/`) and Search (`/search`) are ready for Supabase mode and tested against a local stand-in.
**The live suite has passed on the real RESTO Development project: 142 of 142, read-only** ([results](#results-so-far)). Production was
not touched. Without configuration the app runs on demo data.

1. [Architecture](#1-architecture)
2. [Demo mode and Supabase mode](#2-demo-mode-and-supabase-mode)
3. [Test suites](#3-test-suites)
4. [Live Guard: rules and limits](#4-live-guard-rules-and-limits)
5. [Running the live test on Development](#5-running-the-live-test-on-development)
6. [How Production is protected](#6-how-production-is-protected)
7. [Known problems and remaining risks](#7-known-problems-and-remaining-risks)

## 1. Architecture

```
page (server) ─ lib/browser-data.ts ─ lib/repository.ts ─┬─ demo      lib/data/demo-repository.ts ─ lib/data/seed.ts
                                                         └─ supabase  lib/data/supabase-repository.ts
                                                                        ├─ supabase-columns.ts   which columns are read
                                                                        ├─ supabase-mappers.ts   row -> domain type, validated
                                                                        └─ lib/supabase/public.ts   anon client, cache, retry
```

| Principle | How it works |
|---|---|
| One switch | `lib/config.ts` decides the mode. `lib/repository.ts` is the only file that wires the Supabase repository. |
| Server only | The browser never talks to Supabase. Pages read on the server and send finished data; filtering and sorting run in the browser on that data. |
| Read only | The Supabase repository only reads. `createReview` rejects. Only the public anon key is used. |
| Named columns | Never `select('*')`. The demo seed columns (`rating_seed`, `review_count_seed`, `follower_count_seed`) are never requested. |
| Fail loudly | A failed query or an unexpected row throws. Supabase mode never falls back to demo data. |
| Honest ratings | A rating shows only when `review_count > 0`; otherwise cards and detail pages say "No ratings yet". Without any rated item, rating filters and sorts are disabled. |
| Honest labels | Rows with `is_demo = true` carry a "Demo" badge on their card and on their own page, and the Discover and Search lists say "Demo data: fictional restaurants". |

**Cache.** Each Supabase read is cached by Next.js for 60 seconds and shared by all visitors and pages. If a refresh fails,
the last good data stays in use.

**Failures.** One attempt may take 6 seconds. A network error or a 502, 503, 504 or 520 is retried once after 250 ms;
timeouts and other statuses are not retried. After that the visitor sees an error page with HTTP 500:

- cities cannot be read: full-page error (`app/global-error.tsx`), because the root layout needs them;
- restaurants or dishes cannot be read: error inside the normal page (`app/error.tsx`) with "Try again".

The visitor and the browser console get only a digest: no URL, key or backend message. The **server log** also records the failed
table, the error code and the first 200 characters of the database's error message, but not the key. Empty tables are an empty
state, not an error.

## 2. Demo mode and Supabase mode

| | Demo (default) | Supabase |
|---|---|---|
| Switched on by | nothing, or any value other than `supabase` | `RESTO_DATA_SOURCE=supabase` **and** (`RESTO_ENVIRONMENT=development` or `RESTO_SUPABASE_PRODUCTION_ENABLED=true`) |
| Data | `lib/data/seed.ts` | `cities`, `restaurants` (with cuisine, city and hours), `dishes` |
| Rendering of `/` | static, made at build time | per request, on 60 s cached data |
| Network | no Supabase traffic | server to Supabase only |
| Ratings | example ratings from the seed data | real reviews only; none exist yet |
| Photos | Unsplash | none yet (placeholder) |
| Demo badge | not shown | shown on the cards and pages of `is_demo` rows |
| Profile | the demo user | a guest |
| Opening hours | visitor's clock | restaurant's own timezone |
| Users, reviews, posts, rewards | seed data | empty; no backend yet |
| Browser storage key | `resto:state:v1` | `resto:state:supabase:v1` |
| First visit | example saves, follows and points | everything empty |
| Default city | Tallinn | first city by name |

The two modes never read or change each other's browser storage.

If Supabase is requested but not allowed, a demo build stays on demo data and logs one message; a Supabase build refuses to
start. If it is allowed but the URL or key is missing, it fails instead of guessing.

> **Always rebuild after changing the mode.** A build made for one mode refuses to run in the other: the server ends with exit
> code 1. The `RESTO_*` settings must select the same mode at build and at run time, and a separate CDN's cache must be cleared.
> How this works and where it stops: [STEP4D.md](STEP4D.md#3-4d-3-build-mode-lock).

### Page by page in Supabase mode

| Page | State |
|---|---|
| `/`, `/search` | Ready |
| `/restaurant/[slug]`, `/dish/[slug or id]` | Ready for catalogue data, with "No ratings yet", Demo and Unavailable labels. Reviews and posts have no backend; restaurants show "0 followers" |
| `/feed`, `/rewards` | Open, but have no posts, loyalty cards or rewards. No restaurant has a loyalty programme, so `/rewards` says "No wallet cards yet" instead of showing wallet buttons |
| `/profile` | Works as a guest profile: activity from this browser only, no account |

## 3. Test suites

| Suite | Command | Talks to | Tests |
|---|---|---|---|
| Types | `npm run lint` | nothing | – |
| Unit | `npm run test:unit` | loopback only | 208 (84 for the guard) |
| Demo | `npm run test:e2e:build` | the app on demo data; the browser also loads Unsplash and Google Fonts | 87, and 1 skipped |
| Stub | `npm run test:e2e:stub` | a local stand-in for Supabase with a fake key; the browser also loads Google Fonts | 223, and 1 skipped |
| **Live** | see [section 5](#5-running-the-live-test-on-development) | **RESTO Development, read-only** | 142 |

- Browser suites run at 390 px and 1440 px. The skipped tests are deliberate: each applies to one size only.
- The Demo and Stub suites need internet access for images and fonts. Offline, 8 `/feed` hydration tests (Demo) and the
  2 "no console errors" tests (Stub) fail on "Failed to load resource". That is the network, not the app.
- The Stub suite takes about 8 minutes. One test waits for the 60 s cache to expire.
- A suite needs a build made for its own mode. If `.env.local` selects Supabase, `npm run test:e2e:build` makes a Supabase build
  and the Demo suite's server refuses to start. Use `RESTO_DATA_SOURCE=demo npm run test:e2e:build`.
- Ports: 3100 demo, 3101 stub app, 3291 stub, 3102 live app. Build folders: `.next`, `.next-stub`, `.next-live`.
- The live suite has no npm script and is part of no other suite, so it cannot be started by accident.

## 4. Live Guard: rules and limits

`tests/e2e-live/live-guard.mjs` stands between the live suite and any real project. Each step runs only if the one before
it passed, and every refusal stops the run. Messages name the broken rule, never a ref, URL or key.

| Step | What is checked | Network |
|---|---|---|
| 1. Environment | the rules below, including everything Next.js would load from `.env*` files | none |
| 2. Fingerprint | one GET: every visible restaurant and its city must have `is_demo = true`, `parnu-demo` must be there, fewer than 1000 rows | one read |
| 3. App | builds and starts the app in `.next-live` with the server network locked | catalogue reads |
| 4. Browser | each test runs in a locked browser and fails if anything had to be blocked | app on `127.0.0.1` |

**Environment rules**

- `RESTO_E2E_SUPABASE_LIVE=1`, `RESTO_ENVIRONMENT=development` and `RESTO_DATA_SOURCE=supabase`, exactly.
- `RESTO_SUPABASE_PRODUCTION_ENABLED` is not set.
- `RESTO_E2E_DEV_PROJECT_REF` is the real Development project. Its SHA-256 hash is pinned in the code.
- `RESTO_E2E_FORBIDDEN_PROJECT_REFS` is present and names Production (also checked by hash).
- The URL is exactly `https://<development ref>.supabase.co`.
- The key is a public one: `sb_publishable_…`, or a JWT with role `anon` for the same project.
- No variable, whatever its name, holds a service-role or `sb_secret_` key or refers to a forbidden project.

**Server lock.** Only GET and HEAD of `cities`, `restaurants` and `dishes` on the Development host get out, only through
`fetch`, and redirects are refused. Direct `http`, `https`, `http2`, `net`, `tls`, UDP, WebSocket and worker threads are blocked.

**Browser lock.** Chromium can reach `127.0.0.1` only. Writes, redirects, other hosts, WebSockets, workers, shared workers,
service workers, WebRTC and WebTransport are blocked and make the test fail. One known request is blocked without failing the
test: the Google Fonts stylesheet that the layout asks for. Live tests therefore run with fallback fonts.

**What the guard cannot do**

- It prevents mistakes, not hostile code. Other programs (such as `curl`), native addons, Node internals and a child process
  started without `NODE_OPTIONS` are outside the server lock. The database's own rights and Row Level Security are the last line.
- It reads a JWT's role and project but does not verify the signature. A `sb_publishable_` key does not name its project;
  there the exact URL protects.
- The fingerprint sees only what an anonymous visitor sees.
- The browser lock depends on Chromium switches. If an update breaks one, the tests of the lock are expected to fail.

**If the Development project is ever replaced**, its pinned hash (`PINNED_REFS.development`) must be updated in a reviewed
change: `printf %s "$DEV_REF" | sha256sum`. Never write the ref itself. Do not remove or change the Production hash unless
Production itself is replaced.

## 5. Running the live test on Development

Run it only after the project owner has explicitly approved that run. An earlier approval does not cover the next one.

### Before you start

- The branch is committed, and `npm run lint`, `npm run test:unit` and `npm run test:e2e:stub` pass.
- Development has the Step 2 migrations and the Step 3 demo seed, and holds demo data only.
- You are on your own machine, in the repository root, with Node 22. Dependencies are installed (`npm ci`) and so is the
  browser (`npx playwright install chromium`).
- Port 3102 is free.
- `.env.local` has no service-role key, database URL or Production value. The guard reads that file too.
- From the Supabase dashboard you have the Development ref, the Production ref (needed only to forbid it) and the Development
  **anon / publishable** key. You never need the service-role key, the database password or an access token.

Never paste these values into a chat, an issue, a commit or a screenshot.

### 1. Set the values in a separate shell

They then exist only until you close that shell. Run the first four lines **one at a time**: pasted together, each `read`
would swallow the line after it. The key is not shown while you paste it.

```bash
bash
read -r  -p "Development ref: " DEV_REF
read -r  -p "Production ref (to forbid it): " PROD_REF
read -rs -p "Development anon key: " ANON_KEY; echo
```

Then paste this block as a whole:

```bash
export RESTO_E2E_SUPABASE_LIVE=1
export RESTO_ENVIRONMENT=development
export RESTO_DATA_SOURCE=supabase
export RESTO_E2E_DEV_PROJECT_REF="$DEV_REF"
export RESTO_E2E_FORBIDDEN_PROJECT_REFS="$PROD_REF"
export NEXT_PUBLIC_SUPABASE_URL="https://$DEV_REF.supabase.co"
export NEXT_PUBLIC_SUPABASE_ANON_KEY="$ANON_KEY"
```

### 2. Dry run: no network, no build

```bash
node tests/e2e-live/live-guard.mjs check
npx playwright test -c playwright.supabase-live.config.ts --list
```

The first must print `Live guard: every environment rule passed`, the second must list 142 tests. Otherwise stop here.

### 3. The live run

This is the first command that contacts Supabase.

```bash
npx playwright test -c playwright.supabase-live.config.ts
```

It checks the environment again, reads the fingerprint, builds the app, runs the tests and removes `.next-live`. Expect a few
minutes and `142 passed`. The rehearsal against a local stand-in sent about 100 requests in total, all of them GET.

**What the 142 tests are** (71 tests, each at 390 px and 1440 px)

| Tests | What they check |
|---|---|
| 7 on the lists | rules for any demo catalogue: labels, no "0.0", the same places in list and map, no key or address in the page, fallback fonts |
| 6 on the lists against the seed | exactly the 6 restaurants and 24 dishes; search by restaurant, by dish and without a match |
| 6 restaurant pages | name, cuisine, address, price level, texts, opening hours, and the menu with prices, order and links |
| 24 dish pages | name, description, price, category, restaurant link; "Unavailable" on the sea buckthorn panna cotta only |
| 3 unknown addresses | an unknown restaurant, dish name and dish id each give the 404 page |
| 25 on the browser lock | the lock itself; these use no catalogue data |

- Expected values are read from `supabase/seed/step3_demo_seed.sql`. If Development was changed on purpose since the seed, these
  tests fail. Record it and decide what is right; do not edit the expectations just to pass.
- **Ratings.** The lists and every detail page must say "No ratings yet" and never "0.0"; detail pages also show 0 reviews. In
  the visible page, the HTML and the RSC payload no seed column and no seeded rating, review count or follower count may appear.
  Every rating and count must be 0, so these tests must be revised once Development has real reviews or followers.
- **Opening hours are proven only in part.** The page shows "Closed" both for a day marked closed and for a day whose row is
  missing. The tests therefore prove the 38 rows with opening times, but not that the 4 rows for closed days exist. All 42 rows
  can only be confirmed in the database, for example with `supabase/seed/step3_demo_verify_report.sql`.
- Failing connections are not tested here. The Stub suite covers them.

### 4. Afterwards

```bash
exit                              # closes the shell and forgets the values
ls -d .next-live 2>/dev/null      # should print nothing; if the run was killed, delete the folder
git status --short                # should print nothing
```

### If it refuses or fails

| Message | Meaning and next step |
|---|---|
| `… is missing`, `must be exactly …` | A variable is missing or wrong. Correct it and repeat step 2. |
| `is not the RESTO Development project` | Wrong ref. Check which project is open in the dashboard. |
| `refers to a forbidden project`, `does not name the Production project` | A Production value is in the wrong place, or the two refs are swapped. Close the shell and start again. |
| `must not be set`, `holds a service-role key`, `holds a Supabase secret key` | A privileged key is in the shell or in `.env*`. Remove it from there. |
| `fingerprint read failed` | Network problem, wrong key or paused project. HTTP 401 means the key was not accepted. |
| `shows data that is not demo data` | **Stop.** Development holds something that is not demo data. |
| `demo city is missing`, `shows no restaurants` | The demo seed is missing or not visible. |
| A test named after a restaurant or dish | Development differs from the seed file, or the page shows it wrongly. Record which value. |
| `script errors` with `React error #418` | The known problem from [section 7](#7-known-problems-and-remaining-risks). Record it; it does not concern the data. |
| `what the browser lock blocked` in a test | The app tried something the live suite forbids. Treat it as a finding. |
| Any other failed test | Real data or RLS differs from the stand-in. Record it. |

Never loosen a guard rule or a test to make a run pass.

### Results so far

The project owner ran the suite on their own computer against the real **RESTO Development** project and reported these results:

| Run | Result | Notes |
|---|---|---|
| 1 | 140 passed, 2 failed | One test of the browser lock, at both widths. The WebRTC switch had no effect in the headless browser that Playwright uses by default. The test page is local, so this did not concern the data. Fixed in commit `01b739f` |
| 2, after the fix | **142 passed** | – |

- **Read-only.** The tests only read the catalogue. The server lets nothing but GET and HEAD reach `cities`, `restaurants` and
  `dishes`, and a test fails if its page tries to write.
- **Production was not touched.** The suite accepts the Development project only ([section 6](#6-how-production-is-protected)).
- **Not proven by these runs:** that the database itself refuses writes (no test tries one there), that the four closed-day opening-hours rows exist, and
  `/feed`, `/rewards` and `/profile`, which the live suite does not open.

## 6. How Production is protected

1. **The app** ignores `RESTO_DATA_SOURCE=supabase` outside development unless `RESTO_SUPABASE_PRODUCTION_ENABLED` is exactly
   `true`. Leave it unset until launch (Step 17). This switch allows Supabase mode; it does not check which project is used.
   The [build mode lock](STEP4D.md#3-4d-3-build-mode-lock) adds that a demo build cannot be turned into a Supabase site by
   changing variables, or the other way round. It compares modes only and does not check the project either.
2. **The live suite** accepts one project, by pinned hash. Swapping variables, emptying the forbidden list or leaving
   Production off it is refused. Only a code change could make Production the target.
3. **A trace of Production in any variable** (URL, key or `DATABASE_URL`, in any letter case) is refused, even when all else is right.
4. **The database**: anonymous visitors have no write rights in the migrations, and RLS hides unpublished rows. The seed scripts
   refuse to run unless the database marks itself as `development`.
5. **The repository** holds no project ref, URL or key. Unit tests check the application source and the live suite for them.

Checked with real refs, fake keys and no network: 9 ways of bringing Production in were all refused, by both the guard and
the Playwright config.

## 7. Known problems and remaining risks

**Problems found**

| Problem | Effect | When |
|---|---|---|
| Feed and rewards pages are not adapted | Empty sections | Later step |
| Restaurant pages show "0 followers" | Followers are not counted yet, so this is not a real number | Later step |
| React error #418 (a hydration mismatch) appears now and then on dish pages | Cause unknown | To be investigated separately |

Solved in Step 4D: the `/profile` error, "0.0" for unrated items, missing Demo labels on detail pages, and mixed demo and
Supabase data after a mode change. Solved in Step 5B: `/rewards` answered HTTP 500 without a published restaurant, and its wallet
buttons failed silently for a restaurant without a loyalty programme. A separate CDN can still serve old pages until its cache is cleared ([STEP4D.md](STEP4D.md)).

**Not verified yet**

- The live runs only read the published catalogue ([results](#results-so-far)). They do not show that RLS hides unpublished rows or that
  the database refuses writes. The local database tests in `supabase/tests/` cover both.
- The 60 s cache was tested with `next start` on one machine. A hosted platform may behave differently.
- The build mode lock was not tested on a hosting platform or behind a CDN ([its limits](STEP4D.md#4-limits-of-the-lock)).
- The city centre of Pärnu is approximate. Maa-amet verification is required before Step 15.

**Accepted for now**

- While cities cannot be read, one visit causes about 3 backend attempts (6 with retries), because Next.js renders the root
  layout again and failed reads are not cached.
- A list that reaches 1000 rows fails on purpose instead of being cut off. Paging is needed before the catalogue gets that big.
- A visitor up to 150 km from a city is treated as being near it.
- The migrations let anonymous visitors read the seed columns directly through the Supabase API. The app never requests them.
- A visitor's own review is stored in their browser and counted only for them. In Supabase mode it can make a restaurant look
  rated to that one visitor.
- Post ages in the feed can be off by up to an hour around daylight-saving changes.
- `.next-live` contains the public URL and anon key while a live run is active, and stays behind if the run is force-killed.
