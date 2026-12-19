// Hand-built DiffModels for the diff view's tests: the sample pairs, the blocks read from parse() and the rows written
// out as a plan, so the view is tested on its own (diffDocuments is the engine's; model.ts is the contract). The marks
// come from the same word diff the engine uses (jsdiff), the code lines from the shared lineHunks.
import { diffWordsWithSpace } from "diff";
import { parse } from "../../src/index";
import { lineHunks } from "../../src/core/textdiff";
import { LIMITS } from "../../src/parts/diff/limits";
import { textOfBlock, textOfItem, textOfInlines } from "../../src/diff/text";
import type { MarkdownBlock, Document } from "../../src/types";
import type { DiffBlock, DiffModel, Detail, Mark, Row, RowBody, Side, BlockKind } from "../../src/diff/model";

const KIND: Record<string, BlockKind> = { p: "paragraph", text: "paragraph", h: "heading", code: "code", hr: "rule", quote: "quote", callout: "callout", table: "table", raw: "html" };

export function blocksOf(doc: Document, side: Side): DiffBlock[] {
  const out: DiffBlock[] = [];
  let line = 1;
  const push = (b: Omit<DiffBlock, "id" | "side" | "hash" | "wsHash" | "section" | "lines">, n: number) => {
    const id = (side === "old" ? "o" : "n") + out.length;
    out.push({ ...b, id, side, hash: b.src, wsHash: b.src.replace(/\s+/g, " ").trim(), section: [], lines: [line, line + n - 1] });
    line += n + 1;
  };
  doc.blocks.forEach((b, bi) => {
    if (b.type === "markdown") {
      (b as MarkdownBlock).md.forEach((m, mi) => {
        if (m.t === "list") m.items.forEach((it, k) => { const t = textOfItem(it); push({ kind: "item", name: null, src: t, text: t, at: { block: bi, md: mi, item: k }, list: { key: `${side[0]}${bi}.${mi}`, ordered: m.ordered, index: k, start: m.start } }, t.split("\n").length); });
        else {
          const t = textOfBlock(m);
          const n = m.t === "code" ? t.split("\n").length + 2 : m.t === "table" ? m.rows.length + 2 : Math.max(1, t.split("\n").length);
          push({ kind: KIND[m.t], name: m.t === "code" ? m.lang : null, src: t, text: t, at: { block: bi, md: mi }, ...(m.t === "table" ? { rowLines: m.rows.map((_, r) => line + 2 + r) } : {}) }, n);
        }
      });
    } else push({ kind: "part", name: b.type === "host" ? b.name : b.type, src: `${b.type}@${b.line}`, text: "", at: { block: bi } }, 3);
  });
  return out;
}
const words = (a: string, b: string): { old: Mark[]; new: Mark[] } => {
  const old: Mark[] = [], nw: Mark[] = [];
  let pa = 0, pb = 0;
  for (const p of diffWordsWithSpace(a, b)) {
    const n = p.value.length;
    if (p.removed) { old.push([pa, pa + n]); pa += n; } else if (p.added) { nw.push([pb, pb + n]); pb += n; } else { pa += n; pb += n; }
  }
  return { old, new: nw };
};
export type PlanRow = { op: "same" | "changed" | "stacked" | "added" | "removed" | "moved"; o?: number; n?: number; ws?: true; why?: "cap" | "table-shape" };

