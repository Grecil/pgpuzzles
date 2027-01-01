// Turns a puzzle file and its recording into the frames the page draws.
// Balances, transaction numbers, statements and results are read from the recording, never typed in.
// The one exception is a replay of a wrong answer: it shows things that didn't happen, so it says them itself.
import path from "node:path";

export type State = "committed" | "uncommitted" | "replaced" | "deleted" | "rolled back";
export type Version = { value: string; gold: boolean; xmin: number; xmax: number; state: State; by?: string; lock?: string };
export type Kind = "ran" | "begins" | "waits" | "commits" | "rolls" | "woke" | "claim" | "error" | "system" | "crash" | "restart";
export type LogRow = { session: string; sql?: string; result?: string; kind: Kind; ends?: boolean; xid?: number };
export type Chip = { key: string; label: string; note: string; tone: "done" | "open" | "gone" | "none" };
const LEGEND = "xmin is the transaction that made this version. xmax is the one that replaced, deleted or locked it.";

export type Strip = { id: string; title: string; value?: string; chips: Chip[] };
export type Frame = {
  text: string;
  rule?: string;
  log: LogRow[];
  versions: Record<string, Version[]>;
  committed: { name: string; balance: string; gold: boolean }[];
  strips: Strip[];
  look?: { at: string; test: string; pass: boolean; by: string };
  wait?: { at: string; by: string };
  broken?: string[];
};

/** Anything below the first number a scenario hands out was there before the scene started */
const FIRST_NORMAL_XID = 3;
const list = (x: any) => (x == null ? [] : Array.isArray(x) ? x : [x]);

/** what psql would say, on one line */
export function outcome(r: any): string | undefined {
  if (!r) return;
  if (r.columns?.length) {
    const flat = r.data.map((row: any[]) => row.map((v) => (v === null ? "NULL" : v === "t" ? "true" : v === "f" ? "false" : v)).join(" "));
    const text = flat.join(", ");
    const tag = r.command === "SELECT" || r.command === "SHOW" ? "" : `${r.command} ${r.rows}: `;
    if (!r.data.length) return r.command === "SELECT" ? "no rows" : `${r.command} 0`;
    return text.length <= 48 ? tag + text : `${r.data.length} rows`;
  }
  return r.rows == null ? undefined : `${r.command} ${r.rows}`;
}

