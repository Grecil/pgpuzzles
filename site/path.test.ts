import { expect, test } from "bun:test";
import { after, passed, reaches, record, resume, shareLine, status, stuck, type Answer } from "./path";
import { loadIndex } from "./topics";

const index = await loadIndex();
const [versions, snapshots] = index.topics;
let t = 0;
/** plays a list like "in-list ok", "in-list guess" or "in-list miss" */
function play(list: string[]) {
  const h: Answer[] = [];
  for (const line of list) {
    const [id, how] = line.split(" ");
    h.push(record(index, h, { id, right: how !== "miss", sure: how !== "guess", t: ++t }));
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
test("two misses in a row on one skill count as stuck", () => {
  expect(stuck(index, play(["whole-database miss"]))).toBe(false);
  expect(stuck(index, play(["whole-database miss", "first-query miss"]))).toBe(true);
  expect(stuck(index, play(["whole-database miss", "in-list miss"]))).toBe(false);
});
test("a wrong answer never leads ahead in the story, where the ideas are still unknown", () => {
  expect(reaches(index, "writer-rolls-back", "rr-rolls-back")).toBe(false);
  expect(reaches(index, "rr-rolls-back", "writer-rolls-back")).toBe(true);
});
test("the story runs through every topic, and carries on where the reader stopped", () => {
  expect(after(index, versions.puzzles.at(-1)!)).toBe(snapshots.puzzles[0]);
  expect(after(index, index.topics.at(-1)!.puzzles.at(-1)!)).toBeUndefined();
  expect(resume(index, [])).toBe("one-update");
  expect(resume(index, play(["one-update ok"]))).toBe("old-version");
});
test("the result to share counts only sure answers and names no puzzle", () => {
  const h = play([...snapshots.puzzles.filter((id) => !["count-twice", "slow-read"].includes(id)).map((id) => `${id} ok`), "count-twice guess", "slow-read miss"]);
  expect(shareLine(index, h, snapshots)).toBe("PGPuzzles, Snapshots: 13 of 15, all 3 brutal ones solved");
  expect(status(h, "count-twice")).toBe("guessed");
});
