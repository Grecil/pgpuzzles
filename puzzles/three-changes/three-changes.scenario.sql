-- @title Visibility of INSERT, UPDATE and DELETE
-- @sessions T1 T2
-- @each xids locks heap(accounts) rows(accounts)

-- @setup
CREATE TABLE accounts (name text PRIMARY KEY, balance int);
INSERT INTO accounts VALUES ('Asha', 100), ('Ben', 50), ('Chen', 30);

-- @probe "The starting data."

-- @step T2
BEGIN ISOLATION LEVEL REPEATABLE READ;

-- @step T2
SELECT sum(balance) FROM accounts;

-- @step T1
BEGIN;

-- @step T1
DELETE FROM accounts WHERE name = 'Chen';

-- @step T1
INSERT INTO accounts VALUES ('Dev', 40);

-- @step T1
COMMIT;

-- @step T2
UPDATE accounts SET balance = balance + 10 WHERE name = 'Asha';

-- @step T2
SELECT sum(balance) FROM accounts;

-- @step T2
COMMIT;
