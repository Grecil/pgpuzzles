// Which puzzle comes next. Pure functions, so the rules can be tested without a browser.

export type Level = "warm-up" | "tricky" | "brutal";
/** `slug` is the whole address, such as row-versions/reading-xmax */
export type Entry = { id: string; slug: string; title: string; topic: string; skill: string; level: Level };
export type Topic = { id: string; slug: string; title: string; puzzles: string[]; skills: { id: string; name: string }[] };
export type Index = { topics: Topic[]; puzzles: Record<string, Entry> };
/** One answer. `cold` means the skill hadn't just been explained */
export type Answer = { id: string; right: boolean; sure: boolean; cold: boolean; t: number };
export type Status = "new" | "missed" | "guessed" | "solved";

/** Where a puzzle stands, going by the latest answer */
export function status(history: Answer[], id: string): Status {
  const last = history.findLast((a) => a.id === id);
  return !last ? "new" : !last.right ? "missed" : last.sure ? "solved" : "guessed";
}

/** The answer to add to the history. An explanation is fresh if the answer before this one was about the same skill and showed one */
export function record(index: Index, history: Answer[], a: { id: string; right: boolean; sure: boolean; t: number }): Answer {
  const before = history.at(-1);
  const same = before && index.puzzles[before.id]?.skill === index.puzzles[a.id].skill && index.puzzles[before.id]?.topic === index.puzzles[a.id].topic;
  return { ...a, cold: !same };
}

/** Two different puzzles, right and sure, at least one of them cold. A guess counts for nothing, and a miss starts it over */
export function passed(index: Index, history: Answer[], topic: string, skill: string): boolean {
  let done = new Set<string>();
  let cold = false;
  for (const a of history) {
    const p = index.puzzles[a.id];
    if (!p || p.topic !== topic || p.skill !== skill) continue;
    if (!a.right) {
      done = new Set();
      cold = false;
    } else if (a.sure) {
      done.add(a.id);
      cold ||= a.cold;
    }
  }
  return done.size >= 2 && cold;
}

/** Whether a wrong answer may lead from one puzzle to a narrower one. Never ahead in the story, where the ideas haven't been introduced */
export function reaches(index: Index, from: string, to: string | undefined): to is string {
  const all = index.topics.flatMap((t) => t.puzzles);
  return !!to && all.indexOf(to) >= 0 && all.indexOf(to) < all.indexOf(from);
}

/** The last two answers were both wrong, and about the same skill */
export function stuck(index: Index, history: Answer[]): boolean {
  const [a, b] = history.slice(-2).map((x) => ({ ...x, p: index.puzzles[x.id] }));
  return !!a?.p && !!b?.p && !a.right && !b.right && a.p.skill === b.p.skill && a.p.topic === b.p.topic;
}

/** The puzzle after this one in the story, across topics */
export function after(index: Index, id: string): string | undefined {
  const all = index.topics.flatMap((t) => t.puzzles);
  return all[all.indexOf(id) + 1];
}

/** The first puzzle in the story that hasn't been answered, starting after the latest answer */
export function resume(index: Index, history: Answer[]): string | undefined {
  const all = index.topics.flatMap((t) => t.puzzles);
  const from = history.length ? all.indexOf(history.at(-1)!.id) + 1 : 0;
  return [...all.slice(from), ...all.slice(0, from)].find((id) => status(history, id) === "new");
}

/** "PGPuzzles, Snapshots: 13 of 15, all 3 brutal ones solved" */
export function shareLine(index: Index, history: Answer[], topic: Topic): string {
  const ids = topic.puzzles;
  const solved = (list: string[]) => list.filter((id) => status(history, id) === "solved").length;
  const hard = ids.filter((id) => index.puzzles[id].level === "brutal");
  const n = solved(hard);
  return `PGPuzzles, ${topic.title}: ${solved(ids)} of ${ids.length}${n ? `, ${n === hard.length ? `all ${n}` : `${n} of ${hard.length}`} brutal ones solved` : " solved"}`;
}
