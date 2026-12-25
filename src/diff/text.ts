// The plain rendered text of a block (package 0.12.0, the diff): word marks are offsets into it. The engine measures and
// marks with these functions and the view walks a block in the same order, so a mark lands on the same words in React
// and in static HTML (model.ts, "Marks"). Pure.
import type { MdBlock, MdInline } from "../markdown";
import type { Mark } from "./model";

/** what a chip (image, key, mouse, a reference) counts as: one character */
export const CHIP = "￼";

export function textOfInlines(c: MdInline[]): string {
  let s = "";
  for (const x of c) {
    switch (x.t) {
      case "text": case "code": s += x.v; break;
      case "strong": case "em": case "del": case "link": case "coderef": s += textOfInlines(x.c); break;
      case "br": s += "\n"; break;
      default: s += CHIP; break;   // img, kbd, mouse, ref, reference
    }
  }
  return s;
}
export function textOfItem(it: { c: MdBlock[] }): string { return it.c.map(textOfBlock).join("\n"); }
export function textOfBlock(b: MdBlock): string {
  switch (b.t) {
    case "p": case "text": case "h": return textOfInlines(b.c);
    case "quote": case "callout": return b.c.map(textOfBlock).join("\n");
    case "list": return b.items.map(textOfItem).join("\n");
    case "code": case "raw": return b.text;
    case "table": return [b.head, ...b.rows].map((r) => r.map(textOfInlines).join("\t")).join("\n");
    case "hr": return "";
  }
}

/** Cut one text run that starts at offset `at` of its block's text into pieces, each marked or not (marks sorted, not
 *  overlapping, as the engine makes them). Empty pieces are left out; an empty run gives []. */
export function markSegments(run: string, at: number, marks: readonly Mark[]): { text: string; marked: boolean }[] {
  const out: { text: string; marked: boolean }[] = [];
  const end = at + run.length;
  let pos = at;
  for (const [a, b] of marks) {
    if (b <= pos) continue;
    if (a >= end) break;
    const s = Math.max(a, pos), e = Math.min(b, end);
    if (s > pos) out.push({ text: run.slice(pos - at, s - at), marked: false });
    if (e > s) out.push({ text: run.slice(s - at, e - at), marked: true });
    pos = e;
  }
  if (pos < end) out.push({ text: run.slice(pos - at), marked: false });
  return out;
}
