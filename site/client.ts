import type { Frame, LogRow } from "./puzzle";

type Puzzle = { id: string; version: string; scene: Frame[]; real: Frame[]; replays: (Frame[] | null)[]; right: number; answer: string };
declare const __PUZZLE__: Puzzle; // the build replaces this with the data, once
const PUZZLE: Puzzle = __PUZZLE__;

const STEP_MS = 3000;
const KEYS = ["A", "B", "C", "D"];
const STORE = `pgpuzzles:${PUZZLE.id}`;
const $ = <T extends HTMLElement = HTMLElement>(s: string, from: ParentNode = document) => from.querySelector<T>(s)!;
const $$ = <T extends HTMLElement = HTMLElement>(s: string, from: ParentNode = document) => [...from.querySelectorAll<T>(s)];
const el = (tag: string, cls = "", text = "") => Object.assign(document.createElement(tag), { className: cls, textContent: text });

const stage = $("#stage");
const question = $("#question");
const answer = $("#answer");
const cells = $(".cells");
const reticle = $(".reticle");
const step = $<HTMLButtonElement>("[data-act=step]");
const back = $<HTMLButtonElement>("[data-act=back]");
const play = $<HTMLButtonElement>("[data-act=play]");
const reset = $<HTMLButtonElement>("[data-act=reset]");
const speed = $<HTMLSelectElement>(".speed select");

type View = { key: string; frames: Frame[]; seen: number; at: number; start: number };
let picked: { choice: number; sure: boolean } | null = null;
let view: View = { key: "scene", frames: PUZZLE.scene, seen: 0, at: 0, start: 0 };
let timer = 0;

// ---- drawing ----

function drawLog(f: Frame, asking: boolean) {
  const rows = f.log;
  const list = $(".rows");
  const woken = rows.some((r) => r.kind === "woke" || r.kind === "claim" || (r.kind === "commits" && f.look));
  const items = rows.map((r, i) => {
    const li = el("li", `row ${r.session.toLowerCase()} ${r.kind}`);
    const waitAt = rows.findIndex((x) => x.kind === "waits");
    const t2Last = rows.findIndex((x) => x.kind === "woke" || x.kind === "claim");
    const commitAt = rows.findIndex((x) => x.kind === "commits");
    const lane = (n: 1 | 2) => {
      const rail = el("span", `rail r${n}`);
      const [from, to] = n === 1 ? [0, commitAt] : [waitAt, t2Last];
      const on = from >= 0 && i >= from && (to < 0 || i <= to);
      if (on) rail.classList.add("on");
      if (i === from) rail.classList.add("first");
      if (to >= 0 && i === to) rail.classList.add("last");
      if (n === 2 && on && i >= waitAt) rail.classList.add("dashed");
      if ((n === 1) === (r.session === "T1")) rail.append(el("i", "node"));
      return rail;
    };
    const body = el("span", "body");
    body.append(el("span", "sr", `${r.session}: `));
    if (r.sql) body.append(el("code", "sql", r.sql));
    if (r.result) {
      const waited = r.kind === "waits" && woken;
      body.append(el("span", "res", waited ? r.result.replace("waits", "waited") : r.result));
    }
    li.append(lane(1), lane(2), body);
    return li;
  });
  if (asking) {
    const li = el("li", "row t2 ask");
    const r1 = el("span", "rail r1 on dashed");
    const r2 = el("span", "rail r2 on dashed");
    r2.append(el("i", "node"));
    const body = el("span", "body");
    body.append(el("span", "res", "Your call"));
    li.append(r1, r2, body);
    items.push(li);
  }
  const had = list.children.length;
  list.replaceChildren(...items);
  items.slice(had).forEach((li) => li.classList.add("new"));
}

