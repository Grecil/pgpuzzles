-- @title Transaction status after a crash
-- @sessions T1 T2 T3
-- @each xids locks heap(accounts) rows(accounts)

-- @setup
CREATE TABLE accounts (name text PRIMARY KEY, balance int);
INSERT INTO accounts VALUES ('Asha', 100), ('Ben', 50);

-- @probe "The starting data."

-- @step T3
BEGIN;

-- @step T3
UPDATE accounts SET balance = balance + 10 WHERE name = 'Ben';

-- @step obs
CHECKPOINT;

-- @crash

-- @restart

-- @step T1
BEGIN;

-- @step T1
UPDATE accounts SET balance = balance - 20 WHERE name = 'Asha';

-- @step T2
BEGIN;

-- @step T2
UPDATE accounts SET balance = balance + 5 WHERE name = 'Ben';

-- @step T2 blocks
UPDATE accounts SET balance = balance + 5 WHERE name = 'Asha';

-- @step obs
CHECKPOINT;

-- @step obs
SELECT string_agg(((get_byte(pg_read_binary_file('pg_xact/0000'), x / 4) >> (x % 4 * 2)) & 3)::text, ' ' ORDER BY lp) AS commit_log_bits FROM (SELECT lp, t_xmin::text::int AS x FROM heap_page_items(get_raw_page('accounts', 0)) WHERE lp IN (3, 4)) v;

-- @step T1
COMMIT;

-- @step T2
COMMIT;
