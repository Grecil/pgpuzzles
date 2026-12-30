-- @title Gold status during a transfer
-- @sessions T1 T2
-- @each xids locks heap(accounts) rows(accounts)

-- @setup
CREATE TABLE accounts (name text PRIMARY KEY, balance int, gold boolean DEFAULT false);
INSERT INTO accounts VALUES ('Asha', 120), ('Ben', 90);

-- @probe "The starting data."

-- @step T1 "T1 opens a transaction."
BEGIN;

-- @step T1 "T1 takes 40 from Asha."
UPDATE accounts SET balance = balance - 40 WHERE name = 'Asha';

-- @step T1 "T1 gives 40 to Ben."
UPDATE accounts SET balance = balance + 40 WHERE name = 'Ben';

-- @step T2 blocks "T2 finds Asha and waits for T1."
UPDATE accounts SET gold = true WHERE balance >= 100;

-- @step T1 "T1 commits. T2 wakes up."
COMMIT;

-- @step T2 "The result."
SELECT * FROM accounts ORDER BY name;