export async function loadPuzzle(dir: string) {
  const read = (f: string) => Bun.file(path.join(dir, f));
  const id = path.basename(dir);
  const p: any = Bun.YAML.parse(await read("puzzle.yaml").text());
  const recording = p.recording ?? `${id}.trace.json`;
  const raw = (await read(recording).text()).replaceAll("\r\n", "\n");
  const trace: any = JSON.parse(raw);
  const steps = trace.steps;

  // which session each transaction number belongs to
  const owner: Record<number, string> = {};
  const first: Record<string, number> = {};
  for (const s of steps)
    for (const [name, x] of Object.entries<any>(s.xids ?? {}))
      if (x.xid) {
        owner[x.xid] = name;
        first[name] ??= x.xid;
      }
  // a statement outside a transaction is over before the recorder looks, but its number is new in that step
  const known = new Set<string>();
  for (const s of steps)
    for (const x of Object.keys(s.xact ?? {})) {
      if (!known.has(x) && Number(x) >= trace.base.xid && s.i > 0 && !s.kind && s.session !== "obs") owner[Number(x)] ??= s.session;
      known.add(x);
    }
  for (const [name, x] of Object.entries<any>(p.owners ?? {})) for (const n of list(x)) owner[Number(fill(String(n)))] = name;

  /** {T1} is T1's first number, {T1@4} its number at step 4, {Asha.2@4} the xmin of Asha's second version there. +1 and -1 work too */
  function fill(s: string): string {
    s = s.replace(/\{([a-z]+)\}/g, (all, word) => value(p.tokens?.[word]) ?? all);
    return s.replace(/\{(\w+)(?:\.(\d+))?(?:@(\d+))?([+-]\d+)?\}/g, (all, name, version, at, plus) => {
      const x = version ? tuples(Number(at)).filter((t: any) => t.data.name === name)[Number(version) - 1]?.xmin : at ? steps[Number(at)].xids[name]?.xid : first[name];
      if (!x) throw new Error(`${id}: nothing to put in ${all}`);
      return String(x + Number(plus ?? 0));
    });
  }
  /** "Asha.2@3" is the value in Asha's second version at step 3, for puzzles where a number comes out of the run */
  function value(ref?: string): string | undefined {
    const [, name, n, at] = /^(\w+)\.(\d+)@(\d+)$/.exec(ref ?? "") ?? [];
    return name && tuples(Number(at)).filter((t: any) => t.data.name === name)[Number(n) - 1].data[p.column ?? "balance"];
  }
  function tuples(at: number): any[] {
    for (let i = at; i >= 0; i--) if (steps[i].heap?.accounts) return steps[i].heap.accounts.flatMap((pg: any) => pg.tuples.map((t: any) => ({ ...t, blk: pg.block }))).filter((t: any) => t.data && (!p.only || p.only.includes(t.data.name)));
    throw new Error(`${id}: step ${at} has no rows recorded`);
  }
  const status = (at: number, x: number) => {
    if (x < Math.max(trace.base.xid, FIRST_NORMAL_XID)) return "committed";
    for (let i = at; i >= 0; i--) if (steps[i].xact?.[x]) return steps[i].xact[x];
    return "in progress";
  };

  const column = p.column ?? "balance";
  const limit = /^(\w+) (>=|>|=) (\d+)$/.exec(p.condition ?? "");
  const holds = (v: string) => (limit![2] === ">=" ? Number(v) >= Number(limit![3]) : limit![2] === ">" ? Number(v) > Number(limit![3]) : v === limit![3]);

  // ---- the log ----
  const SYSTEM = new Set(["obs", "server"]);
  const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
  function logRow(l: any): LogRow {
    const n = typeof l === "number" ? l : l.n;
    const before = new Set(steps.slice(0, n).flatMap((s: any) => Object.keys(s.xact ?? {})));
    const xid = Object.keys(steps[n].xact ?? {}).map(Number).find((x) => !before.has(String(x)) && owner[x] === steps[n].session);
    return { ...statement(n, l), ...(xid && { xid }) };
  }
  function statement(n: number, l: any): LogRow {
    const s = steps[n];
    if (s.kind) return { session: "system", sql: s.kind === "crash" ? "The server loses power" : "The server starts again", kind: s.kind };
    const note = l.note && fill(l.note);
    const sql = l.sql ?? `${oneLine(s.sql)};`;
    const session = SYSTEM.has(s.session) ? "system" : s.session;
    if (s.status === "blocked") return { session, sql, result: note ?? `waits for ${s.blocked.by.join(", ")}`, kind: "waits" };
    if (s.status === "error") return { session, sql, result: note ?? `ERROR: ${s.error.message}`, kind: "error" };
    const kind: Kind = session === "system" ? "system" : /^BEGIN/i.test(sql) ? "begins" : /^COMMIT/i.test(sql) ? "commits" : /^ROLLBACK/i.test(sql) ? "rolls" : "ran";
    return { session, sql, result: note ?? outcome(s.result), kind };
  }
  function wokeRow(at: number, session: string): LogRow {
    const w = steps[at].woke?.find((x: any) => x.session === session);
    if (!w) throw new Error(`${id}: ${session} doesn't wake up at step ${at}`);
    return { session, result: w.error ? `ERROR: ${w.error.message}` : outcome(w.result), kind: w.error ? "error" : "woke", ends: !steps[at].xids?.[session]?.inTxn };
  }

  // ---- the row versions ----
  function versionsAt(f: any) {
    const at = f.at;
    // the recorder looks after a waiting session has woken. for the moment just before, leave out its marks
    const hidden = new Set(f.before_wake ? (steps[at].woke ?? []).map((w: any) => first[w.session]).concat(Object.keys(owner).map(Number).filter((x) => steps[at].woke?.some((w: any) => w.session === owner[x]))) : []);
    const out: Record<string, Version[]> = {};
    for (const t of tuples(at)) {
      if (hidden.has(t.xmin)) continue;
      const lockOnly = t.flags.includes("HEAP_XMAX_LOCK_ONLY");
      // a woken session has written over what was in xmax before
      const was = () => tuples(at - 1).find((o: any) => o.blk === t.blk && o.lp === t.lp && o.xmin === t.xmin)?.xmax ?? 0;
      const earlier = hidden.has(t.xmax) ? was() : t.xmax;
      const xmax = hidden.has(earlier) ? 0 : earlier;
      const made = status(at, t.xmin);
      const ended = xmax && !lockOnly ? status(at, xmax) : "";
      const moved = String(t.ctid) !== String([t.blk, t.lp]);
      (out[t.data.name] ??= []).push({
        value: t.data[column],
        gold: t.data.gold === "t",
        xmin: t.xmin,
        xmax,
        state: made === "aborted" ? "rolled back" : made !== "committed" ? "uncommitted" : ended === "committed" ? (moved ? "replaced" : "deleted") : "committed",
        by: owner[t.xmin],
        lock: xmax && lockOnly && status(at, xmax) === "in progress" ? owner[xmax] : undefined,
      });
    }
    return out;
  }

  // ---- the strips ----
  function strip(want: any, at: number): Strip {
    const [kind, arg] = typeof want === "string" ? [want, undefined] : Object.entries<any>(want)[0];
    const chip = (x: number, note: string, tone: Chip["tone"]): Chip => ({ key: String(x), label: String(x) + (owner[x] ? ` ${owner[x]}` : ""), note, tone });
    const numbers = () => {
      const xs = new Set<number>();
      for (let i = 0; i <= at; i++) {
        for (const x of Object.values<any>(steps[i].xids ?? {})) if (x.xid) xs.add(x.xid);
        for (const x of Object.keys(steps[i].xact ?? {})) if (Number(x) >= trace.base.xid) xs.add(Number(x));
      }
      return [...xs].sort((a, b) => a - b);
    };
    if (kind === "running") {
      const open = numbers().filter((x) => status(at, x) === "in progress");
      return { id: "running", title: "Running list", value: open.length ? undefined : "nobody", chips: steps[at].kind === "crash" ? [] : open.map((x) => chip(x, "running", "open")) };
    }
    if (kind === "ledger" || kind === "numbers") {
      const cut = new Set(list(p.cut_off).map((x: string) => Number(fill(x))));
      const say = (x: number): [string, Chip["tone"]] => {
        const st = status(at, x);
        if (kind === "ledger" && cut.has(x) && st !== "in progress") return ["nothing", "none"];
        if (kind === "ledger" && st === "in progress") return ["nothing yet", "none"];
        return st === "committed" ? ["committed", "done"] : st === "aborted" ? ["rolled back", "gone"] : ["running", "open"];
      };
      const own = numbers().filter((x) => !arg?.from || x >= Number(fill(arg.from)));
      return { id: kind, title: kind === "ledger" ? "Commit log" : "Transactions", chips: own.map((x) => chip(x, ...say(x))) };
    }
    if (kind === "snapshot") {
      const who = arg.of;
      let text = "";
      for (let i = arg.at ?? at; i >= 0 && !text; i--) {
        const s = steps[i];
        if (s.session === who && /pg_current_snapshot\(\)/.test(s.sql) && s.result?.data?.[0]) text = s.result.data[0].find((v: string) => /^\d+:\d+:/.test(v)) ?? "";
        else if (s.xids?.[who]?.snap && s.xids[who].iso !== "read committed") text = `${s.xids[who].snap.xmin}:${s.xids[who].snap.xmax}:${s.xids[who].snap.xip}`;
        if (arg.at != null) break;
      }
      const title = arg.title ?? `${who}’s snapshot`;
      if (!text) return { id: "snapshot", title, value: "not taken yet", chips: [] };
      const [min, max, xip] = text.split(":");
      const running = xip ? xip.split(",").map(Number) : [];
      const chips: Chip[] = [];
      if (!arg.plain)
        for (let x = Math.max(trace.base.xid, Math.min(Number(min), ...numbers())); x <= Number(max); x++) {
          if (x === Number(max)) chips.push({ key: String(x), label: `${x} and up`, note: "too new", tone: "none" });
          else chips.push(running.includes(x) ? chip(x, "running then", "open") : chip(x, "finished", "done"));
        }
      return { id: "snapshot", title, value: text, chips };
    }
    if (kind === "wal") {
      const chips: Chip[] = [];
      for (let i = 0; i <= at; i++)
        for (const r of steps[i].wal?.records ?? []) {
          if (!r.xid || !owner[r.xid]) continue;
          const note = r.rmgr === "Transaction" ? r.type.toLowerCase().replace("abort", "rollback") : r.rmgr === "Heap" && /UPDATE|INSERT|DELETE/.test(r.type) ? "row changed" : "";
          if (note) chips.push({ key: `${r.xid}-${chips.length}`, label: owner[r.xid], note, tone: note === "commit" ? "done" : note === "rollback" ? "gone" : "open" });
        }
      return { id: "wal", title: "Write-ahead log", value: chips.length ? undefined : "nothing new", chips };
    }
    throw new Error(`${id}: unknown strip ${kind}`);
  }

  // ---- frames ----
  function frames(items: any[], before: LogRow[], show: any[]): Frame[] {
    let log = before;
    return list(items).map((f) => {
      log = [...log, ...list(f.do).map(logRow), ...list(f.woke).map((s: string) => wokeRow(f.at, s))];
      if (f.claim) {
        const [, session, result] = /^(\w+): (.*)$/.exec(fill(f.claim))!;
        log = [...log, { session, result, kind: "claim", ends: f.ends ?? true }];
      }
      const versions = versionsAt(f);
      for (const [cell, v] of Object.entries<any>(f.set ?? {})) {
        const [name, n] = cell.split(".");
        const row = (versions[name] ??= []);
        const i = Number(n) - 1;
        const change = { ...v, ...(v.value != null ? { value: String(v.value) } : {}), ...(v.xmin ? { xmin: Number(fill(String(v.xmin))) } : {}), ...(v.xmax ? { xmax: Number(fill(String(v.xmax))) } : {}) };
        row[i] = { value: "", gold: false, xmin: 0, xmax: 0, state: "committed", ...row[i], ...change };
      }
      for (const cell of list(f.drop)) {
        const [name, n] = cell.split(".");
        versions[name].splice(Number(n) - 1, 1);
      }
      for (const name of list(f.gold)) versions[name].at(-1)!.gold = true;
      const committed = Object.entries(versions).flatMap(([name, vs]) => vs.filter((v) => v.state === "committed").map((v) => ({ name, balance: v.value, gold: v.gold })));
      const by = f.by ?? p.looker ?? "T2";
      const out: Frame = { text: fill(f.text), log, versions, committed, strips: list(f.show ?? show).map((s) => strip(s, f.at)) };
      // a prediction can say what it expects on the running list and in the snapshot
      for (const s of out.strips) {
        const want = f.panels?.[s.id];
        if (s.id === "running" && want) Object.assign(s, { value: undefined, chips: list(want).map((x: string) => Number(fill(x))).map((x) => ({ key: String(x), label: `${x}${owner[x] ? ` ${owner[x]}` : ""}`, note: "running", tone: "open" })) });
        if (s.id === "snapshot" && want) s.value = fill(want);
      }
      if (f.rule) out.rule = fill(f.rule);
      if (f.wait) out.wait = { at: fill(f.wait), by };
      if (f.look) {
        const at = fill(f.look);
        if (f.test) out.look = { at, test: fill(f.test), pass: !!f.pass, by };
        else {
          const [name, n] = at.split(".");
          const { value } = versions[name][Number(n) - 1];
          out.look = { at, test: `${value} ${limit![2]} ${limit![3]}`, pass: holds(value), by };
        }
      }
      if (f.broken || f.rule) out.broken = f.broken ? list(f.broken).map(fill) : ["log"];
      return out;
    });
  }

  const show = list(p.show);
  const later = [...show, ...list(p.show_after)];
  const scene = frames(p.scene, [], p.hide_strips ? [] : show);
  const log = scene.at(-1)!.log;

  // the right answer is written first or anywhere; `key` says where the reader finds it
  const right = p.options.find((o: any) => o.correct);
  p.options = p.options.filter((o: any) => o !== right);
  p.options.splice("ABCD".indexOf(p.key), 0, right);
  for (const o of p.options) for (const k of ["text", "belief", "true_part", "fails", "rule", "here", "breaks_at"]) if (o[k]) o[k] = fill(o[k]);
  p.facts = list(p.facts).map(fill);
  for (const k of ["intro", "question", "takeaway", "bridge", "legend"]) if (p[k]) p[k] = fill(p[k]);

  // the second recording of the gold puzzle, where the WHERE reports every row it is asked about
  let checks: { name: string; value: string; pass: boolean; beforeWait: boolean }[] = [];
  if (p.row_checks) {
    const t: any = await read(p.row_checks).json();
    const said: string[] = t.steps.flatMap((s: any) => (s.woke ?? []).flatMap((w: any) => w.result?.notices ?? []));
    const spoken = t.steps.find((s: any) => s.blocked).blocked.notices.length;
    checks = said.map((line, i) => {
      const [, name, value, , pass] = /^checked (\w+): (\d+) >= (\d+) is (t|f)$/.exec(line)!;
      return { name, value, pass: pass === "t", beforeWait: i < spoken };
    });
  }

  /** `expect` in the puzzle file: what the recording must say for the answer to be right */
  const found = (key: string) => {
    const [n, what] = key.split(".");
    const s = steps[Number(n)];
    if (!what) return s.status === "blocked" ? `waits for ${s.blocked.by.join(", ")}` : s.error ? s.error.sqlstate : outcome(s.result);
    const woke = s.woke?.find((w: any) => w.session === what);
    if (woke) return woke.error ? woke.error.sqlstate : outcome(woke.result);
    if (what === "rows") return s.rows.accounts.data.map((r: string[]) => `${r[1]} ${r[2]}`).sort().join(", ");
    return tuples(Number(n)).filter((t: any) => t.data.name === what).map((t: any) => t.data[column]).join(", ");
  };

  /** which transaction numbers belong to T1, T2 and T3, from the frames the reader has seen */
  function ids(shown: Frame[]) {
    const seen = new Set(shown.flatMap((f) => [...Object.values(f.versions).flat().flatMap((v) => [v.xmin, v.xmax]), ...f.strips.flatMap((s) => s.chips.filter((c) => c.note !== "too new").map((c) => Number(c.key)))]));
    const mine: Record<string, number[]> = {};
    for (const [x, name] of Object.entries(owner)) if (seen.has(Number(x))) (mine[name] ??= []).push(Number(x));
    return Object.fromEntries(Object.entries(mine).map(([name, xs]) => [name, xs.length > 1 ? `ran transactions ${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : `is transaction ${xs[0]}`]));
  }
  const real = frames(p.real, log, later);
  const replays = p.options.map((o: any) => (o.replay ? frames(o.replay, log, list(o.show ?? later)) : null)) as (Frame[] | null)[];
  const named = p.legend != null || p.cells === false ? {} : ids(scene);
  // when one session has several numbers, or there's no table to read them from, each statement says its own
  if (p.cells !== false && !Object.values(named).some((x) => x.startsWith("ran"))) for (const f of [...scene, ...real, ...replays.flatMap((r) => r ?? [])]) for (const l of f.log) delete l.xid;

  const extra = list(p.also).map((f: string) => f);
  return {
    p,
    id,
    dir,
    trace,
    hash: Bun.hash(raw).toString(16),
    recording,
    engine: trace.engine,
    owner,
    scene,
    real,
    // a puzzle with its own `legend` would give its answer away with the full one, or with the numbers
    legend: { scene: (p.legend ?? LEGEND) as string, after: LEGEND },
    ids: { scene: named, after: p.cells === false ? {} : ids([...scene, ...real]) },
    replays,
    checks,
    expect: Object.entries<any>(p.expect ?? {}).map(([k, want]) => ({ key: k, want: fill(String(want)), got: found(k) })),
    script: p.proof.script ? await read(p.proof.script).text() : (await read(recording.replace(".trace.json", ".scenario.sql")).text()).replaceAll("\r\n", "\n"),
    output: p.proof.output ? await read(p.proof.output).text() : transcript(trace),
    extra: await Promise.all(extra.map(async (f) => ({ name: f, script: (await read(`${f}.scenario.sql`).text()).replaceAll("\r\n", "\n"), output: transcript(await read(`${f}.trace.json`).json()) }))),
  };
}
export type Loaded = Awaited<ReturnType<typeof loadPuzzle>>;

/** A recording as plain text: every statement, what came back, and every row version afterwards */
export function transcript(t: any): string {
  const out = [`${t.engine.build}`, `Image ${t.engine.image}`, "", "== setup", t.setup, ""];
  const table = (r: any) => {
    if (r.error) return [`ERROR ${r.error.sqlstate}: ${r.error.message}`, ...(r.error.detail ? r.error.detail.split("\n").map((d: string) => `  ${d}`) : [])];
    const x = r.result;
    if (!x) return [];
    if (!x.columns?.length) return [[x.command, x.rows].filter((v) => v != null).join(" ")];
    return [x.columns.map((c: any) => c.name).join(" | "), ...x.data.map((row: any[]) => row.map((v) => v ?? "NULL").join(" | ")), `(${x.data.length} row${x.data.length === 1 ? "" : "s"})`];
  };
  for (const s of t.steps) {
    out.push(`== step ${s.i}: ${s.kind ? { crash: "docker kill (every Postgres process gets SIGKILL)", restart: "docker start (crash recovery runs)" }[s.kind as "crash"] : s.session === "obs" ? "a separate session" : s.session}`);
    if (!s.kind && s.sql) out.push(`${s.sql};`);
    if (s.status === "blocked") out.push(`... waits for ${s.blocked.by.join(", ")} (pg_blocking_pids)`);
    out.push(...table(s));
    for (const w of s.woke ?? []) out.push(`-- ${w.session} stops waiting:`, ...table(w));
    const rows = (s.heap?.accounts ?? []).flatMap((p: any) => p.tuples).filter((x: any) => x.data);
    if (rows.length) out.push("-- every row version in the table (pageinspect):", ...rows.map((x: any) => `   ${String(x.data.name).padEnd(6)} ${String(x.data.balance).padStart(5)}   xmin ${x.xmin}   xmax ${x.xmax}${x.flags.includes("HEAP_XMAX_LOCK_ONLY") ? " (lock only)" : ""}`));
    const xact = Object.entries(s.xact ?? {}).filter(([x]) => Number(x) >= t.base.xid);
    if (xact.length) out.push(`-- pg_xact_status: ${xact.map(([x, v]) => `${x} ${v}`).join(", ")}`);
    out.push("");
  }
  return out.join("\n");
}
