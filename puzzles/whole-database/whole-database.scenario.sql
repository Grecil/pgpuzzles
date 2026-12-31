-- @title First Asha, then Ben
-- @sessions T1 T2
-- @each xids locks heap(accounts) rows(accounts)

-- @setup
CREATE TABLE accounts (name text PRIMARY KEY, balance int);
INSERT INTO accounts VALUES ('Asha', 100), ('Ben', 50);

-- @probe "The starting data."

-- @step T2
BEGIN ISOLATION LEVEL REPEATABLE READ;

-- @step T2
SELECT balance FROM accounts WHERE name = 'Asha';

-- @step T1
BEGIN;

-- @step T1
UPDATE accounts SET balance = balance + 20 WHERE name = 'Ben';

-- @step T1
COMMIT;

-- @step T2
SELECT balance FROM accounts WHERE name = 'Ben';

-- @step T2
COMMIT;
