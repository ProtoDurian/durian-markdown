// "words: stay" (SPEC.md 6.16): what each arrow says at a step, one rule for every layout. An arrow says the last words it was written with; they go
// when the arrow goes: with `clear`, when it is hidden, or when one of its things is. An arrow that comes back without words has none.
import type { Id, Model, StepState } from "../types";

export type Held = Map<Id, string>;

/** at every step (0 is the setup), in the order the step's lines are written */
export function heldWords(model: Model, states: readonly StepState[]): Held[] {
  let now: Held = new Map(Object.values(model.relations).flatMap((rel) => (rel.setup && rel.label ? [[rel.id, rel.label] as const] : [])));
  return states.map((s, k) => {
    now = new Map(now);
    for (const f of k ? (model.steps[k - 1]?.facts ?? []) : []) {
      if (f.k === "clear") { for (const id of [...now.keys()]) if (!model.relations[id]?.setup) now.delete(id); }
      else if (f.k === "hide") { for (const id of [...now.keys()]) { const rel = model.relations[id]; if (f.ids.includes(id) || (rel && (f.ids.includes(rel.from) || f.ids.includes(rel.to)))) now.delete(id); } }
      else if (f.k === "rel" && f.words && f.style !== "lost") now.set(f.rel, f.words);
    }
    for (const id of [...now.keys()]) if (!s.relations[id]?.visible) now.delete(id);
    return now;
  });
}
