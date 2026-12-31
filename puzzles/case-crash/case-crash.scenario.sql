-- @title Case: the morning after
-- @sessions T1 T2 T3
-- @each xids locks heap(accounts) rows(accounts)

-- @setup
CREATE TABLE accounts (name text PRIMARY KEY, balance int);
INSERT INTO accounts VALUES ('Asha', 100), ('Ben', 50), ('Chen', 30);

-- @probe "The starting data."

-- @step T3
BEGIN;

-- @step T3
UPDATE accounts SET balance = balance + 10 WHERE name = 'Chen';

-- @step T3
COMMIT;

-- @step T2
BEGIN;

-- @step T2
UPDATE accounts SET balance = balance - 30 WHERE name = 'Ben';

-- @step obs
CHECKPOINT;

-- @step T1
BEGIN;

-- @step T1
UPDATE accounts SET balance = balance - 20 WHERE name = 'Asha';

-- @step T1
COMMIT;

-- @crash

-- @restart

-- @step T2
SELECT name, balance FROM accounts ORDER BY name;
