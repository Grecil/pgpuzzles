-- @title A rule for transfers
-- @sessions T1 T2
-- @each xids locks heap(accounts) rows(accounts)

-- @setup
CREATE TABLE accounts (name text PRIMARY KEY, balance int);
INSERT INTO accounts VALUES ('Asha', 100), ('Ben', 50);

-- @probe "The starting data."

-- @step T1
BEGIN;

-- @step T1
SELECT name FROM accounts WHERE name IN ('Asha', 'Ben') ORDER BY name FOR UPDATE;

-- @step T2
BEGIN;

-- @step T2 blocks
SELECT name FROM accounts WHERE name IN ('Asha', 'Ben') ORDER BY name FOR UPDATE;

-- @step T1
UPDATE accounts SET balance = balance - 10 WHERE name = 'Asha';

-- @step T1
UPDATE accounts SET balance = balance + 10 WHERE name = 'Ben';

-- @step T1
COMMIT;

-- @step T2
UPDATE accounts SET balance = balance - 20 WHERE name = 'Ben';

-- @step T2
UPDATE accounts SET balance = balance + 20 WHERE name = 'Asha';

-- @step T2
COMMIT;
