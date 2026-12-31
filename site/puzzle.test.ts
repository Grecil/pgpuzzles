import { expect, test } from "bun:test";
import path from "node:path";
import { loadPuzzle, type Frame } from "./puzzle";
import { loadIndex } from "./topics";
import { words } from "./cards";

const index = await loadIndex();
const ids = Object.keys(index.puzzles);
const all = await Promise.all(ids.map((id) => loadPuzzle(path.join("puzzles", id))));
const runs: Record<string, { runs: number; recording: string }> = await Bun.file("puzzles/runs.json").json().catch(() => ({}));

const drawn = (f: Frame) => new Set([...Object.entries(f.versions).flatMap(([n, vs]) => vs.map((_, i) => `${n}.${i + 1}`)), ...f.strips.flatMap((s) => [s.id, ...s.chips.map((c) => `${s.id}.${c.key}`)])]);

for (const z of all) {
  const { p, id } = z;
  const right = p.options.findIndex((o: any) => o.correct);
  const every = [...z.scene, ...z.real, ...z.replays.flatMap((r) => r ?? [])];

  test(`${id}: the recording says what the right answer says`, () => {
    expect(z.expect.length).toBeGreaterThan(0);
    for (const e of z.expect) expect(`${e.key}: ${e.got}`).toBe(`${e.key}: ${e.want}`);
  });

  test(`${id}: this exact recording was repeated at least 20 times`, () => {
    for (const name of [z.recording.replace(".trace.json", ""), ...z.extra.map((x) => x.name)]) expect(runs[`puzzles/${id}/${name}.scenario.sql`]?.runs ?? 0).toBeGreaterThanOrEqual(20);
    expect(runs[`puzzles/${id}/${z.recording.replace(".trace.json", ".scenario.sql")}`].recording).toBe(z.hash);
  });

  test(`${id}: has all its parts`, () => {
    expect(p.options.length).toBe(4);
    expect(p.options.filter((o: any) => o.correct).length).toBe(1);
    expect("ABCD"[right]).toBe(p.key);
    expect(p.facts.length).toBeLessThanOrEqual(3);
    expect(["warm-up", "tricky", "brutal"]).toContain(p.level);
    for (const k of ["intro", "question", "takeaway", "bridge", "teaches"]) expect(p[k], k).toBeTruthy();
    for (const o of p.options) for (const k of o.correct ? ["text", "rule", "here"] : ["text", "belief", "true_part", "fails", "breaks_at", "next"]) expect(o[k], `${k} of "${o.text}"`).toBeTruthy();
    for (const d of p.proof.docs) expect(d.url).toMatch(/^https:\/\/(www\.postgresql\.org\/docs\/19\/|github\.com\/postgres\/postgres\/blob\/REL_19_0\/)/);
    expect(p.proof.docs.length).toBeGreaterThan(0);
  });

  test(`${id}: every wrong answer plays out and ends by naming a rule`, () => {
    p.options.forEach((o: any, i: number) => {
      if (o.correct) return expect(z.replays[i]).toBeNull();
      const last = z.replays[i]!.at(-1)!;
      expect(last.rule && last.broken?.length).toBeTruthy();
      expect(z.replays[i]!.slice(0, -1).some((f) => f.rule || f.broken)).toBe(false);
      expect(ids).toContain(o.next);
      expect(o.next).not.toBe(id);
    });
    for (const n of p.needs ?? []) expect(ids).toContain(n);
  });

  test(`${id}: the scene stops before anything gives the answer away`, () => {
    expect(z.scene.some((f) => f.broken || f.rule || f.log.some((l) => l.kind === "claim"))).toBe(false);
    if (p.hide_strips) expect(z.scene.every((f) => !f.strips.length)).toBe(true);
  });

  test(`${id}: everything it points at is on the screen, and no text has a gap in it`, () => {
    for (const f of every) {
      const there = drawn(f);
      for (const at of [f.look?.at, f.wait?.at, ...(f.broken ?? []).filter((b) => b !== "log")]) if (at) expect([...there]).toContain(at);
      if (f.look && f.look.at.includes(".") && p.cells === false) expect(f.look.at).toMatch(/^(numbers|snapshot|ledger|running)\./);
    }
    const text = JSON.stringify([every, p.options.map((o: any) => ({ ...o, replay: 0 })), p.facts, p.intro, p.question, p.takeaway, p.bridge]);
    expect(text.match(/\{[A-Za-z]\w*(\.\d+)?(@\d+)?([+-]\d+)?\}|undefined|NaN/g)).toBeNull();
  });
}

test("the right answers are spread evenly over A to D", () => {
  const n = [0, 0, 0, 0];
  for (const z of all) n["ABCD".indexOf(z.p.key)]++;
  expect(Math.max(...n) - Math.min(...n)).toBeLessThanOrEqual(3);
});

test("a puzzle only builds on puzzles that come before it", () => {
  const order = index.topics.flatMap((t) => t.puzzles);
  for (const z of all) for (const n of z.p.needs ?? []) expect(order.indexOf(n), `${z.id} needs ${n}`).toBeLessThan(order.indexOf(z.id));
});

// ---- the gold puzzle has a second recording, where the WHERE reports every row it's asked about ----
const gold = all.find((z) => z.id === "recheck-where")!;
test("recheck-where: the real run shows exactly the row checks Postgres reported", () => {
  const looks = gold.real.filter((f) => f.look).map((f) => ({ name: f.look!.at.split(".")[0], value: f.look!.test.split(" ")[0], pass: f.look!.pass }));
  expect(looks).toEqual(gold.checks.map(({ name, value, pass }) => ({ name, value, pass })));
  const wait = gold.real.findIndex((f) => f.wait);
  expect(gold.real.slice(0, wait).filter((f) => f.look).length).toBe(gold.checks.filter((c) => c.beforeWait).length);
});
test("recheck-where: the last frame matches the proof that was run by hand", () => {
  const table = gold.output.slice(gold.output.indexOf("== final"));
  for (const r of gold.real.at(-1)!.committed) expect(table).toMatch(new RegExp(`${r.name}\\s+\\|\\s+${r.balance} \\| ${r.gold ? "t" : "f"}`));
  expect(gold.output).toContain(gold.real.at(-1)!.log.at(-1)!.result!);
});

test("every share picture is up to date (bun run cards)", async () => {
  const now = await words();
  expect(await Bun.file("site/cards/words.json").json()).toEqual(now);
  for (const name of Object.keys(now)) expect(await Bun.file(`site/cards/${name}.png`).exists()).toBe(true);
});

test("the unlabelled transaction doesn’t name its level in the scene", () => {
  const z = all.find((z) => z.id === "which-level")!;
  expect(JSON.stringify(z.scene)).not.toMatch(/ISOLATION|READ COMMITTED/i);
});
