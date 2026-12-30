-- Gold status during a transfer: the proof, run by hand.
-- Open three psql sessions on an empty Postgres 19.0 database and run the blocks in order.

-- Setup
CREATE TABLE accounts (name text PRIMARY KEY, balance int, gold boolean DEFAULT false);
INSERT INTO accounts VALUES ('Asha', 120), ('Ben', 90);

-- Session 1
BEGIN;
UPDATE accounts SET balance = balance - 40 WHERE name = 'Asha';
UPDATE accounts SET balance = balance + 40 WHERE name = 'Ben';

-- Session 2: this should block
UPDATE accounts SET gold = true WHERE balance >= 100;

-- Session 3: confirm that session 2 is waiting for session 1
SELECT pid, pg_blocking_pids(pid), query FROM pg_stat_activity
WHERE cardinality(pg_blocking_pids(pid)) > 0;

-- Session 1
COMMIT;

-- Session 2 should now report UPDATE 0
SELECT * FROM accounts ORDER BY name;
