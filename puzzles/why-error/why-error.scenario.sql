-- @title The purpose of serialization errors
-- @sessions T1 T2 T3
-- @each xids locks heap(accounts) rows(accounts)

-- @setup
CREATE TABLE accounts (name text PRIMARY KEY, balance int);
INSERT INTO accounts VALUES ('Asha', 100), ('Ben', 50);

-- @probe "The starting data."

-- @step T2
BEGIN ISOLATION LEVEL REPEATABLE READ;

-- @step T2
SELECT balance FROM accounts WHERE name = 'Asha';

-- @step T1
UPDATE accounts SET balance = balance - 80 WHERE name = 'Asha';

-- @step T2 errors=40001
UPDATE accounts SET balance = balance - 50 WHERE name = 'Asha';

-- @step T2
ROLLBACK;

-- @step T1
UPDATE accounts SET balance = 100 WHERE name = 'Asha';

-- @step T3
BEGIN ISOLATION LEVEL READ COMMITTED;

-- @step T3
SELECT balance FROM accounts WHERE name = 'Asha';

-- @step T1
UPDATE accounts SET balance = balance - 80 WHERE name = 'Asha';

-- @step T3
UPDATE accounts SET balance = balance - 50 WHERE name = 'Asha';

-- @step T3
COMMIT;
