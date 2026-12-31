// Draws the picture that shows up when someone shares a link: the title and the question, never the answer.
//   bun run cards            draws the ones whose words have changed
// It uses the browser that's installed (Edge or Chrome). Set BROWSER to use another one.
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { loadPuzzle } from "./puzzle";
import { loadIndex } from "./topics";

const ROOT = path.resolve(import.meta.dir, "..");
export const CARDS = path.join(ROOT, "site/cards");
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);

export type Card = { title: string; text: string; foot: string };
/** the words on every card, by file name */
export async function words(): Promise<Record<string, Card>> {
  const index = await loadIndex();
  const out: Record<string, Card> = {
    home: { title: "What will Postgres do?", text: "Step through a real run, predict what Postgres does next, and see why.", foot: "free, no account" },
  };
  for (const t of index.topics) {
    out[`topic-${t.id}`] = { title: t.title, text: t.about.split(/(?<=\.) /)[0], foot: "Postgres puzzles" };
    for (const id of t.puzzles) {
      const { p } = await loadPuzzle(path.join(ROOT, "puzzles", id));
      out[id] = { title: p.title, text: p.question, foot: `${t.title}  ${p.level}` };
    }
  }
  return out;
}

const page = (c: Card, art: { marks: string; pages: string }) => `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="style.css"><style>
html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; }
body { display: grid; grid-template-rows: auto 1fr auto; padding: 56px 64px; }
.logo { display: flex; align-items: center; gap: 16px; font: 700 34px/1 var(--title); }
.logo svg { width: 44px; height: 44px; }
.logo .fill { fill: var(--t2); stroke: none; }
main { align-self: center; width: auto; max-width: none; margin: 0; padding: 0; }
h1 { font: 700 ${c.title.length > 26 || (c.title.length > 22 && c.text.length > 60) ? 76 : 96}px/1.05 var(--title); letter-spacing: -0.015em; text-wrap: balance; }
main p { margin-top: 30px; max-width: 1000px; font-size: 32px; line-height: 1.5; text-wrap: balance; }
.foot { color: var(--text-dim); font-size: 24px; white-space: pre-wrap; word-spacing: 0; }
/* masks can't be loaded from a file, so they are written in here */
body::before { -webkit-mask-image: url(${art.marks}) !important; mask-image: url(${art.marks}) !important; }
body::after { display: none; }
.heap { position: absolute; z-index: -1; right: 0; top: 0; margin: 0; width: 640px; height: 164px; background: var(--pattern); -webkit-mask: url(${art.pages}) right top, linear-gradient(to right, transparent, #000 55%); -webkit-mask-composite: source-in; mask: url(${art.pages}) right top, linear-gradient(to right, transparent, #000 55%); mask-composite: intersect; }
</style><body><div class="heap"></div><div class="logo"><svg viewBox="0 0 24 24"><path d="M2 8V2h6M16 2h6v6M22 16v6h-6M8 22H2v-6"/><path class="fill" d="M12 7.5 16.5 12 12 16.5 7.5 12Z"/></svg>pgpuzzles</div>
<main><h1>${esc(c.title)}</h1><p>${esc(c.text)}</p></main><div class="foot">${esc(c.foot)}</div>`;

if (import.meta.main) {
  const browser = [process.env.BROWSER, "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", Bun.which("google-chrome"), Bun.which("chromium")].find((b) => b && existsSync(b));
  if (!browser) throw new Error("No browser found. Set BROWSER to the path of Edge or Chrome.");
  const assets = path.join(ROOT, "dist/assets");
  if (!existsSync(assets)) throw new Error("Run `bun run build` first: the cards use its fonts and colours.");
  await mkdir(CARDS, { recursive: true });
  const list = path.join(CARDS, "words.json");
  const old: Record<string, Card> = existsSync(list) ? await Bun.file(list).json() : {};
  const now = await words();
  const data = async (file: string) => `data:image/svg+xml;base64,${Buffer.from(await Bun.file(path.join(assets, file)).arrayBuffer()).toString("base64")}`;
  const art = { marks: await data("marks.svg"), pages: await data("pages.svg") };
  const todo = Object.entries(now).filter(([name, card]) => !existsSync(path.join(CARDS, `${name}.png`)) || !Bun.deepEquals(old[name], card));
  /** draws cards until none are left. Four of these run side by side, each with its own page and browser profile */
  async function draw(n: number) {
    const profile = await mkdtemp(path.join(os.tmpdir(), "pgpuzzles-cards-"));
    const html = path.join(assets, `_card${n}.html`);
    try {
      for (let next; (next = todo.shift()); ) {
        const [name, card] = next;
        const file = path.join(CARDS, `${name}.png`);
        await rm(file, { force: true });
        await Bun.write(html, page(card, art));
        const p = Bun.spawn([browser, "--headless", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1", `--user-data-dir=${profile}`, "--window-size=1200,630", "--virtual-time-budget=2000", `--screenshot=${file}`, pathToFileURL(html).href], { stdout: "ignore", stderr: "ignore" });
        await p.exited;
        if (!existsSync(file)) throw new Error(`The browser didn't draw ${name}.png`);
        console.log(`✓ ${name}.png`);
      }
    } finally {
      await rm(html, { force: true });
      await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
    }
  }
  await Promise.all([1, 2, 3, 4].map(draw));
  for (const name of Object.keys(old)) if (!now[name]) await rm(path.join(CARDS, `${name}.png`), { force: true });
  await Bun.write(list, `${JSON.stringify(now, null, 1)}\n`);
}
