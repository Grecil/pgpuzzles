-- @title INSERT during a long UPDATE
-- @sessions T1 T2
-- @each xids locks heap(accounts, 0-4) rows(accounts)

-- @setup
CREATE TABLE accounts (name text PRIMARY KEY, balance int, filler text STORAGE PLAIN);
INSERT INTO accounts VALUES ('Asha', 100, repeat('x', 3000)), ('Ben', 50, repeat('x', 5200)), ('Dev', 20, repeat('x', 5200)); -- the filler puts each of them on a page of their own
CREATE FUNCTION slowly(name text, balance int) RETURNS int LANGUAGE plpgsql AS $$ BEGIN
  IF name = 'Ben' THEN PERFORM pg_advisory_xact_lock_shared(1); END IF; -- take a break until the lock is free
  RETURN balance;
END $$;

-- @probe "The starting data."

-- @step obs
SELECT pg_advisory_lock(1);

-- @step T2 blocks
UPDATE accounts SET balance = slowly(name, balance) + 10;

-- @step T1
INSERT INTO accounts VALUES ('Chen', 30);

-- @step obs
SELECT pg_advisory_unlock(1);
