-- @title WAL and crash recovery
-- @sessions T1 T2
-- @each xids wal heap(accounts) rows(accounts)

-- @setup
CREATE TABLE accounts (name text PRIMARY KEY, balance int);
INSERT INTO accounts VALUES ('Asha', 100), ('Ben', 50);
CHECKPOINT;

-- @probe "The starting data."

-- @step T1
SELECT setseed(0.5);

-- @step T1
BEGIN;

-- @step T1
UPDATE accounts SET balance = balance + random(1, 50) WHERE name = 'Asha';

-- @step T1
COMMIT;

-- @crash

-- @restart

-- @step T2
SELECT balance FROM accounts WHERE name = 'Asha';
