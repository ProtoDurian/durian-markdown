// "focus a, b" (SPEC.md 6.16): the whole picture stays, the named things are drawn as usual and the rest is quiet until the next `focus`. Worked out
// from the state alone, so every layout has it, nothing moves, and a thing whose state does not change is drawn the same in every frame between two
// steps. Quiet is pale, never unreadable: boxes, lines and marks go to QUIET, words only as far as small ones keep 7 to 1 and
// heavier ones 4.5 to 1, in light and dark, on a quiet box and on a box that stays strong round them (test/engine/render/focus.test.tsx measures it).
import type { Compiled, Id, Prim } from "../types";
import type { Strength } from "./aim";

/** lines and boxes; a title or a tag in ink */
export const QUIET = 0.45, QUIET_INK = 0.67;
/** small words, and all in a colour: [on a quiet box, on a strong one] */
export const QUIET_SMALL = [0.73, 0.92] as const, QUIET_MUTED = [0.94, 1] as const, QUIET_ROLE = [0.98, 1] as const;
const HEAVY = new Set(["title", "lane", "chip", "big", "small-b"]);
const MARK = /(^|\s)(eng-line-lit|eng-line-tag|eng-tag-word|eng-lit-words)(\s|$)/;

/** `words`: a line's own words, which stay readable where the line is only pale */
export type Focus = Pick<Strength, "of" | "rel"> & { words: (id: Id) => number };
/** how strongly a step's focus draws each piece; null: everything is in focus */
export function focusOf(c: Compiled, k: number): Focus | null {
  const s0 = c.states[k], s = s0?.scene && s0.inner?.[s0.scene] ? s0.inner[s0.scene] : s0; if (!s?.focusOn?.length) return null;
  const m = (s0.scene && c.model.scenes[s0.scene]) || c.model, own = (id: Id): Id => (m.things[id] ? id : id.split(".")[0]), up = (id: Id): Id | null => s.things[id]?.in ?? m.things[id]?.parent ?? null;
  const named = new Set(s.focusOn.map(own)), strong = new Set(named), chain = (id: Id): Id[] => { const out: Id[] = []; for (let p = up(id), i = 0; p && i < 32; p = up(p), i++) out.push(p); return out; };
  for (const id of m.order) { const sits = s.things[id]?.at; if (chain(id).some((p) => named.has(p)) || (sits && named.has(own(sits)))) strong.add(id); } // what a named thing holds, and a token on it
  const inside = new Set(strong); // an arrow counts by the things in focus, not by a box round them
  for (const id of named) for (const p of chain(id)) strong.add(p); // what holds it
  const top = (id: Id): Id => { const c = [id]; for (let p = m.things[id]?.parent, i = 0; p && i < 8; p = m.things[p]?.parent, i++) c.push(p); return c.at(-1)!; };
  const clear = (id: Id) => { const q = m.relations[id]; return !!q && inside.has(own(q.from)) && inside.has(own(q.to)); };
  const wires = new Set(Object.keys(m.relations).filter(clear).map((id) => `${top(m.relations[id].from)}>${top(m.relations[id].to)}`));
  const on = (id?: Id): 0 | 1 => (id && chain(own(id)).some((q) => strong.has(q)) ? 1 : 0); // it stands in a box that stays strong
  const pale = (p: Prim, id?: Id): number => (p.k === "text" ? (p.ink === "ink" ? (HEAVY.has(p.font) ? QUIET_INK : QUIET_SMALL[on(id)]) : (p.ink === "muted" ? QUIET_MUTED : QUIET_ROLE)[on(id)]) : p.k === "chip" ? QUIET_ROLE[on(id)] : QUIET);
  const rel = (id: Id) => (clear(id) ? 1 : QUIET);
  const of = (p: Prim): number => {
    const key = p.key.replace(/~(out|was)$/, ""); if (MARK.test(p.cls ?? "")) return 1; // a line lit in this step is what the step says
    if (key.startsWith("rel:")) return rel(key.slice(4));
    if ("wire" in p && p.wire) return wires.has(p.wire) ? 1 : pale(p);
    const id = "id" in p && p.id ? p.id : /^t:([^:]+)/.exec(key)?.[1]; if (!id) return 1; // a heading, a frame, a key
    if (m.relations[id]) return clear(id) ? 1 : pale(p);
    return !m.things[own(id)] || strong.has(own(id)) ? 1 : pale(p, id);
  };
  return { of, rel, words: (id) => (clear(id) ? 1 : QUIET_MUTED[0]) };
}
/** the writer's camera and the focus together: the paler of the two */
export function paler(aim: Strength | null, focus: Focus | null): Strength | null {
  if (!focus) return aim;
  return { of: (p) => Math.min(aim?.of(p) ?? 1, focus.of(p)), rel: (id) => Math.min(aim?.rel(id) ?? 1, focus.rel(id)), name: (p) => aim?.name(p) ?? null };
}
