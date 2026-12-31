-- @title Row locks in single-statement UPDATEs
-- @sessions T1 T2
-- @session T1 deadlock_timeout=20s
-- @session T2 enable_seqscan=off enable_bitmapscan=off
-- @each xids locks heap(accounts) rows(accounts)

-- @setup
CREATE TABLE accounts (name text PRIMARY KEY, balance int, points int DEFAULT 0);
INSERT INTO accounts VALUES ('Asha', 200), ('Ben', 50);
CREATE INDEX ON accounts (balance);
CREATE FUNCTION slowly(points int) RETURNS int LANGUAGE plpgsql AS $$ DECLARE n int := coalesce(nullif(current_setting('bank.rows', true), ''), '0')::int + 1; BEGIN
  PERFORM set_config('bank.rows', n::text, true);
  IF n = 2 THEN PERFORM pg_advisory_xact_lock_shared(1); END IF; -- take a break until the lock is free
  RETURN points;
END $$;

-- @probe "The starting data."

-- @step obs
SELECT pg_advisory_lock(1);

-- @step T1 blocks
UPDATE accounts SET points = slowly(points) + 1 WHERE balance > 0;

-- @step T2 blocks errors=40P01
UPDATE accounts SET points = slowly(points) + 1 WHERE balance > 0;

-- @step obs
SELECT pg_advisory_unlock(1);
