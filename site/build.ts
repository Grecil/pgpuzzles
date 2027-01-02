// Builds dist/: plain static files with relative links, so they work at a domain root
// (Railway) and in a sub-folder (GitHub Pages).
import { cp, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import type { Card } from "./cards";
import { loadPuzzle, type Loaded } from "./puzzle";
import { loadIndex, type FullTopic } from "./topics";

const ROOT = path.resolve(import.meta.dir, "..");
const DIST = path.join(ROOT, "dist");
/** Where the site will live. The share pictures and everything for search engines need a full address, so they're only made when this is set */
const SITE = process.env.SITE_URL?.replace(/\/$/, "");
/** The public repository. The link to it only appears once this is set */
const SOURCE = process.env.SOURCE_URL?.replace(/\/$/, "");
/** Where readers can report a mistake: the repository's issues, unless another place is given */
const REPORT = process.env.REPORT_URL ?? (SOURCE && `${SOURCE}/issues`);
/** Counts visits without cookies. My blog shares this account, so every path here starts with /pgpuzzles. Only the published site has it */
const COUNTER = SITE && `
<script>window.goatcounter = { path: (p) => "/pgpuzzles" + p }</script>
<script async src="https://gc.zgo.at/count.js" data-goatcounter="https://grecil.goatcounter.com/count"></script>`;
const SOCIAL = { GitHub: "https://github.com/Grecil", X: "https://x.com/grecil_", LinkedIn: "https://www.linkedin.com/in/grecil" };
const esc = (s: unknown) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
/** SQL words written in capitals inside a sentence are set as code */
const prose = (s: string) => esc(s).replace(/\b(WHERE|UPDATE|SELECT|COMMIT|BEGIN|ROLLBACK|INSERT|DELETE|FOR UPDATE|AND|SET)\b/g, "<code>$1</code>");
const KEYS = ["A", "B", "C", "D"];
const LEVELS = ["warm-up", "tricky", "brutal"];

await rm(DIST, { recursive: true, force: true });
await mkdir(path.join(DIST, "assets"), { recursive: true });

const MARK = `<svg class="mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 8V2h6M16 2h6v6M22 16v6h-6M8 22H2v-6"/><path class="fill" d="M12 7.5 16.5 12 12 16.5 7.5 12Z"/></svg>`;

const bars = (level: string) => `<span class="level" data-level="${LEVELS.indexOf(level) + 1}"><i></i><i></i><i></i>${esc(level)}</span>`;

const footer = (root: string) => {
  const group = (name: string, links: Record<string, string>, rel = "") => `<nav aria-label="${name}"><p>${name}</p><ul>${Object.entries(links).map(([text, to]) => `<li><a href="${esc(to)}"${rel}>${esc(text)}</a></li>`).join("")}</ul></nav>`;
  return `<footer>
  <div class="about"><a class="brand" href="${root}">${MARK}pgpuzzles</a>
  <p>Free puzzles about how Postgres works inside. This is an unofficial project, and it isn’t affiliated with the PostgreSQL project.</p>
  <p>© 2026 Grecil</p></div>
  ${group("Topics", Object.fromEntries(index.topics.map((t) => [t.title, `${root}${t.slug}/`])))}
  ${group("Project", { "All puzzles": root, ...(SOURCE && { "Source code": SOURCE }), ...(REPORT && { "Report a mistake": REPORT }), Licences: `${root}assets/licenses.txt` })}
  ${group("Made by Grecil", SOCIAL, ' rel="me"')}
</footer>`;
};

/** the words on a share picture, for people who can't see it */
const cards: Record<string, Card> = await Bun.file(path.join(import.meta.dir, "cards/words.json")).json();
const alt = (name: string) => `${cards[name].title}${cards[name].title.endsWith("?") ? "" : "."} ${cards[name].text}`;

/** What a page is, in the words that search engines read (schema.org) */
const author = { "@type": "Person", name: "Grecil Unadkat", url: "https://grecil.in", sameAs: Object.values(SOCIAL) };
const website = () => ({ "@type": "WebSite", "@id": `${SITE}/#site`, name: "PGPuzzles", url: `${SITE}/`, inLanguage: "en", author });
const crumbs = (...steps: [string, string][]) => ({ "@type": "BreadcrumbList", itemListElement: [["PGPuzzles", ""], ...steps].map(([name, to], i) => ({ "@type": "ListItem", position: i + 1, name, item: `${SITE}/${to}` })) });
const lesson = (name: string, about: string, to: string, more: object) => ({ "@type": "LearningResource", name, description: about, url: `${SITE}/${to}`, inLanguage: "en", isAccessibleForFree: true, license: "https://opensource.org/license/mit", author, isPartOf: { "@id": `${SITE}/#site` }, about: { "@type": "Thing", name: "PostgreSQL" }, ...more });

/** the parts that every page shares. root leads back to the front page */
function shell(o: { title: string; about: string; root: string; bar: string; main: string; script: string; attrs?: string; card?: string; path?: string; data?: object[] }) {
  const card = SITE && o.card ? `
<link rel="canonical" href="${SITE}/${o.path ?? ""}">
<meta property="og:site_name" content="PGPuzzles">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(o.title)}">
<meta property="og:description" content="${esc(o.about)}">
<meta property="og:url" content="${SITE}/${o.path ?? ""}">
<meta property="og:locale" content="en">
<meta property="og:image" content="${SITE}/cards/${o.card}.png">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(alt(o.card))}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:site" content="@grecil_">
<meta name="twitter:creator" content="@grecil_">
<meta name="twitter:title" content="${esc(o.title)}">
<meta name="twitter:description" content="${esc(o.about)}">
<meta name="twitter:image" content="${SITE}/cards/${o.card}.png">
<meta name="twitter:image:alt" content="${esc(alt(o.card))}">
<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": o.data ?? [] }).replaceAll("<", "\\u003c")}</script>` : "";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(o.title)}</title>
<meta name="description" content="${esc(o.about)}">${card}
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#0e1328">
<link rel="icon" href="${o.root}assets/icon.svg" type="image/svg+xml">
<link rel="preload" href="${o.root}assets/martian-mono.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="${o.root}assets/tektur.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${o.root}assets/style.css">
</head>
<body data-root="${o.root}"${o.attrs ?? ""}>
${o.bar}
${o.main}
${footer(o.root)}
${o.script}${COUNTER ?? ""}
</body>
</html>
`;
}

/** a heading with a question mark that explains it. The explanation shows on hover, on keyboard focus and on a tap */
const titled = (id: string, title: string, tip: string) => `<div class="titled"><h2 id="${id}">${title}</h2><button type="button" class="help" aria-label="About: ${title}" aria-describedby="${id}-tip" aria-expanded="false">?</button><p class="tip" id="${id}-tip" role="tooltip">${tip}</p></div>`;

function page(z: Loaded, topic: FullTopic) {
  const { p } = z;
  const sessions = [...new Set([...z.scene, ...z.real, ...z.replays.flatMap((r) => r ?? [])].flatMap((f) => f.log.map((l) => l.session)))].filter((s) => s !== "system").sort();
  const gold = [...z.real, ...z.replays.flat()].some((f) => f && Object.values(f.versions).flat().some((v) => v.gold));
  const flags = [p.hide?.includes("xmin") && "data-hide-xmin", p.hide?.includes("xmax") && "data-hide-xmax", p.hide_state && "data-hide-state", gold && "data-gold"].filter(Boolean).join(" ");
  const nth = topic.puzzles.indexOf(z.id) + 1;
  const column = esc(p.column ?? "balance");
  const who = sessions.length > 1 ? `transactions ${sessions.slice(0, -1).join(", ")} and ${sessions.at(-1)}` : `transaction ${sessions[0]}`;
  return shell({
    title: `${p.title} | Postgres puzzle | PGPuzzles`,
    about: `${p.intro} What will Postgres do?`,
    root: "../../",
    card: z.id,
    path: `${index.puzzles[z.id].slug}/`,
    data: [website(), lesson(p.title, `${p.intro} What will Postgres do?`, `${index.puzzles[z.id].slug}/`, { learningResourceType: "puzzle", teaches: `${topic.title} in PostgreSQL` }), crumbs([topic.title, `${topic.slug}/`], [p.title, `${index.puzzles[z.id].slug}/`])],
    bar: `<a class="skip" href="#stage">Skip to the puzzle</a>
<header class="bar">
  <a class="brand" href="../../">${MARK}pgpuzzles</a>
  <nav class="crumb" aria-label="Topic"><a href="../">${esc(topic.title)}</a> <span>${nth} of ${topic.puzzles.length}</span></nav>
  ${bars(p.level)}
</header>`,
    main: `<main>
  <section class="intro">
    <h1>${esc(p.title)}</h1>
    <div class="brief">
      <p class="lede">${prose(p.intro)}</p>
      <ul class="facts">${p.facts.map((f: string) => `<li>${prose(f)}</li>`).join("")}</ul>
    </div>
  </section>

  <div class="key-line">${sessions.map((k) => `<span class="who ${k.toLowerCase()}" data-who="${k}"><i class="node"></i><b>${k}</b> <span class="xid"></span></span>`).join("")}</div>
  <section id="stage" class="stage" aria-label="The scene" tabindex="-1" ${flags}>
    <div class="views" role="group" aria-label="What to play" hidden></div>
    <div class="board">
      <section class="log" aria-labelledby="ran">
        ${titled("ran", "SQL statements", `What ${who} ran, with the newest statement at the bottom.`)}
        <ol class="rows" aria-label="Statements so far"></ol>
        ${p.committed === false ? "" : `<section class="now" aria-labelledby="now">
          ${titled("now", "Committed values", "What a new query would return.")}
          <table><thead><tr><th>name</th><th class="num">${column}</th>${gold ? "<th>gold</th>" : ""}</tr></thead><tbody></tbody></table>
        </section>`}
      </section>
      <div class="table">
        ${p.cells === false ? "" : `<section class="stored" aria-labelledby="stored">
          ${titled("stored", "The accounts table", `The rows that Postgres has stored right now, including changes that aren’t committed yet. <span class="legend"></span>`)}
          <div class="heap"><table>
            <thead><tr><th>name</th><th class="num">${column}</th>${gold ? "<th>gold</th>" : ""}<th class="xmin">xmin</th><th class="xmax">xmax</th><th class="state">status</th></tr></thead>
            <tbody></tbody>
          </table></div>
        </section>`}
        <section class="outside" aria-label="Outside the table" hidden>
          <div class="strips"></div>
        </section>
        <div class="reticle" aria-hidden="true"><i></i><i></i><i></i><i></i><span class="test"></span></div>
      </div>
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
    <p class="source" hidden>This is your prediction, not a real run. It shows the step where Postgres does something else.</p>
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
  <noscript><p class="noscript">This puzzle needs JavaScript to play. The <a href="proof/script.sql">script</a> and its <a href="proof/output.txt">real output</a> work without it, but they give away the answer.</p></noscript>
</main>`,
    script: '<script type="module" src="./puzzle.js"></script>',
  });
}

type Runs = Record<string, { runs: number; recording: string }>;
const RUNS: Runs = await Bun.file(path.join(ROOT, "puzzles/runs.json")).json().catch(() => ({}));
/** how often this exact recording has been repeated. A new recording starts from one */
function runs(z: Loaded) {
  const seen = RUNS[`puzzles/${z.id}/${z.recording.replace(".trace.json", ".scenario.sql")}`];
  return Math.max(z.p.proof.runs ?? 1, seen?.recording === z.hash ? seen.runs + 1 : 1);
}

/** Everything that gives the answer away. It goes in the script, and the page adds it after the learner answers. */
function answer(z: Loaded) {
  const { p } = z;
  const n = runs(z);
  const file = (title: string, text: string) => `<details><summary>${title}</summary><pre tabindex="0">${esc(text)}</pre></details>`;
  return `<h2>All four answers explained</h2>
<ol class="why">${p.options
    .map((o: any, i: number) =>
      o.correct
        ? `<li class="is-right" data-option="${i}"><span class="key">${KEYS[i]}</span><div><h3>${esc(o.text)}</h3><dl><dt>The rule</dt><dd>${prose(o.rule)}</dd><dt>In this scene</dt><dd>${prose(o.here)}</dd></dl></div></li>`
        : `<li data-option="${i}"><span class="key">${KEYS[i]}</span><div><h3>${esc(o.text)}</h3><dl><dt>Why it seems right</dt><dd>${prose(o.belief)}</dd><dt>What’s correct about it</dt><dd>${prose(o.true_part)}</dd><dt>Where it differs from Postgres: ${esc(o.breaks_at)}</dt><dd>${prose(o.fails)}</dd></dl></div></li>`,
    )
    .join("")}</ol>
<p class="takeaway">${prose(p.takeaway)}</p>
<section class="next" aria-labelledby="next"><h2 id="next">What’s next</h2></section>
<section class="proof" aria-labelledby="proof"><h2 id="proof">How we know this</h2>
<p>We ran this ${n === 1 ? "once" : `${n} times`} on Postgres ${esc(z.engine.version)} in Docker${n === 1 ? "" : ", with the same result each time"}.${p.proof.note ? ` ${prose(p.proof.note)}` : ""}</p>
${z.checks.length ? `<div class="checks"><h3>Every row T2 checked, in order</h3>
<p>In a second run, the <code>WHERE</code> reported each row it was asked about.</p>
<ol>${z.checks.map((c, i) => `${i && z.checks[i - 1].beforeWait && !c.beforeWait ? '<li class="gap">T2 waits, then T1 commits</li>' : ""}<li><span>${esc(c.name)}</span><code>${c.value}${esc(p.condition.replace(/^\w+/, ""))}</code><b>${c.pass ? "true" : "false"}</b></li>`).join("")}</ol></div>` : ""}
${file("The script", z.script)}${file("Its real output", z.output)}${z.extra.map((x) => file("The second run: script", x.script) + file("The second run: real output", x.output)).join("")}
${p.proof.docs.map((d: any) => `<p class="docs"><a href="${d.url}">${esc(d.section)}</a><br>${prose(d.supports)}</p>`).join("")}
<p class="files"><a href="proof/script.sql" download>Script</a><a href="proof/output.txt" download>Output</a><a href="proof/recording.json" download>Recording</a>${REPORT ? `<a href="${esc(REPORT)}">Report a mistake</a>` : ""}</p>
</section>
<p class="again"><button type="button" data-act="again">Start this puzzle again</button></p>`;
}

const index = await loadIndex();
/** what the browser needs to know about all the puzzles. No answers */
const small = {
  topics: index.topics.map(({ id, slug, title, puzzles, skills }) => ({ id, slug, title, puzzles, skills: skills.map(({ id, name }) => ({ id, name })) })),
  puzzles: index.puzzles,
};
const count = Object.keys(index.puzzles).length;

const listOf = (t: FullTopic, root: string) => `<ol class="tuples">${t.puzzles.map((id, i) => {
    const e = index.puzzles[id];
    return `<li><a href="${root}${e.slug}/" data-puzzle="${id}" data-level="${e.level}"><span class="nth">${i + 1}</span><b>${esc(e.title)}</b>${bars(e.level)}<span class="status"></span></a></li>`;
  }).join("")}</ol>`;
const levels = `<fieldset class="levels"><legend class="sr">Show level</legend>${["all", ...LEVELS].map((l, i) => `<label><input type="radio" name="level" value="${l}"${i ? "" : " checked"}><span>${l}</span></label>`).join("")}</fieldset>`;

function home() {
  const first = index.puzzles[index.topics[0].puzzles[0]];
  return shell({
    title: "PGPuzzles: Postgres puzzles on MVCC, snapshots and locking",
    about: "Puzzles about how Postgres behaves. You step through a real run, predict what happens next, and see why Postgres does what it does.",
    root: "./",
    card: "home",
    data: [website()],
    bar: `<header class="bar"><span class="brand">${MARK}pgpuzzles</span></header>`,
    main: `<main class="home">
  <section class="intro">
    <h1>What will Postgres do?</h1>
    <div class="brief">
      <div><p class="lede">These puzzles help you understand how Postgres works inside. You step through a real run and predict what Postgres does next. Then you see what it did and why.</p>
      <p class="go"><a class="button primary" data-act="start" href="./${first.slug}/">Start with the first puzzle</a><button type="button" data-act="surprise">Open a random puzzle</button></p>
      <p class="up-next">Next up: ${esc(first.title)}</p></div>
      <ul class="facts"><li>The puzzles are grouped by topic, and you can open any of them right away. If a topic is new to you, it helps to go through it in order.</li><li>It’s fine to be wrong. You can then play your own prediction and see the step where Postgres does something else.</li><li>You don’t need to install anything. Every run was recorded on a real Postgres ${esc(version)}.</li><li>You don’t need an account either. Your answers are saved only in this browser.</li></ul>
    </div>
  </section>
  ${levels}
  ${index.topics.map((t) => `<section class="topic" aria-labelledby="${t.id}"><div class="topic-head"><h2 id="${t.id}"><a href="./${t.slug}/">${esc(t.title)}</a></h2><p>${esc(t.about)}</p><p class="tally" data-count="${t.id}">${t.puzzles.length} puzzles</p></div>${listOf(t, "./")}<p class="none" hidden>This topic has no puzzles at this level.</p></section>`).join("\n  ")}
  <p class="again"><button type="button" data-act="forget" hidden>Clear my progress</button></p>
</main>`,
    script: '<script type="module" src="./assets/pages.js"></script>',
  });
}

function topicPage(t: FullTopic) {
  const next = index.topics[index.topics.indexOf(t) + 1];
  return shell({
    title: `${t.title} in Postgres | PGPuzzles`,
    about: t.about,
    root: "../",
    card: `topic-${t.id}`,
    path: `${t.slug}/`,
    data: [website(), lesson(`${t.title} in Postgres`, t.about, `${t.slug}/`, { hasPart: t.puzzles.map((id) => ({ "@type": "LearningResource", name: index.puzzles[id].title, url: `${SITE}/${index.puzzles[id].slug}/` })) }), crumbs([t.title, `${t.slug}/`])],
    attrs: ` data-topic="${t.id}"`,
    bar: `<header class="bar"><a class="brand" href="../">${MARK}pgpuzzles</a><nav class="crumb" aria-label="Topics">${index.topics.map((x) => (x === t ? `<span aria-current="page">${esc(x.title)}</span>` : `<a href="../${x.slug}/">${esc(x.title)}</a>`)).join(" ")}</nav></header>`,
    main: `<main class="home">
  <section class="intro">
    <h1>${esc(t.title)}</h1>
    <div class="brief">
      <p class="lede">${esc(t.about)}</p>
      <ul class="skills">${t.skills.filter((s) => s.id !== "case").map((s) => `<li data-skill="${s.id}"><b>${esc(s.name)}</b><span class="state">not tried yet</span></li>`).join("")}</ul>
    </div>
  </section>
  <section class="share" aria-labelledby="share" hidden><h2 id="share">Your result</h2><p class="share-line"></p><p class="go"><button type="button" data-act="copy">Copy it with a link</button><span class="copied" role="status"></span></p></section>
  <section class="topic" aria-labelledby="all"><div class="topic-head"><h2 id="all">All puzzles in this topic</h2><p>If this topic is new to you, it helps to go through them in order. You can also start with any of them.</p><p class="tally" data-count="${t.id}">${t.puzzles.length} puzzles</p></div>${listOf(t, "../")}</section>
  <p class="again">${next ? `The next topic is <a href="../${next.slug}/">${esc(next.title)}</a>` : '<a href="../">Back to all topics</a>'}</p>
</main>`,
    script: '<script type="module" src="../assets/pages.js"></script>',
  });
}

/** Hosts show this for any address that doesn't exist, however deep. So its links start at the site's root, not at the page */
function notFound() {
  const root = SITE ? `${new URL(SITE).pathname.replace(/\/$/, "")}/` : "/";
  return shell({
    title: "Page not found | PGPuzzles",
    about: "There is no page at this address.",
    root,
    bar: `<header class="bar"><a class="brand" href="${root}">${MARK}pgpuzzles</a></header>`,
    main: `<main class="home">
  <section class="intro">
    <h1>Page not found</h1>
    <div class="brief">
      <div><p class="lede">There is no page at this address. The link may be old, or there may be a small typing mistake in it.</p>
      <p class="go"><a class="button primary" href="${root}">See all puzzles</a></p></div>
      <ul class="facts">${index.topics.map((t) => `<li><a href="${root}${t.slug}/">${esc(t.title)}</a></li>`).join("")}</ul>
    </div>
  </section>
</main>`,
    script: "",
  });
}

/** One puzzle as plain text, with its answer, for programs that don't run the page */
function plain(z: Loaded) {
  const { p } = z;
  const e = index.puzzles[z.id];
  const steps = (frames: { text: string }[]) => frames.map((x, i) => `${i + 1}. ${x.text}`).join("\n");
  const right = p.options.findIndex((o: any) => o.correct);
  return `### ${p.title}

Address: ${SITE}/${e.slug}/
Level: ${p.level}
Recorded on: Postgres ${z.engine.version}

${p.intro}

${p.facts.map((x: string) => `- ${x}`).join("\n")}

What happens:

${steps(z.scene)}

Question: ${p.question}

${p.options.map((o: any, i: number) => `${KEYS[i]}. ${o.text}`).join("\n")}

Answer: ${KEYS[right]}. ${p.options[right].rule} ${p.options[right].here}

What Postgres did:

${steps(z.real)}

${p.options.map((o: any, i: number) => (o.correct ? "" : `${KEYS[i]} is wrong.\n- Why it seems right: ${o.belief}\n- What’s correct about it: ${o.true_part}\n- Where it differs from Postgres: ${o.fails}\n\n`)).join("")}Remember: ${p.takeaway}

${p.proof.docs.map((d: any) => `Source: ${d.section}, ${d.url}`).join("\n")}
`;
}
const texts: Record<string, string> = {};

let version = "";
for (const topic of index.topics)
  await Promise.all(
    topic.puzzles.map(async (id) => {
      const z = await loadPuzzle(path.join(ROOT, "puzzles", id));
      const { p } = z;
      if (version && version !== z.engine.version) throw new Error(`${id} was recorded on ${z.engine.version}, the others on ${version}`);
      version = z.engine.version;
      const wrong = z.expect.filter((e) => e.want !== e.got);
      if (wrong.length) throw new Error(`${id}: the recording doesn't say what the puzzle does: ${JSON.stringify(wrong)}`);
      const out = path.join(DIST, index.puzzles[id].slug);
      await mkdir(path.join(out, "proof"), { recursive: true });
      await Bun.write(path.join(out, "index.html"), page(z, topic));
      if (SITE) texts[id] = plain(z);
      const data = {
        id,
        version: z.engine.version,
        scene: z.scene,
        real: z.real,
        replays: z.replays,
        narrower: p.options.map((o: any) => o.next ?? ""),
        right: p.options.findIndex((o: any) => o.correct),
        answer: answer(z),
        bridge: p.bridge,
        how: topic.skills.find((s) => s.id === p.skill)!.how,
        legend: z.legend,
        ids: z.ids,
        index: small,
      };
      await bundle("client.ts", { __PUZZLE__: JSON.stringify(data) }, path.join(out, "puzzle.js"));
      await Bun.write(path.join(out, "proof/script.sql"), z.script);
      await Bun.write(path.join(out, "proof/output.txt"), z.output);
      await cp(path.join(z.dir, z.recording), path.join(out, "proof/recording.json"));
    }),
  );
