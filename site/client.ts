// Plays one puzzle: draws the frames, asks the question, and leads on to the next one.
import type { Frame, LogRow, Strip, Version } from "./puzzle";
import { after, reaches, record, status, stuck, type Index } from "./path";
import { detour, history, picked as store, type Pick } from "./store";

type Puzzle = {
  id: string;
  version: string;
  scene: Frame[];
  real: Frame[];
  replays: (Frame[] | null)[];
  narrower: string[];
  right: number;
  answer: string;
  bridge: string;
  how: string;
  legend: { scene: string; after: string };
  ids: Record<"scene" | "after", Record<string, string>>;
  index: Index;
};
declare const __PUZZLE__: Puzzle; // the build replaces this with the data, once
const PUZZLE: Puzzle = __PUZZLE__;
const { index } = PUZZLE;
const me = index.puzzles[PUZZLE.id];

const STEP_MS = 3000;
const KEYS = ["A", "B", "C", "D"];
/** the most versions of one row that are drawn at once. Older ones are counted instead */
const MOST = 4;
const $ = <T extends HTMLElement = HTMLElement>(s: string, from: ParentNode = document) => from.querySelector<T>(s)!;
const $$ = <T extends HTMLElement = HTMLElement>(s: string, from: ParentNode = document) => [...from.querySelectorAll<T>(s)];
const el = (tag: string, cls = "", text = "") => Object.assign(document.createElement(tag), { className: cls, textContent: text });

const stage = $("#stage");
const question = $("#question");
const answer = $("#answer");
const table = $(".table");
const heap = $(".heap"); // missing when the puzzle has no table
const reticle = $(".reticle");
const step = $<HTMLButtonElement>("[data-act=step]");
const back = $<HTMLButtonElement>("[data-act=back]");
const play = $<HTMLButtonElement>("[data-act=play]");
const reset = $<HTMLButtonElement>("[data-act=reset]");
const speed = $<HTMLSelectElement>(".speed select");

type View = { key: string; frames: Frame[]; seen: number; at: number };
let picked: Pick | null = null;
let view: View = { key: "scene", frames: PUZZLE.scene, seen: 0, at: 0 };
let timer = 0;

// ---- the log: one lane per transaction ----

type Lane = { from: number; to: number };
/** where each session's lane starts and ends. It's open from BEGIN to COMMIT, or while a single statement waits */
function lanes(rows: LogRow[], session: string): Lane[] {
  const out: Lane[] = [];
  let open: Lane | null = null;
  let inTxn = false;
  rows.forEach((r, i) => {
    if (r.kind === "crash") {
      if (open) open.to = i;
      open = null;
      inTxn = false;
    }
    if (r.session !== session) return;
    if (!open && (r.kind === "begins" || r.kind === "waits")) out.push((open = { from: i, to: Infinity }));
    if (r.kind === "begins") inTxn = true;
    const over = r.kind === "commits" || r.kind === "rolls" || ((r.kind === "woke" || r.kind === "claim") && r.ends !== false) || (r.kind === "error" && !inTxn);
    if (over && open) {
      open.to = i;
      open = null;
      inTxn = false;
    }
  });
  return out;
}
/** the wait that covers this row, if there is one */
function waiting(rows: LogRow[], session: string, i: number) {
  for (let k = i; k >= 0; k--) {
    if (rows[k].session !== session) continue;
    if (rows[k].kind === "waits") return true;
    if (k < i || rows[k].kind !== "ran") return false;
  }
  return false;
}

/** a statement, in parts that stay together, so a line doesn't end in the middle of its WHERE */
function statement(tag: string, sql: string) {
  const out = el(tag, "sql");
  sql.split(/ (?=SET |WHERE |AND |FOR UPDATE)/).forEach((part, i) => out.append(i ? " " : "", el("span", "part", part)));
  return out;
}

