-- @title Long SELECT in Read Committed
-- @sessions T1 T2
-- @each xids locks heap(accounts) rows(accounts)

-- @setup
CREATE TABLE accounts (name text PRIMARY KEY, balance int, filler text STORAGE PLAIN);
INSERT INTO accounts VALUES ('Asha', 100, repeat('x', 5000)), ('Ben', 50, repeat('x', 3300)); -- the filler keeps Asha and Ben on different pages, and leaves room for Ben's next version
CREATE FUNCTION slowly(name text, balance int) RETURNS int LANGUAGE plpgsql AS $$ BEGIN
  IF name = 'Asha' THEN PERFORM pg_advisory_xact_lock_shared(1); END IF; -- take a break until the lock is free
  RETURN balance;
END $$;

-- @probe "The starting data."

-- @step obs
SELECT pg_advisory_lock(1);

-- @step T2 blocks
SELECT sum(slowly(name, balance)) FROM accounts;

-- @step T1
BEGIN;

-- @step T1
UPDATE accounts SET balance = CASE name WHEN 'Asha' THEN balance - 40 ELSE balance + 40 END WHERE name IN ('Asha', 'Ben');

-- @step T1
COMMIT;

-- @step obs
SELECT pg_advisory_unlock(1);

-- @step T2
SELECT sum(balance) FROM accounts;
