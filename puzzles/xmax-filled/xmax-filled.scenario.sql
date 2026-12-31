-- @title A number in xmax
-- @sessions T1 T2 T3
-- @each xids locks heap(accounts) rows(accounts)

-- @setup
CREATE TABLE accounts (name text PRIMARY KEY, balance int);
INSERT INTO accounts VALUES ('Asha', 100), ('Ben', 50);

-- @probe "The starting data."

-- @step T1
BEGIN;

-- @step T1
DELETE FROM accounts WHERE name = 'Asha';

-- @step T1
ROLLBACK;

-- @step T2
BEGIN;

-- @step T2
SELECT name, balance FROM accounts WHERE name = 'Ben' FOR UPDATE;

-- @step T2
COMMIT;

-- @step T3
SELECT name, balance FROM accounts ORDER BY name;
