// Which puzzle comes next. Pure functions, so the rules can be tested without a browser.

export type Level = "warm-up" | "tricky" | "brutal";
/** `slug` is the whole address, such as row-versions/reading-xmax */
export type Entry = { id: string; slug: string; title: string; topic: string; skill: string; level: Level };
export type Topic = { id: string; slug: string; title: string; check: string[]; recall?: string; puzzles: string[]; skills: { id: string; name: string }[] };
export type Index = { topics: Topic[]; puzzles: Record<string, Entry> };
/** One answer. `cold` means the skill hadn't just been explained */
export type Answer = { id: string; right: boolean; sure: boolean; cold: boolean; t: number };
/** The guided path through one topic. `check` is what's left of the starting check */
export type Guide = { topic: string; check: string[]; asked: string[]; since?: number };
export type Status = "new" | "missed" | "guessed" | "solved";

/** Where a puzzle stands, going by the latest answer */
export function status(history: Answer[], id: string): Status {
  const last = history.findLast((a) => a.id === id);
  return !last ? "new" : !last.right ? "missed" : last.sure ? "solved" : "guessed";
}

/** The answer to add to the history. An explanation is fresh if the answer before this one was about the same skill and showed one */
export function record(index: Index, history: Answer[], a: { id: string; right: boolean; sure: boolean; t: number }, held: boolean): Answer {
  const before = history.at(-1);
  const same = before && index.puzzles[before.id]?.skill === index.puzzles[a.id].skill && index.puzzles[before.id]?.topic === index.puzzles[a.id].topic;
  return { ...a, cold: held || !same };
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

const inSkill = (index: Index, topic: Topic, skill: string) => topic.puzzles.filter((id) => index.puzzles[id].skill === skill);
/** What's left to ask about a skill: new puzzles first, then the ones that didn't go well, the longest ago first */
const left = (index: Index, history: Answer[], topic: Topic, skill: string) => {
  const ids = inSkill(index, topic, skill);
  const when = (id: string) => history.findLastIndex((a) => a.id === id);
  return [...ids.filter((id) => status(history, id) === "new"), ...ids.filter((id) => ["missed", "guessed"].includes(status(history, id))).sort((a, b) => when(a) - when(b))];
};

/** Four misses in a row on one skill. The path leaves it for now, because more of the same won't help */
const TRIES = 4;
function parked(index: Index, history: Answer[], topic: string, skill: string, since = 0): boolean {
  const last = history.filter((a) => a.t >= since && index.puzzles[a.id]?.topic === topic && index.puzzles[a.id]?.skill === skill).slice(-TRIES);
  return last.length === TRIES && last.every((a) => !a.right);
}

/** Whether a wrong answer may lead from one puzzle to a narrower one. Never ahead in the story, where the ideas haven't been introduced */
export function reaches(index: Index, from: string, to: string | undefined): to is string {
  const all = index.topics.flatMap((t) => t.puzzles);
  return !!to && all.indexOf(to) >= 0 && all.indexOf(to) < all.indexOf(from);
}

export function startGuide(index: Index, history: Answer[], topic: Topic, now = 0): Guide {
  // skip what's already been answered, but always ask the old skill again
  return { topic: topic.id, check: [...(topic.recall ? [topic.recall] : []), ...topic.check.filter((id) => status(history, id) === "new")], asked: [], since: now };
}

/** The last two answers were both wrong, and about the same skill */
export function stuck(index: Index, history: Answer[]): boolean {
  const [a, b] = history.slice(-2).map((x) => ({ ...x, p: index.puzzles[x.id] }));
  return !!a?.p && !!b?.p && !a.right && !b.right && a.p.skill === b.p.skill && a.p.topic === b.p.topic;
}

/** The next puzzle on the guided path, or nothing once the topic is done. `narrower` is where a wrong answer leads */
export function guided(index: Index, history: Answer[], guide: Guide, narrower?: string): string | undefined {
  if (guide.check.length) return guide.check[0];
  const topic = index.topics.find((t) => t.id === guide.topic)!;
  const last = history.at(-1);
  const now = last && index.puzzles[last.id];
  // an old skill from the topic before was missed: open it again before going on
  for (const [i, t] of index.topics.entries())
    if (i < index.topics.indexOf(topic) && topic.recall && index.puzzles[topic.recall].topic === t.id) {
      const skill = index.puzzles[topic.recall].skill;
      const missed = history.findLast((a) => index.puzzles[a.id]?.topic === t.id && index.puzzles[a.id]?.skill === skill);
      if (missed && !missed.right && !parked(index, history, t.id, skill, guide.since)) {
        const again = left(index, history, t, skill).find((id) => id !== last?.id);
        if (again) return again;
      }
    }
  const leave = (skill: string) => parked(index, history, topic.id, skill, guide.since);
  if (last && now && !last.right && now.topic === topic.id && !leave(now.skill)) {
    if (!stuck(index, history) && reaches(index, last.id, narrower) && status(history, narrower) !== "solved") return narrower;
    const other = left(index, history, topic, now.skill).find((id) => id !== last.id);
    if (other) return other;
  }
  const open = topic.skills
    .filter((s) => s.id !== "case" && !passed(index, history, topic.id, s.id) && !leave(s.id))
    .map((s) => ({ s, ids: left(index, history, topic, s.id).filter((id) => id !== last?.id), good: inSkill(index, topic, s.id).filter((id) => status(history, id) === "solved").length, bad: inSkill(index, topic, s.id).filter((id) => status(history, id) === "missed").length }))
    .filter((x) => x.ids.length);
  // weakest first, and a different skill from the last one if two are equally weak, so its explanation isn't fresh
  open.sort((a, b) => b.bad - a.bad || a.good - b.good || Number(a.s.id === now?.skill) - Number(b.s.id === now?.skill));
  if (open.length) return open[0].ids[0];
  return inSkill(index, topic, "case").find((id) => status(history, id) === "new");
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