function drawCells(f: Frame) {
  for (const [name, pair] of Object.entries(f.versions))
    for (const which of ["old", "new"] as const) {
      const c = $(`[data-cell="${name}-${which}"]`);
      const v = pair[which];
      const target = f.look?.row === name && f.look.version === which;
      c.className = `cell ${v ? v.state : "empty"}`;
      c.classList.toggle("looked", target);
      c.classList.toggle("locked", f.wait === name && which === "old");
      c.classList.toggle("has-gold", !!v?.gold);
      c.classList.toggle("broken", !!f.broken?.includes(name) && (which === "new" || !pair.new));
      $(".state", c).textContent = v ? { committed: "committed", uncommitted: "not committed", replaced: "replaced" }[v.state] : "";
      $(".num", c).textContent = v?.value ?? "";
      $(".xmin", c).textContent = v ? String(v.xmin) : "";
      $(".xmax", c).textContent = v ? (v.xmax ? String(v.xmax) : "none") : "";
    }
  drawReticle(f);
  const body = $(".now tbody");
  body.replaceChildren(
    ...f.committed.map((r) => {
      const tr = el("tr");
      tr.append(el("td", "", r.name), el("td", "", r.balance), el("td", r.gold ? "yes" : "", r.gold ? "gold" : "no gold"));
      return tr;
    }),
  );
}

function drawReticle(f: Frame) {
  const target = f.look ? `${f.look.row}-${f.look.version}` : f.wait ? `${f.wait}-old` : "";
  reticle.classList.toggle("on", !!target);
  reticle.classList.toggle("pass", !!f.look?.pass);
  reticle.classList.toggle("fail", !!f.look && !f.look.pass);
  if (!target) return;
  const c = $(`[data-cell="${target}"]`);
  reticle.style.width = `${c.offsetWidth}px`;
  reticle.style.height = `${c.offsetHeight}px`;
  reticle.style.transform = `translate(${c.offsetLeft}px, ${c.offsetTop}px)`;
  $(".test").textContent = f.look ? `${f.look.test} ${f.look.pass ? "true" : "false"}` : "waiting";
}

function draw() {
  const f = view.frames[view.at];
  const last = view.at === view.frames.length - 1;
  const inScene = view.key === "scene";
  const guess = view.key !== "scene" && view.key !== "real";
  stage.classList.toggle("is-guess", guess);
  stage.classList.toggle("is-real", view.key === "real");
  drawLog(f, inScene && last && !picked);
  drawCells(f);
  $(".say .text").textContent = f.text;
  const rule = $(".say .rule");
  rule.hidden = !f.rule;
  rule.replaceChildren(...(f.rule ? [el("b", "", "It breaks here. "), document.createTextNode(f.rule)] : []));
  $(".source").textContent = guess ? "This didn’t happen. It plays out an idea so you can see where it fails." : `Real run, recorded on Postgres ${PUZZLE.version}`;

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
  // at the end of the scene the main button leads to the question, and at the end of a prediction to the real run
  $(".step-label", step).textContent = last && guess ? "See the real run" : last && inScene ? "Answer" : "Step";
  step.setAttribute("aria-disabled", String(last && view.key === "real"));
  reset.setAttribute("aria-disabled", String(view.at === 0));
  play.setAttribute("aria-disabled", String(last && !timer));
  play.textContent = timer ? "Pause" : "Play";
  if (inScene && last) question.hidden = false;
}

// ---- moving through the steps ----

