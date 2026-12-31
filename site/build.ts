// Builds dist/: plain static files with relative links, so they work at a domain root
// (Railway) and in a sub-folder (GitHub Pages).
import { cp, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { loadPuzzle } from "./puzzle";

const ROOT = path.resolve(import.meta.dir, "..");
const DIST = path.join(ROOT, "dist");
const esc = (s: unknown) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
/** SQL words written in capitals inside a sentence are set as code */
const prose = (s: string) => esc(s).replace(/\b(WHERE|UPDATE|SELECT|COMMIT|BEGIN)\b/g, "<code>$1</code>");
const KEYS = ["A", "B", "C", "D"];
const LEVELS = ["warm-up", "tricky", "brutal"];

await rm(DIST, { recursive: true, force: true });
await mkdir(path.join(DIST, "assets"), { recursive: true });

const MARK = `<svg class="mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 8V2h6M16 2h6v6M22 16v6h-6M8 22H2v-6"/><path class="fill" d="M12 7.5 16.5 12 12 16.5 7.5 12Z"/></svg>`;

const cell = (name: string, which: "old" | "new") => `
        <div class="cell" data-cell="${name}-${which}">
          <div class="cell-top"><span class="state"></span><svg class="lock" viewBox="0 0 16 16" aria-hidden="true"><path d="M5 7V5a3 3 0 0 1 6 0v2M3 7h10v7H3z"/></svg><span class="gold"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m8 1 2 4.8 5.2.4-4 3.4 1.3 5L8 11.900l-4.500 2.700 1.300-5-4-3.400L6 5.800z"/></svg>gold</span></div>
          <span class="num"></span>
          <div class="xids"><span>xmin <b class="xmin"></b></span><span>xmax <b class="xmax"></b></span></div>
          <svg class="cross" preserveAspectRatio="none" viewBox="0 0 100 100" aria-hidden="true"><path d="M0 0 100 100M100 0 0 100"/></svg>
        </div>`;

function page(z: Awaited<ReturnType<typeof loadPuzzle>>) {
  const { p } = z;
  const names = Object.keys(z.scene[0].versions);
  const level = LEVELS.indexOf(p.level) + 1;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(p.title)} | PGPuzzles</title>
<meta name="description" content="${esc(p.intro)} What will Postgres do?">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#0e1328">
<link rel="icon" href="../assets/icon.svg" type="image/svg+xml">
<link rel="preload" href="../assets/martian-mono.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="../assets/tektur.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="../assets/style.css">
</head>
<body>
<a class="skip" href="#stage">Skip to the puzzle</a>
<header class="bar">
  <span class="brand">${MARK}pgpuzzles</span>
  <span class="level" data-level="${level}"><i></i><i></i><i></i>${esc(p.level)}</span>
</header>
<main>
  <section class="intro">
    <h1>${esc(p.title)}</h1>
    <div class="brief">
      <p class="lede">${prose(p.intro)}</p>
      <ul class="facts">${p.facts.map((f: string) => `<li>${prose(f)}</li>`).join("")}</ul>
    </div>
  </section>

  <section id="stage" class="stage" aria-label="The scene" tabindex="-1">
    <div class="views" role="group" aria-label="What to play" hidden></div>
    <div class="board">
      <div class="log">
        <div class="log-head">${Object.entries<string>(p.sessions).map(([k, v]) => `<span class="who ${k.toLowerCase()}"><i class="node"></i><b>${k}</b> ${esc(v)}</span>`).join("")}</div>
        <ol class="rows" aria-label="Statements so far"></ol>
        <div class="now"><span class="cap">Committed</span><table><thead class="sr"><tr><th>name</th><th>balance</th><th>gold</th></tr></thead><tbody></tbody></table></div>
      </div>
      <div class="table">
        <div class="cells" style="--n:${names.length}">
          ${names.map((n) => `<h2 class="col">${esc(n)}</h2>`).join("")}
          ${(["old", "new"] as const).map((w) => names.map((n) => cell(n, w)).join("")).join("")}
          <div class="reticle" aria-hidden="true"><i></i><i></i><i></i><i></i><span class="test"></span></div>
        </div>
      </div>
      <p class="legend"><b>xmin</b> is the transaction that made this version. <b>xmax</b> is the one that replaced or locked it. T1 is ${z.xid.T1} and T2 is ${z.xid.T2}.</p>
    </div>
    <div class="dock">
      <div class="say" aria-live="polite" aria-atomic="true"><p class="text"></p><p class="rule" hidden></p></div>
      <div class="controls">
        <button type="button" class="icon" data-act="back" aria-label="Step back"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5"/></svg></button>
        <button type="button" class="primary" data-act="step"><span class="step-label">Step</span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5"/></svg></button>
        <button type="button" data-act="play">Play</button>
        <button type="button" data-act="reset">Reset</button>
        <div class="dots" role="group" aria-label="Steps"></div>
        <span class="count"></span>
        <label class="speed"><span>Speed</span> <select aria-label="Speed"><option value="0.5">0.5×</option><option value="1" selected>1×</option><option value="2">2×</option></select></label>
      </div>
    </div>
    <p class="source"></p>
  </section>

  <section id="question" class="question" aria-labelledby="q" tabindex="-1" hidden>
    <h2 id="q">${prose(p.question)}</h2>
    <form>
      <fieldset class="options"><legend class="sr">Pick one answer</legend>
        ${p.options.map((o: any, i: number) => `<label class="option"><input type="radio" name="answer" value="${i}"><span class="key">${KEYS[i]}</span><span>${esc(o.text)}</span></label>`).join("\n        ")}
      </fieldset>
      <div class="commit"><p id="sure">How sure are you?</p>
        <button type="submit" class="primary" value="sure" aria-describedby="sure">I can explain it</button>
        <button type="submit" value="guess" aria-describedby="sure">I’m guessing</button>
        <p class="need" role="status"></p>
      </div>
    </form>
  </section>

  <section id="answer" class="answer" tabindex="-1" hidden></section>
  <noscript><p class="noscript">This puzzle needs JavaScript to play. The <a href="${p.proof.script}">script</a> and its <a href="${p.proof.output}">real output</a> work without it, but they give away the answer.</p></noscript>
</main>
<footer>
  <p>PGPuzzles is a free, unofficial project. It isn’t affiliated with the PostgreSQL project.</p>
  <p>Puzzles are drafted with AI. Every answer is run on a real Postgres and checked against the docs.</p>
  <p>Recorded with an adapted <a href="https://github.com/harshpreet931/select-from-everything/tree/main/tools/pgtrace">pgtrace</a> by Harshpreet Singh and contributors (<a href="../assets/licenses.txt">licences</a>).</p>
</footer>
<script type="module" src="./puzzle.js"></script>
</body>
</html>
`;
}

/** Everything that gives the answer away. It goes in the script, and the page adds it after the learner answers. */
function answer(z: Awaited<ReturnType<typeof loadPuzzle>>) {
  const { p } = z;
  const doc = p.proof.docs[0];
  return `<h2>Every option, explained</h2>
<ol class="why">${p.options
    .map((o: any, i: number) =>
      o.correct
        ? `<li class="is-right" data-option="${i}"><span class="key">${KEYS[i]}</span><div><h3>${esc(o.text)}</h3><dl><dt>The rule</dt><dd>${prose(o.rule)}</dd><dt>In this scene</dt><dd>${prose(o.here)}</dd></dl></div></li>`
        : `<li data-option="${i}"><span class="key">${KEYS[i]}</span><div><h3>${esc(o.text)}</h3><dl><dt>The idea behind it</dt><dd>${prose(o.belief)}</dd><dt>What’s true in it</dt><dd>${prose(o.true_part)}</dd><dt>Where it breaks: ${esc(o.breaks_at)}</dt><dd>${prose(o.fails)}</dd></dl></div></li>`,
    )
    .join("")}</ol>
<p class="takeaway">${prose(p.takeaway)}</p>
<section class="proof" aria-labelledby="proof"><h2 id="proof">Proof</h2>
<p>Run ${p.proof.runs} times on Postgres ${esc(p.proof.postgres)} in Docker, with the same result each time.</p>
<div class="checks"><h3>Every row T2 checked, in order</h3>
<p>In a second run, the <code>WHERE</code> reported each row it was asked about.</p>
<ol>${z.checks.map((c, i) => `${i && z.checks[i - 1].beforeWait && !c.beforeWait ? '<li class="gap">T2 waits, then T1 commits</li>' : ""}<li><span>${esc(c.name)}</span><code>${c.value} &gt;= ${p.condition.at_least}</code><b>${c.pass ? "true" : "false"}</b></li>`).join("")}</ol></div>
<details><summary>The script</summary><pre tabindex="0">${esc(z.script)}</pre></details>
<details><summary>Its real output</summary><pre tabindex="0">${esc(z.output)}</pre></details>
<p class="docs"><a href="${doc.url}">${esc(doc.section)}</a><br>${prose(doc.supports)}</p>
<p class="files"><a href="${p.proof.script}" download>Script</a><a href="${p.proof.output}" download>Output</a><a href="proof/recording.json" download>Recording</a></p>
</section>
<p class="again"><button type="button" data-act="again">Start this puzzle again</button></p>`;
}

const slugs: string[] = [];
for (const file of new Bun.Glob("*/puzzle.yaml").scanSync(path.join(ROOT, "puzzles"))) {
  const dir = path.join(ROOT, "puzzles", path.dirname(file));
  const z = await loadPuzzle(dir);
  const out = path.join(DIST, z.p.slug);
  await mkdir(path.join(out, "proof"), { recursive: true });
  await Bun.write(path.join(out, "index.html"), page(z));
  const data = {
    id: z.p.id,
    version: z.engine.version,
    scene: z.scene,
    real: z.real,
    replays: z.replays,
    right: z.p.options.findIndex((o: any) => o.correct),
    answer: answer(z),
  };
  const js = await Bun.build({
    entrypoints: [path.join(import.meta.dir, "client.ts")],
    minify: true,
    target: "browser",
    define: { __PUZZLE__: JSON.stringify(data) },
  });
  await Bun.write(path.join(out, "puzzle.js"), js.outputs[0]);
  for (const f of [z.p.proof.script, z.p.proof.output]) await cp(path.join(dir, f), path.join(out, f));
  await cp(path.join(dir, z.p.recording), path.join(out, "proof/recording.json"));
  slugs.push(z.p.slug);
}

/** Background art, used as masks so the colour stays in the stylesheet */
const svg = (w: number, h: number, body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${body}</svg>`;
const marks = Array.from({ length: 36 }, (_, i) => `M${20 + (i % 6) * 48} ${24 + Math.floor(i / 6) * 48}h8m-4-4v8`).join("");
await Bun.write(path.join(DIST, "assets/marks.svg"), svg(288, 288, `<path stroke="#000" d="${marks}"/>`));
/** Six heap pages, packed with row versions: most are live, some are solid, and the dashed ones are dead */
function heapPages() {
  let seed = 11; // fixed, so every build draws the same pages
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const rows: string[] = [];
  for (let page = 0; page < 6; page++)
    for (let y = 8; y < 240; y += 16)
      for (let x = page * 160 + 12, end = x + 136; x < end - 10; ) {
        const w = Math.min([12, 20, 28, 44, 60, 84][Math.floor(random() * 6)], end - x);
        const kind = random();
        if (random() < 0.75) rows.push(`<path d="M${x}.5 ${y}.5h${w}v8h-${w}z" ${kind < 0.18 ? 'fill="#000"' : `fill="none" stroke="#000"${kind > 0.85 ? ' stroke-dasharray="3 3"' : ""}`}/>`);
        x += w + 6;
      }
  return svg(960, 240, rows.join(""));
}
await Bun.write(path.join(DIST, "assets/pages.svg"), heapPages());

const font = path.join(ROOT, "node_modules/@fontsource-variable/martian-mono");
const titleFont = path.join(ROOT, "node_modules/@fontsource-variable/tektur");
await cp(path.join(titleFont, "files/tektur-latin-wght-normal.woff2"), path.join(DIST, "assets/tektur.woff2"));
await cp(path.join(font, "files/martian-mono-latin-wdth-normal.woff2"), path.join(DIST, "assets/martian-mono.woff2"));
await cp(path.join(import.meta.dir, "style.css"), path.join(DIST, "assets/style.css"));
await Bun.write(path.join(DIST, "assets/icon.svg"), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#0e1328" d="M0 0h24v24H0z"/><path fill="none" stroke="#fff" stroke-width="2.500" d="M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6"/><path fill="#ff9d5c" d="M12 7.500 16.500 12 12 16.500 7.500 12Z"/></svg>`);
await Bun.write(
  path.join(DIST, "assets/licenses.txt"),
  `pgtrace, adapted for PGPuzzles\n\n${await Bun.file(path.join(ROOT, "tools/recorder/LICENSE")).text()}\n\n----\n\nMartian Mono\n\n${await Bun.file(path.join(font, "LICENSE")).text()}\n\n----\n\nTektur\n\n${await Bun.file(path.join(titleFont, "LICENSE")).text()}`,
);
// One puzzle so far, so the front page goes straight to it.
await Bun.write(path.join(DIST, "index.html"), `<!doctype html><html lang="en"><meta charset="utf-8"><title>PGPuzzles</title><meta name="color-scheme" content="dark"><meta http-equiv="refresh" content="0; url=./${slugs[0]}/"><a href="./${slugs[0]}/">Open the puzzle</a></html>\n`);
await Bun.write(path.join(DIST, ".nojekyll"), "");
console.log(`Built ${slugs.length} puzzle${slugs.length === 1 ? "" : "s"} into dist/`);
