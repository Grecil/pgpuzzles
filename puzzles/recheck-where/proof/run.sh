#!/bin/bash
# Runs recheck-where.sql by hand-style steps: three real psql sessions, in order.
# It runs inside a throwaway postgres:19.0 container.
# It never sleeps for a fixed time to "make" the wait happen. It asks pg_blocking_pids().
set -euo pipefail
export PGUSER=postgres PGAPPNAME=proof
PSQL="psql -X -v ON_ERROR_STOP=1"
dir=$(mktemp -d); trap 'rm -rf "$dir"' EXIT

$PSQL -q -c 'DROP TABLE IF EXISTS accounts' 2>/dev/null
echo "== version"; $PSQL -At -c 'SELECT version()'
echo; echo "== settings that matter"
$PSQL -c "SELECT name, setting, source FROM pg_settings WHERE name IN ('default_transaction_isolation','autovacuum') ORDER BY name"

echo "== setup"
$PSQL -a <<'SQL'
CREATE TABLE accounts (name text PRIMARY KEY, balance int, gold boolean DEFAULT false);
INSERT INTO accounts VALUES ('Asha', 120), ('Ben', 90);
SELECT * FROM accounts ORDER BY name;
SQL

mkfifo "$dir/s1" "$dir/s2"
PGAPPNAME=session1 $PSQL -a <"$dir/s1" >"$dir/s1.out" 2>&1 & p1=$!
PGAPPNAME=session2 $PSQL -a <"$dir/s2" >"$dir/s2.out" 2>&1 & p2=$!
exec 3>"$dir/s1" 4>"$dir/s2"

until_true() { # poll a yes/no question about the server, give up after 15 s
  for _ in $(seq 300); do [ "$($PSQL -At -c "$1")" = t ] && return 0; sleep 0.05; done
  echo "TIMED OUT waiting for: $1"; cat "$dir"/*.out; exit 1; }

cat >&3 <<'SQL'
BEGIN;
UPDATE accounts SET balance = balance - 40 WHERE name = 'Asha';
UPDATE accounts SET balance = balance + 40 WHERE name = 'Ben';
SQL
until_true "SELECT count(*) = 1 FROM pg_stat_activity WHERE application_name = 'session1' AND state = 'idle in transaction' AND query LIKE '%Ben%'"

echo "UPDATE accounts SET gold = true WHERE balance >= 100;" >&4
until_true "SELECT count(*) = 1 FROM pg_stat_activity w WHERE w.application_name = 'session2' AND (SELECT pid FROM pg_stat_activity WHERE application_name = 'session1') = ANY (pg_blocking_pids(w.pid))"

echo; echo "== session 3, while session 2 waits"
$PSQL -a <<'SQL'
SELECT application_name, state, wait_event_type, wait_event,
       (SELECT array_agg(b.application_name) FROM pg_stat_activity b
        WHERE b.pid = ANY (pg_blocking_pids(a.pid))) AS blocked_by, query
FROM pg_stat_activity a WHERE cardinality(pg_blocking_pids(pid)) > 0;
SQL

echo "COMMIT;" >&3; exec 3>&-; wait $p1
exec 4>&-; wait $p2
echo; echo "== session 1"; cat "$dir/s1.out"
echo; echo "== session 2"; cat "$dir/s2.out"
echo; echo "== final"; $PSQL -a -c 'SELECT * FROM accounts ORDER BY name;'