function drawLog(f: Frame) {
  const rows = f.log;
  const list = $(".rows");
  const sessions = [...new Set(view.frames.flatMap((x) => x.log.map((r) => r.session)))].filter((s) => s !== "system").sort();
  $(".log").style.setProperty("--lanes", String(sessions.length));
  $$(".key-line .who").forEach((w) => (w.hidden = !sessions.includes(w.dataset.who!)));
  // a panel with nothing in it is left out
  const now = $(".now");
  const none = !view.frames.some((x) => x.log.length);
  if (now) now.hidden = view.key === "scene"; // it would often give the answer away
  $(".log > .titled").hidden = list.hidden = none;
  $(".log").hidden = none && (!now || now.hidden);
  const open = sessions.map((s) => lanes(rows, s));
  const row = (r: LogRow, i: number) => {
    const li = el("li", `row ${r.session.toLowerCase()} ${r.kind}`);
    sessions.forEach((s, n) => {
      const rail = el("span", `rail ${s.toLowerCase()}`);
      const lane = open[n].find((l) => i >= l.from && i <= l.to);
      if (lane) {
        rail.classList.add("on");
        if (i === lane.from) rail.classList.add("first");
        if (i === lane.to) rail.classList.add("last");
        if (waiting(rows, s, i)) rail.classList.add("dashed");
      }
      if (r.session === s) rail.append(el("i", "node"));
      li.append(rail);
    });
    const body = el("span", "body");
    if (r.session !== "system") body.append(el("span", "sr", `${r.session}: `));
    if (r.sql) body.append(statement(r.kind === "crash" || r.kind === "restart" ? "span" : "code", r.sql));
    if (r.result) {
      const over = r.kind === "waits" && rows.slice(i + 1).some((x) => x.session === r.session);
      body.append(el("span", "res", over ? r.result.replace(/^waits/, "waited") : r.result));
    }
    if (r.xid) body.append(el("span", "as", `transaction ${r.xid}`));
    li.append(body);
    return li;
  };
  const items = rows.map(row);
  const had = list.children.length;
  list.replaceChildren(...items);
  items.slice(had).forEach((li) => li.classList.add("new"));
}

// ---- the row versions ----

const WORDS: Record<Version["state"], string> = { committed: "committed", uncommitted: "not committed", replaced: "replaced", deleted: "deleted", "rolled back": "rolled back" };

/** the rows in the order they first appear. A row that comes later is never announced */
let names: string[] = [];
/** the lines that a frame needs: one for each version, and one that counts the versions too old to draw */
const lines = (f: Frame) => names.reduce((n, name) => n + Math.min(MOST + 1, f.versions[name]?.length ?? 0), 0);
function layOut() {
  names = [...new Set(view.frames.flatMap((f) => Object.keys(f.versions)))];
  if (!heap) return;
  // room for the longest moment of this view, so the page doesn't jump while it plays
  const most = Math.max(...view.frames.map(lines));
  heap.style.setProperty("--lines", String(most));
  heap.classList.toggle("dense", most > 6);
  $("tbody", heap).replaceChildren();
}

const LOCK = '<svg class="lock" viewBox="0 0 16 16" role="img" aria-label="locked"><path d="M5 7V5a3 3 0 0 1 6 0v2M3 7h10v7H3z"/></svg>';

