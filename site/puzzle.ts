// Turns a puzzle file and its recording into the frames the page draws.
// Balances, transaction numbers, statements and results are read from the recording, never typed in.
import path from "node:path";

export type Version = { value: string; gold: boolean; xmin: number; xmax: number; state: "committed" | "uncommitted" | "replaced" };
export type LogRow = { session: "T1" | "T2"; sql?: string; result?: string; kind: "ran" | "waits" | "commits" | "woke" | "claim" };
export type Frame = {
  text: string;
  rule?: string;
  log: LogRow[];
  versions: Record<string, { old: Version; new?: Version }>;
  committed: { name: string; balance: string; gold: boolean }[];
  look?: { row: string; version: "old" | "new"; test: string; pass: boolean };
  wait?: string;
  broken?: string[];
};

const BASE_XID = 3;

export async function loadPuzzle(dir: string) {
  const read = (f: string) => Bun.file(path.join(dir, f));
  const p: any = Bun.YAML.parse(await read("puzzle.yaml").text());
  const trace: any = await read(p.recording).json();
  const checks: any = await read(p.row_checks).json();
  const { column, at_least } = p.condition;
  const steps = trace.steps;
  const xid: Record<string, number> = {};
  for (const s of steps) for (const [name, x] of Object.entries<any>(s.xids)) if (x.xid) xid[name] = x.xid;

  const logRow = (l: any): LogRow => {
    if ("claim" in l) return { session: "T2", result: l.claim, kind: "claim" };
    if ("woke" in l) {
      const w = steps[l.woke].woke[0];
      return { session: w.session, result: `${w.result.command} ${w.result.rows}`, kind: "woke" };
    }
    const s = steps[l.ran];
    if (s.status === "blocked") return { session: s.session, sql: `${s.sql};`, result: `waits for ${s.blocked.by.join(", ")}`, kind: "waits" };
    const tag = s.result.rows == null ? undefined : `${s.result.command} ${s.result.rows}`;
    return { session: s.session, sql: `${s.sql};`, result: tag, kind: s.sql === "COMMIT" ? "commits" : "ran" };
  };

  const frames = (list: any[], before: LogRow[] = []): Frame[] => {
    let log = before;
    return list.map((f) => {
      const s = steps[f.at];
      log = [...log, ...(f.log ?? []).map(logRow)];
      const versions: Frame["versions"] = {};
      for (const t of s.heap.accounts[0].tuples) {
        const lockOnly = t.flags.includes("HEAP_XMAX_LOCK_ONLY");
        // The recorder looks after T2 has woken. For the moment just before, leave out T2's own mark.
        const xmax = f.before_wake && t.xmax === xid.T2 ? 0 : t.xmax;
        const status = (x: number) => (x < BASE_XID ? "committed" : s.xact[x]);
        const v: Version = {
          value: t.data[column],
          gold: t.data.gold === "t",
          xmin: t.xmin,
          xmax,
          state: status(t.xmin) !== "committed" ? "uncommitted" : xmax && !lockOnly && status(xmax) === "committed" ? "replaced" : "committed",
        };
        const row = (versions[t.data.name] ??= {} as any);
        if (row.old) row.new = v;
        else row.old = v;
      }
      const col = s.rows.accounts.columns.map((c: any) => c.name);
      const committed = s.rows.accounts.data.map((r: string[]) => ({ name: r[col.indexOf("name")], balance: r[col.indexOf("balance")], gold: r[col.indexOf("gold")] === "t" }));
      for (const name of f.gold ?? []) {
        (versions[name].new ?? versions[name].old).gold = true;
        committed.find((r: any) => r.name === name).gold = true;
      }
      const out: Frame = { text: f.text, rule: f.rule, log, versions, committed, wait: f.wait, broken: f.broken };
      if (f.look) {
        const value = Number(versions[f.look.row][f.look.version as "old" | "new"]!.value);
        out.look = { ...f.look, test: `${value} >= ${at_least}`, pass: value >= at_least };
      }
      return out;
    });
  };

  const scene = frames(p.scene);
  const log = scene.at(-1)!.log;
  const said = [...checks.steps.flatMap((s: any) => (s.woke ?? []).flatMap((w: any) => w.result?.notices ?? []))];
  const spoken = checks.steps.find((s: any) => s.blocked).blocked.notices.length;
  return {
    p,
    engine: trace.engine,
    xid,
    scene,
    real: frames(p.real, log),
    replays: p.options.map((o: any) => (o.replay ? frames(o.replay, log) : null)) as (Frame[] | null)[],
    /** every row check Postgres made, in order, from the second recording */
    checks: said.map((line: string, i: number) => {
      const [, name, value, , pass] = /^checked (\w+): (\d+) >= (\d+) is (t|f)$/.exec(line)!;
      return { name, value, pass: pass === "t", beforeWait: i < spoken };
    }),
    script: await read(p.proof.script).text(),
    output: await read(p.proof.output).text(),
  };
}
