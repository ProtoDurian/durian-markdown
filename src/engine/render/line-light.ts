// A lit line inside a box (`light list.1`, core/lines.ts): a soft mark behind the line's words, and the words in bold ink. The box keeps
// its own border and its size: nothing moves. Works on the drawn frame, so every layout that draws a box's words with thingPrims' keys
// (`t:<id>:title`, `t:<id>:lines`) has it.
import type { Event, Model, Prim, Rect, StepState, TextRun } from "../types";
import { lineOf } from "../core/lines";
import { fontSize, LINE_H, poppinsW, type Font } from "../../core/stage-core";
import { parseMarks } from "./marks";

type Text = Extract<Prim, { k: "text" }>;
const PAD = 5;
/** a line's width as the browser draws it, plain or semibold (the lit words are set at 600) */
const plainW = (s: string, f: Font) => poppinsW(s, f), boldW = (s: string, f: Font) => (poppinsW(s, "small-b") * fontSize(f)) / fontSize("small-b");
/** letters and digits only: what is left of a line when it is wrapped, cut or marked up */
const bare = (s: string) => s.replace(/[\s*_`…]+/g, "");

export function litLines(prims: Prim[], model: Model, state: StepState, events: readonly Event[]): Prim[] {
  const parts = events.flatMap((e) => (e.k === "light" ? e.ids : [])).flatMap((id) => { const p = lineOf(model, state.things[id.slice(0, id.lastIndexOf("."))], id); return p ? [p] : []; });
  if (!parts.length) return prims;
  const out = [...prims];
  for (const { id, line } of parts) {
    const texts = out.filter((p): p is Text => p.k === "text" && (line ? p.key === `t:${id}:lines` || p.key.startsWith(`t:${id}:lines:`) : p.key === `t:${id}:title`));
    const rows = texts.flatMap((p) => p.lines.map((words, i) => ({ p, i, words })));
    const said = line ? (state.things[id]?.text ?? model.things[id].lines) : null;
    const hit = said ? rowsOf(rows.map((r) => r.words), said, line - 1) : rows.map((_, i) => i);
    if (!hit.length) continue;
    // bold words need more room: where one of the rows would reach the box's border so, they stay as thin as they were, in full ink
    const box = out.find((p) => p.key === `t:${id}` && (p.k === "box" || p.k === "rect")) as { rect: Rect } | undefined;
    const left = (p: Text, w: number) => (p.anchor === "middle" ? p.x - w / 2 : p.anchor === "end" ? p.x - w : p.x);
    const bold = hit.every((h) => { const { p, words } = rows[h], w = boldW(words, p.font), x = left(p, w); return !box || (x >= box.rect.x + 2 && x + w <= box.rect.x + box.rect.w - 4); });
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const { p, i, words } of hit.map((h) => rows[h])) {
      const w = (bold ? boldW : plainW)(words, p.font), x = left(p, w), y = p.y + i * LINE_H[p.font];
      x0 = Math.min(x0, x); x1 = Math.max(x1, x + w); y0 = Math.min(y0, y - LINE_H[p.font] + 4); y1 = Math.max(y1, y + 4);
    }
    if (box) { x0 = Math.max(x0, box.rect.x + PAD + 1); x1 = Math.min(x1, box.rect.x + box.rect.w - PAD - 1); } // the mark never touches the border
    const dim = /(^|\s)eng-dim(\s|$)/.test(texts[0].cls ?? "") ? " eng-dim" : "";
    out.splice(out.indexOf(texts[0]), 0, { k: "rect", key: `t:${id}:lit${line}`, rect: { x: x0 - PAD, y: y0, w: x1 - x0 + 2 * PAD, h: y1 - y0 }, fill: "soft", tone: "accent", edge: "role", r: 5, cls: `eng-line-lit${dim}` });
    for (const p of texts) {
      const on = new Set(hit.map((h) => rows[h]).filter((r) => r.p === p).map((r) => r.i)); if (!on.size) continue;
      const runs = p.lines.map((l, i): TextRun[] | null => (on.has(i) ? (p.runs?.[i] ?? parseMarks(l)).map((r) => ({ ...r, ...(bold ? { bold: true } : {}), lit: true })) : p.runs?.[i] ?? null));
      out[out.indexOf(p)] = { ...p, runs, cls: [p.cls, "eng-lit-words"].filter(Boolean).join(" ") };
    }
  }
  return out;
}

/** which drawn rows hold line `at` of `said` (each line wrapped on its own, in order; the last may end in an ellipsis) */
export function rowsOf(rows: string[], said: string[], at: number): number[] {
  let r = 0;
  for (let i = 0; i < said.length && r < rows.length; i++) {
    const whole = bare(said[i]); let got = ""; const mine: number[] = [];
    if (!whole) continue;
    while (r < rows.length && got.length < whole.length && whole.startsWith(got + bare(rows[r]))) { got += bare(rows[r]); mine.push(r++); }
    if (i === at) return mine;
    if (!mine.length) return []; // a drawing that keeps its lines another way: no mark rather than a wrong one
  }
  return [];
}
