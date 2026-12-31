-- @title Case: identify the isolation level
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
UPDATE accounts SET balance = balance + 1 WHERE name = 'Ben';

-- @step T2
BEGIN ISOLATION LEVEL READ COMMITTED;

-- @step T2
SELECT pg_current_snapshot();

-- @step T1
COMMIT;

-- @step T2
SELECT pg_current_snapshot();

-- @step T2
SHOW transaction_isolation;

-- @step T2
COMMIT;
