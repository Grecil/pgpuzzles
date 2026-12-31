-- @title Lock chain with three transactions
-- @sessions T1 T2 T3
-- @each xids locks heap(accounts) rows(accounts)

-- @setup
CREATE TABLE accounts (name text PRIMARY KEY, balance int);
INSERT INTO accounts VALUES ('Asha', 100), ('Ben', 50), ('Chen', 30);

-- @probe "The starting data."

-- @step T1
BEGIN;

-- @step T1
UPDATE accounts SET balance = balance - 10 WHERE name = 'Asha';

-- @step T2
BEGIN;

-- @step T2
UPDATE accounts SET balance = balance - 10 WHERE name = 'Ben';

-- @step T3
BEGIN;

-- @step T3
UPDATE accounts SET balance = balance - 10 WHERE name = 'Chen';

-- @step T1 blocks
UPDATE accounts SET balance = balance + 10 WHERE name = 'Ben';

-- @step T2 blocks
UPDATE accounts SET balance = balance + 10 WHERE name = 'Chen';

-- @step T3 errors=40P01
UPDATE accounts SET balance = balance + 10 WHERE name = 'Asha';

-- @step T2
COMMIT;

-- @step T1
COMMIT;

-- @step T3
ROLLBACK;
