// Run one parsed scenario against a throwaway Postgres and record the server after every step.
// Adapted from pgtrace (see ../README.md): Docker instead of a local install, and without
// its explain, stages, dataset and PGlite support. A crash is a real SIGKILL of the container.

import { RAW_TYPES, TRACE_SETTINGS, VERSION, lsnToNumber, startCluster } from "./docker-pg.mjs";
import { instrument, loadBuiltinTypes, runStatement, txnStatus, txnStatusSettled } from "./collect-pg.mjs";
import {
  Catalog,
  lit,
  normalizeText,
  probeBtree,
  probeBuffers,
  probeFsm,
  probeHash,
  probeHeap,
  probeLocks,
  probeLog,
  probeRows,
  probeStats,
  probeVm,
  probeXact,
  probeXids,
  readWal,
  walPointers,
} from "./probes.mjs";
import { splitSql } from "./split.mjs";

const INSPECT_EXT = ["pageinspect", "pg_buffercache", "pg_visibility", "pg_freespacemap", "pg_walinspect"];

/** how long a step may sit blocked before we call it blocked and move on */
const BLOCK_WINDOW_MS = 500;
/** the same for a step that is not marked blocks. it may wait for a moment, until Postgres finds a deadlock */
const UNEXPECTED_BLOCK_MS = 10_000;
/** how long a woken session must stay blocked before we believe it. longer than deadlock_timeout, or a deadlock looks like a wait */
const STILL_BLOCKED_MS = 400;
/** how long a step may run without being blocked */
const STEP_TIMEOUT_MS = 30_000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** settings that are about logging, not about what the scenario shows */
const QUIET = new Set(["log_line_prefix", "log_min_messages", "log_error_verbosity", "log_checkpoints"]);

/** statements that run without taking a snapshot (so they can't fix a repeatable read snapshot) */
const NO_SNAPSHOT = /^\s*(BEGIN|START\s+TRANSACTION|SET|RESET|SHOW|LOCK|SAVEPOINT|RELEASE|ROLLBACK|COMMIT|END|ABORT|CHECKPOINT|LISTEN|NOTIFY|UNLISTEN|PREPARE\s+TRANSACTION)\b/i;

class ScenarioError extends Error {}

// ------------------------------------------------------------------------------------- engines

async function openServer(sc) {
  const settings = { ...TRACE_SETTINGS, ...sc.server };
  const cluster = await startCluster({ settings, checksums: sc.checksums });
  const eng = { cluster, settings, hasActivity: true };

  const rawQuery = (client) => async (sql) => (await client.query({ text: sql, rowMode: "array", types: RAW_TYPES })).rows;

  eng.connectObserver = async () => {
    const c = await cluster.connect({ application_name: "pgtrace" });
    // the observer reads pages, catalogs and views all the time. keep it out of the statistics.
    await c.query("SET track_counts = off");
    instrument(c);
    await loadBuiltinTypes(c);
    eng.probeClient = c;
    eng.q = rawQuery(c);
    eng.run = (sql) => runStatement(c, sql);
  };

  /** a scenario session (or the obs session): its own backend */
  eng.connectSession = async (name, sessionSettings = {}) => {
    const c = await cluster.connect({ application_name: name });
    instrument(c);
    await loadBuiltinTypes(c); // before any step: never read the catalog mid-transaction
    for (const [k, v] of Object.entries(sessionSettings)) await c.query(`SET ${k} = ${lit(v)}`);
    const s = makeSession(name, c);
    s.defaultIso = (await s.query("SHOW default_transaction_isolation"))[0][0];
    s.iso = s.defaultIso;
    return s;
  };

  function makeSession(name, client) {
    const s = {
      name,
      client,
      pid: client.processID,
      iso: "read committed",
      snapTaken: false,
      lastSnap: null,
      pending: null,
      dead: false,
      settings: {},
      txn: () => (s.dead ? "I" : txnStatus(client)),
      settle: () => txnStatusSettled(client).catch(() => {}),
      query: rawQuery(client),
      /** run each statement of `sql` in order; resolves to the last StatementResult (or the first error) */
      async send(sql) {
        let last = null;
        for (const st of splitSql(sql)) {
          last = await runStatement(client, st.sql);
          if (last.error) break;
        }
        // after an error, wait for the ReadyForQuery that says "E" (collect-pg.mjs)
        if (last?.error && !s.dead) await txnStatusSettled(client).catch(() => {});
        return last;
      },
    };
    return s;
  }

  eng.setup = async (statements, onError) => {
    // setup runs in its own connection (with statistics on, like any real load), closed after
    const c = await cluster.connect({ application_name: "pgtrace setup" });
    instrument(c);
    await loadBuiltinTypes(c);
    try {
      for (const st of statements) {
        const r = await runStatement(c, st.sql);
        if (r.error) onError(st, r.error);
      }
    } finally {
      await c.end();
    }
  };

  eng.logSize = () => cluster.log().length;
  eng.logSince = (off) => cluster.log().slice(off).split("\n").filter(Boolean);
  eng.close = () => cluster.destroy();
  await eng.connectObserver();
  return eng;
}

