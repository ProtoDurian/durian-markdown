// A line of a box, named with a dot: `light list.1` is the first line after the name (`| 40 books | name Ana` gives list.1 and list.2),
// `list.0` the name itself, and a line written `port: 80` also answers to its word, `list.port`.
import type { Id, Model, ThingState } from "../types";

export interface LinePart { id: Id; /** 0 = the name, 1.. = the lines */ line: number }

/** a box whose lines can be named: words after its name or nothing but a name; never a chart, a data structure or what holds values */
const speaks = (model: Model, id: Id): boolean => { const t = model.things[id]; return !!t && !t.chart && !t.values && !t.layout && t.shape !== "token" && t.shape !== "ref"; };

/** the box a line id belongs to (`list.1`: list), whether or not the box has that line; null when it names no box's line */
export function lineOwner(model: Model, id: Id): Id | null {
  if (model.things[id] || model.relations[id]) return null;
  const dot = id.lastIndexOf("."), base = dot > 0 ? id.slice(0, dot) : "";
  return base && speaks(model, base) ? base : null;
}
/** a line id read against the box's words at one step; null when the box has no such line then */
export function lineOf(model: Model, st: Pick<ThingState, "text"> | undefined, id: Id): LinePart | null {
  const base = lineOwner(model, id); if (!base) return null;
  const name = id.slice(base.length + 1), lines = st?.text ?? model.things[base].lines;
  if (/^\d+$/.test(name)) return Number(name) <= lines.length ? { id: base, line: Number(name) } : null;
  const at = lines.findIndex((l) => { const k = /^\s*([^:]+?)\s*:/.exec(l); return !!k && k[1].toLowerCase() === name.toLowerCase(); });
  return at < 0 ? null : { id: base, line: at + 1 };
}
