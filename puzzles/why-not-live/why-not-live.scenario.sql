-- @title SUM across two statements
-- @sessions T1 T2
-- @each xids locks heap(accounts) rows(accounts)

-- @setup
CREATE TABLE accounts (name text PRIMARY KEY, balance int);
INSERT INTO accounts VALUES ('Asha', 100), ('Ben', 100);

-- @probe "The starting data."

-- @step T2
BEGIN;

-- @step T2
SELECT balance FROM accounts WHERE name = 'Asha';

-- @step T1
BEGIN;

-- @step T1
UPDATE accounts SET balance = CASE name WHEN 'Asha' THEN balance - 50 ELSE balance + 50 END WHERE name IN ('Asha', 'Ben');

-- @step T1
COMMIT;

-- @step T2
SELECT balance FROM accounts WHERE name = 'Ben';

-- @step T2
SELECT sum(balance) FROM accounts;

-- @step T2
COMMIT;