function drawTable(f: Frame) {
  if (!heap) return;
  const neutral = view.key === "scene" && stage.dataset.hideState != null;
  const body = $("tbody", heap);
  const before = new Map($$("tr[data-cell]", body).map((tr) => [tr.dataset.cell!, tr.offsetTop]));
  const rows = names.flatMap((name) => {
    const all = f.versions[name] ?? [];
    const skip = Math.max(0, all.length - MOST);
    const out = all.slice(skip).map((v, i) => {
      const key = `${name}.${skip + i + 1}`;
      const tr = el("tr", neutral ? "committed" : `${v.state.replace(" ", "-")} ${v.by ? `by-${v.by.toLowerCase()}` : ""}`);
      tr.dataset.cell = key;
      tr.classList.toggle("first", i === 0 && !skip);
      tr.classList.toggle("looked", f.look?.at === key);
      tr.classList.toggle("broken", !!f.broken?.includes(key));
      const status = el("td", "state");
      status.append(el("span", "", neutral ? "" : WORDS[v.state]));
      if (f.wait?.at === key || v.lock) {
        status.insertAdjacentHTML("beforeend", LOCK);
        if (v.lock) status.lastElementChild!.classList.add(v.lock.toLowerCase());
      }
      tr.append(el("td", "", name), el("td", "num", v.value));
      if (stage.dataset.gold != null) tr.append(el("td", v.gold ? "gold" : "", v.gold ? "yes" : "no"));
      tr.append(el("td", "xmin", String(v.xmin)), el("td", "xmax", v.xmax ? String(v.xmax) : "none"), status);
      return tr;
    });
    if (skip) {
      const td = Object.assign(document.createElement("td"), { colSpan: 6, textContent: `${skip} older ${skip === 1 ? "version" : "versions"} of ${name}’s row` });
      const tr = el("tr", "older first");
      tr.append(td);
      out.unshift(tr);
    }
    return out;
  });
  body.replaceChildren(...rows);
  return () => {
    // rows below a new version slide down to make room for it
    if (!before.size || calm()) return;
    for (const tr of rows) {
      if (!tr.dataset.cell) continue;
      const was = before.get(tr.dataset.cell);
      const by = (was ?? 0) - tr.offsetTop;
      if (was == null) tr.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 280, easing: "ease-out" });
      else if (by) tr.animate([{ transform: `translateY(${by}px)` }, { transform: "none" }], { duration: 280, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
    }
  };
}

function drawCommitted(f: Frame) {
  const now = $(".now");
  if (!now) return;
  $("tbody", now).replaceChildren(
    ...f.committed.map((r) => {
      const tr = el("tr");
      tr.append(el("td", "", r.name), el("td", "num", r.balance));
      if (stage.dataset.gold != null) tr.append(el("td", r.gold ? "gold" : "", r.gold ? "yes" : "no"));
      return tr;
    }),
  );
}

function drawStrips(strips: Strip[], broken: string[]) {
  const box = $(".strips");
  $(".outside").hidden = !strips.length;
  box.replaceChildren(
    ...strips.map((s) => {
      const div = el("div", "strip");
      div.dataset.cell = s.id;
      div.classList.toggle("broken", broken.includes(s.id));
      const head = el("p", "strip-head", s.title);
      if (s.value) head.append(el("code", "", s.value));
      div.append(head);
      if (s.chips.length) {
        const ul = el("ul", "chips");
        for (const c of s.chips) {
          const li = el("li", `chip ${c.tone}`);
          li.dataset.cell = `${s.id}.${c.key}`;
          li.classList.toggle("broken", broken.includes(`${s.id}.${c.key}`));
          li.append(el("b", "", c.label), el("span", "", c.note));
          ul.append(li);
        }
        div.append(ul);
      }
      return div;
    }),
  );
}

function drawReticle(f: Frame) {
  const at = f.look?.at ?? f.wait?.at;
  const target = at && $(`[data-cell="${at}"]`, table);
  reticle.className = `reticle ${(f.look?.by ?? f.wait?.by ?? "").toLowerCase()}`;
  if (!target) return;
  reticle.classList.add("on");
  if (f.look) reticle.classList.add(f.look.pass ? "pass" : "fail");
  reticle.classList.toggle("small", !target.matches("tr"));
  const a = target.getBoundingClientRect();
  const b = table.getBoundingClientRect();
  reticle.style.width = `${a.width}px`;
  reticle.style.height = `${a.height}px`;
  reticle.style.transform = `translate(${a.left - b.left}px, ${a.top - b.top}px)`;
  const comparison = f.look && /^\S+ (>=|>|=) \d+$/.test(f.look.test);
  const label = $(".test");
  label.textContent = f.look ? (comparison ? `${f.look.test} ${f.look.pass}` : `${f.look.test}: ${f.look.pass ? "yes" : "no"}`.replace("?:", "?")) : "waiting";
  // near the lower right corner of a row, or under the left end of a chip, but never past the edge of the table
  const wide = label.offsetWidth;
  const x = target.matches("tr") ? a.right - 14 - wide : a.left + 4;
  label.style.left = `${Math.max(b.left + 6, Math.min(x, b.right - 6 - wide)) - a.left}px`;
}

