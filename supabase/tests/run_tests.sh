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
fingerprint() { psql_val "$1" -c "
  select md5(string_agg(x, E'\n' order by x)) from (
    select 'col:'||c.relname||'.'||a.attname||':'||format_type(a.atttypid,a.atttypmod)||':'||a.attnotnull::text||':'||coalesce(pg_get_expr(d.adbin,d.adrelid),'')||':'||coalesce(a.attacl::text,'') as x
      from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
      where n.nspname in ('public','private') and a.attnum>0 and not a.attisdropped and c.relkind='r'
    union all select 'con:'||conrelid::regclass||':'||conname||':'||pg_get_constraintdef(oid) from pg_constraint where connamespace='public'::regnamespace
    union all select 'idx:'||indexdef from pg_indexes where schemaname='public'
    union all select 'trg:'||tgrelid::regclass||':'||tgname||':'||tgenabled::text||':'||pg_get_triggerdef(oid) from pg_trigger where not tgisinternal
    union all select 'pol:'||schemaname||'.'||tablename||':'||policyname||':'||cmd||':'||roles::text||':'||coalesce(qual,'') from pg_policies where schemaname='public'
    union all select 'fn:'||p.oid::regprocedure||':'||p.proowner::regrole||':'||p.proacl::text||':'||p.proconfig::text||':'||pg_get_functiondef(p.oid) from pg_proc p where pronamespace in ('public'::regnamespace,'private'::regnamespace)
    union all select 'rel:'||c.relname||':'||c.relrowsecurity::text||':'||coalesce(c.relacl::text,'') from pg_class c where relnamespace='public'::regnamespace and relkind='r'
    union all select 'enum:'||t.typname||':'||string_agg(e.enumlabel,',' order by e.enumsortorder) from pg_type t join pg_enum e on e.enumtypid=t.oid where t.typnamespace='public'::regnamespace group by t.typname
    union all select 'nsp:'||nspname||':'||coalesce(nspacl::text,'') from pg_namespace where nspname='private'
  ) s"; }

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
[ "$(ls "$MIG_DIR" | wc -l)" -eq "${#MIGRATIONS[@]}" ] || fail "supabase/migrations must contain exactly the ${#MIGRATIONS[@]} approved migrations (the seed must never live there)"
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

echo "ALL CHECKS PASSED: $TOTAL_N assertions, $EXPECTED_VERIFY_PASS verification rows, rollback cycle clean; step 3: $S3_TOTAL assertions, $S3_RPASS report checks; step 4: $S4_PASS privilege checks"