/** A model from two sources and the rows written out: o and n are block indexes of the old and the new side. */
export function buildModel(oldSrc: string, newSrc: string, plan: PlanRow[]): DiffModel {
  const docs = { old: parse(oldSrc, { idPrefix: "dh-o-" }), new: parse(newSrc, { idPrefix: "dh-n-" }) };
  const blocks = { old: blocksOf(docs.old, "old"), new: blocksOf(docs.new, "new") };
  const rows: Row[] = [];
  const stats = { same: 0, changed: 0, moved: 0, stacked: 0, added: 0, removed: 0, ws: 0 };
  const id = () => `r${rows.length}`;
  const pushRow = (b: RowBody) => {
    const at = b.op === "moved" ? b.at : null;
    const ob = "old" in b && at !== "new" ? blocks.old[Number(b.old.slice(1))] : null, nb = "new" in b && at !== "old" ? blocks.new[Number(b.new.slice(1))] : null;
    rows.push({ ...b, sourceLines: { old: ob ? ob.lines : null, new: nb ? nb.lines : null } } as Row);
  };
  for (const p of plan) {
    const o = p.o != null ? blocks.old[p.o] : null, n = p.n != null ? blocks.new[p.n] : null;
    if (p.op === "same") { pushRow({ id: id(), op: "same", old: o!.id, new: n!.id, ...(p.ws ? { ws: true as const } : {}) }); stats.same++; if (p.ws) stats.ws++; }
    else if (p.op === "added") { pushRow({ id: id(), op: "added", new: n!.id }); stats.added++; }
    else if (p.op === "removed") { pushRow({ id: id(), op: "removed", old: o!.id }); stats.removed++; }
    else if (p.op === "stacked") { pushRow({ id: id(), op: "stacked", old: o!.id, new: n!.id }); stats.stacked++; }
    else if (p.op === "moved") {
      const a = rows.length;
      pushRow({ id: `r${a}`, op: "moved", at: "old", old: o!.id, new: n!.id, to: `r${a + 1}` });
      pushRow({ id: `r${a + 1}`, op: "moved", at: "new", old: o!.id, new: n!.id, to: `r${a}` });
      stats.moved++;
    } else {
      let detail: Detail;
      if (p.why) detail = { t: "whole", why: p.why };
      else if (o!.kind === "code") {
        const h = lineHunks(o!.text, n!.text, { lim: LIMITS, context: 9999 });
        detail = { t: "code", lines: h.hunks.flatMap((x) => x.lines), base: { old: o!.lines[0] + 1, new: n!.lines[0] + 1 } };
      } else if (o!.kind === "table") {
        const ot = (docs.old.blocks[o!.at!.block] as MarkdownBlock).md[o!.at!.md!] as any, nt = (docs.new.blocks[n!.at!.block] as MarkdownBlock).md[n!.at!.md!] as any;
        const trs = nt.rows.map((r: any[], i: number) => {
          const orow = ot.rows[i];
          if (!orow) return { op: "added" as const, new: i };
          const same = r.every((c, j) => textOfInlines(c) === textOfInlines(orow[j]));
          return same ? { op: "same" as const, old: i, new: i } : { op: "changed" as const, old: i, new: i, cells: r.map((c: any, j: number) => words(textOfInlines(orow[j]), textOfInlines(c))) };
        });
        detail = { t: "table", head: null, rows: trs };
      } else detail = { t: "text", ...words(o!.text, n!.text) };
      pushRow({ id: id(), op: "changed", old: o!.id, new: n!.id, detail, score: 0.8, ...(p.ws ? { ws: true as const } : {}) });
      stats.changed++; if (p.ws) stats.ws++;
    }
  }
  const raw = lineHunks(oldSrc, newSrc, { lim: LIMITS });
  return { diff: 1, raw: { hunks: raw.hunks, adds: raw.adds, dels: raw.dels }, docs, blocks, rows, stats };
}

// ---- the sample pairs
export const OLD_A = `---
title: Notes
---
# Release notes

The first paragraph stays as it is.

The server starts on port 8080 and logs to the console.

- one item
- second item
- third item

| name | value |
| --- | --- |
| port | 8080 |
| host | localhost |

\`\`\`ts
const port = 8080;
const host = "localhost";
listen(port, host);
\`\`\`

> **Note:** keep this note.

A paragraph that moves down.

\`\`\`terminal
$ echo one
one
\`\`\`

Gone soon.
`;
export const NEW_A = `---
title: Notes
---
# Release notes

The first paragraph stays as it is.

The server starts on port 9090 and logs to a file.

- one item
- second item
- third item
- fourth item

| name | value |
| --- | --- |
| port | 9090 |
| host | localhost |

\`\`\`ts
const port = 9090;
const host = "0.0.0.0";
listen(port, host);
\`\`\`

> **Note:** keep this note.

\`\`\`terminal
$ echo two
two
\`\`\`

A paragraph that moves down.

A brand new paragraph.
`;
// block indexes (document order; the front matter has no block in parse() but the builder starts at the heading)
export const PLAN_A: PlanRow[] = [
  { op: "same", o: 0, n: 0 },                 // heading
  { op: "same", o: 1, n: 1 },                 // first paragraph
  { op: "changed", o: 2, n: 2 },              // port and log words
  { op: "same", o: 3, n: 3 }, { op: "same", o: 4, n: 4 }, { op: "same", o: 5, n: 5 },
  { op: "added", n: 6 },                      // fourth item
  { op: "changed", o: 6, n: 7 },              // table cell
  { op: "changed", o: 7, n: 8 },              // code
  { op: "same", o: 8, n: 9 },                 // callout
  { op: "moved", o: 9, n: 11 },               // moved paragraph
  { op: "stacked", o: 10, n: 10 },            // terminal
  { op: "removed", o: 11 },                   // gone soon
  { op: "added", n: 12 },
];
