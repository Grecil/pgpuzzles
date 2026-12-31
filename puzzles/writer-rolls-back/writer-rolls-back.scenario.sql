-- @title ROLLBACK during a lock wait
-- @sessions T1 T2
-- @each xids locks heap(accounts) rows(accounts)

-- @setup
CREATE TABLE accounts (name text PRIMARY KEY, balance int);
INSERT INTO accounts VALUES ('Asha', 100), ('Ben', 50);

-- @probe "The starting data."

-- @step T1
BEGIN;

-- @step T1
UPDATE accounts SET balance = balance + 20 WHERE name = 'Ben';

-- @step T2 blocks
UPDATE accounts SET balance = balance + 5 WHERE name = 'Ben';

-- @step T1
ROLLBACK;
