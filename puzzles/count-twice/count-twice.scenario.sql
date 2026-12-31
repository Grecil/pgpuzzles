-- @title Repeated SELECT in Read Committed
-- @sessions T1 T2
-- @each xids locks heap(accounts) rows(accounts)

-- @setup
CREATE TABLE accounts (name text PRIMARY KEY, balance int);
INSERT INTO accounts VALUES ('Asha', 100), ('Ben', 50);

-- @probe "The starting data."

-- @step T1
BEGIN;

-- @step T1
INSERT INTO accounts VALUES ('Chen', 30);

-- @step T2
BEGIN;

-- @step T2
SELECT count(*) FROM accounts;

-- @step T1
COMMIT;

-- @step T2
SELECT count(*) FROM accounts;

-- @step T2
COMMIT;
