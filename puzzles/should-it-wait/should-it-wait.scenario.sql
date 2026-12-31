-- @title UPDATE after a concurrent ROLLBACK
-- @sessions T1 T2 T3
-- @each xids locks heap(accounts) rows(accounts)

-- @setup
CREATE TABLE accounts (name text PRIMARY KEY, balance int);
INSERT INTO accounts VALUES ('Asha', 100), ('Ben', 50);

-- @probe "The starting data."

-- @step T1
BEGIN;

-- @step T1
UPDATE accounts SET balance = balance - 20 WHERE name = 'Asha';

-- @step T3
UPDATE accounts SET balance = balance + 10 WHERE name = 'Ben';

-- @step T2
BEGIN ISOLATION LEVEL REPEATABLE READ;

-- @step T2
SELECT balance FROM accounts WHERE name = 'Asha';

-- @step T1
ROLLBACK;

-- @step T2
UPDATE accounts SET balance = balance + 5 WHERE name = 'Asha';

-- @step T2
COMMIT;
