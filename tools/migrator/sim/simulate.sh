#!/usr/bin/env bash
# End-to-end simulation of a migration against the LOCAL Supabase only, with
# fake data (see internal/fake). Usage: sim/simulate.sh [workdir]
#
# 1. template shop: plan, owner approves, apply crashes after items, resume
# 2. Loyverse shop: plan (needs mapping), apply 4 months of sales, reconcile totals
# 3. run again with the same files: nothing new
# 4. final delta export (2 more days) after the shop renamed a dish in the app
# 5. other shops untouched; revoked setup access stops further imports
set -euo pipefail

DB=${DB:-postgresql://postgres:postgres@127.0.0.1:55322/postgres}
case "$DB" in *@127.0.0.1:*|*@localhost:*) ;; *) echo "refusing: simulate only against a local database" >&2; exit 1 ;; esac
HERE=$(cd "$(dirname "$0")/.." && pwd)
WORK=${1:-$(mktemp -d)}
mkdir -p "$WORK"
cd "$WORK"
q() { psql "$DB" -At -v ON_ERROR_STOP=1 -c "$1"; }
fail() { echo "FAIL: $*" >&2; exit 1; }
check() { [ "$2" = "$3" ] || fail "$1: got $2, want $3"; echo "  ok  $1 ($2)"; }
uid() { q "select id from auth.users where email = '$1'"; }
as_user() { # as_user <email> <sql>: run as an app user, like a request from the app
  psql "$DB" -At -q -v ON_ERROR_STOP=1 -c "begin; select set_config('request.jwt.claims', json_build_object('sub', '$(uid "$1")', 'role', 'authenticated')::text, true) is null; set local role authenticated; $2; commit;" | tail -1; }
open_run() { as_user setup@demo.local "select public.create_migration_run('$1', '$2', '$3')"; }
approve() { as_user owner@demo.local "select public.approve_migration_run('$1', $2)" >/dev/null; }
result() { python3 -I -c "import json,sys; d=json.load(open(sys.argv[1]))['database'].get(sys.argv[2],{}); print(d.get(sys.argv[3],0))" "$@"; }

echo "== setup (fake shops, migrator login for this machine only)"
psql "$DB" -q -f "$HERE/sim/setup.sql"
PW=$(openssl rand -hex 24)
VERIFIER=$(python3 -I - "$PW" <<'PY'
import base64, hashlib, hmac, os, sys
pw, salt, it = sys.argv[1].encode(), os.urandom(16), 4096
salted = hashlib.pbkdf2_hmac("sha256", pw, salt, it)
ck = hmac.new(salted, b"Client Key", "sha256").digest()
sk = hmac.new(salted, b"Server Key", "sha256").digest()
b = lambda x: base64.b64encode(x).decode()
print(f"SCRAM-SHA-256${it}:{b(salt)}${b(hashlib.sha256(ck).digest())}:{b(sk)}")
PY
)
q "alter role migrator login password '$VERIFIER'" >/dev/null
export MIGRATOR_DATABASE_URL="postgresql://migrator:$PW@127.0.0.1:55322/postgres"
(cd "$HERE" && go build -o "$WORK/migrate" ./cmd/migrate)
./migrate gen --out base --days 120 >/dev/null
./migrate gen --out delta --days 122 >/dev/null
cp "$HERE/sim/mapping-loyverse.yaml" base/loyverse/mapping.yaml
cp "$HERE/sim/mapping-loyverse.yaml" delta/loyverse/mapping.yaml
OTHERS="select count(*) from public.menu_items where tenant_id not in (select id from public.tenants where slug like 'sim-%')
  union all select count(*) from public.customers where tenant_id not in (select id from public.tenants where slug like 'sim-%')
  union all select count(*) from public.dining_tables where tenant_id not in (select id from public.tenants where slug like 'sim-%')"
BEFORE=$(q "$OTHERS" | tr '\n' ' ')

T=5e000000-0000-0000-0000-000000000001
L=5e000000-0000-0000-0000-000000000002

echo; echo "== 1. template shop: plan, crash after items, resume"
RUN=$(open_run $T template-v1 "$(./migrate hash --source template-v1 --files base/template)")
./migrate plan --run "$RUN" --source template-v1 --files base/template --out t-plan
approve "$RUN" true
set +e
MIGRATOR_FAIL_AFTER=items ./migrate apply --run "$RUN" --source template-v1 --files base/template --out t-apply1
code=$?
set -e
check "worker stopped mid-run" "$code" 3
./migrate status --run "$RUN"
./migrate apply --run "$RUN" --source template-v1 --files base/template --out t-apply2
for e in tables members; do
  check "resumed $e = dry run" "$(result t-apply2/summary.json $e created)" "$(result t-plan/summary.json $e created)"
