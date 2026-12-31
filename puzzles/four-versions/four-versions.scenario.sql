-- @title Visibility with multiple row versions
-- @sessions T1 T2 T3
-- @each xids locks heap(accounts) rows(accounts)

-- @setup
CREATE TABLE accounts (name text PRIMARY KEY, balance int);
INSERT INTO accounts VALUES ('Asha', 100), ('Ben', 50);

-- @probe "The starting data."

-- @step T1
UPDATE accounts SET balance = balance + 10 WHERE name = 'Ben';

-- @step T3
BEGIN;

-- @step T3
UPDATE accounts SET balance = balance + 15 WHERE name = 'Ben';

-- @step T3
ROLLBACK;

-- @step T2
BEGIN ISOLATION LEVEL REPEATABLE READ;

-- @step T2
SELECT pg_current_snapshot();

-- @step T1
UPDATE accounts SET balance = balance + 20 WHERE name = 'Ben';

-- @step T2
SELECT balance FROM accounts WHERE name = 'Ben';

-- @step T2
COMMIT;
