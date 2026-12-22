# Step 2 manifest (repository layout)

Source: the independently reviewed RESTO Step 2 Revision 5 file set. The SQL logic is unchanged. Differences from Revision 5:
the three migrations have updated header comments; `run_tests.sh` has updated paths and filenames; the rollbacks are renamed;
`config.jsonc`, `tests/README.md` and `tests/step2_verify_report.sql` are new. Nothing here has been applied to any Supabase project.

Step 3 addition (after Revision 5): `tests/run_tests.sh` gained section 5 for the Step 3 demo-data tests. The Step 3 files themselves are listed in `STEP3_MANIFEST.md`.

Step 4B addition: `tests/step4_anon_privileges_report.sql` is new (read-only anon privilege report for the app's catalogue queries), `tests/run_tests.sh` gained section 6 (runs the report and five weakened-grant mutants on scratch databases) and `tests/README.md` lists the report. No migration, rollback or Step 3 file changed.

Step 5B-2A addition: `tests/run_tests.sh` gained section 7 (profiles), its schema fingerprint no longer skips functions without explicit privileges or settings and now covers views and the write check of policies, and `tests/README.md` describes it. The new files are listed in `STEP5_MANIFEST.md`. No Step 2, 3 or 4 migration, rollback, test or report changed.

Verify with: `cd supabase && sha256sum -c <(grep -E "^[0-9a-f]{64}  " STEP2_MANIFEST.md | sed "s#  supabase/#  #")`

## Current checksums (sha256)

519e982afed1169f60ea9c184a173b53ed5a061ad53181cca1eb71511d707e3c  supabase/config.jsonc
9cd5316e791e25b46ed3c57a979e0c1b593604ae398b1307b1df11e9e6b08bb2  supabase/migrations/20261221140001_foundation.sql
0af1d038b3b7f90780155ed9b5856e6b8c1753c390a645e133e93d3d9e75f428  supabase/migrations/20261221140002_places.sql
28cc4f61a2a19d9fffe0eac334180b2e1dca468e9aca06dab5f0a0748b91e0e6  supabase/migrations/20261221140003_media.sql
df7132661ca191844540dde761119bbbdfe63b111af9dfa5f910e42263481109  supabase/rollbacks/20261221140001_foundation_down.sql
caf0dbe183cf5c09d69f2308def383aec86aad5447eef5fb781ac3a38e191a58  supabase/rollbacks/20261221140002_places_down.sql
bb29ba38fbd464449b34ba75825f5c76aeb4a74007d8d9a2fb453b46200a34d6  supabase/rollbacks/20261221140003_media_down.sql
30ae4fdedece2be0014381de594f47e7d7248201bcd211986930dc551b2792e9  supabase/tests/README.md
720c675ff8706302da8dcde3f1cb67ac492caecdbdfde7144e11a32809686d96  supabase/tests/bootstrap_supabase_like.sql
e37cdf41d43e816a5d5c331539c61d11687a83f7c260d3a30343e3c3b7e0368f  supabase/tests/run_tests.sh
825cc750f69fc466aabfb99610b3a7f4b7871ce2a03e729f560474c6392a49e2  supabase/tests/step2_tests.sql
a0505afe7267b4f2ea627e4ebf68c0b0741c65fc889e8c3d257ba335158270e5  supabase/tests/step2_verify.sql
d6d5cac2be2dfbfb3338d3058f3bead27389055d760668bf31c0b26da902f35e  supabase/tests/step2_verify_report.sql
e677cf7e6b7173332d30305de6415af381ede66d807ff578fa2f484536e83b53  supabase/tests/step4_anon_privileges_report.sql

## Relation to the approved Revision 5 files

| Repository file | Revision 5 file | Revision 5 sha256 | Change |
|---|---|---|---|
| `supabase/config.jsonc` | (none) | | new (minimal CLI config) |
| `supabase/migrations/20261221140001_foundation.sql` | `0001_foundation.sql` | `53de114c7202477dabdc6e6eaf945c6998e87ea9f68f4d9dd0af7b4316210261` | header comment only |
| `supabase/migrations/20261221140002_places.sql` | `0002_places.sql` | `718c606a54776ca1e89454860e507a6d48a66d45054064f86437ee8ddee6e6d4` | header comment only |
| `supabase/migrations/20261221140003_media.sql` | `0003_media.sql` | `d004acebc19ac1cc88c68994da91e2ef0018289a22778e49ec270586af5af4aa` | header comment only |
| `supabase/rollbacks/20261221140001_foundation_down.sql` | `0001_down.sql` | `df7132661ca191844540dde761119bbbdfe63b111af9dfa5f910e42263481109` | renamed only |
| `supabase/rollbacks/20261221140002_places_down.sql` | `0002_down.sql` | `caf0dbe183cf5c09d69f2308def383aec86aad5447eef5fb781ac3a38e191a58` | renamed only |
| `supabase/rollbacks/20261221140003_media_down.sql` | `0003_down.sql` | `bb29ba38fbd464449b34ba75825f5c76aeb4a74007d8d9a2fb453b46200a34d6` | renamed only |
| `supabase/tests/README.md` | (none) | | new |
| `supabase/tests/bootstrap_supabase_like.sql` | `bootstrap_supabase_like.sql` | `720c675ff8706302da8dcde3f1cb67ac492caecdbdfde7144e11a32809686d96` | byte-identical |
| `supabase/tests/run_tests.sh` | `run_tests.sh` | `5a8a714a6b23509daa6b72b3c715e639b3f1252c3fc7c91f12253b37d75ee458` | paths and filenames only (relation to Revision 5). Changed after Step 2: sections 5 (Step 3 demo-data tests), 6 (Step 4B privilege report) and 7 (Step 5B-2A profiles) were added, so the checksum in this column is the Revision 5 one and differs from the current checksum in the list above |
| `supabase/tests/step2_tests.sql` | `step2_tests.sql` | `825cc750f69fc466aabfb99610b3a7f4b7871ce2a03e729f560474c6392a49e2` | byte-identical |
| `supabase/tests/step2_verify.sql` | `step2_verify.sql` | `a0505afe7267b4f2ea627e4ebf68c0b0741c65fc889e8c3d257ba335158270e5` | byte-identical |
| `supabase/tests/step2_verify_report.sql` | (none) | | new: read-only single-result-set version of `step2_verify.sql` (columns section, check_name, actual_value, status; 18 automatic PASS/FAIL checks plus B/B2 REVIEW rows) for the Supabase SQL Editor |
| `supabase/tests/step4_anon_privileges_report.sql` | (none) | | new (Step 4B): read-only anon privilege report for the catalogue queries; 48 automatic PASS/FAIL checks plus REVIEW rows |

This manifest cannot contain its own checksum.
