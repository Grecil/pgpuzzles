// The home page and the topic pages: shows where the reader stands, and starts the guided path.
import { guided, passed, resume, shareLine, startGuide, status, type Index, type Status } from "./path";
import { forgetAll, guide, history, picked } from "./store";

declare const __INDEX__: Index;
const index: Index = __INDEX__;
const $ = <T extends HTMLElement = HTMLElement>(s: string, from: ParentNode = document) => from.querySelector<T>(s);
const $$ = <T extends HTMLElement = HTMLElement>(s: string, from: ParentNode = document) => [...from.querySelectorAll<T>(s)];
const root = document.body.dataset.root!;
const url = (id: string) => `${root}${index.puzzles[id].slug}/`;
const WORDS: Record<Status, string> = { new: "", missed: "worth another try", guessed: "guessed right", solved: "solved" };

function draw() {
  const h = history.get();
  for (const a of $$("[data-puzzle]")) {
    const s = status(h, a.dataset.puzzle!);
    a.dataset.status = s;
    $(".status", a)!.textContent = WORDS[s];
  }
  for (const box of $$("[data-count]")) {
    const ids = index.topics.find((t) => t.id === box.dataset.count)!.puzzles;
    const n = (s: Status) => ids.filter((id) => status(h, id) === s).length;
    const parts = [`${n("solved")} of ${ids.length} solved`];
    if (n("guessed")) parts.push(`${n("guessed")} guessed right`);
    box.textContent = parts.join(", ");
  }

  const start = $<HTMLAnchorElement>("[data-act=start]");
  if (start && h.length) {
    const id = resume(index, h);
    start.textContent = id ? "Continue" : "Start again from the first puzzle";
    start.href = url(id ?? index.topics[0].puzzles[0]);
    $(".up-next")!.textContent = id ? `Next up: ${index.puzzles[id].title}` : "You’ve answered every puzzle. Well done.";
  }
  const forget = $("[data-act=forget]");
  if (forget) forget.hidden = !h.length;

  const topic = index.topics.find((t) => t.id === document.body.dataset.topic);
  if (!topic) return;
  for (const li of $$("[data-skill]")) {
    const ids = topic.puzzles.filter((id) => index.puzzles[id].skill === li.dataset.skill);
    const good = ids.filter((id) => status(h, id) === "solved").length;
    const done = passed(index, h, topic.id, li.dataset.skill!) || good === ids.length;
    const weak = ids.some((id) => status(h, id) === "missed");
    li.dataset.state = done ? "done" : weak ? "weak" : "open";
    $(".state", li)!.textContent = done ? "you know this" : weak ? "worth more practice" : good ? "making progress" : "not tried yet";
  }
  const g = guide.get();
  const mine = g?.topic === topic.id ? g : null;
  const next = mine ? guided(index, h, mine) : undefined;
  const lead = $<HTMLButtonElement>("[data-act=guide]")!;
  const checked = mine?.asked.length && !mine.check.length;
  lead.textContent = !mine ? "Guide me through this topic" : next ? (mine.check.length ? "Continue the first questions" : "Continue") : "Start the path again";
  lead.onclick = () => {
    const fresh = !mine || !next ? startGuide(index, history.get(), topic, Date.now()) : mine;
    const id = guided(index, history.get(), fresh) ?? topic.puzzles[0];
    guide.set(fresh);
    picked.set(id, null);
    location.href = url(id);
  };
  $(".guide-note")!.textContent = !mine
    ? "It starts with a few questions to see what you already know. Then it chooses puzzles for the skills that still need practice."
    : !next
      ? "You’ve reached the end of your path."
      : checked && h.length && mine.asked.includes(h.at(-1)!.id)
        ? "Those were the first questions, and here are your results. You can now open each puzzle to read its explanation."
        : `Next on your path: ${index.puzzles[next].title}`;
  const check = $(".check-list")!;
  check.hidden = !checked || !next;
  check.replaceChildren(
    ...(checked ? mine.asked : []).map((id) => {
      const li = document.createElement("li");
      const a = Object.assign(document.createElement("a"), { href: url(id), textContent: index.puzzles[id].title });
      li.append(a, Object.assign(document.createElement("span"), { textContent: { new: "", missed: "worth another try", guessed: "guessed right", solved: "right and sure" }[status(h, id)] }));
      return li;
    }),
  );
  $(".share-line")!.textContent = shareLine(index, h, topic);
  $(".share")!.hidden = !topic.puzzles.some((id) => status(h, id) === "solved");
}

// ---- controls ----

for (const input of $$<HTMLInputElement>("input[name=level]"))
  input.onchange = () => {
    for (const a of $$("[data-puzzle]")) a.hidden = input.value !== "all" && a.dataset.level !== input.value;
    for (const t of $$(".topic")) $(".none", t)!.hidden = $$("[data-puzzle]", t).some((a) => !a.hidden);
  };
const surprise = $("[data-act=surprise]");
if (surprise)
  surprise.onclick = () => {
    const h = history.get();
    const level = $<HTMLInputElement>("input[name=level]:checked")?.value ?? "all";
    const fits = Object.values(index.puzzles).filter((p) => level === "all" || p.level === level);
    const open = fits.filter((p) => status(h, p.id) === "new");
    const from = open.length ? open : fits;
    location.href = url(from[Math.floor(Math.random() * from.length)].id);
  };
const copy = $("[data-act=copy]");
if (copy)
  copy.onclick = async () => {
    const text = `${$(".share-line")!.textContent}\n${location.href.split(/[?#]/)[0]}`;
    const done = $(".copied")!;
    try {
      await navigator.clipboard.writeText(text);
      done.textContent = "Copied.";
    } catch {
      getSelection()?.selectAllChildren($(".share-line")!);
      done.textContent = "Your browser didn’t allow the copy. The line is selected, so you can copy it yourself.";
    }
  };
const forget = $("[data-act=forget]");
if (forget)
  forget.onclick = () => {
    if (!confirm("This removes all your answers and your progress from this device, and it can’t be undone. Do you want to continue?")) return;
    forgetAll();
    location.reload();
  };

draw();
addEventListener("pageshow", draw); // also after the browser’s back button
