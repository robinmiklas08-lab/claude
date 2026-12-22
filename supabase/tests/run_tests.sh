#!/usr/bin/env bash
# LOCAL TEST RUNNER. It DROPS and CREATES scratch databases, so it only ever talks to a database on this machine.
# Needs a scratch PostgreSQL 17 server and a superuser URL. Exit status 0 only if EVERYTHING passed.
#   PG_URL=postgres://postgres@127.0.0.1:5433 ./run_tests.sh
#   ./run_tests.sh --self-test        runs only the connection-guard tests (needs no database)
set -Eeuo pipefail
export PGOPTIONS='-c client_min_messages=warning'
trap 'rc=$?; echo "RUNNER FAILED (exit $rc) at line $LINENO: $BASH_COMMAND" >&2; exit $rc' ERR

# ---------------------------------------------------------------------------------------------
# Connection guard. Accepts exactly: postgres[ql]://[userinfo@]HOST[:port] with HOST one of
# localhost, 127.0.0.1, ::1 (written [::1] in a URL). Anything it cannot parse with certainty is rejected:
# no path, no query string (it could carry host=/hostaddr=), no fragment, no percent-escapes, no commas
# (multi-host lists), no whitespace or control characters, no key=value strings, no unix-socket URLs.
# Prints the validated host on success.
# ---------------------------------------------------------------------------------------------
validate_pg_url() {
  local url=$1 rest userinfo hostport host port
  local re_plain='^([^]:[]+)(:([0-9]{1,5}))?$'
  [[ -n $url ]] || return 1
  [[ $url != *[[:space:]]* && $url != *[[:cntrl:]]* ]] || return 1
  case $url in
    postgres://*)   rest=${url#postgres://} ;;
    postgresql://*) rest=${url#postgresql://} ;;
    *) return 1 ;;
  esac
  case $rest in */*|*\?*|*'#'*|*%*|*,*|*\\*|*\'*|*'"'*) return 1 ;; esac
  local ats=${rest//[^@]/}
  [[ ${#ats} -le 1 ]] || return 1
  hostport=${rest##*@}
  if [[ $hostport =~ ^\[([0-9A-Fa-f:]+)\](:([0-9]{1,5}))?$ ]]; then
    host=${BASH_REMATCH[1]}; port=${BASH_REMATCH[3]}
  elif [[ $hostport =~ $re_plain ]]; then
    host=${BASH_REMATCH[1]}; port=${BASH_REMATCH[3]}
  else
    return 1
  fi
  if [[ -n $port ]]; then [[ $((10#$port)) -ge 1 && $((10#$port)) -le 65535 ]] || return 1; fi
  host=${host,,}
  case $host in localhost|127.0.0.1|::1) printf '%s\n' "$host" ;; *) return 1 ;; esac
}

# Guard self-test: parsing cases, plus end-to-end cases with a fake psql proving a rejected target runs NO psql command.
self_test() {
  local n=0 bad=0 u
  expect() { n=$((n+1)); local want=$1 url=$2 got=reject; validate_pg_url "$url" >/dev/null 2>&1 && got=allow
    if [[ $got != "$want" ]]; then bad=$((bad+1)); echo "  GUARD TEST FAILED: expected $want for [$url], got $got" >&2; fi; }
  for u in 'postgres://postgres@127.0.0.1:5433' 'postgres://postgres@127.0.0.1' 'postgresql://postgres@localhost:5433' \
           'postgres://postgres@LOCALHOST:5433' 'postgres://localhost' 'postgres://u:p@[::1]:5433' 'postgres://[::1]' \
           'postgresql://postgres:secret@127.0.0.1:54322'; do expect allow "$u"; done
  for u in 'postgres://postgres@10.0.0.5:5432' 'postgres://postgres@8.8.8.8:5432' 'postgres://postgres@db.internal.example:5432' \
           'postgres://postgres@db.abcdefghij.supabase.co:5432' 'postgres://postgres.abcdefghij@aws-0-eu-west-1.pooler.supabase.com:5432' \
           'postgres://postgres@localhost.evil.com' 'postgres://postgres@127.0.0.1.evil.com' 'postgres://postgres@127.0.0.2' \
           'postgres://postgres@0.0.0.0' 'postgres://postgres@[::2]' 'postgres://postgres@[::ffff:10.0.0.5]' \
           'postgres://127.0.0.1@evil.com' 'postgres://a@b@127.0.0.1' 'postgres://postgres@127.0.0.1,evil.com' \
           'postgres://postgres@evil.com,127.0.0.1' 'postgres://postgres@127.0.0.1:5433?host=evil.com' \
           'postgres://postgres@127.0.0.1:5433?hostaddr=10.0.0.5' 'postgres://postgres@127.0.0.1:5433/postgres' \
           'postgres://postgres@127.0.0.1:5433#x' 'postgres://postgres@127.0.0.1:99999' 'postgres://postgres@127.0.0.1:0' \
           'postgres://postgres@127.0.0.1:abc' 'postgres://postgres@127.0.0.1:' 'postgres://' 'postgres://@:5433' 'postgres://@' \
           'postgres://postgres@[::1' 'postgres://postgres@::1' 'postgres://postgres@%31%32%37.0.0.1' 'postgres://%2Ftmp%2Fpgsock' \
           '127.0.0.1:5433' 'localhost' 'host=evil.com dbname=postgres' 'host=127.0.0.1' 'http://127.0.0.1' 'ssh://127.0.0.1' \
           'postgres://postgres@127.0.0.1:5433 ' ' postgres://postgres@127.0.0.1:5433' $'postgres://postgres@127.0.0.1:5433\n' \
           $'postgres://postgres@127.0.0.1:5433\nhost=evil.com' ''; do expect reject "$u"; done

  # End-to-end with a fake psql on PATH: records every call, never connects anywhere.
  local tmp; tmp=$(mktemp -d); mkdir "$tmp/bin"
  cat > "$tmp/bin/psql" <<'FAKE'
#!/usr/bin/env bash
echo "PGHOSTADDR=${PGHOSTADDR-unset} PGHOST=${PGHOST-unset} PGSERVICE=${PGSERVICE-unset} ARGS=$*" >> "$FAKE_LOG"
case "$*" in *inet_server_addr*) echo "${FAKE_ADDR-127.0.0.1}";; esac
case "$*" in *"drop database"*) echo "DROP-EXECUTED" >> "$FAKE_LOG";; esac
exit 0
FAKE
  chmod +x "$tmp/bin/psql"
  runner() { ( cd "$(dirname "${BASH_SOURCE[0]}")" && PATH="$tmp/bin:$PATH" FAKE_LOG="$tmp/log" "$@" ) >"$tmp/out" 2>&1; }
  e2e() { n=$((n+1)); : > "$tmp/log"; local want=$1; shift
    local rc=0; runner env RUNNER_SKIP_SELFTEST=1 "$@" "$SELF" || rc=$?
    local calls; calls=$(wc -l < "$tmp/log")
    if [[ $want == reject_no_psql ]]; then
      if [[ $rc -eq 0 || $calls -ne 0 ]]; then bad=$((bad+1)); echo "  GUARD E2E FAILED: [$*] rc=$rc psql_calls=$calls (expected non-zero and 0 calls)" >&2; fi
    elif [[ $want == abort_before_drop ]]; then
      if [[ $rc -eq 0 ]] || grep -q DROP-EXECUTED "$tmp/log" || ! grep -q "not loopback" "$tmp/out"; then bad=$((bad+1)); echo "  GUARD E2E FAILED: [$*] rc=$rc (expected abort with 'not loopback' before any drop)" >&2; fi
    elif [[ $want == control_reaches_drop ]]; then
      if ! grep -q DROP-EXECUTED "$tmp/log"; then bad=$((bad+1)); echo "  GUARD E2E FAILED: control case did not reach the drop, so the abort tests prove nothing" >&2; fi
    elif [[ $want == env_cleared ]]; then
      if [[ $calls -eq 0 ]] || grep -q "PGHOSTADDR=8.8.8.8\|PGHOST=evil\|PGSERVICE=evil" "$tmp/log"; then bad=$((bad+1)); echo "  GUARD E2E FAILED: libpq env var leaked into psql (or psql never ran)" >&2; fi
    fi; }
  e2e reject_no_psql PG_URL='postgres://postgres@10.0.0.5:5432'
  e2e reject_no_psql PG_URL='postgres://postgres@db.internal.example:5432'
  e2e reject_no_psql PG_URL='postgres://postgres@127.0.0.1:5433?host=evil.com'
  e2e reject_no_psql PG_URL='postgres://postgres.abcdefghij@aws-0-eu-west-1.pooler.supabase.com:5432'
  e2e reject_no_psql PG_URL='host=evil.com dbname=postgres'
  e2e abort_before_drop PG_URL='postgres://postgres@127.0.0.1:5433' FAKE_ADDR=10.9.9.9      # server is not loopback (e.g. PGHOSTADDR trick)
  e2e abort_before_drop PG_URL='postgres://postgres@localhost:5433'  FAKE_ADDR=203.0.113.7
  e2e control_reaches_drop PG_URL='postgres://postgres@127.0.0.1:5433' FAKE_ADDR=127.0.0.1
  e2e env_cleared       PG_URL='postgres://postgres@127.0.0.1:5433' PGHOSTADDR=8.8.8.8 PGHOST=evil PGSERVICE=evil
  rm -rf "$tmp"
  if [[ $bad -ne 0 ]]; then echo "GUARD SELF-TEST FAILED: $bad of $n cases" >&2; return 1; fi
  echo "connection guard self-test: $n cases passed"
}
SELF=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/$(basename "${BASH_SOURCE[0]}")
if [[ ${1-} == --self-test ]]; then self_test; exit $?; fi

# Libpq environment variables can redirect a connection even when the URL says localhost: clear them all.
unset PGHOST PGHOSTADDR PGPORT PGSERVICE PGSERVICEFILE PGSYSCONFDIR PGPASSFILE PGDATABASE PGUSER PGCONNECT_TIMEOUT PGSSLMODE
PG_URL=${PG_URL:-postgres://postgres@127.0.0.1:5433}
PG_HOST=$(validate_pg_url "$PG_URL") || { echo "REFUSING to run: PG_URL must be postgres://[user@]HOST[:port] with HOST one of localhost, 127.0.0.1, ::1 (no path, no query string)" >&2; exit 2; }
T=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)   # supabase/tests
MIG_DIR=$T/../migrations
DOWN_DIR=$T/../rollbacks
EXPECTED_ASSERTIONS=${EXPECTED_ASSERTIONS:-220}   # total rows in t.results; a different count is a failure
EXPECTED_VERIFY_PASS=${EXPECTED_VERIFY_PASS:-18}  # PASS rows in step2_verify.sql sections A, A2, A3
MIGRATIONS=(20261221140001_foundation 20261221140002_places 20261221140003_media)
DOWNS=(20261221140003_media_down 20261221140002_places_down 20261221140001_foundation_down)
PROFILES_MIGRATION=20261222150004_profiles   # Step 5B-2A, tested in section 7; sections 1-6 cover the catalogue without it
OUT=$(mktemp -d); trap 'rm -rf "$OUT"' EXIT

psql_db()  { local db=$1; shift; psql "$PG_URL/$db" -X -q -v ON_ERROR_STOP=1 "$@"; }   # every call stops at the first error
psql_val() { local db=$1; shift; psql "$PG_URL/$db" -X -q -At -v ON_ERROR_STOP=1 "$@"; }
fail() { echo "FAIL: $*" >&2; exit 1; }
# Last line of defence before anything destructive: the server we reached must itself be on loopback.
SERVER_ADDR=$(psql_val postgres -c "select coalesce(host(inet_server_addr()), '')") || fail "cannot query the server address"
case "$SERVER_ADDR" in 127.0.0.1|::1|"") ;; *) fail "server address $SERVER_ADDR is not loopback; nothing was changed" ;; esac
new_db() { psql_db postgres -c "drop database if exists $1" -c "create database $1" >/dev/null; psql_db "$1" -f "$T/bootstrap_supabase_like.sql"; }
apply_all() {  # one transaction per file (-1), like the Supabase CLI
  for f in "${MIGRATIONS[@]}"; do psql_db "$1" -1 -f "$MIG_DIR/$f.sql" >/dev/null || fail "migration $f"; done; }
# fingerprint <db> [regular expression for objects to leave out]
# Every part that can be null needs coalesce: a null would silently drop the whole line from the comparison.
fingerprint() { psql_val "$1" -c "
  select md5(string_agg(x, E'\n' order by x)) from (
    select 'col:'||c.relname||'.'||a.attname||':'||format_type(a.atttypid,a.atttypmod)||':'||a.attnotnull::text||':'||coalesce(pg_get_expr(d.adbin,d.adrelid),'')||':'||coalesce(a.attacl::text,'') as x
      from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
      where n.nspname in ('public','private') and a.attnum>0 and not a.attisdropped and c.relkind='r'
    union all select 'con:'||conrelid::regclass||':'||conname||':'||pg_get_constraintdef(oid) from pg_constraint where connamespace='public'::regnamespace
    union all select 'idx:'||indexdef from pg_indexes where schemaname='public'
    union all select 'trg:'||tgrelid::regclass||':'||tgname||':'||tgenabled::text||':'||pg_get_triggerdef(oid) from pg_trigger where not tgisinternal
    union all select 'pol:'||schemaname||'.'||tablename||':'||policyname||':'||permissive||':'||cmd||':'||roles::text||':'||coalesce(qual,'')||':'||coalesce(with_check,'') from pg_policies where schemaname='public'
    union all select 'fn:'||p.oid::regprocedure||':'||p.proowner::regrole||':'||coalesce(p.proacl::text,'')||':'||coalesce(p.proconfig::text,'')||':'||pg_get_functiondef(p.oid) from pg_proc p where pronamespace in ('public'::regnamespace,'private'::regnamespace)
    union all select 'rel:'||c.relname||':'||c.relrowsecurity::text||':'||coalesce(c.relacl::text,'') from pg_class c where relnamespace='public'::regnamespace and relkind='r'
    union all select 'view:'||c.oid::regclass||':'||coalesce(c.relacl::text,'')||':'||pg_get_viewdef(c.oid) from pg_class c where relnamespace in ('public'::regnamespace,'private'::regnamespace) and relkind in ('v','m')
    union all select 'enum:'||t.typname||':'||string_agg(e.enumlabel,',' order by e.enumsortorder) from pg_type t join pg_enum e on e.enumtypid=t.oid where t.typnamespace='public'::regnamespace group by t.typname
    union all select 'nsp:'||nspname||':'||coalesce(nspacl::text,'') from pg_namespace where nspname='private'
  ) s where x !~ '${2:-^$}'"; }

# check_verify <db> <label>: runs step2_verify.sql, fails on psql error, any FAIL row, or a wrong PASS count
check_verify() {
  local db=$1 label=$2 f="$OUT/verify_$2.txt"
  psql_val "$db" -F '|' -f "$T/step2_verify.sql" > "$f" || fail "verify ($label): psql error"
  local pass failn
  pass=$(awk -F'|' '$2=="PASS"' "$f" | wc -l); failn=$(awk -F'|' '$2=="FAIL"' "$f" | wc -l)
  [ "$failn" -eq 0 ] || { awk -F'|' '$2=="FAIL"' "$f" >&2; fail "verify ($label): $failn FAIL row(s)"; }
  [ "$pass" -eq "$EXPECTED_VERIFY_PASS" ] || fail "verify ($label): $pass PASS rows, expected $EXPECTED_VERIFY_PASS"
  echo "verify ($label): $pass PASS, 0 FAIL"
}

echo "== 0. connection guard (host $PG_HOST, server ${SERVER_ADDR:-unix socket})"
[[ -n ${RUNNER_SKIP_SELFTEST-} ]] || self_test   # the variable is set only by the self-test itself, to avoid recursion

echo "== 1. apply migrations (one transaction per file)"
new_db rt_main; apply_all rt_main
FP_FIRST=$(fingerprint rt_main); echo "applied OK, schema fingerprint $FP_FIRST"

echo "== 2. verification queries on the migrated database"
check_verify rt_main migrated

echo "== 3. test suite"
psql_db rt_main -f "$T/step2_tests.sql" > "$OUT/tests.txt" || fail "tests: psql error"
read -r PASS_N FAIL_N TOTAL_N <<< "$(psql_val rt_main -F ' ' -c "select count(*) filter (where ok), count(*) filter (where not ok), count(*) from t.results")"
echo "assertions: total $TOTAL_N, PASS $PASS_N, FAIL $FAIL_N"
if [ "$FAIL_N" -ne 0 ]; then psql_val rt_main -F ' | ' -c "select label, detail from t.results where not ok order by n" >&2; fail "$FAIL_N assertion(s) failed"; fi
[ "$PASS_N" -eq "$TOTAL_N" ] || fail "PASS ($PASS_N) differs from total ($TOTAL_N)"
[ "$TOTAL_N" -eq "$EXPECTED_ASSERTIONS" ] || fail "expected $EXPECTED_ASSERTIONS assertions, got $TOTAL_N (tests skipped or added without updating the runner)"

echo "== 4. rollback files: down, check nothing is left, apply again, compare"
new_db rt_cycle; apply_all rt_cycle
for f in "${DOWNS[@]}"; do psql_db rt_cycle -1 -f "$DOWN_DIR/$f.sql" >/dev/null || fail "rollback $f"; done
LEFT=$(psql_val rt_cycle -c "select (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','private') and c.relkind in ('r','v','m','S','i','f','p'))
  + (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private'))
  + (select count(*) from pg_type t join pg_namespace n on n.oid=t.typnamespace where n.nspname='public' and t.typtype in ('e','d','c') and t.typrelid=0)
  + (select count(*) from pg_namespace where nspname='private')")
[ "$LEFT" -eq 0 ] || fail "rollback left $LEFT object(s) behind"
echo "rollback left 0 objects"
apply_all rt_cycle
FP_SECOND=$(fingerprint rt_cycle)
[ "$FP_FIRST" = "$FP_SECOND" ] || fail "schema after down/up differs from first apply ($FP_FIRST vs $FP_SECOND)"
echo "re-apply OK, schema identical to first apply"
check_verify rt_cycle after-reapply

echo "== 5. Step 3 demo data: seed (twice), verify report, removal, negative tests, on scratch database rt_step3"
SEED_DIR=$T/../seed
EXPECTED_STEP3_ASSERTIONS=${EXPECTED_STEP3_ASSERTIONS:-143}      # total rows in t.results of step3_demo_tests.sql
EXPECTED_STEP3_VERIFY_PASS=${EXPECTED_STEP3_VERIFY_PASS:-22}     # PASS rows in section A of step3_demo_verify_report.sql
[ "$(ls "$MIG_DIR")" = "$(printf '%s.sql\n' "${MIGRATIONS[@]}" "$PROFILES_MIGRATION")" ] || fail "supabase/migrations must contain exactly the $((${#MIGRATIONS[@]} + 1)) approved migrations (the seed must never live there)"
for f in "$SEED_DIR/step3_demo_seed.sql" "$SEED_DIR/step3_demo_remove.sql" "$SEED_DIR/step3_demo_verify_report.sql"; do [ -f "$f" ] || fail "missing $f"; done
new_db rt_step3; apply_all rt_step3
export STEP3_SEED="$SEED_DIR/step3_demo_seed.sql" STEP3_REMOVE="$SEED_DIR/step3_demo_remove.sql" STEP3_VERIFY="$SEED_DIR/step3_demo_verify_report.sql"
psql_db rt_step3 -f "$T/step3_demo_tests.sql" > "$OUT/step3_tests.txt" || fail "step 3 tests: psql error"
read -r S3_PASS S3_FAIL S3_TOTAL <<< "$(psql_val rt_step3 -F ' ' -c "select count(*) filter (where ok), count(*) filter (where not ok), count(*) from t.results")"
echo "step 3 assertions: total $S3_TOTAL, PASS $S3_PASS, FAIL $S3_FAIL"
if [ "$S3_FAIL" -ne 0 ]; then psql_val rt_step3 -F ' | ' -c "select label, detail from t.results where not ok order by n" >&2; fail "$S3_FAIL step 3 assertion(s) failed"; fi
[ "$S3_PASS" -eq "$S3_TOTAL" ] || fail "step 3: PASS ($S3_PASS) differs from total ($S3_TOTAL)"
[ "$S3_TOTAL" -eq "$EXPECTED_STEP3_ASSERTIONS" ] || fail "expected $EXPECTED_STEP3_ASSERTIONS step 3 assertions, got $S3_TOTAL (tests skipped or added without updating the runner)"
# The tests leave rt_step3 in the seeded state. Step 2 verification must still pass on it, and the report must be all PASS.
check_verify rt_step3 with-step3-data
psql_val rt_step3 -F '|' -c "set default_transaction_read_only = on" -f "$SEED_DIR/step3_demo_verify_report.sql" > "$OUT/step3_report.txt" || fail "step 3 verify report: psql error"
S3_RPASS=$(awk -F'|' '$1=="A" && $4=="PASS"' "$OUT/step3_report.txt" | wc -l); S3_RFAIL=$(awk -F'|' '$4=="FAIL"' "$OUT/step3_report.txt" | wc -l)
S3_SUM=$(awk -F'|' '$1=="SUMMARY"{print $4}' "$OUT/step3_report.txt"); S3_REV=$(awk -F'|' '$1=="B" && $4=="REVIEW"' "$OUT/step3_report.txt" | wc -l)
[ "$S3_RFAIL" -eq 0 ] || { awk -F'|' '$4=="FAIL"' "$OUT/step3_report.txt" >&2; fail "step 3 verify report: $S3_RFAIL FAIL row(s)"; }
[ "$S3_RPASS" -eq "$EXPECTED_STEP3_VERIFY_PASS" ] && [ "$S3_SUM" = PASS ] || fail "step 3 verify report: $S3_RPASS PASS rows (expected $EXPECTED_STEP3_VERIFY_PASS), summary '$S3_SUM'"
[ "$S3_REV" -ge 1 ] || fail "step 3 verify report: no REVIEW rows"
echo "step 3 verify report: $S3_RPASS PASS, 0 FAIL, $S3_REV REVIEW rows"
# Remove the demo data, then the Step 2 rollbacks must still leave nothing behind.
psql_db rt_step3 -f "$STEP3_REMOVE" >/dev/null || fail "step 3 removal on rt_step3"
for f in "${DOWNS[@]}"; do psql_db rt_step3 -1 -f "$DOWN_DIR/$f.sql" >/dev/null || fail "rollback $f after step 3"; done
S3_LEFT=$(psql_val rt_step3 -c "select (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','private') and c.relkind in ('r','v','m','S','i','f','p'))
  + (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','private'))
  + (select count(*) from pg_type t join pg_namespace n on n.oid=t.typnamespace where n.nspname='public' and t.typtype in ('e','d','c') and t.typrelid=0)
  + (select count(*) from pg_namespace where nspname='private')")
[ "$S3_LEFT" -eq 0 ] || fail "rollback after step 3 left $S3_LEFT object(s) behind"
echo "step 3 removal, then Step 2 rollback: 0 objects left"

echo "== 6. Step 4 anon privilege report on scratch database rt_step4 (read-only report; negative checks on a mutated copy)"
EXPECTED_STEP4_PASS=${EXPECTED_STEP4_PASS:-48}   # automatic PASS rows in step4_anon_privileges_report.sql (sections A-F)
S4_REPORT="$T/step4_anon_privileges_report.sql"; [ -f "$S4_REPORT" ] || fail "missing $S4_REPORT"
new_db rt_step4; apply_all rt_step4
psql_val rt_step4 -F '|' -c "set default_transaction_read_only = on" -f "$S4_REPORT" > "$OUT/step4_report.txt" || fail "step 4 report: psql error"
S4_PASS=$(awk -F'|' '$1!="SUMMARY" && $1!="G" && $4=="PASS"' "$OUT/step4_report.txt" | wc -l); S4_FAIL=$(awk -F'|' '$4=="FAIL"' "$OUT/step4_report.txt" | wc -l)
S4_SUM=$(awk -F'|' '$1=="SUMMARY"{print $4}' "$OUT/step4_report.txt"); S4_REV=$(awk -F'|' '$1=="G" && $NF=="REVIEW"' "$OUT/step4_report.txt" | wc -l)
[ "$S4_FAIL" -eq 0 ] || { awk -F'|' '$4=="FAIL"' "$OUT/step4_report.txt" >&2; fail "step 4 report: $S4_FAIL FAIL row(s)"; }
[ "$S4_PASS" -eq "$EXPECTED_STEP4_PASS" ] && [ "$S4_SUM" = PASS ] || fail "step 4 report: $S4_PASS PASS rows (expected $EXPECTED_STEP4_PASS), summary '$S4_SUM'"
[ "$S4_REV" -ge 1 ] || fail "step 4 report: no REVIEW rows"
# The report must also notice a weakened grant (five different mutations, each on its own copy of the scratch database).
s4_mutant() { local label=$1 sql=$2 n
  new_db rt_step4m; apply_all rt_step4m; psql_db rt_step4m -c "$sql" >/dev/null
  n=$(psql_val rt_step4m -F '|' -f "$S4_REPORT" | awk -F'|' '$1=="SUMMARY" && $4=="FAIL"' | wc -l)
  [ "$n" -eq 1 ] || fail "step 4 report did not detect: $label"; }
s4_mutant "anon can read restaurants.archived_at" "grant select (archived_at) on public.restaurants to anon"
s4_mutant "anon cannot read dishes.name" "revoke select (name) on public.dishes from anon"
s4_mutant "authenticated can insert cuisines" "grant insert (name) on public.cuisines to authenticated"
s4_mutant "an UPDATE policy on dishes" "create policy x on public.dishes for update to anon using (true)"
s4_mutant "anon can run another private function" "grant execute on function private.set_updated_at() to anon"
psql_db postgres -c "drop database if exists rt_step4m" >/dev/null
echo "step 4 privilege report: $S4_PASS PASS, 0 FAIL, $S4_REV REVIEW rows; 5 of 5 weakened-grant mutants detected"

echo "== 7. Step 5B-2A profiles: catalogue unchanged, behaviour, privilege report, rollback, negative checks"
EXPECTED_STEP5_ASSERTIONS=${EXPECTED_STEP5_ASSERTIONS:-103}   # total rows in t.results of step5_profiles_tests.sql
EXPECTED_STEP5_PASS=${EXPECTED_STEP5_PASS:-39}                # PASS rows in step5_profiles_report.sql, without the summary
S5_REPORT="$T/step5_profiles_report.sql"
# Left out of the catalogue comparison: exactly these objects, matched by what they ARE (each line of the fingerprint starts with
# that). A catalogue object that merely mentions profiles, for example a foreign key to it, is still compared.
S5_OBJECTS='^(col:profiles[.]|con:profiles:|trg:profiles:|pol:public[.]profiles:|rel:profiles:'
S5_OBJECTS+='|idx:CREATE (UNIQUE INDEX profiles_(pkey|auth_user_id_key|handle_key)|INDEX profiles_city_id_idx) ON public[.]profiles '
S5_OBJECTS+='|fn:private[.](normalize_profile|forbid_profile_identity_change)[(][)]:)'
new_db5()    { new_db "$1"; psql_db "$1" -f "$T/bootstrap_auth_like.sql"; apply_all "$1"; }
apply5()     { psql_db "$1" -1 -f "$MIG_DIR/$PROFILES_MIGRATION.sql" >/dev/null; }
report5()    { psql_val "$1" -F '|' -c "set default_transaction_read_only = on" -f "$S5_REPORT"; }
failures()   { psql_val "$1" -c "select count(*) from t.results where not ok"; }

# Without Supabase Auth the migration must stop before it creates anything
new_db rt_step5; apply_all rt_step5
if apply5 rt_step5 2>"$OUT/s5_noauth.txt"; then fail "step 5: the migration ran without Supabase Auth"; fi
grep -q "Supabase Auth .* is missing" "$OUT/s5_noauth.txt" || fail "step 5: unexpected error without Supabase Auth"
[ "$(fingerprint rt_step5)" = "$FP_FIRST" ] || fail "step 5: the refused migration changed the schema"

# The catalogue: every table, column, grant, policy, trigger and function outside profiles is exactly as before
new_db5 rt_step5; apply5 rt_step5 || fail "migration $PROFILES_MIGRATION"
[ "$(fingerprint rt_step5 "$S5_OBJECTS")" = "$FP_FIRST" ] || fail "step 5: the migration changed something outside profiles"
echo "catalogue schema with profiles: identical to section 1"
psql_db postgres -c "drop database if exists rt_step5t" -c "create database rt_step5t template rt_step5" >/dev/null   # clean template

report5 rt_step5 > "$OUT/step5_report.txt" || fail "step 5 report: psql error"
S5_PASS=$(awk -F'|' '$1!="SUMMARY" && $NF=="PASS"' "$OUT/step5_report.txt" | wc -l); S5_FAIL=$(awk -F'|' '$NF=="FAIL"' "$OUT/step5_report.txt" | wc -l)
[ "$S5_FAIL" -eq 0 ] && [ "$S5_PASS" -eq "$EXPECTED_STEP5_PASS" ] || { cat "$OUT/step5_report.txt" >&2; fail "step 5 report: $S5_PASS PASS (expected $EXPECTED_STEP5_PASS), $S5_FAIL FAIL"; }
echo "step 5 report: $S5_PASS PASS, 0 FAIL"

# The earlier suites on a database that has profiles
psql_db rt_step5 -f "$T/step2_tests.sql" > /dev/null || fail "step 2 tests with profiles: psql error"
# One assertion counts every trigger in public: 19 for the catalogue, and profiles adds 3. Nothing else may differ.
S5_S2=$(psql_val rt_step5 -F '|' -c "select label, detail from t.results where not ok")
[ "$S5_S2" = '19 guard triggers exist and are enabled|22 found' ] && [ "$(psql_val rt_step5 -c "select count(*) from t.results")" -eq "$EXPECTED_ASSERTIONS" ] || fail "step 2 tests with profiles: unexpected result: $S5_S2"
S5_S4=$(psql_val rt_step5t -F '|' -f "$S4_REPORT" | awk -F'|' '$1!="SUMMARY" && $1!="G" && $4=="PASS"' | wc -l)
[ "$S5_S4" -eq "$EXPECTED_STEP4_PASS" ] || fail "step 4 report with profiles: $S5_S4 PASS rows, expected $EXPECTED_STEP4_PASS"
# step2_verify.sql allows no write privilege at all, so exactly one of its checks must now fail, and only because of profiles
S5_V=$(psql_val rt_step5t -F '|' -f "$T/step2_verify.sql" | awk -F'|' '$2=="FAIL"')
[ "$(wc -l <<< "$S5_V")" -eq 1 ] && [[ $S5_V == 'anon/authenticated/PUBLIC column privileges other than SELECT|FAIL|'* ]] \
  && [ -z "$(cut -d'|' -f3 <<< "$S5_V" | tr ',' '\n' | grep -v '^ *profiles\.' || true)" ] || fail "step 2 verification with profiles: unexpected result: $S5_V"
echo "earlier suites with profiles: step 2 $((EXPECTED_ASSERTIONS - 1)) of $EXPECTED_ASSERTIONS (the trigger count is 19 + 3), step 4 report $S5_S4 PASS; step2_verify.sql differs only by the profile columns"

# Behaviour
s5_db() { psql_db postgres -c "drop database if exists $1" -c "create database $1 template rt_step5t" >/dev/null; }
s5_db rt_step5b; psql_db rt_step5b -f "$T/step5_profiles_tests.sql" > /dev/null || fail "step 5 tests: psql error"
S5_TOTAL=$(psql_val rt_step5b -c "select count(*) from t.results")
if [ "$(failures rt_step5b)" -ne 0 ]; then psql_val rt_step5b -F ' | ' -c "select label, detail from t.results where not ok order by n" >&2; fail "step 5 assertion(s) failed"; fi
[ "$S5_TOTAL" -eq "$EXPECTED_STEP5_ASSERTIONS" ] || fail "expected $EXPECTED_STEP5_ASSERTIONS step 5 assertions, got $S5_TOTAL (tests skipped or added without updating the runner)"
echo "step 5 assertions: total $S5_TOTAL, PASS $S5_TOTAL, FAIL 0"

# Rollback. The first four ways to run it have no transaction option and no stop at the first error, on purpose.
S5_DOWN="$DOWN_DIR/${PROFILES_MIGRATION}_down.sql"
plain5()     { local db=$1; shift; psql "$PG_URL/$db" -X -q "$@" >/dev/null 2>&1 || true; }   # the result is judged by what is left, not by the exit code
S5_FP=$(fingerprint rt_step5t)
s5_kept()    { [ "$(fingerprint "$1")" = "$S5_FP" ] && [ "$(psql_val "$1" -c "select count(*) from public.profiles")" -eq "$S5_ROWS" ] || fail "step 5 rollback without confirmation removed something: $2"; }
s5_gone()    { [ "$(fingerprint "$1")" = "$FP_FIRST" ] || fail "step 5 rollback did not restore the previous schema: $2"
               [ "$(psql_val "$1" -c "select count(*) from auth.users")" -eq "$3" ] || fail "step 5 rollback removed accounts: $2"; }
S5_USERS=$(psql_val rt_step5b -c "select count(*) from auth.users"); S5_ROWS=$(psql_val rt_step5b -c "select count(*) from public.profiles")
[ "$S5_ROWS" -gt 0 ] || fail "step 5 rollback: the test database has no profiles, so a refusal would prove nothing"
psql_db rt_step5b -c "drop schema t cascade" >/dev/null 2>&1
plain5 rt_step5b -f "$S5_DOWN";                                                       s5_kept rt_step5b "plain psql -f"
plain5 rt_step5b -c "$(cat "$S5_DOWN")";                                              s5_kept rt_step5b "sent as one query, like the SQL editor"
plain5 rt_step5b -c "set resto.confirm_drop_profiles = 'no'" -f "$S5_DOWN";           s5_kept rt_step5b "a confirmation other than yes"
if psql_db rt_step5b -1 -f "$S5_DOWN" >/dev/null 2>&1; then fail "step 5 rollback reported success without confirmation"; fi
s5_kept rt_step5b "one transaction, stop at the first error"
plain5 rt_step5b -c "set resto.confirm_drop_profiles = 'yes'" -f "$S5_DOWN";          s5_gone rt_step5b "confirmed, plain psql -f" "$S5_USERS"
apply5 rt_step5b || fail "step 5: apply again after the rollback"
[ "$(fingerprint rt_step5b)" = "$S5_FP" ] || fail "step 5: schema after down/up differs from the first apply"
plain5 rt_step5b -f "$S5_DOWN";                                                       s5_gone rt_step5b "empty table, plain psql -f" "$S5_USERS"
apply5 rt_step5b; psql_db rt_step5b -1 -f "$S5_DOWN" >/dev/null || fail "step 5 rollback of an empty table"
s5_gone rt_step5b "empty table, one transaction" "$S5_USERS"
# A rollback that fails half-way must keep everything: here something else depends on the last function it drops
s5_db rt_step5b; psql_db rt_step5b -c "create table private.dep(handle text, display_name text, bio text); create trigger x before insert on private.dep for each row execute function private.normalize_profile()"
plain5 rt_step5b -f "$S5_DOWN"
[ "$(psql_val rt_step5b -c "select to_regclass('public.profiles') is not null and to_regprocedure('private.forbid_profile_identity_change()') is not null")" = t ] || fail "step 5 rollback stopped half-way"
echo "step 5 rollback: with $S5_ROWS profiles refused in 4 of 4 ways and nothing lost; confirmed: clean; empty table: clean in 2 of 2 ways; all or nothing"

# Newer Supabase projects grant nothing by default on new tables: the result must be the same
new_db5 rt_step5b
psql_db rt_step5b -c "alter default privileges in schema public revoke all on tables from anon, authenticated, service_role"
apply5 rt_step5b || fail "step 5: apply without default privileges"
report5 rt_step5b | grep -q '^SUMMARY.*|PASS$' || fail "step 5 report without default privileges"

# Weakened copies. "both" must be noticed by the report and by the tests, "report" by the report (the tests cannot see it).
# With a fourth argument exactly those assertions must fail, so the copy proves that one rule and nothing else.
S5_MUTANTS=0
s5_mutant() { local by=$1 label=$2 sql=$3 only=${4-} seen="" failed
  s5_db rt_step5m; psql_db rt_step5m -c "$sql" >/dev/null || fail "step 5 mutant: $label"
  if report5 rt_step5m | grep '^SUMMARY.*|FAIL$' >/dev/null; then seen=report; fi
  if [[ $by == both ]]; then
    if ! psql_db rt_step5m -f "$T/step5_profiles_tests.sql" >/dev/null 2>&1 || [ "$(failures rt_step5m)" -ne 0 ]; then seen="$seen tests"; fi
  fi
  case $by in both) [[ $seen == "report tests" ]] ;; *) [[ $seen == report ]] ;; esac || fail "step 5 mutant not noticed by $by: $label (noticed by: ${seen:-nobody})"
  if [[ -n $only ]]; then
    failed=$(psql_val rt_step5m -c "select string_agg(label, ' + ' order by n) from t.results where not ok")
    [ "$failed" = "$only" ] || fail "step 5 mutant $label: expected only [$only] to fail, got [$failed]"
  fi
  S5_MUTANTS=$((S5_MUTANTS+1)); }
# Access
s5_mutant both   "RLS off"                         "alter table public.profiles disable row level security"
s5_mutant both   "everyone's profile readable"     "alter policy profiles_own_read on public.profiles using (true)"
s5_mutant report "a hidden 'or true' on insert"    "alter policy profiles_own_insert on public.profiles with check ((select auth.uid()) = auth_user_id or true)"
s5_mutant both   "an extra read policy"            "create policy x on public.profiles for select to authenticated using (hue = 30)"
s5_mutant both   "update policy without owner"     "alter policy profiles_own_update on public.profiles using (true) with check (true)" \
  'A changing "everyone" changes only A + B is unchanged + A changes something'
s5_mutant report "update policy without its check" "alter policy profiles_own_update on public.profiles with check (true)"
s5_mutant both   "anonymous sign-ins allowed"      "drop policy profiles_no_anonymous on public.profiles"
s5_mutant both   "guest may read a column"         "grant select (handle) on public.profiles to anon; create policy x on public.profiles for select to anon using (true)"
s5_mutant both   "auth_user_id writable on insert" "grant insert (auth_user_id) on public.profiles to authenticated"
s5_mutant both   "auth_user_id writable on update" "grant update (auth_user_id) on public.profiles to authenticated"
s5_mutant both   "handle no longer locked"         "grant update (handle) on public.profiles to authenticated"
s5_mutant both   "delete allowed"                  "grant delete on public.profiles to authenticated"
s5_mutant both   "service_role may read"           "grant select on public.profiles to service_role"
s5_mutant report "a writable catalogue table"      "grant update (name) on public.dishes to authenticated"
# Rules, triggers and functions that are missing or off
s5_mutant both   "identity trigger off"            "alter table public.profiles disable trigger profiles_forbid_identity_change"
s5_mutant both   "handle not normalised"           "alter table public.profiles disable trigger profiles_normalize"
s5_mutant both   "reserved handles allowed"        "alter table public.profiles drop constraint profiles_handle_not_reserved"
s5_mutant both   "duplicate handles allowed"       "alter table public.profiles drop constraint profiles_handle_key"
s5_mutant both   "account deletion blocked"        "alter table public.profiles drop constraint profiles_auth_user_id_fkey, add constraint profiles_auth_user_id_fkey foreign key (auth_user_id) references auth.users(id)"
s5_mutant both   "owner not taken from the session" "alter table public.profiles alter column auth_user_id drop default"
s5_mutant report "profile made by a sign-up trigger" "create function private.x() returns trigger language plpgsql as 'begin return new; end'; create trigger x after insert on auth.users for each row execute function private.x()"
# The same name, but other content
s5_mutant report "one reserved name missing"       "$(psql_val rt_step5t -c "select 'alter table public.profiles drop constraint profiles_handle_not_reserved, add constraint profiles_handle_not_reserved ' || replace(pg_get_constraintdef(oid), '''root''::text, ', '') from pg_constraint where conname = 'profiles_handle_not_reserved'")"
s5_mutant both   "handle format emptied"           "alter table public.profiles drop constraint profiles_handle_format, add constraint profiles_handle_format check (true)"
s5_mutant report "colour limit raised"             "alter table public.profiles drop constraint profiles_hue_check, add constraint profiles_hue_check check (hue between 0 and 3600)"
s5_mutant both   "identity function emptied"       "create or replace function private.forbid_profile_identity_change() returns trigger language plpgsql set search_path = '' as 'begin return new; end'"
s5_mutant both   "normalising function emptied"    "create or replace function private.normalize_profile() returns trigger language plpgsql set search_path = '' as 'begin return new; end'"
s5_mutant report "function with the owner's rights" "alter function private.normalize_profile() security definer"
s5_mutant both   "identity trigger with 'when false'" "drop trigger profiles_forbid_identity_change on public.profiles; create trigger profiles_forbid_identity_change before update on public.profiles for each row when (false) execute function private.forbid_profile_identity_change()"
s5_mutant report "an extra trigger"                "create trigger x before insert on public.profiles for each row execute function private.set_updated_at()"
# Ways to show profiles to others
s5_mutant report "a view"                          "create view public.x as select handle from public.profiles"
s5_mutant report "a materialized view"             "create materialized view public.x as select handle from public.profiles"
s5_mutant report "a view in another schema"        "create view private.x as select handle from public.profiles"
s5_mutant report "a function that reads profiles"  "create function public.x() returns setof text language sql security definer set search_path = '' as 'select handle from public.profiles'; revoke all on function public.x() from public, anon, authenticated"
s5_mutant report "a function with a parsed body"   "create function private.x() returns bigint language sql begin atomic select count(*) from public.profiles; end; revoke all on function private.x() from public"
s5_mutant report "a function that hides the name"  "create function public.x() returns setof text language plpgsql security definer set search_path = '' as 'begin return query execute ''select handle from public.pro'' || ''files''; end'"
s5_mutant report "a table that refers to profiles" "create table private.x(id uuid references public.profiles(id))"
echo "step 5 negative checks: $S5_MUTANTS of $S5_MUTANTS weakened copies noticed"

# The catalogue comparison must notice a catalogue object that mentions profiles
s5_catalogue() { s5_db rt_step5m; psql_db rt_step5m -c "$2" >/dev/null || fail "step 5 catalogue change: $1"
  [ "$(fingerprint rt_step5m "$S5_OBJECTS")" != "$FP_FIRST" ] || fail "step 5: the catalogue comparison did not notice: $1"; }
s5_catalogue "a foreign key from restaurants to profiles" "alter table public.restaurants add constraint restaurants_published_by_fkey foreign key (published_by) references public.profiles(id)"
s5_catalogue "a catalogue policy that mentions profiles"  "create policy x on public.dishes for select to authenticated using (exists (select 1 from public.profiles))"
s5_catalogue "a new function that mentions profiles"      "create function private.x() returns bigint language sql as 'select count(*) from public.profiles'"
s5_catalogue "a catalogue index named like profiles"      "create index profiles_x on public.dishes (name)"
s5_catalogue "a catalogue constraint named like profiles" "alter table public.cities add constraint profiles_x check (true)"
FP_POL=$(s5_db rt_step5m; psql_db rt_step5m -c "create policy x on public.dishes for insert to authenticated with check (false)"; fingerprint rt_step5m)
psql_db rt_step5m -c "alter policy x on public.dishes with check (exists (select 1 from public.profiles))"
[ "$(fingerprint rt_step5m)" != "$FP_POL" ] || fail "step 5: the catalogue comparison did not notice a changed write check of a policy"
s5_catalogue "a view that mentions profiles"             "create view public.x as select handle from public.profiles"
echo "step 5 catalogue comparison: 7 of 7 changes that mention profiles noticed"
for d in rt_step5 rt_step5t rt_step5b rt_step5m; do psql_db postgres -c "drop database if exists $d" >/dev/null; done

echo "ALL CHECKS PASSED: $TOTAL_N assertions, $EXPECTED_VERIFY_PASS verification rows, rollback cycle clean; step 3: $S3_TOTAL assertions, $S3_RPASS report checks; step 4: $S4_PASS privilege checks; step 5: $S5_TOTAL assertions, $S5_PASS report checks, $S5_MUTANTS negative checks"
