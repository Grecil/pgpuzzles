// Reads the story from topics.yaml and the puzzle files, and checks that they fit together.
import path from "node:path";
import type { Entry, Index, Topic } from "./path";

const ROOT = path.resolve(import.meta.dir, "..");
export type FullTopic = Topic & { about: string; skills: { id: string; name: string; how: string }[] };

export async function loadIndex(): Promise<Index & { topics: FullTopic[] }> {
  const topics = Bun.YAML.parse(await Bun.file(path.join(import.meta.dir, "topics.yaml")).text()) as FullTopic[];
  const puzzles: Record<string, Entry> = {};
  for (const t of topics)
    for (const id of t.puzzles) {
      const p: any = Bun.YAML.parse(await Bun.file(path.join(ROOT, "puzzles", id, "puzzle.yaml")).text());
      if (p.topic !== t.id) throw new Error(`${id} says its topic is ${p.topic}, but topics.yaml has it in ${t.id}`);
      if (!t.skills.some((s) => s.id === p.skill)) throw new Error(`${id} has the skill ${p.skill}, which ${t.id} doesn't have`);
      puzzles[id] = { id, slug: `${t.slug}/${p.slug}`, title: p.title, topic: t.id, skill: p.skill, level: p.level };
    }
  for (const t of topics) for (const id of [...t.check, ...(t.recall ? [t.recall] : [])]) if (!puzzles[id]) throw new Error(`${t.id} starts with ${id}, which doesn't exist`);
  for (const dir of new Bun.Glob("*/puzzle.yaml").scanSync(path.join(ROOT, "puzzles"))) if (!puzzles[path.dirname(dir)]) throw new Error(`${path.dirname(dir)} isn't in topics.yaml`);
  const slugs = [...Object.values(puzzles), ...topics].map((x) => x.slug);
  const twice = slugs.find((s, i) => slugs.indexOf(s) !== i);
  if (twice) throw new Error(`two pages have the address ${twice}`);
  return { topics, puzzles };
}
