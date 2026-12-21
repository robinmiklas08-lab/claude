# Step 3: Development demo data

**All data here is fictional.** The restaurants do not exist, their addresses and coordinates are synthetic, and the
ratings, review counts and follower counts are demo values. This data is for the **Development** project only.
It must never reach Production.

| File | Purpose |
|---|---|
| `step3_demo_seed.sql` | Creates the demo data: 1 city (`parnu-demo`, Pärnu), 6 restaurants, 42 opening-hours rows, 24 dishes, 6 cuisines, 0 media. |
| `step3_demo_remove.sql` | Removes exactly those records again (cuisines are kept). |
| `step3_demo_verify_report.sql` | Read-only report in one result set (`section`, `check_name`, `actual_value`, `status`). 22 automatic checks must be PASS; section B rows are REVIEW. |

These are **not migrations**. They are not in `supabase/migrations/`, `supabase db push` never applies them, and the CLI
config has no seed setting. Do not move them there.

## Dataset

| Restaurant (fictional) | Cuisine | Price level | Open |
|---|---|---|---|
| Tide & Timber | Seafood | 3 | Tue-Sun 12:00-22:00 |
| Dune Bakery | Bakery & café | 1 | daily 08:00-18:00 |
| Rye Street Kitchen | Estonian | 2 | Mon-Sat 11:00-21:00 |
| Paper Lantern | Japanese | 3 | Tue-Sun 17:00-22:00 |
| Harbour Pizza Works | Italian | 2 | daily 12:00-22:00 |
| Green Pier | Vegetarian | 2 | Wed-Mon 10:00-20:00 |

Four dishes each (24 in total, all five categories, one dish unavailable). Descriptions are English. There are no
websites, e-mail addresses or phone numbers. Addresses read "Demo tänav N (fictional address)".

The city centre (58.386, 24.497) is approximate and **not verified**; Maa-amet verification is still required before Step 15.
Restaurant coordinates are synthetic points near that centre and say nothing about any real place.

Ratings and follower counts live only in `rating_seed`, `review_count_seed` and `follower_count_seed`, which the schema
allows on demo rows only. The real `rating_avg`, `review_count` and `follower_count` stay empty.
**Step 4 requirement:** the app must show a clear "Demo" label for rows with `is_demo = true` and never present those
seed values as real statistics.

## Identity

Every row has a fixed UUID (`3c17a000-0000-4000-8000-0000000000NN`: city 001, restaurants 101-106, dishes 201-224,
cuisines 301-306), a stable slug (`parnu-demo`, `demo-...`) and, for restaurants and dishes, `legacy_key = 'step3:<slug>'`.
Every row has `is_demo = true`; the schema enforces that a restaurant matches its city and a dish its restaurant.

## Safety

Both scripts are one `DO` statement, so they are atomic. Before the first write or delete they check, in order:

1. `current_user = 'postgres'`.
2. `public.app_environment` has exactly one row and its name is `development`. A missing row or any other value aborts.
3. `session_replication_role = 'origin'` and the 5 demo guard triggers are enabled.
4. **Identity (seed and removal):** every existing row that matches a Step 3 id, slug or legacy_key must match all of
   them (fixed UUID, slug, legacy_key, `is_demo`, correct parent). A single mismatch aborts everything.
5. **Unexpected records:** extra dishes, any media row, or extra restaurants under Step 3 records abort the script.
   **Seed only:** an existing Step 3 restaurant that is not published, or is archived or suspended, and an archived Step 3 dish
   also abort the seed. The seed never restores or changes lifecycle state; to reset, run `step3_demo_remove.sql`, then the seed.
6. **Removal only:** every foreign key that points at cities, restaurants or dishes is inspected. A row in any other
   table that would be deleted or blocked aborts the removal before the first DELETE, so no cascade can reach foreign data.
   After deleting, the number of removed rows must equal the number found beforehand, or everything rolls back.

Independently of these scripts, the database refuses demo rows while the marker says `production`
(trigger `assert_demo_allowed`). The marker is set to `development` by hand on the Development project only and
never by a migration or by these scripts. **Never set it on Production.**

A second seed run changes nothing: rows are updated only when their content differs, so `updated_at` stays put.
A seed run restores drifted content (name, description, price, hours and so on) of Step 3 rows. It never changes id, slug,
legacy_key, `is_demo`, parents, or the lifecycle columns `status`, `published_at`, `suspended_at` and `archived_at`.

Cuisines have no `is_demo` column, so they are shared reference data: missing ones are added, existing ones are reused
untouched, and removal keeps them.

## Run it (Development project only; this is done by hand and is not part of any script)

1. Local gate first: `PG_URL=postgres://postgres@127.0.0.1:5433 supabase/tests/run_tests.sh` must end with `ALL CHECKS PASSED`.
2. In the Supabase dashboard, confirm you are on the **RESTO Development** project and that `select name from public.app_environment` returns `development`.
3. Paste `step3_demo_seed.sql` into the SQL Editor and run it. A guard failure shows `STEP3 ABORT: ...` and leaves the database unchanged.
   The editor may not display the `NOTICE` line; use the report to confirm.
4. Run `step3_demo_verify_report.sql`. The first row must be `SUMMARY ... 22 of 22 PASS`. Review the REVIEW rows by eye.
5. To remove the demo data later, run `step3_demo_remove.sql`, then the report (expect FAIL rows for the missing data).

## Local tests

`supabase/tests/run_tests.sh` (section 5) builds a scratch database `rt_step3` on a loopback-only PostgreSQL server, applies the
migrations and runs `supabase/tests/step3_demo_tests.sql`: the seed twice, the report, every identity and unexpected-record
case for both scripts, the dependent-table cases for removal, the production-marker and role cases, the anon and
authenticated reads, removal twice and the seed again. It then runs the Step 2 verification on the seeded data, the
report, the removal, and the Step 2 rollbacks. They never touch Supabase.
