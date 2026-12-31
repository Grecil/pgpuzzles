import { expect, test } from "bun:test";
import path from "node:path";
import { loadPuzzle } from "./puzzle";

for (const file of new Bun.Glob("*/puzzle.yaml").scanSync("puzzles")) {
  const dir = path.join("puzzles", path.dirname(file));
  const z = await loadPuzzle(dir);

  test(`${dir}: the real run shows exactly the row checks Postgres reported`, () => {
    const drawn = z.real.filter((f) => f.look).map((f) => ({ name: f.look!.row, value: f.look!.test.split(" ")[0], pass: f.look!.pass }));
    expect(drawn).toEqual(z.checks.map(({ name, value, pass }) => ({ name, value, pass })));
  });

  test(`${dir}: the checks before the wait are drawn before it`, () => {
    const wait = z.real.findIndex((f) => f.wait);
    expect(z.real.slice(0, wait).filter((f) => f.look).length).toBe(z.checks.filter((c) => c.beforeWait).length);
  });

  test(`${dir}: the last frame matches the hand-run proof`, () => {
    const table = z.output.slice(z.output.indexOf("== final"));
    for (const r of z.real.at(-1)!.committed) expect(table).toMatch(new RegExp(`${r.name}\\s+\\|\\s+${r.balance} \\| ${r.gold ? "t" : "f"}`));
    expect(z.output).toContain(z.real.at(-1)!.log.at(-1)!.result!);
  });

  test(`${dir}: one right answer, and every wrong one has a replay that ends by naming a rule`, () => {
    expect(z.p.options.length).toBe(4);
    expect(z.p.options.filter((o: any) => o.correct).length).toBe(1);
    z.p.options.forEach((o: any, i: number) => {
      if (o.correct) return expect(z.replays[i]).toBeNull();
      const last = z.replays[i]!.at(-1)!;
      expect(last.rule && last.broken).toBeTruthy();
      expect(last.log.at(-1)!.kind).toBe("claim");
    });
  });

  test(`${dir}: the scene stops before anything gives the answer away`, () => {
    expect(z.scene.some((f) => f.look || f.wait || f.broken || f.log.some((l) => l.kind === "woke" || l.kind === "commits"))).toBe(false);
    expect(z.p.slug).not.toContain("check");
  });
}
