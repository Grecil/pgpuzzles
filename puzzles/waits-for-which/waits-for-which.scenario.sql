-- @title What is T2 waiting for?
-- @sessions T1 T2
-- @each xids locks heap(accounts) rows(accounts)

-- @setup
CREATE TABLE accounts (name text PRIMARY KEY, balance int, gold boolean DEFAULT false);
INSERT INTO accounts VALUES ('Asha', 120), ('Ben', 90), ('Chen', 150);

-- @probe "The starting data."

-- @step T1
BEGIN;

-- @step T1
UPDATE accounts SET balance = balance - 40 WHERE name = 'Asha';

-- @step T1
UPDATE accounts SET balance = balance + 40 WHERE name = 'Ben';

-- @step T2 blocks
UPDATE accounts SET gold = true WHERE balance >= 100;

-- @step T1
COMMIT;

-- @step T2
SELECT string_agg(name, ', ') FROM accounts WHERE gold;