done
check "items after resume = dry run" "$(q "select count(*) from menu_items where tenant_id = '$T'")" "$(result t-plan/summary.json items created)"

echo; echo "== 2. Loyverse shop: 4 months"
RUN=$(open_run $L loyverse "$(./migrate hash --source loyverse --files base/loyverse)")
./migrate plan --run "$RUN" --source loyverse --files base/loyverse --out l-plan
approve "$RUN" true
/usr/bin/time -p ./migrate apply --run "$RUN" --source loyverse --files base/loyverse --out l-apply 2> l-time.txt
grep real l-time.txt
SRC=$(python3 -I - base/loyverse/receipts.csv <<'PY'
import csv, sys
seen, n, tot = set(), 0, 0
for r in csv.DictReader(open(sys.argv[1], encoding="utf-8")):
    if r["Receipt number"] in seen: continue
    seen.add(r["Receipt number"])
    if r["Status"] == "Cancelled" or r["Store"] == "สาขาเก่า (ปิดแล้ว)": continue
    n += 1; tot += round(float(r["Total collected"]) * 100)
print(n, tot)
PY
)
check "bills and total match the source" "$(q "select count(*) || ' ' || (sum(total) * 100)::bigint from legacy_sales where tenant_id = '$L'")" "$SRC"
check "points match the source" "$(q "select sum(points) from customers where tenant_id = '$L'")" "$(q "select sum(delta) from points_ledger where tenant_id = '$L'")"

echo; echo "== 3. same files again"
COUNTS="select (select count(*) from menu_items where tenant_id = '$L') || ' ' || (select count(*) from customers where tenant_id = '$L') || ' ' || (select count(*) from legacy_sales where tenant_id = '$L') || ' ' || (select count(*) from legacy_sale_lines where tenant_id = '$L') || ' ' || (select count(*) from points_ledger where tenant_id = '$L')"
C1=$(q "$COUNTS")
RUN=$(open_run $L loyverse "$(./migrate hash --source loyverse --files base/loyverse)")
approve "$RUN" true
./migrate apply --run "$RUN" --source loyverse --files base/loyverse --out l-again
check "second run adds nothing (items members bills lines ledger)" "$(q "$COUNTS")" "$C1"

echo; echo "== 4. final delta export, after the shop renamed a dish"
q "update menu_items set name = name || ' (ร้านแก้ชื่อ)' where tenant_id = '$L' and name = 'ข้าวกะเพราหมูสับ'" >/dev/null
BILLS=$(q "select count(*) from legacy_sales where tenant_id = '$L'")
RUN=$(open_run $L loyverse "$(./migrate hash --source loyverse --files delta/loyverse)")
approve "$RUN" true
./migrate apply --run "$RUN" --source loyverse --files delta/loyverse --out l-delta
NEW=$(python3 -I - delta/loyverse/receipts.csv <<'PY'
import csv, sys
seen, n = set(), 0
for r in csv.DictReader(open(sys.argv[1], encoding="utf-8")):
    if r["Receipt number"] in seen: continue
    seen.add(r["Receipt number"])
    if r["Status"] != "Cancelled" and r["Store"] != "สาขาเก่า (ปิดแล้ว)" and r["Date"] >= "2026-12-21": n += 1
print(n)
PY
)
check "delta adds only the 2 new days" "$(result l-delta/summary.json sales created)" "$NEW"
check "bills after delta" "$(q "select count(*) from legacy_sales where tenant_id = '$L'")" "$((BILLS + NEW))"
check "the shop's rename is kept" "$(result l-delta/summary.json items kept_edits)" 1
check "renamed dish still renamed" "$(q "select count(*) from menu_items where tenant_id = '$L' and name like '%(ร้านแก้ชื่อ)'")" 1

echo; echo "== 5. isolation and expired access"
check "other shops untouched (items customers tables)" "$(q "$OTHERS" | tr '\n' ' ')" "$BEFORE"
check "finished runs keep no names or phones" "$(q "select count(*) from migration.stg_members m join migration.runs r on r.id = m.run_id where r.tenant_id = '$L'")" 0
RUN2=$(open_run $L loyverse "$(./migrate hash --source loyverse --files delta/loyverse)")
q "update support_grants set revoked_at = now() where tenant_id = '$L'" >/dev/null
set +e
./migrate plan --run "$RUN2" --source loyverse --files delta/loyverse --out l-revoked > l-revoked.txt 2>&1
code=$?
set -e
grep -q "setup access for this run has expired" l-revoked.txt && echo "  ok  revoked access refuses even a dry run" || fail "revoked access was not refused (exit $code)"

q "alter role migrator nologin" >/dev/null
echo; echo "all checks passed; reports in $WORK"
