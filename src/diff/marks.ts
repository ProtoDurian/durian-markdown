// Word marks drawn INSIDE the rendered tree (package 0.12.0, the diff view). The engine gives marks as offsets into a
// block's plain text (text.ts); this walks the parsed tree with one running offset (every run + its length, every
// separator + 1, every chip + 1: the same rules as textOfBlock) and wraps the marked pieces in a "ref" inline named
// dh-diff-ins / dh-diff-del, which the view draws as a real <ins> / <del> through DocumentView's `inlines`. So the
// package's own renderer draws everything else, and React and static HTML get the same markup. Pure.
import type { MdBlock, MdInline } from "../markdown";
import type { Mark } from "./model";
import { markSegments } from "./text";

export type MarkKind = "ins" | "del";
export const MARK_REF = { ins: "dh-diff-ins", del: "dh-diff-del" } as const;
/** the `data` of a mark's ref inline: what it wraps */
export interface MarkData { c: MdInline[]; kind: MarkKind }

const wrap = (kind: MarkKind, node: MdInline, text: string): MdInline => ({ t: "ref", name: MARK_REF[kind], text, data: { c: [node], kind } satisfies MarkData });
const covered = (marks: readonly Mark[], at: number) => marks.some(([a, b]) => a <= at && at < b);

/** the inlines with the marked pieces wrapped; `at.n` is the running offset (starts at the first character of the text) */
export function markInlines(c: MdInline[], at: { n: number }, marks: readonly Mark[], kind: MarkKind): MdInline[] {
  const out: MdInline[] = [];
  for (const x of c) {
    switch (x.t) {
      case "text": case "code": {
        const segs = markSegments(x.v, at.n, marks);
        at.n += x.v.length;
        if (!segs.length) { out.push(x); break; }
        for (const s of segs) { const node: MdInline = { t: x.t, v: s.text }; out.push(s.marked ? wrap(kind, node, s.text) : node); }
        break;
      }
      case "strong": case "em": case "del": out.push({ ...x, c: markInlines(x.c, at, marks, kind) }); break;
      case "link": case "coderef": out.push({ ...x, c: markInlines(x.c, at, marks, kind) } as MdInline); break;
      case "br": at.n += 1; out.push(x); break;
      default: { const hit = covered(marks, at.n); at.n += 1; out.push(hit ? wrap(kind, x, "") : x); }   // a chip: one character
    }
  }
  return out;
}

/** sibling blocks are joined by one "\n" in the text (quote and callout children, list items, an item's blocks) */
export function markBlocks(bs: MdBlock[], at: { n: number }, marks: readonly Mark[], kind: MarkKind): MdBlock[] {
  return bs.map((b, i) => { if (i > 0) at.n += 1; return markBlock(b, at, marks, kind); });
}
export function markBlock(b: MdBlock, at: { n: number }, marks: readonly Mark[], kind: MarkKind): MdBlock {
  switch (b.t) {
    case "p": case "text": case "h": return { ...b, c: markInlines(b.c, at, marks, kind) };
    case "quote": case "callout": return { ...b, c: markBlocks(b.c, at, marks, kind) };
    case "list": return { ...b, items: b.items.map((it, k) => { if (k > 0) at.n += 1; return { ...it, c: markBlocks(it.c, at, marks, kind) }; }) };
    case "code": case "raw": at.n += b.text.length; return b;
    case "table": {
      const row = (r: MdInline[][]) => r.map((cell, j) => { if (j > 0) at.n += 1; return markInlines(cell, at, marks, kind); });
      const head = row(b.head);
      const rows = b.rows.map((r) => { at.n += 1; return row(r); });
      return { ...b, head, rows };
    }
    case "hr": return b;
  }
}
