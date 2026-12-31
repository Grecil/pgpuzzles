-- @title Every row check, in order
-- @sessions T1 T2
-- @each xids rows(accounts)

-- The same scene as recheck-where, but the WHERE condition is a function that reports
-- each row it is asked about. It shows which balances T2 checks, and when.

-- @setup
CREATE TABLE accounts (name text PRIMARY KEY, balance int, gold boolean DEFAULT false);
INSERT INTO accounts VALUES ('Asha', 120), ('Ben', 90);
CREATE FUNCTION at_least_100(name text, balance int) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  RAISE NOTICE 'checked %: % >= 100 is %', name, balance, balance >= 100;
  RETURN balance >= 100;
END $$;

-- @step T1 "T1 moves 40 from Asha to Ben."
BEGIN;
UPDATE accounts SET balance = balance - 40 WHERE name = 'Asha';
UPDATE accounts SET balance = balance + 40 WHERE name = 'Ben';

-- @step T2 blocks "T2 checks Asha, then waits."
UPDATE accounts SET gold = true WHERE at_least_100(name, balance);

-- @step T1 "T1 commits. T2 checks Asha again, then moves on to Ben."
COMMIT;
