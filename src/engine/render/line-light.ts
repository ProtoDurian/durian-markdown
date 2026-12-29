// A lit line inside a box (`light list.1`, core/lines.ts): a soft mark behind the line's words, and the words in bold ink. The box keeps
// its own border and its size: nothing moves. Works on the drawn frame, so every layout that draws a box's words with thingPrims' keys
// (`t:<id>:title`, `t:<id>:lines`) has it.
// A light with a word (`light list.1: changed`) is the strong mark: the same row on a dark ground, and the word in a tag beside it. A step
// can light a row weakly in every box (where to look) and strongly in one (what changed there); the strong one wins, in either order.
import type { Event, Model, Prim, Rect, StepState, TextRun } from "../types";
import { lineOf } from "../core/lines";
import { fontSize, LINE_H, poppinsW, type Font } from "../../core/stage-core";
import { parseMarks } from "./marks";
import { plainLine } from "../layouts/lanes/cards";

type Text = Extract<Prim, { k: "text" }>;
const PAD = 5, TAG_H = 16, TAG_PX = 5, TAG_GAP = 1;
/** a line's width as the browser draws it, plain or semibold (the lit words are set at 600) */
const plainW = (s: string, f: Font) => poppinsW(s, f), boldW = (s: string, f: Font) => (poppinsW(s, "small-b") * fontSize(f)) / fontSize("small-b");
/** letters and digits only: what is left of a line when it is wrapped, cut or marked up */
const bare = (s: string) => s.replace(/[\s*_`…]+/g, "");

export function litLines(prims: Prim[], model: Model, state: StepState, events: readonly Event[], stage: { w: number; h: number } = { w: Infinity, h: Infinity }): Prim[] {
  const parts = new Map<string, { id: string; line: number; word?: string }>();
  for (const e of events) if (e.k === "light") for (const id of e.ids) { const p = lineOf(model, state.things[id.slice(0, id.lastIndexOf("."))], id); if (p) { const key = `${p.id}.${p.line}`, word = e.note ?? parts.get(key)?.word; parts.set(key, { ...p, ...(word ? { word } : {}) }); } }
  if (!parts.size) return prims;
  const out = [...prims], marks: Mark[] = [];
  for (const { id, line, word } of parts.values()) {
    const texts = out.filter((p): p is Text => p.k === "text" && (line ? p.key === `t:${id}:lines` || p.key.startsWith(`t:${id}:lines:`) : p.key === `t:${id}:title`));
    const rows = texts.flatMap((p) => p.lines.map((words, i) => ({ p, i, words })));
    const said = line ? (state.things[id]?.text ?? model.things[id].lines) : null;
    const drawn = rows.map((r) => r.words), asWritten = said ? rowsOf(drawn, said, line - 1) : rows.map((_, i) => i);
    const hit = said && !asWritten.length ? rowsOf(drawn, said.map(plainLine), line - 1) : asWritten; // a line with a look of its own (`(warn) words`) is drawn without the mark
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
    out.splice(out.indexOf(texts[0]), 0, { k: "rect", key: `t:${id}:lit${line}`, rect: { x: x0 - PAD, y: y0, w: x1 - x0 + 2 * PAD, h: y1 - y0 }, fill: "soft", tone: "accent", edge: "role", r: 5, cls: `eng-line-lit${word ? " eng-line-strong" : ""}${dim}` });
    if (word) { const mark = { x: x0 - PAD, y: y0, w: x1 - x0 + 2 * PAD, h: y1 - y0 }; marks.push({ id, line, word, mark, box: box?.rect ?? mark, dim }); }
    for (const p of texts) {
      const on = new Set(hit.map((h) => rows[h]).filter((r) => r.p === p).map((r) => r.i)); if (!on.size) continue;
      const runs = p.lines.map((l, i): TextRun[] | null => (on.has(i) ? (p.runs?.[i] ?? parseMarks(l)).map((r) => ({ ...r, ...(bold ? { bold: true } : {}), lit: true, ...(word ? { strong: true } : {}) })) : p.runs?.[i] ?? null));
      out[out.indexOf(p)] = { ...p, runs, cls: [p.cls, "eng-lit-words"].filter(Boolean).join(" ") };
    }
  }
  return marks.length ? [...out, ...tagsOf(marks, out, stage)] : out;
}

/** where a drawing's words and boxes are, for a tag that must cover none of them */
function rectsOf(prims: readonly Prim[], but: string): Rect[] {
  const out: Rect[] = [];
  for (const p of prims) {
    if (p.k === "text") p.lines.forEach((l, i) => { const w = plainW(l, p.font), x = p.anchor === "middle" ? p.x - w / 2 : p.anchor === "end" ? p.x - w : p.x; out.push({ x, y: p.y + i * LINE_H[p.font] - 11, w, h: 14 }); });
    else if (p.k === "box" && !p.container && p.id !== but) out.push(p.rect);
    else if (p.k === "rect" && /(^|\s)(stg-chip|eng-line-tag)(\s|$)/.test(p.cls ?? "")) out.push(p.rect);
    else if (p.k === "chip") out.push({ x: p.x, y: p.y, w: boldW(p.words, "chip") + 14, h: 18 });
  }
  return out;
}
/** a tag's width (render: a strong mark's word) */
const tagW = (word: string) => Math.ceil(boldW(word, "chip")) + 2 * TAG_PX;
/** how wide a box must be for a line's strong mark and its word side by side in it (layouts/lanes.ts keeps this room on a phone) */
export const markRoom = (line: string, word: string, pad: number) => pad + boldW(plainLine(line), "sub") + PAD + TAG_GAP + tagW(word) + 4;

type Mark = { id: string; line: number; word: string; mark: Rect; box: Rect; dim: string };
/** the words of one box's strong marks, each in the one place a reader learns: right of its line, over the box's border when the box is
 *  narrow. Where that would cover other words, another box or a line's words, or leave the picture, all of the box's words stand at its foot,
 *  at the right (a word several lines share once). Never over the box's name, and never at the left */
function tagsOf(marks: Mark[], prims: readonly Prim[], stage: { w: number; h: number }): Prim[] {
  const out: Prim[] = [], put = (m: Mark, x: number, y: number) => {
    const w = tagW(m.word);
    out.push({ k: "rect", key: `t:${m.id}:tag${m.line}`, rect: { x, y, w, h: TAG_H }, fill: "soft", tone: "accent", edge: "role", r: TAG_H / 2, cls: `eng-line-tag eng-top${m.dim}` },
      { k: "text", key: `t:${m.id}:tag${m.line}:w`, x: x + w / 2, y: y + 12, lines: [m.word], font: "chip", anchor: "middle", ink: "tone", tone: "accent", cls: `eng-tag-word eng-top${m.dim}` });
  };
  for (const id of new Set(marks.map((m) => m.id))) {
    const mine = marks.filter((m) => m.id === id), taken = [...rectsOf(prims, id), ...rectsOf(out, id)];
    const beside = (m: Mark): [number, number] => [m.mark.x + m.mark.w + TAG_GAP, m.mark.y + (m.mark.h - TAG_H) / 2];
    const free = (x: number, y: number, w: number) => x + w <= stage.w - 1 && !taken.some((q) => x < q.x + q.w + 1 && q.x < x + w + 1 && y + 0.5 < q.y + q.h && q.y + 0.5 < y + TAG_H);
    if (mine.every((m) => { const [x, y] = beside(m); return free(x, y, tagW(m.word)); })) { for (const m of mine) put(m, ...beside(m)); continue; }
    const words = mine.filter((m, i) => mine.findIndex((q) => q.word === m.word) === i), b = mine[0].box, y = Math.min(b.y + b.h - 4, stage.h - TAG_H - 1);
    let x = Math.min(b.x + b.w - 6, stage.w - 2);
    for (const m of [...words].reverse()) { x -= tagW(m.word); put(m, Math.max(2, x), y); x -= 3; }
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