async function bundle(file: string, define: Record<string, string>, to: string) {
  const js = await Bun.build({ entrypoints: [path.join(import.meta.dir, file)], minify: true, target: "browser", define });
  if (!js.success) throw new AggregateError(js.logs, `${file} doesn't build`);
  await Bun.write(to, js.outputs[0]);
}
await bundle("pages.ts", { __INDEX__: JSON.stringify(small) }, path.join(DIST, "assets/pages.js"));
for (const t of index.topics) await Bun.write(path.join(DIST, t.slug, "index.html"), topicPage(t));
await Bun.write(path.join(DIST, "index.html"), home());
await Bun.write(path.join(DIST, "404.html"), notFound());

if (SITE) {
  const pages = ["", ...index.topics.flatMap((t) => [`${t.slug}/`, ...t.puzzles.map((id) => `${index.puzzles[id].slug}/`)])];
  await Bun.write(path.join(DIST, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map((x) => `<url><loc>${esc(`${SITE}/${x}`)}</loc></url>`).join("\n")}\n</urlset>\n`);
  // crawlers only read this at the root of a domain
  await Bun.write(path.join(DIST, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
  const head = `# PGPuzzles

> Free puzzles about how Postgres works inside, made by Grecil Unadkat (https://grecil.in). Each puzzle plays a run recorded on a real Postgres, asks what happens next, and then explains every answer. This is an unofficial project, and it isn't affiliated with the PostgreSQL project.
`;
  await Bun.write(path.join(DIST, "llms.txt"), `${head}
- [All puzzles with their answers](${SITE}/llms-full.txt): the text of every puzzle in one file
${SOURCE ? `- [Source code](${SOURCE}): under the MIT licence\n` : ""}${index.topics.map((t) => `
## ${t.title}

${t.about}

${t.puzzles.map((id) => `- [${index.puzzles[id].title}](${SITE}/${index.puzzles[id].slug}/): ${index.puzzles[id].level}`).join("\n")}
`).join("")}`);
  await Bun.write(path.join(DIST, "llms-full.txt"), `${head}
This file holds the text of every puzzle, including the answers. If someone wants to solve a puzzle, send them to its address first.
${index.topics.map((t) => `
## ${t.title}

${t.about}

Address: ${SITE}/${t.slug}/

${t.skills.filter((s) => s.id !== "case").map((s) => `${s.name}: ${s.how}`).join("\n\n")}

${t.puzzles.map((id) => texts[id]).join("\n")}`).join("")}`);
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
  `PGPuzzles\n\n${await Bun.file(path.join(ROOT, "LICENSE")).text()}\n\n----\n\npgtrace, adapted for PGPuzzles\n\n${await Bun.file(path.join(ROOT, "tools/recorder/LICENSE")).text()}\n\n----\n\nMartian Mono\n\n${await Bun.file(path.join(font, "LICENSE")).text()}\n\n----\n\nTektur\n\n${await Bun.file(path.join(titleFont, "LICENSE")).text()}`,
);
if (SITE) await cp(path.join(import.meta.dir, "cards"), path.join(DIST, "cards"), { recursive: true, filter: (f) => !f.endsWith(".json") });
await Bun.write(path.join(DIST, ".nojekyll"), "");
console.log(`Built ${count} puzzles in ${index.topics.length} topics into dist/`);
