# Step 2 database tests (local only)

These files test the Step 2 migrations (`supabase/migrations/`) on a **local scratch PostgreSQL 17 server**.
They never run on Supabase.

| File | Purpose |
|---|---|
| `run_tests.sh` | Applies the migrations to scratch databases, runs the verification and test SQL, then the rollback cycle. Exits non-zero on any failure. |
| `step2_tests.sql` | Assertions (role behaviour, RLS, grants, constraints, demo isolation, URL checks, ownership). |
| `step2_verify.sql` | Read-only verification queries (sections A, A2, A3 must be PASS; B and B2 are for review by eye). Safe to run on the Development project after applying the migrations. |
| `step4_anon_privileges_report.sql` | Step 4B. Read-only, single result set: checks that `anon`/`authenticated` can read every column the app selects (and nothing it must not read), have no write privileges, and that RLS and the five public-read policies are in place. Safe to run on the Development project; `run_tests.sh` section 6 runs it on a scratch database and proves it fails on five weakened-grant mutants. |
| `bootstrap_supabase_like.sql` | **LOCAL TEST ONLY.** Creates stand-ins for the Supabase roles (`anon`, `authenticated`, `service_role`) and their default privileges. **Never run it on a Supabase project.** |

## Run

You need a scratch PostgreSQL 17 server on this machine and a superuser URL:

```
PG_URL=postgres://postgres@127.0.0.1:5433 supabase/tests/run_tests.sh
supabase/tests/run_tests.sh --self-test      # connection-guard tests only, needs no database
```

The runner **drops and creates** the databases `rt_main` and `rt_cycle`. It therefore refuses any host except
`localhost`, `127.0.0.1` and `::1`, and checks that the server itself reports a loopback address before it changes anything.

## Rollbacks

`supabase/rollbacks/` holds one down script per migration. They are not migrations: the CLI never applies them. They drop
data and are for the Development project and scratch databases only. Apply them in reverse order (0003, 0002, 0001).

## Applying the migrations to the Development project

Not done by these scripts. Follow the approved procedure: pass the Development project explicitly with
`supabase db push --remote=<DEV_REF>`, run `--dry-run` first, and do not use `--yes`. Do not write the project ref into this repository.
After the push, run `step2_verify.sql` on the Development project.
