# Step 5B-2A manifest (profiles)

Adds one private profile per signed-in account. Nothing here has been run on any Supabase project, and no app code uses it yet.
`supabase/tests/run_tests.sh` (section 7) runs the local tests; its checksum is listed in `STEP2_MANIFEST.md`.

Verify with: `cd supabase && sha256sum -c <(grep -E "^[0-9a-f]{64}  " STEP5_MANIFEST.md | sed "s#  supabase/#  #")`

## Current checksums (sha256)

e8d8b31c9931eddd9a26ac72f6146b84daeebf4f7d87c0d3b2e1dba7cb2da4de  supabase/migrations/20261222150004_profiles.sql
b0c72302fc93b9ef4580d649a15a803a4b949342ee09830f9869ffa22d75a9a5  supabase/rollbacks/20261222150004_profiles_down.sql
725af9722f4861a72cf67626b9f48fb8b284c5fd9c79ee8ac9a676f05770ece2  supabase/tests/bootstrap_auth_like.sql
638a1cc92182b78f677fbe8a8933fd7510eae25191e3c59be63df79ba3d806ed  supabase/tests/step5_profiles_report.sql
e22098bd159b62c272303797a0bae9aaa723a5af882f1e74c24b2ef5903110f4  supabase/tests/step5_profiles_tests.sql

## Purpose

| File | Purpose |
|---|---|
| `supabase/migrations/20261222150004_profiles.sql` | migration 0004: the `profiles` table, RLS, grants, final audit |
| `supabase/rollbacks/20261222150004_profiles_down.sql` | rollback of 0004; one statement, removes everything or nothing; stops while profiles exist unless confirmed |
| `supabase/tests/bootstrap_auth_like.sql` | local stand-in for Supabase Auth |
| `supabase/tests/step5_profiles_report.sql` | read-only report, 39 checks; compares full definitions |
| `supabase/tests/step5_profiles_tests.sql` | local scratch-database tests, 103 assertions |

This manifest cannot contain its own checksum.
