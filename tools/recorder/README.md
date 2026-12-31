# Recorder

Runs a puzzle's scenario on a real Postgres 19.0 and saves what the server looked like after every step. The animations are drawn from these files.

It needs Docker running, Bun, and the image (`docker pull postgres:19.0`).

```sh
bun install
bun run record                 # record every puzzle
bun run record <file>          # record one .scenario.sql file
bun run record --check         # run again and compare with the saved files
bun run record --repeat 20     # run 20 times, compare every run, and note the count in puzzles/runs.json
bun run record --jobs 6        # how many servers to run at once (4 is the default)
```

Each run starts its own container, reachable only from this computer, and removes it at the end.

## Scenario files

```sql
-- @title Gold status during a transfer
-- @sessions T1 T2
-- @each xids locks heap(accounts) rows(accounts)

-- @setup
CREATE TABLE ...;

-- @step T1 "A note about this step."
BEGIN;

-- @step T2 blocks "This statement must wait."
UPDATE ...;
```

- `blocks` means the step must wait for a lock. The run fails if it doesn't wait, or if a step waits without this flag.
- `errors=40001` means the step must fail with that error code.
- `@each` lists what to look at after every step: `xids`, `locks`, `buffers`, `wal`, `heap(table)`, `btree(index)`, `hash(index)`, `vm(table)`, `fsm(table)`, `rows(table)`, `stats`, `log`.
- `rows(table)` is the committed data, as a new transaction sees it.
- `-- @crash` cuts the server off without a clean shutdown, and `-- @restart` starts it again, so that recovery runs.
- `-- @session T1 deadlock_timeout=20s` sets something for one session.
- `-- @step obs` runs a statement in a separate session that isn't part of the story.

Autovacuum is off and a few other settings are fixed so that runs repeat exactly. Every recording lists them under `server`.

## Where it comes from

This is an adapted copy of [pgtrace](https://github.com/harshpreet931/select-from-everything/tree/9b7f62fed9b9538814c80224d5fd05c79f7115eb/tools/pgtrace) by Harshpreet Singh and contributors, used under the MIT licence in [LICENSE](LICENSE). Changes:

- It runs `postgres:19.0` in Docker instead of a local Postgres 18.
- It refuses to record on any other version.
- After a wake-up it waits longer than `deadlock_timeout` before it calls a session blocked. Otherwise a deadlock could be recorded as a wait.
- A crash stops the container's server process, and a restart starts it on the same data.
- The explain, stages, dataset and PGlite features were left out. A scenario that uses one fails with a message.
