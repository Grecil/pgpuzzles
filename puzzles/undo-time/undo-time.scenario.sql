-- @title ROLLBACK of a large UPDATE
-- @sessions T1 T2
-- @each xids heap(accounts,0-0)

-- @setup
CREATE TABLE accounts (name text, balance int);
INSERT INTO accounts VALUES ('Asha', 100);
INSERT INTO accounts SELECT 'account ' || n, 50 FROM generate_series(1, 999999) n;
CREATE SEQUENCE update_time; CREATE SEQUENCE rollback_time; CREATE SEQUENCE size_before; -- sequences can keep a number without using a transaction number
CREATE FUNCTION time_of(statement text) RETURNS bigint LANGUAGE sql AS $$ -- in microseconds, from Postgres' own notes about T1's last statement
  SELECT greatest(1, extract(epoch FROM state_change - query_start) * 1000000)::bigint FROM pg_stat_activity WHERE query LIKE statement AND state LIKE 'idle%' $$;

-- @probe "The starting data."

-- @step T1
BEGIN;

-- @step T1 -xids
UPDATE accounts SET balance = balance + 1;

-- @step obs
DO $$ BEGIN PERFORM setval('update_time', time_of('UPDATE accounts%')), setval('size_before', pg_relation_size('accounts')); END $$;

-- @step T1
ROLLBACK;

-- @step obs
DO $$ BEGIN PERFORM setval('rollback_time', time_of('ROLLBACK%')); END $$;

-- @step T2
SELECT rollback_time.last_value * 100 < update_time.last_value AS over_100_times_faster, pg_relation_size('accounts') = size_before.last_value AS same_size FROM update_time, rollback_time, size_before;
