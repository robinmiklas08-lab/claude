# Step 3 manifest (Development demo data)

Step 3 adds a Development-only demo dataset: 1 city, 6 fictional restaurants, 42 opening-hours rows, 24 dishes, 0 media. None of it is a migration,
and nothing here has been run on any Supabase project. `supabase/tests/run_tests.sh` (section 5) runs the local tests; its checksum is listed in `STEP2_MANIFEST.md`.

Verify with: `cd supabase && sha256sum -c <(grep -E "^[0-9a-f]{64}  " STEP3_MANIFEST.md | sed "s#  supabase/#  #")`

## Current checksums (sha256)

705d8a11d2258660181ab3746e83dccb911c26d7ad87fd9dfd7287e1ce80a33e  supabase/seed/README.md
8973f5b1f1b8c36b0e0b2676967cbafd2876207148095bc6cb39a20121610880  supabase/seed/step3_demo_seed.sql
88ecc921dfa7683d19f928944d99cb776d47c6ef34d1a7d498021e172bf4cdd4  supabase/seed/step3_demo_remove.sql
3c471ecdf7adadd587c3cac57d05feb57a6dad961fbd23e1d594a13cf61dc2f2  supabase/seed/step3_demo_verify_report.sql
d7e5639818ff8484e33bbc8eadefd5f0f43521a49dabece1a4120c562f5f80b9  supabase/tests/step3_demo_tests.sql

## Purpose

| File | Purpose |
|---|---|
| `supabase/seed/README.md` | documentation |
| `supabase/seed/step3_demo_seed.sql` | Development-only demo seed (atomic, guarded) |
| `supabase/seed/step3_demo_remove.sql` | removal of exactly the Step 3 records (guarded) |
| `supabase/seed/step3_demo_verify_report.sql` | read-only verification report |
| `supabase/tests/step3_demo_tests.sql` | local scratch-database tests (136 assertions) |

This manifest cannot contain its own checksum.