function draw() {
  const f = view.frames[view.at];
  const last = view.at === view.frames.length - 1;
  const inScene = view.key === "scene";
  const real = view.key === "real";
  const guess = !inScene && !real;
  stage.classList.toggle("is-guess", guess);
  stage.classList.toggle("is-scene", inScene);
  drawLog(f);
  stage.classList.toggle("log-broken", !!f.broken?.includes("log"));
  const slide = drawTable(f);
  drawStrips(f.strips, f.broken ?? []);
  drawCommitted(f);
  drawReticle(f);
  slide?.();
  $(".say .text").textContent = f.text;
  const rule = $(".say .rule");
  rule.hidden = !f.rule;
  rule.replaceChildren(...(f.rule ? [el("b", "", "Why this doesn’t happen: "), document.createTextNode(f.rule)] : []));
  $(".source").hidden = !guess;

  // one or two steps don't need to be played, and a single step has nothing to go back to
  const few = view.frames.length < 3;
  $(".controls").classList.toggle("few", few);
  play.hidden = reset.hidden = $(".speed").hidden = few;
  back.hidden = $(".dots").hidden = $(".count").hidden = view.frames.length < 2;

  const dots = $(".dots");
  if (dots.childElementCount !== view.frames.length)
    dots.replaceChildren(
      ...view.frames.map((_, i) => {
        const b = el("button") as HTMLButtonElement;
        b.type = "button";
        b.setAttribute("aria-label", `Step ${i + 1}`);
        b.onclick = () => go(i);
        return b;
      }),
    );
  $$<HTMLButtonElement>("button", dots).forEach((b, i) => {
    b.disabled = i > view.seen;
    b.classList.toggle("seen", i <= view.seen);
    if (i === view.at) b.setAttribute("aria-current", "step");
    else b.removeAttribute("aria-current");
  });
  $(".count").textContent = `${view.at + 1} of ${view.frames.length}`;
  // aria-disabled, not disabled, so keyboard focus isn't lost on the last step
  back.setAttribute("aria-disabled", String(view.at === 0));
  // at the end, the main button leads on: to the question, to the real run, or to the next puzzle
  $(".step-label", step).textContent = !last ? "Step" : inScene ? "Answer" : guess ? "See the real run" : "Next puzzle";
  reset.setAttribute("aria-disabled", String(view.at === 0));
  play.setAttribute("aria-disabled", String(last && !timer));
  play.textContent = timer ? "Pause" : "Play";
  if (inScene && last) question.hidden = false;
}

// ---- counting ----

let started = false;
/** adds one to how often this puzzle was started, solved or missed. A blocked counter never gets in the way */
function tally(what: "started" | "solved" | "missed") {
  if (what === "started" && (started || picked)) return;
  started = true;
  try {
    (window as { goatcounter?: { count?: (v: object) => void } }).goatcounter?.count?.({ path: `${what} ${me.slug}`, title: `${me.title}: ${what}`, event: true });
  } catch {}
}

// ---- moving through the steps ----

