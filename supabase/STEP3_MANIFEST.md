# Step 3 manifest (Development demo data)

Step 3 adds a Development-only demo dataset: 1 city, 6 fictional restaurants, 42 opening-hours rows, 24 dishes, 0 media. None of it is a migration,
and nothing here has been run on any Supabase project. `supabase/tests/run_tests.sh` (section 5) runs the local tests; its checksum is listed in `STEP2_MANIFEST.md`.

Verify with: `cd supabase && sha256sum -c <(grep -E "^[0-9a-f]{64}  " STEP3_MANIFEST.md | sed "s#  supabase/#  #")`

## Current checksums (sha256)

c302e988e3db0540d7bd2d487c477f0c97cb878b245ca765d1a844b58bea6325  supabase/seed/README.md
772c3ce2464bbf576d3dd35821405fc489240535c413566274898714984a6428  supabase/seed/step3_demo_seed.sql
88ecc921dfa7683d19f928944d99cb776d47c6ef34d1a7d498021e172bf4cdd4  supabase/seed/step3_demo_remove.sql
3c471ecdf7adadd587c3cac57d05feb57a6dad961fbd23e1d594a13cf61dc2f2  supabase/seed/step3_demo_verify_report.sql
52e8350adeb91fd67cd29558f0b2cd8d0ea0a0fe38eb5474b721c737e213f424  supabase/tests/step3_demo_tests.sql

## Purpose

| File | Purpose |
|---|---|
| `supabase/seed/README.md` | documentation |
| `supabase/seed/step3_demo_seed.sql` | Development-only demo seed (atomic, guarded) |
| `supabase/seed/step3_demo_remove.sql` | removal of exactly the Step 3 records (guarded) |
| `supabase/seed/step3_demo_verify_report.sql` | read-only verification report |
| `supabase/tests/step3_demo_tests.sql` | local scratch-database tests (143 assertions) |

This manifest cannot contain its own checksum.
