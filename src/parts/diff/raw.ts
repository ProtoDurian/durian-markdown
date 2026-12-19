// A DiffData made from two texts, not from a diff fence (pass 22): the diff feature's raw view diffs the source of two
// documents with lineHunks and draws it with the diff part's own view. Pure, JSON-safe, no DOM.
import type { Budget } from "../../core/budget";
import { lineHunks, type Lim } from "../../core/textdiff";
import { LIMITS } from "./limits";
import type { DFile, DiffData } from "./part";

export interface RawDiffOpts {
  /** the name drawn on the file header (both sides; use oldName and newName for a rename) */
  name?: string;
  oldName?: string;
  newName?: string;
  /** the bar's title, and the layout and wrap the author fixes (the diff fence's own title=, view=, wrap=) */
  title?: string;
  view?: "" | "split" | "unified";
  wrap?: "" | "on" | "off";
  /** unchanged lines each side of a change (3) */
  context?: number;
  ignoreWhitespace?: boolean;
  /** the diff part's caps (LIMITS) */
  lim?: Lim;
  budget?: Budget;
}

/** The two texts as the DiffData of one file. Over a cap (see lineHunks) the data is plain with the reason in errors[0], which the view draws as the diff part draws a refused diff. */
export function rawDiffData(oldText: string, newText: string, opts: RawDiffOpts = {}): DiffData {
  const r = lineHunks(oldText, newText, { lim: opts.lim ?? LIMITS, context: opts.context, ignoreWhitespace: opts.ignoreWhitespace, budget: opts.budget });
  const out: DiffData = { title: opts.title ?? "", view: opts.view ?? "", wrap: opts.wrap ?? "", files: [], adds: r.adds, dels: r.dels, plain: false, src: "", errors: [], warnings: [] };
  if (r.capped) { out.plain = true; out.errors.push({ line: 0, msg: r.capped }); return out; }
  const name = opts.name ?? "";
  const file: DFile = { oldName: opts.oldName ?? name, newName: opts.newName ?? name, note: "", hunks: r.hunks };
  out.files = [file];
  return out;
}
