// "words: stay" (SPEC.md 6.16): what each arrow says at a step, one rule for every layout, read from the step's lines in the order they are written.
// An arrow says the last words it was written with; they go when the arrow goes: with `clear`, when it is hidden, or when one of its things is, also
// where a later line of the same step brings it back. An arrow that comes back without words has none, not even the words of the setup.
import type { Id, Model, StepState } from "../types";

/** `rest`: what each arrow says when the step has come to rest; `said`: the arrows whose words are this step's own (a lost message's words are
 *  the step's alone: the next step does not keep them) */
export type Held = { rest: ReadonlyMap<Id, string>; said: ReadonlySet<Id> };

/** at every step (0 is the setup) */
export function heldWords(model: Model, states: readonly StepState[]): Held[] {
  const kept = new Map(Object.values(model.relations).flatMap((rel) => (rel.setup && rel.label ? [[rel.id, rel.label] as const] : [])));
  return states.map((s, k) => {
    const said = new Map<Id, { words: string; lost: boolean }>(), drop = (id: Id) => { kept.delete(id); said.delete(id); };
    for (const f of k ? (model.steps[k - 1]?.facts ?? []) : []) {
      if (f.k === "clear") { for (const id of [...kept.keys(), ...said.keys()]) if (!model.relations[id]?.setup) drop(id); }
      else if (f.k === "hide") { for (const id of [...kept.keys(), ...said.keys()]) { const rel = model.relations[id]; if (f.ids.includes(id) || (rel && (f.ids.includes(rel.from) || f.ids.includes(rel.to)))) drop(id); } }
      else if (f.k === "rel" && f.words) { const lost = f.style === "lost"; said.set(f.rel, { words: f.words, lost }); if (!lost) kept.set(f.rel, f.words); }
    }
    for (const id of [...kept.keys(), ...said.keys()]) if (!s.relations[id]?.visible) drop(id);
    return { rest: new Map([...kept, ...[...said].map(([id, v]) => [id, v.words] as const)]), said: new Set(said.keys()) };
  });
}
