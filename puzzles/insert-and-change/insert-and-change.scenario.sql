-- @title Concurrent UPDATE and INSERT
-- @sessions T1 T2
-- @each xids locks heap(accounts) rows(accounts)

-- @setup
CREATE TABLE accounts (name text PRIMARY KEY, balance int);
INSERT INTO accounts VALUES ('Asha', 100), ('Ben', 50);

-- @probe "The starting data."

-- @step T1
BEGIN;

-- @step T1
UPDATE accounts SET balance = balance + 40 WHERE name = 'Asha';

-- @step T1
INSERT INTO accounts VALUES ('Chen', 30);

-- @step T2 blocks
UPDATE accounts SET balance = balance + 10;

-- @step T1
COMMIT;
