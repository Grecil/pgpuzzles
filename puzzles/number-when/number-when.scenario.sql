-- @title Transaction ID assignment
-- @sessions T1
-- @each xids locks heap(accounts) rows(accounts)

-- @setup
CREATE TABLE accounts (name text PRIMARY KEY, balance int);
INSERT INTO accounts VALUES ('Asha', 100), ('Ben', 50);

-- @probe "The starting data."

-- @step T1
BEGIN;

-- @step T1
SELECT balance FROM accounts WHERE name = 'Asha';

-- @step T1
SELECT pg_current_xact_id_if_assigned();

-- @step T1
UPDATE accounts SET balance = balance - 20 WHERE name = 'Asha';

-- @step T1
SELECT pg_current_xact_id_if_assigned();

-- @step T1
COMMIT;
