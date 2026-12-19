// A text selection in the rendered diff -> a source line (package 0.12.0), so a host can hang a line comment on it.
// Every cell carries data-block, data-side and data-src-old / data-src-new ("a-b"); a code or raw line row carries the
// line itself ("n"). The selection's block gives the block's range; where the block has source line breaks (a paragraph
// written over several lines) the range is narrowed to the exact line. Browser only (reads the DOM).
import type { Side } from "./model";

export interface SelectionLine { side: Side; line: number; /** the block id ("o3" / "n5") */ block: string | null }

const span = (v: string | null | undefined): [number, number] | null => {
  const m = v?.match(/^(\d+)(?:-(\d+))?$/);
  return m ? [Number(m[1]), Number(m[2] ?? m[1])] : null;
};
const elOf = (n: Node): Element | null => (n.nodeType === 1 ? (n as Element) : n.parentElement);

/** The source line a range starts at: { side, line, block }, or null when it is not inside a diff cell. */
export function lineForSelection(range: Range): SelectionLine | null {
  const start = elOf(range.startContainer);
  const node = start?.closest("[data-src-old],[data-src-new]");
  if (!start || !node) return null;
  const cell = start.closest("[data-block]");
  // the side: the words in a <del> are the old text, in an <ins> the new; else the cell's own side (a raw or code line: the side it has)
  const side: Side = start.closest(".dh-del") ? "old" : start.closest(".dh-ins") ? "new" : ((cell ?? node).getAttribute("data-side") as Side | null) ?? (node.hasAttribute("data-src-new") ? "new" : "old");
  const own = node.getAttribute(`data-src-${side}`);
  const r = span(own) ?? span(node.getAttribute(`data-src-${side === "old" ? "new" : "old"}`));
  if (!r) return null;
  let line = r[0];
  if (r[1] > r[0] && cell && cell.getAttribute("data-kind") !== "code") {
    // lines before the selection inside the cell: <br> and "\n" in the text the reader sees (not the hidden added/removed words)
    const before = document.createRange();
    before.setStart(cell, 0);
    before.setEnd(range.startContainer, range.startOffset);
    const frag = before.cloneContents();
    frag.querySelectorAll(".dh-sr, .h-anchor").forEach((e) => e.remove());
    const breaks = frag.querySelectorAll("br").length + ((frag.textContent ?? "").match(/\n/g)?.length ?? 0);
    line = Math.min(r[1], r[0] + breaks);
  }
  return { side, line, block: cell?.getAttribute("data-block") ?? null };
}
