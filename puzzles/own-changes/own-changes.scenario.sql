-- @title Visibility of your own changes
-- @sessions T1 T2
-- @each xids locks heap(accounts) rows(accounts)

-- @setup
CREATE TABLE accounts (name text PRIMARY KEY, balance int);
INSERT INTO accounts VALUES ('Asha', 100), ('Ben', 50);

-- @probe "The starting data."

-- @step T2
BEGIN ISOLATION LEVEL REPEATABLE READ;

-- @step T2
SELECT count(*) FROM accounts;

-- @step T1
INSERT INTO accounts VALUES ('Chen', 30);

-- @step T2
INSERT INTO accounts VALUES ('Dev', 40);

-- @step T2
SELECT string_agg(name, ', ' ORDER BY name) FROM accounts;

-- @step T2
COMMIT;