function pause() {
  clearInterval(timer);
  timer = 0;
}
function go(i: number, byHand = true) {
  if (i < 0 || i >= view.frames.length) return;
  if (i > 0) tally("started");
  if (byHand || i === view.frames.length - 1) pause();
  view.at = i;
  view.seen = Math.max(view.seen, i);
  draw();
}
function toggle() {
  if (timer) {
    pause();
    return draw();
  }
  if (view.at === view.frames.length - 1) return;
  timer = window.setInterval(() => go(view.at + 1, false), STEP_MS / Number(speed.value));
  draw();
}
function open(next: View) {
  view = next;
  $(".dots").replaceChildren();
  $(".rows").replaceChildren();
  const when = view.key === "scene" ? "scene" : "after";
  const said = PUZZLE.legend[when];
  $$(".key-line .who").forEach((w) => {
    const id = PUZZLE.ids[when][w.dataset.who!];
    $(".xid", w).textContent = id ?? "";
  });
  const legend = $(".legend");
  legend?.replaceChildren(...said.split(/\b(xmin|xmax)\b/).map((w) => (w === "xmin" || w === "xmax" ? el("b", "", w) : document.createTextNode(w))));
  layOut();
  draw();
}
function show(key: string, scroll = true) {
  pause();
  const extra = key === "real" ? PUZZLE.real : PUZZLE.replays[Number(key)]!;
  $$("[data-view]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === key)));
  // Replays share the scene's steps. They open right after the moment the scene stopped.
  open({ key, frames: [...PUZZLE.scene, ...extra], seen: PUZZLE.scene.length, at: PUZZLE.scene.length });
  if (scroll) stage.scrollIntoView({ block: "start", behavior: calm() ? "auto" : "smooth" });
}
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---- the question ----

function ask() {
  tally("started"); // for a scene with a single step
  question.focus({ preventScroll: true });
  question.scrollIntoView({ block: "center", behavior: calm() ? "auto" : "smooth" });
}

/** the box that leads on. It has one main button, and at most one other way to go */
function drawNext(right: boolean) {
  const h = history.get();
  const from = detour.from(me.id);
  const story = after(index, from ?? me.id);
  const wanted = right ? undefined : PUZZLE.narrower[picked!.choice];
  const narrower = reaches(index, me.id, wanted) ? wanted : undefined;
  const lost = !right && stuck(index, h);
  const box = $(".next", answer);
  const link = (id: string | undefined, label: string, main: boolean) => {
    const topic = index.topics.find((t) => t.id === me.topic)!;
    const a = el("a", main ? "button primary" : "button", label) as HTMLAnchorElement;
    a.href = `../../${id ? index.puzzles[id].slug : topic.slug}/`;
    return a;
  };
  const say = (text: string) => el("p", "", text);
  const out: HTMLElement[] = [];
  if (lost) {
    const how = el("div", "how");
    how.append(el("h3", "", "Let’s go through this slowly"), say(PUZZLE.how));
    out.push(how);
  }
  if (narrower && !lost && !from) {
    // one that's already solved is only worth another look, so the story stays the main way on
    const solved = status(h, narrower) === "solved";
    out.push(say(solved ? `You can continue with the next puzzle. If you’d like to go over this step again, “${index.puzzles[narrower].title}” explains it.` : "This puzzle is smaller. It looks only at the step where your prediction and Postgres differed. After it, you can continue where you left off."));
    const a = link(narrower, solved ? "Look at it again" : index.puzzles[narrower].title, !solved);
    a.addEventListener("click", () => {
      detour.set({ from: me.id, to: narrower });
      if (!solved) store.set(narrower, null); // a missed or guessed one is asked again
    });
    const on = link(story, !story ? "See your progress" : solved ? index.puzzles[story].title : "Continue with the next puzzle", solved);
    out.push(...(solved ? [on, a] : [a, on]));
  } else {
    if (from) out.push(say(`Now you can continue from where you left off, after “${index.puzzles[from].title}”.`));
    else out.push(say(PUZZLE.bridge));
    const a = link(story, story ? index.puzzles[story].title : "See your progress", true);
    a.addEventListener("click", () => detour.set(null));
    out.push(a);
  }
  box.append(...out);
}

function reveal(now: boolean) {
  const { choice, sure } = picked!;
  const right = choice === PUZZLE.right;
  question.hidden = true;
  const views = $(".views");
  views.replaceChildren(
    ...[String(choice), "real"].map((k) => {
      const b = el("button", k === "real" ? "real" : "guess", k === "real" ? "What Postgres did" : "Your prediction") as HTMLButtonElement;
      b.type = "button";
      b.dataset.view = k;
      b.onclick = () => show(k, false);
      return b;
    }),
  );
  views.hidden = right; // a right prediction is the real run, so there is nothing to switch between
  answer.innerHTML = PUZZLE.answer;
  const head = el("div", `verdict ${right ? "right" : "wrong"}`);
  head.append(
    el("h2", "", right ? "That’s right." : "Not quite right."),
    el("p", "", right ? (sure ? "You were sure about your answer, and it’s correct. You can play the real run above to see each step." : "Your guess is correct. You can play the real run above to see why it works this way.") : `You picked ${KEYS[choice]}. A wrong prediction is a normal part of learning this. You can step through yours above, and it will show you where Postgres does something else.`),
  );
  answer.prepend(head);
  $(`[data-option="${choice}"]`, answer).classList.add("yours");
  drawNext(right);
  $("[data-act=again]", answer).onclick = () => {
    store.set(PUZZLE.id, null);
    location.reload();
  };
  answer.hidden = false;
  show(right ? "real" : String(choice), now);
  if (now) stage.focus({ preventScroll: true });
}

$("form", question).addEventListener("submit", (e) => {
  e.preventDefault();
  const form = e.target as HTMLFormElement;
  const choice = new FormData(form).get("answer");
  if (choice == null) {
    $(".need").textContent = "Please choose one of the answers first. A guess is fine.";
    return $<HTMLInputElement>("input", form).focus();
  }
  picked = { choice: Number(choice), sure: ((e as SubmitEvent).submitter as HTMLButtonElement | null)?.value === "sure" };
  tally(picked.choice === PUZZLE.right ? "solved" : "missed");
  store.set(PUZZLE.id, picked);
  history.add(record(index, history.get(), { id: PUZZLE.id, right: picked.choice === PUZZLE.right, sure: picked.sure, t: Date.now() }));
  reveal(true);
});
question.addEventListener("change", () => ($(".need").textContent = ""));

// ---- controls ----

function next(byKey: boolean) {
  if (view.at < view.frames.length - 1) go(view.at + 1);
  else if (view.key === "scene") ask();
  else if (view.key !== "real") show("real", false);
  else if (!byKey) $<HTMLAnchorElement>(".next .primary", answer).click();
}
step.onclick = () => next(false);
back.onclick = () => go(view.at - 1);
play.onclick = toggle;
reset.onclick = () => go(0);
speed.onchange = () => {
  if (!timer) return;
  pause();
  toggle();
};

document.addEventListener("keydown", (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
  const t = e.target as HTMLElement;
  const letter = KEYS.indexOf(e.key.toUpperCase());
  if (letter >= 0 && !question.hidden && question.contains(t)) {
    const input = $$<HTMLInputElement>("input", question)[letter];
    input.checked = true;
    input.focus();
    input.dispatchEvent(new Event("change", { bubbles: true }));
    return;
  }
  if (t.closest("input, select, textarea, pre")) return;
  if (e.key === "ArrowRight") {
    // a held key stops at the end instead of running on into the next view
    if (!e.repeat || view.at < view.frames.length - 1) next(true);
  } else if (e.key === "ArrowLeft") go(view.at - 1);
  else if (e.key === " " && !play.hidden && !t.closest("button, a, summary")) toggle();
  else return;
  e.preventDefault();
});

new ResizeObserver(() => drawReticle(view.frames[view.at])).observe(table);
document.fonts?.ready.then(() => drawReticle(view.frames[view.at]));

// ---- the question marks ----

/** opens one explanation and closes the others. Hover and focus are in the CSS; this is for taps */
function explain(open: Element | null) {
  $$(".help").forEach((b) => b.setAttribute("aria-expanded", String(b === open)));
}
document.addEventListener("click", (e) => {
  const b = (e.target as HTMLElement).closest(".help");
  if (b || !(e.target as HTMLElement).closest(".tip")) explain(b?.getAttribute("aria-expanded") === "true" ? null : b);
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  explain(null);
  (document.activeElement as HTMLElement | null)?.closest<HTMLElement>(".help")?.blur();
});

// ---- start ----

picked = store.get(PUZZLE.id, PUZZLE.replays.length);
if (picked) reveal(false);
else open(view);