function pause() {
  clearInterval(timer);
  timer = 0;
}
function go(i: number, byHand = true) {
  if (i < 0 || i >= view.frames.length) return;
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
function show(key: string, scroll = true) {
  pause();
  const extra = key === "real" ? PUZZLE.real : PUZZLE.replays[Number(key)]!;
  // Replays share the scene's steps. They open at the moment the scene stopped.
  const start = PUZZLE.scene.length;
  view = { key, frames: [...PUZZLE.scene, ...extra], seen: start, at: start, start };
  $(".dots").replaceChildren();
  $$("[data-view]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === key)));
  draw();
  if (scroll) stage.scrollIntoView({ block: "start", behavior: calm() ? "auto" : "smooth" });
}
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---- the question ----

function ask() {
  question.focus({ preventScroll: true });
  question.scrollIntoView({ block: "center", behavior: calm() ? "auto" : "smooth" });
}

function reveal(now: boolean) {
  const { choice, sure } = picked!;
  const right = choice === PUZZLE.right;
  question.hidden = true;
  const views = $(".views");
  const order = right ? ["real", ...others(choice)] : [String(choice), "real", ...others(choice)];
  views.replaceChildren(
    ...order.map((k) => {
      const b = el("button", k === "real" ? "real" : "guess", k === "real" ? "What Postgres did" : k === String(choice) ? "Your prediction" : `Idea ${KEYS[Number(k)]}`) as HTMLButtonElement;
      b.type = "button";
      b.dataset.view = k;
      b.onclick = () => show(k, false);
      return b;
    }),
  );
  views.hidden = false;
  answer.innerHTML = PUZZLE.answer;
  const head = el("div", `verdict ${right ? "right" : "wrong"}`);
  head.append(
    el("h2", "", right ? "Right." : "Not this time."),
    el("p", "", right ? (sure ? "You were sure, and you were right. The real run is ready to play above." : "You guessed right. Play the real run above to see why.") : `You picked ${KEYS[choice]}. Your prediction is ready to play above. Step through it to see where it breaks.`),
  );
  answer.prepend(head);
  $(`[data-option="${choice}"]`, answer).classList.add("yours");
  $$<HTMLButtonElement>("[data-view]", answer).forEach((b) => (b.onclick = () => (show(b.dataset.view!), stage.focus({ preventScroll: true }))));
  $("[data-act=again]", answer).onclick = () => {
    save(null);
    location.reload();
  };
  answer.hidden = false;
  show(right ? "real" : String(choice), now);
  if (now) stage.focus({ preventScroll: true });
}
const others = (choice: number) => PUZZLE.replays.flatMap((r, i) => (r && i !== choice ? [String(i)] : []));

function save(v: typeof picked) {
  try {
    if (v) localStorage.setItem(STORE, JSON.stringify(v));
    else localStorage.removeItem(STORE);
  } catch {} // private windows can refuse storage: the puzzle still works, it just isn't remembered
}
function saved(): typeof picked {
  try {
    const v = JSON.parse(localStorage.getItem(STORE) ?? "null");
    return v && Number.isInteger(v.choice) && v.choice >= 0 && v.choice < PUZZLE.replays.length ? { choice: v.choice, sure: !!v.sure } : null;
  } catch {
    return null;
  }
}

$("form", question).addEventListener("submit", (e) => {
  e.preventDefault();
  const form = e.target as HTMLFormElement;
  const choice = new FormData(form).get("answer");
  if (choice == null) {
    $(".need").textContent = "Pick an answer first.";
    return $<HTMLInputElement>("input", form).focus();
  }
  picked = { choice: Number(choice), sure: ((e as SubmitEvent).submitter as HTMLButtonElement | null)?.value === "sure" };
  save(picked);
  reveal(true);
});
question.addEventListener("change", () => ($(".need").textContent = ""));

// ---- controls ----

function next() {
  if (view.at < view.frames.length - 1) go(view.at + 1);
  else if (view.key === "scene") ask();
  else if (view.key !== "real") show("real", false);
}
step.onclick = next;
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
    if (!e.repeat || view.at < view.frames.length - 1) next();
  }
  else if (e.key === "ArrowLeft") go(view.at - 1);
  else if (e.key === " " && !t.closest("button, a, summary")) toggle();
  else return;
  e.preventDefault();
});

new ResizeObserver(() => drawReticle(view.frames[view.at])).observe(cells);
document.fonts?.ready.then(() => drawReticle(view.frames[view.at]));

picked = saved();
if (picked) reveal(false);
else draw();