// ------------------------------------------------------------------------------------- the run

/**
 * @param {ReturnType<import("./scenario.mjs").parseScenario>} sc
 */
export async function runScenario(sc, { log = () => {} } = {}) {
  const where = (st) => `${sc.file}:${st.line}`;
  const fail = (msg) => {
    throw new ScenarioError(msg);
  };
  const warnings = [];
  const warn = (m) => {
    if (!warnings.includes(m)) warnings.push(m);
  };

  if (sc.db || sc.engine) fail(`${sc.file}: @db and @engine aren't supported by this recorder`);
  for (const st of sc.steps) if (!["sql", "probe", "crash", "restart"].includes(st.kind)) fail(`${where(st)}: @${st.kind} isn't supported by this recorder yet`);

  const eng = await openServer(sc);
  try {
    // always the current observer connection (it is replaced after a restart)
    const q = (sql) => eng.q(sql);
    const [[version, build, block, walBlock, seg, checksums, io]] = await q(
      `SELECT current_setting('server_version'), version(), current_setting('block_size'), current_setting('wal_block_size'),
              pg_size_bytes(current_setting('wal_segment_size'))::text, current_setting('data_checksums'), current_setting('io_method')`,
    );
    const major = Number(version.split(".")[0]);
    const shortVersion = /^\d+(\.\d+)?/.exec(version)[0];
    if (shortVersion !== VERSION) fail(`server is Postgres ${version}, puzzles are proven on ${VERSION}`);

    // the inspection extensions, then the scenario's own setup
    const exts = [...new Set([...INSPECT_EXT, ...sc.ext])];
    await eng.setup(
      exts.map((e) => ({ sql: `CREATE EXTENSION IF NOT EXISTS ${e}` })),
      (st, e) => fail(`${sc.file}: ${st.sql}: ${e.message}`),
    );
    await eng.setup(sc.setupStatements, (st, e) => {
      const line = sc.setup.slice(0, st.offset).split("\n").length;
      fail(`${sc.file}: @setup statement ${line}: ${e.sqlstate} ${e.message}\n  in: ${st.sql.slice(0, 200)}`);
    });

    // vacuum the system catalogs: CREATE EXTENSION and DDL leave dead catalog tuples, and the
    // first probe that looks up a function would prune them, writing WAL the scenario didn't cause
    const [[cats]] = await q(
      `SELECT string_agg(c.oid::regclass::text, ', ' ORDER BY c.oid) FROM pg_class c WHERE c.relnamespace = 'pg_catalog'::regnamespace AND c.relkind = 'r'`,
    );
    await eng.setup([{ sql: `VACUUM ${cats}` }], (st, e) => fail(`${sc.file}: catalog vacuum: ${e.message}`));

    // sessions (declared order), then the obs session if any step uses it
    const sessions = [];
    for (const name of sc.sessions) sessions.push(await eng.connectSession(name, sc.sessionSettings[name]));
    let obs = null;
    if (sc.steps.some((s) => s.session === "obs" && s.kind !== "probe")) obs = await eng.connectSession("obs");
    const byName = new Map(sessions.map((s) => [s.name, s]));
    if (obs) byName.set("obs", obs);
    const pidName = new Map();
    const refreshPids = () => {
      pidName.clear();
      for (const s of [...sessions, ...(obs ? [obs] : [])]) if (s.pid != null) pidName.set(s.pid, s.name);
    };
    refreshPids();

    const cat = new Catalog(q);
    await cat.refresh();
    let logOffset = eng.logSize();
    const ctx = {
      q,
      run: (sql) => eng.run(sql),
      cat,
      sessions,
      pidName,
      blockSize: Number(block),
      hasActivity: eng.hasActivity,
      warn,
      paths: [],
      logSince: () => {
        const lines = eng.logSince(logOffset);
        logOffset = eng.logSize();
        return lines;
      },
    };

    const [[nextXid]] = await q("SELECT pg_snapshot_xmax(pg_current_snapshot())::text");
    const basePtr = await walPointers(ctx);
    const base = { xid: Number(nextXid), lsn: basePtr.insert };

    const trace = {
      v: 1,
      scenario: sc.file,
      title: sc.title,
      engine: {
        version: shortVersion,
        major,
        blockSize: Number(block),
        walBlockSize: Number(walBlock),
        segSize: Number(seg),
        checksums: checksums === "on",
        ioMethod: io,
        build,
        image: eng.cluster.digest,
      },
      server: Object.fromEntries(Object.entries(eng.settings).filter(([k]) => !QUIET.has(k))),
      sessions: sc.sessions,
      rels: {},
      base,
      setup: sc.setup,
      steps: [],
    };

    // WAL bookkeeping: records are read in bulk (pg_walinspect only reads up to the flush
    // pointer), then handed to steps by LSN: a step with the wal probe gets the records inserted
    // since the previous step with the wal probe. epochs separate before and after a crash.
    const wal = { cursor: base.lsn, records: [], epoch: 0, start: [base.lsn], marks: [] };
    const readUpTo = async (to) => {
      const recs = await readWal(ctx, wal.cursor, to);
      for (const r of recs) wal.records.push({ ...r, _epoch: wal.epoch });
      if (recs.length) wal.cursor = recs[recs.length - 1].end;
    };

    // command is the bare command ("UPDATE", "CREATE TABLE"), rows the count from the tag:
    // adapters rebuild psql's "UPDATE 1" / "INSERT 0 1" from the two
    const toResult = (r) => ({
      command: r.command,
      rows: r.rowCount,
      columns: (r.columns ?? []).map((c) => ({ name: c.name, type: c.type })),
      data: r.rows,
      ...(r.notices.length ? { notices: r.notices.map((n) => n.message) } : {}),
    });
    const toError = (e) => {
      const out = { sqlstate: e.sqlstate, message: normalizeText(e.message, pidName) };
      if (e.detail) out.detail = normalizeText(e.detail, pidName);
      return out;
    };
    const noteSnapshot = (s, sql) => {
      if (splitSql(sql).some((x) => !NO_SNAPSHOT.test(x.sql))) s.snapTaken = true;
    };
    const settle = (s) => {
      if (s.txn() === "I") {
        s.snapTaken = false;
        s.lastSnap = null;
        s.iso = s.defaultIso;
      }
    };
    const checkErrors = (st, err, k) => {
      if (err && !st.errors) fail(`${where(st)}: step ${k} failed with ${err.sqlstate} ${err.message}. if that's the point, mark it errors=${err.sqlstate}`);
      if (!err && st.errors) fail(`${where(st)}: step ${k} was expected to fail (errors=${st.errors}) but succeeded`);
      if (err && st.errors !== "*" && st.errors !== err.sqlstate) fail(`${where(st)}: step ${k} failed with ${err.sqlstate}, expected ${st.errors}: ${err.message}`);
    };

    const isBlocked = async (s) => {
      if (!eng.hasActivity) return false;
      const others = [...pidName.keys()].filter((p) => p !== s.pid);
      if (!others.length) return false;
      const [[b]] = await q(`SELECT pg_isolation_test_session_is_blocked(${s.pid}, '{${others.join(",")}}'::int[])`);
      return b === "t";
    };

    /** send and wait: settles, or is blocked for the whole window */
    const sendStep = async (s, sql, st) => {
      noteSnapshot(s, sql);
      const p = s.send(sql).then(
        (r) => ({ r }),
        (e) => ({ e }),
      );
      s.pending = p;
      const t0 = Date.now();
      let blockedSince = null;
      for (;;) {
        const done = await Promise.race([p, sleep(5).then(() => null)]);
        if (done) {
          s.pending = null;
          if (done.e) fail(`${where(st)}: ${s.name} lost its connection: ${done.e.message}`);
          return { result: done.r };
        }
        const b = await isBlocked(s);
        if (b && blockedSince == null) blockedSince = Date.now();
        if (!b) blockedSince = null;
        if (blockedSince != null && Date.now() - t0 >= (st.blocks ? BLOCK_WINDOW_MS : UNEXPECTED_BLOCK_MS)) return { blocked: true };
        if (blockedSince == null && Date.now() - t0 > STEP_TIMEOUT_MS) fail(`${where(st)}: step ran for ${STEP_TIMEOUT_MS / 1000}s without finishing`);
      }
    };

    /** sessions blocked by earlier steps: wait until each has finished or is still (stably) blocked */
    const drain = async () => {
      const woke = [];
      for (const s of sessions.concat(obs ? [obs] : [])) {
        if (!s.pending) continue;
        const t0 = Date.now();
        let since = null;
        for (;;) {
          const done = await Promise.race([s.pending, sleep(5).then(() => null)]);
          if (done) {
            const ps = s.pendingStep;
            s.pending = null;
            s.pendingStep = null;
            const r = done.r;
            const w = { session: s.name, step: ps.k };
            if (done.e || !r) w.error = { sqlstate: "08006", message: "server closed the connection unexpectedly" };
            else if (r.error) w.error = toError(r.error);
            else w.result = toResult(r);
            if (!done.e) checkErrors(ps.st, r?.error, ps.k);
            settle(s);
            woke.push(w);
            break;
          }
          if (await isBlocked(s)) {
            since ??= Date.now();
            if (Date.now() - since >= STILL_BLOCKED_MS) break;
          } else since = null;
          if (Date.now() - t0 > STEP_TIMEOUT_MS) fail(`${s.name} neither finished nor blocked within ${STEP_TIMEOUT_MS / 1000}s`);
        }
      }
      // one that finished may have let go of a lock that another was waiting for
      return woke.length ? [...woke, ...(await drain())] : woke;
    };

    const blockedInfo = async (s) => {
      const [[pids]] = await q(`SELECT pg_blocking_pids(${s.pid})::text`);
      const by = (pids.replace(/[{}]/g, "") ? pids.replace(/[{}]/g, "").split(",") : []).map((p) => pidName.get(Number(p)) ?? `pid ${p}`);
      const lock = (await probeLocks(ctx, s.pid)).find((l) => !l.granted) ?? null;
      return { by, lock };
    };

    /** probes, in the fixed order */
    const runProbes = async (step, probes) => {
      const has = (n) => probes.filter((p) => p.name === n);
      if (probes.some((p) => ["heap", "btree", "hash", "vm", "fsm", "rows", "stats", "buffers"].includes(p.name))) await cat.refresh();
      if (has("xids").length) step.xids = await probeXids(ctx);
      if (has("locks").length) step.locks = await probeLocks(ctx);
      if (has("buffers").length) step.buffers = await probeBuffers(ctx);
      if (has("wal").length) {
        step.wal = { ...(await walPointers(ctx)), records: [] };
        wal.marks.push({ step, epoch: wal.epoch, to: step.wal.insert });
      }
      for (const p of has("heap")) (step.heap ??= {})[p.args[0]] = await probeHeap(ctx, p.args);
      for (const p of has("btree")) (step.btree ??= {})[p.args[0]] = await probeBtree(ctx, p.args);
      for (const p of has("hash")) (step.hash ??= {})[p.args[0]] = await probeHash(ctx, p.args);
      for (const p of has("vm")) (step.vm ??= {})[p.args[0]] = await probeVm(ctx, p.args);
      for (const p of has("fsm")) (step.fsm ??= {})[p.args[0]] = await probeFsm(ctx, p.args);
      for (const p of has("rows")) (step.rows ??= {})[p.args[0]] = await probeRows(ctx, p.args);
      if (has("stats").length) step.stats = await probeStats(ctx, has("stats").flatMap((p) => p.args));
      if (has("log").length) {
        step.log = probeLog(ctx);
      }
      // commit status of every xid on show
      if (step.xids || step.heap) {
        const xs = [];
        for (const e of Object.values(step.xids ?? {})) {
          if (e.xid) xs.push(e.xid);
          if (e.snap) xs.push(...e.snap.xip);
        }
        for (const pages of Object.values(step.heap ?? {}))
          for (const pg of pages)
            for (const t of pg.tuples) {
              if (t.xmin) xs.push(t.xmin);
              if (t.xmax && !(t.flags ?? []).includes("HEAP_XMAX_IS_MULTI")) xs.push(t.xmax);
            }
        const xact = await probeXact(ctx, xs);
        if (Object.keys(xact).length) step.xact = xact;
      }
    };

    for (const [k, st] of sc.steps.entries()) {
      log(`  ${k} ${st.kind === "sql" ? "" : `@${st.kind} `}${st.session ?? ""} ${(st.sql || st.note || "").split("\n")[0].slice(0, 70)}`);
      const step = { i: k, session: st.session, sql: st.sql || "", ...(st.note ? { note: st.note } : {}), status: "ok" };

      if (st.kind === "sql") {
        const s = byName.get(st.session);
        if (!s) fail(`${where(st)}: no session ${st.session}`);
        if (s.dead) fail(`${where(st)}: ${s.name} has no connection`);
        if (s.pending) fail(`${where(st)}: ${s.name} is still blocked by an earlier step, it can't run anything else`);

        const out = s === obs || !eng.hasActivity ? { result: await (noteSnapshot(s, st.sql), s.send(st.sql)) } : await sendStep(s, st.sql, st);
        if (out.blocked) {
          if (!st.blocks) fail(`${where(st)}: step ${k} (${s.name}) blocked. if that's the point, mark it: -- @step ${s.name} blocks`);
          step.status = "blocked";
          step.blocked = await blockedInfo(s);
          // what the statement has already said (RAISE NOTICE) before it started to wait
          const said = instrument(s.client).notices.map((n) => n.message);
          if (said.length) step.blocked.notices = said;
          s.pendingStep = { k, st, step };
        } else {
          if (st.blocks) fail(`${where(st)}: step ${k} is marked blocks but finished without waiting`);
          const r = out.result;
          checkErrors(st, r.error, k);
          if (r.error) {
            step.status = "error";
            step.error = toError(r.error);
          } else step.result = toResult(r);
          settle(s);
        }
      }

      if (st.kind === "crash") {
        step.kind = "crash";
        // keep what the log had safely on disk, then pull the plug
        if (wal.marks.length) await readUpTo((await walPointers(ctx)).flush);
        eng.cluster.crash();
        for (const s of [...sessions, ...(obs ? [obs] : [])]) Object.assign(s, { dead: true, pending: null, pendingStep: null });
        trace.steps.push(step);
        continue;
      }
      if (st.kind === "restart") {
        step.kind = "restart";
        await eng.cluster.restart();
        await eng.connectObserver();
        for (const [j, s] of sessions.entries()) {
          sessions[j] = await eng.connectSession(s.name, sc.sessionSettings[s.name]);
          byName.set(s.name, sessions[j]);
        }
        if (obs) byName.set("obs", (obs = await eng.connectSession("obs")));
        refreshPids();
        wal.epoch++;
        wal.start[wal.epoch] = wal.cursor;
      }

      const woke = await drain();
      if (woke.length) step.woke = [...(step.woke ?? []), ...woke];
      await runProbes(step, st.probes);
      trace.steps.push(step);
    }

    // flush whatever is still only in wal_buffers (a non-transactional message, after every
    // step's records), then read the rest of the WAL and hand records to steps
    if (wal.marks.length) {
      const [[endLsn]] = await q(`SELECT pg_logical_emit_message(false, 'pgtrace', 'end', true)::text`);
      await readUpTo(lsnToNumber(endLsn));
      const from = new Map();
      for (const m of wal.marks) {
        const start = from.get(m.epoch) ?? wal.start[m.epoch];
        m.step.wal.records = wal.records.filter((r) => r._epoch === m.epoch && r.lsn >= start && r.lsn < m.to).map(({ _epoch, ...r }) => r);
        from.set(m.epoch, Math.max(start, m.to));
      }
      // volatile: snapshots the bgwriter logs on its own, checkpoints nobody asked for
      for (const m of wal.marks) {
        const asked = /\bCHECKPOINT\b/i.test(m.step.sql);
        for (const r of m.step.wal.records) {
          if (r.rmgr === "Standby" && r.type === "RUNNING_XACTS" && !asked) r.volatile = true;
          if (r.rmgr === "XLOG" && /^CHECKPOINT/.test(r.type) && !asked) r.volatile = true;
        }
      }
    }

    await cat.refresh();
    trace.rels = await cat.describe();
    return { trace, warnings };
  } finally {
    await eng.close();
  }
}

export { ScenarioError };
