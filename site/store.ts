// What the browser remembers. Private windows can refuse storage: the site still works, it just forgets.
import type { Answer, Guide } from "./path";

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}
function write(key: string, value: unknown) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

const HISTORY = "pgpuzzles:history";
const GUIDE = "pgpuzzles:guide";
const DETOUR = "pgpuzzles:detour";
export type Pick = { choice: number; sure: boolean };

export const history = {
  get: (): Answer[] => (read<Answer[]>(HISTORY) ?? []).filter((a) => a && typeof a.id === "string"),
  add: (a: Answer) => write(HISTORY, [...history.get(), a].slice(-1000)),
};
export const guide = { get: () => read<Guide>(GUIDE), set: (g: Guide | null) => write(GUIDE, g) };
/** the story puzzle that a narrower one was opened from */
export const detour = {
  from: (id: string) => {
    const d = read<{ from: string; to: string }>(DETOUR);
    return d?.to === id ? d.from : undefined;
  },
  set: (d: { from: string; to: string } | null) => write(DETOUR, d),
};
export const picked = {
  get: (id: string, options: number): Pick | null => {
    const v = read<Pick>(`pgpuzzles:${id}`);
    return v && Number.isInteger(v.choice) && v.choice >= 0 && v.choice < options ? { choice: v.choice, sure: !!v.sure } : null;
  },
  set: (id: string, v: Pick | null) => write(`pgpuzzles:${id}`, v),
};
export function forgetAll() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith("pgpuzzles:")) localStorage.removeItem(k);
  } catch {}
}
