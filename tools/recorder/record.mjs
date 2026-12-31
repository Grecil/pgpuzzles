// Record every puzzle's scenario on Postgres 19.0 (or only the files you name).
//   bun run record [files]              write <name>.trace.json next to each .scenario.sql
//   bun run record [files] --check      run again and compare with the saved file, write nothing
//   bun run record [files] --repeat 20  run 20 times, compare every run with the saved file,
//                                       and note the count in puzzles/runs.json
//   --jobs 4                            how many servers to run at once (4 is the default)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { diffPaths, masked, short, stringify } from "./lib/json.mjs";
import { runScenario } from "./lib/run.mjs";
import { parseScenario } from "./lib/scenario.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const RUNS = path.join(ROOT, "puzzles/runs.json");
const args = process.argv.slice(2);
const take = (name) => {
  const i = args.indexOf(name);
  if (i < 0) return 0;
  const n = Number(args.splice(i, 2)[1]);
  if (!(n > 0)) throw new Error(`${name} needs a number`);
  return n;
};
const jobs = take("--jobs") || 4;
const repeat = take("--repeat");
const check = args.includes("--check");
const unknown = args.filter((a) => a.startsWith("--") && a !== "--check");
if (unknown.length) throw new Error(`unknown option ${unknown.join(" ")}`);
const named = args.filter((a) => !a.startsWith("--")).map((f) => path.resolve(f));
const files = named.length ? named : [...new Bun.Glob("puzzles/**/*.scenario.sql").scanSync(ROOT)].map((f) => path.join(ROOT, f)).sort();
if (!files.length) throw new Error("no .scenario.sql files found");

const differences = (a, b) => diffPaths(masked(a), masked(b)).map((d) => `    ${d.path}: ${short(d.a)} → ${short(d.b)}`);
const relative = (f) => path.relative(ROOT, f).replaceAll("\\", "/");
const saved = (f) => f.replace(/\.scenario\.sql$/, ".trace.json");
const run = async (file) => {
  const { trace, warnings } = await runScenario(parseScenario(fs.readFileSync(file, "utf8").replaceAll("\r\n", "\n"), relative(file)));
  for (const w of warnings) console.warn(`  ! ${relative(file)}: ${w}`);
  return trace;
};

const good = new Map(files.map((f) => [f, 0]));
const failed = new Set();
const queue = files.flatMap((f) => Array(repeat || 1).fill(f));
await Promise.all(
  Array.from({ length: jobs }, async () => {
    for (let file; (file = queue.shift()); ) {
      try {
        const trace = await run(file);
        if (repeat || check) {
          const diff = differences(JSON.parse(fs.readFileSync(saved(file), "utf8")), trace);
          if (diff.length) throw new Error(`this run differs from the saved file\n${diff.join("\n")}`);
        } else fs.writeFileSync(saved(file), `${stringify(trace)}\n`);
        good.set(file, good.get(file) + 1);
        if (!repeat) console.log(`✓ ${relative(file)}: ${trace.steps.length} steps on ${trace.engine.version}${check ? ", matches the saved file" : ""}`);
      } catch (e) {
        failed.add(file);
        console.error(`✗ ${relative(file)}: ${e.message}`);
      }
    }
  }),
);
if (repeat) {
  const runs = fs.existsSync(RUNS) ? JSON.parse(fs.readFileSync(RUNS, "utf8")) : {};
  for (const [file, n] of good) {
    console.log(`${n === repeat ? "✓" : "✗"} ${relative(file)}: ${n} of ${repeat} runs match the saved file`);
    // the hash ties the count to this exact recording: recording again makes it stale
    if (n === repeat) runs[relative(file)] = { runs: n, recording: Bun.hash(fs.readFileSync(saved(file), "utf8").replaceAll("\r\n", "\n")).toString(16) };
    else delete runs[relative(file)];
  }
  fs.writeFileSync(RUNS, `${JSON.stringify(Object.fromEntries(Object.entries(runs).sort()), null, 1)}\n`);
}
process.exit(failed.size ? 1 : 0);
