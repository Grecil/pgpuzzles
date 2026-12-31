import { expect, test } from "bun:test";
import { after, guided, passed, reaches, record, resume, shareLine, startGuide, status, stuck, type Answer } from "./path";
import { loadIndex } from "./topics";

const index = await loadIndex();
const [versions, snapshots] = index.topics;
let t = 0;
/** plays a list like "in-list ok", "in-list guess" or "in-list miss" */
function play(list: string[], held = false) {
  const h: Answer[] = [];
  for (const line of list) {
    const [id, how] = line.split(" ");
    h.push(record(index, h, { id, right: how !== "miss", sure: how !== "guess", t: ++t }, held));
  }
  return h;
}

test("a skill passes after two right and sure answers, one of them cold", () => {
  expect(passed(index, play(["one-update ok"]), "row-versions", "versions")).toBe(false);
  expect(passed(index, play(["one-update ok", "old-version ok"]), "row-versions", "versions")).toBe(true);
  expect(passed(index, play(["one-update ok", "one-update ok"]), "row-versions", "versions")).toBe(false);
});
test("a right guess doesn't count, and a miss starts the skill over", () => {
  expect(passed(index, play(["one-update ok", "old-version guess"]), "row-versions", "versions")).toBe(false);
  expect(passed(index, play(["one-update ok", "old-version ok", "xmax-filled miss"]), "row-versions", "versions")).toBe(false);
});
test("two right answers straight after an explanation aren't enough", () => {
  const h = play(["one-update miss", "old-version ok", "after-a-delete ok"]);
  expect(passed(index, h, "row-versions", "versions")).toBe(false);
  expect(passed(index, [...h, ...play(["xmax-filled ok"])], "row-versions", "versions")).toBe(true);
});
test("the guided path starts with the check, and always asks the old skill again", () => {
  const g = startGuide(index, play(["count-twice ok", "writer-rolls-back ok"]), snapshots);
  expect(g.check).toEqual(["writer-rolls-back", "first-query", "in-list"]);
  expect(guided(index, [], g)).toBe("writer-rolls-back");
});
test("a miss leads to the narrower puzzle, and a second one to another puzzle on the same skill", () => {
  const g = { topic: "snapshots", check: [], asked: [] };
  expect(guided(index, play(["whole-database miss"]), g, "first-query")).toBe("first-query");
  const h = play(["whole-database miss", "first-query miss"]);
  expect(stuck(index, h)).toBe(true);
  const next = guided(index, h, g, "whole-database")!;
  expect(index.puzzles[next].skill).toBe("when-taken");
  expect(["first-query", "whole-database"]).not.toContain(next);
});
test("a wrong answer never leads ahead in the story, where the ideas are still unknown", () => {
  expect(reaches(index, "writer-rolls-back", "rr-rolls-back")).toBe(false);
  expect(reaches(index, "rr-rolls-back", "writer-rolls-back")).toBe(true);
  expect(guided(index, play(["first-query miss"]), { topic: "snapshots", check: [], asked: [] }, "rr-rolls-back")).not.toBe("rr-rolls-back");
});
test("an old skill that was missed opens again", () => {
  const next = guided(index, play(["writer-rolls-back miss"], true), { topic: "snapshots", check: [], asked: [] })!;
  expect(index.puzzles[next]).toMatchObject({ topic: "row-versions", skill: "reading-writing" });
});
test("the guided path always ends, with the case last, however the answers go", () => {
  for (const topic of index.topics)
    for (const how of ["ok", "guess", "miss", "mixed", "always wrong"]) {
      const h: Answer[] = [];
      const g = startGuide(index, h, topic);
      const seen: string[] = [];
      for (let id; (id = guided(index, h, g)); ) {
        if (seen.length > 200) throw new Error(`${topic.id} never ends when every answer is ${how}: ${seen.slice(-6)}`);
        const held = g.check.length > 0;
        g.check = g.check.filter((x) => x !== id);
        const first = !seen.includes(id);
        seen.push(id);
        const good = how === "ok" || (!first && how !== "always wrong") || (how === "mixed" && seen.length % 2 === 0);
        h.push(record(index, h, { id, right: good || how === "guess", sure: good, t: ++t }, held));
      }
      expect(seen).toContain(topic.puzzles.at(-1)!);
      expect(h.length).toBeLessThan(topic.puzzles.length * 2 + 8);
    }
});
test("the story runs through every topic, and carries on where the reader stopped", () => {
  expect(after(index, versions.puzzles.at(-1)!)).toBe(snapshots.puzzles[0]);
  expect(after(index, index.topics.at(-1)!.puzzles.at(-1)!)).toBeUndefined();
  expect(resume(index, [])).toBe("one-update");
  expect(resume(index, play(["one-update ok"]))).toBe("old-version");
});
test("the result to share counts only sure answers and names no puzzle", () => {
  const h = play([...snapshots.puzzles.filter((id) => !["count-twice", "slow-read"].includes(id)).map((id) => `${id} ok`), "count-twice guess", "slow-read miss"]);
  expect(shareLine(index, h, snapshots)).toBe("PGPuzzles, Who sees what? 13 of 15, all 3 brutal ones solved");
  expect(status(h, "count-twice")).toBe("guessed");
});
