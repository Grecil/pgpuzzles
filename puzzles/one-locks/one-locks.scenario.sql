-- @title FOR UPDATE in one transaction
-- @sessions T1 T2
-- @each xids locks heap(accounts) rows(accounts)

-- @setup
CREATE TABLE accounts (name text PRIMARY KEY, balance int);
INSERT INTO accounts VALUES ('Asha', 100), ('Ben', 50);

-- @probe "The starting data."

-- @step T1
BEGIN;

-- @step T1
SELECT balance FROM accounts WHERE name = 'Asha' FOR UPDATE;

-- @step T2
BEGIN;

-- @step T2
SELECT balance FROM accounts WHERE name = 'Asha';

-- @step T1
UPDATE accounts SET balance = 70 WHERE name = 'Asha';

-- @step T2 blocks
UPDATE accounts SET balance = 50 WHERE name = 'Asha';

-- @step T1
COMMIT;

-- @step T2
COMMIT;
