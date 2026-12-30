// Record every puzzle's scenario on Postgres 19.0 (or only the files you name).
//   bun run record [files]            write <name>.trace.json next to each .scenario.sql
//   bun run record [files] --check    run again and compare with the saved file, write nothing
//   bun run record [files] --twice    run twice and fail if the two runs differ
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { diffPaths, masked, short, stringify } from "./lib/json.mjs";
import { runScenario } from "./lib/run.mjs";
import { parseScenario } from "./lib/scenario.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const args = process.argv.slice(2);
const flags = args.filter((a) => a.startsWith("--"));
const unknown = flags.filter((f) => !["--check", "--twice"].includes(f));
if (unknown.length) throw new Error(`unknown option ${unknown.join(" ")}`);
const named = args.filter((a) => !a.startsWith("--")).map((f) => path.resolve(f));
const files = named.length ? named : [...new Bun.Glob("puzzles/**/*.scenario.sql").scanSync(ROOT)].map((f) => path.join(ROOT, f)).sort();
if (!files.length) throw new Error("no .scenario.sql files found");

const differences = (a, b) => diffPaths(masked(a), masked(b)).map((d) => `    ${d.path}: ${short(d.a)} → ${short(d.b)}`);

let failed = 0;
for (const file of files) {
  const rel = path.relative(ROOT, file).replaceAll("\\", "/");
  const out = file.replace(/\.scenario\.sql$/, ".trace.json");
  try {
    const run = async () => {
      const { trace, warnings } = await runScenario(parseScenario(fs.readFileSync(file, "utf8").replaceAll("\r\n", "\n"), rel));
      for (const w of warnings) console.warn(`  ! ${rel}: ${w}`);
      return trace;
    };
    const [trace, again] = await Promise.all(flags.includes("--twice") ? [run(), run()] : [run()]);
    const diff = again ? differences(trace, again) : flags.includes("--check") ? differences(JSON.parse(fs.readFileSync(out, "utf8")), trace) : [];
    if (diff.length) throw new Error(`the runs differ\n${diff.join("\n")}`);
    if (!flags.includes("--check")) fs.writeFileSync(out, `${stringify(trace)}\n`);
    console.log(`✓ ${rel}: ${trace.steps.length} steps on ${trace.engine.version}${again ? ", same twice" : flags.includes("--check") ? ", matches the saved file" : ""}`);
  } catch (e) {
    failed++;
    console.error(`✗ ${rel}: ${e.message}`);
  }
}
process.exit(failed ? 1 : 0);
