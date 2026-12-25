// Anchors (package 0.12.0, the diff): source line <-> block, both sides, so a host (Ferretry) can attach a line comment
// to a rendered block and the reverse. Pure; reads only the model.
import type { DiffModel, DiffBlock, LineRange, Side, SourceLines } from "./model";

const sideOf = (id: string): Side | null => (id[0] === "o" ? "old" : id[0] === "n" ? "new" : null);
function blockById(model: DiffModel, id: string): DiffBlock | null {
  const side = sideOf(id);
  if (!side || !/^\d+$/.test(id.slice(1))) return null;
  return model.blocks[side][Number(id.slice(1))] ?? null;
}

/** The block of `side` whose source lines hold `line` (1-based), or null (a blank line between blocks, or past the end). */
export function blockForLine(model: DiffModel, side: Side, line: number): string | null {
  const bs = model.blocks[side];
  let lo = 0, hi = bs.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1, [a, b] = bs[mid].lines;
    if (line < a) hi = mid - 1;
    else if (line > b) lo = mid + 1;
    else return bs[mid].id;
  }
  return null;
}

/** The row that draws a block (a moved block: the row at its own side), or null. */
export function rowForBlock(model: DiffModel, id: string): string | null {
  const side = sideOf(id);
  if (!side) return null;
  for (const r of model.rows) {
    if (r.op === "moved") { if (r.at === side && r[side] === id) return r.id; continue; }
    if ((side === "old" && "old" in r && r.old === id) || (side === "new" && "new" in r && r.new === id)) return r.id;
  }
  return null;
}

/** The source lines of a block and of the block it is paired with (same, changed, moved, stacked); for a row id, the
 *  row's own sourceLines. A side with no block is null; an unknown id gives both null. */
export function linesForBlock(model: DiffModel, id: string): SourceLines {
  const out: SourceLines = { old: null, new: null };
  if (id[0] === "r") {
    const r = model.rows[Number(id.slice(1))];
    return r && r.id === id ? { old: r.sourceLines.old && [...r.sourceLines.old] as LineRange, new: r.sourceLines.new && [...r.sourceLines.new] as LineRange } : out;
  }
  const b = blockById(model, id);
  if (!b) return out;
  const put = (x: DiffBlock | null) => { if (x) out[x.side] = [...x.lines] as LineRange; };
  put(b);
  for (const r of model.rows) {
    if (r.op === "added" || r.op === "removed") continue;
    if (r[b.side] === id) { put(blockById(model, b.side === "old" ? r.new : r.old)); break; }
  }
  return out;
}
