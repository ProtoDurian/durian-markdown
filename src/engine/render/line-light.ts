// A lit line inside a box (`light list.1`, core/lines.ts): a soft mark behind the line's words, and the words in bold ink. The box keeps
// its own border and its size: nothing moves. Works on the drawn frame, so every layout that draws a box's words with thingPrims' keys
// (`t:<id>:title`, `t:<id>:lines`) has it.
// A light with a word (`light list.1: changed`) is the strong mark: the same row on a dark ground, and the word in a tag beside it. A step
// can light a row weakly in every box (where to look) and strongly in one (what changed there); the strong one wins, in either order.
import type { Event, Model, Prim, Rect, StepState, TextRun } from "../types";
import { lineOf } from "../core/lines";
import { fontSize, LINE_H, poppinsW, type Font } from "../../core/stage-core";
import { parseMarks } from "./marks";

type Text = Extract<Prim, { k: "text" }>;
const PAD = 5, TAG_H = 17, TAG_PX = 6;
/** a line's width as the browser draws it, plain or semibold (the lit words are set at 600) */
const plainW = (s: string, f: Font) => poppinsW(s, f), boldW = (s: string, f: Font) => (poppinsW(s, "small-b") * fontSize(f)) / fontSize("small-b");
/** letters and digits only: what is left of a line when it is wrapped, cut or marked up */
const bare = (s: string) => s.replace(/[\s*_`…]+/g, "");

export function litLines(prims: Prim[], model: Model, state: StepState, events: readonly Event[], stageW = Infinity): Prim[] {
  const parts = new Map<string, { id: string; line: number; word?: string }>();
  for (const e of events) if (e.k === "light") for (const id of e.ids) { const p = lineOf(model, state.things[id.slice(0, id.lastIndexOf("."))], id); if (p) { const key = `${p.id}.${p.line}`, word = e.note ?? parts.get(key)?.word; parts.set(key, { ...p, ...(word ? { word } : {}) }); } }
  if (!parts.size) return prims;
  const out = [...prims], tags: Prim[] = [];
  for (const { id, line, word } of parts.values()) {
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
    out.splice(out.indexOf(texts[0]), 0, { k: "rect", key: `t:${id}:lit${line}`, rect: { x: x0 - PAD, y: y0, w: x1 - x0 + 2 * PAD, h: y1 - y0 }, fill: "soft", tone: "accent", edge: "role", r: 5, cls: `eng-line-lit${word ? " eng-line-strong" : ""}${dim}` });
    if (word) tags.push(...tagOf(word, id, line, { x: x0 - PAD, y: y0, w: x1 - x0 + 2 * PAD, h: y1 - y0 }, box?.rect, [...out, ...tags], stageW, dim));
    for (const p of texts) {
      const on = new Set(hit.map((h) => rows[h]).filter((r) => r.p === p).map((r) => r.i)); if (!on.size) continue;
      const runs = p.lines.map((l, i): TextRun[] | null => (on.has(i) ? (p.runs?.[i] ?? parseMarks(l)).map((r) => ({ ...r, ...(bold ? { bold: true } : {}), lit: true, ...(word ? { strong: true } : {}) })) : p.runs?.[i] ?? null));
      out[out.indexOf(p)] = { ...p, runs, cls: [p.cls, "eng-lit-words"].filter(Boolean).join(" ") };
    }
  }
  return [...out, ...tags];
}

/** where a drawing's words and boxes are, for a tag that must cover none of them */
function rectsOf(prims: readonly Prim[], but: string): Rect[] {
  const out: Rect[] = [];
  for (const p of prims) {
    if (p.k === "text") p.lines.forEach((l, i) => { const w = plainW(l, p.font), x = p.anchor === "middle" ? p.x - w / 2 : p.anchor === "end" ? p.x - w : p.x; out.push({ x, y: p.y + i * LINE_H[p.font] - 11, w, h: 14 }); });
    else if (p.k === "box" && !p.container && p.id !== but) out.push(p.rect);
    else if (p.k === "rect" && /(^|\s)(stg-chip|eng-line-tag)(\s|$)/.test(p.cls ?? "")) out.push(p.rect);
    else if (p.k === "path" && p.key.startsWith("rel:")) { const n = (p.d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number); for (let i = 2; i + 1 < n.length; i += 2) { const [x0, y0, x1, y1] = n.slice(i - 2, i + 2); out.push({ x: Math.min(x0, x1) - 1, y: Math.min(y0, y1) - 1, w: Math.abs(x1 - x0) + 2, h: Math.abs(y1 - y0) + 2 }); } }
  }
  return out;
}
/** the word of a strong mark: a tag beside the row, in the box when it has the room, else over the box's border to the free side; with no room
 *  beside it, on the box's edge that is nearer to the row, at the right. It covers no word, box or line that it can keep clear of */
function tagOf(word: string, id: string, line: number, mark: Rect, box: Rect | undefined, prims: readonly Prim[], stageW: number, dim: string): Prim[] {
  const w = Math.ceil(boldW(word, "chip")) + 2 * TAG_PX, y = mark.y + (mark.h - TAG_H) / 2, taken = rectsOf(prims, id), b = box ?? mark;
  const right = mark.x + mark.w + 2, end = b.x + b.w, top: number[] = [b.y - TAG_H / 2, b.y + b.h - TAG_H / 2], edge = mark.y + mark.h / 2 < b.y + b.h / 2 ? top : top.reverse();
  const spots: [number, number][] = [[right, y], [mark.x - w - 2, y], ...edge.flatMap((ey) => [[end - w - 6, ey], [end - w / 2, ey], [b.x + 6, ey]] as [number, number][])];
  const free = ([x, ty]: [number, number]) => x >= 2 && x + w <= stageW - 2 && !taken.some((q) => x < q.x + q.w + 1 && q.x < x + w + 1 && ty < q.y + q.h && q.y < ty + TAG_H);
  // a tag that ends within a few px of the border would lie on it: it stops short of it, or goes well over it
  const [x, ty] = spots.find(free) ?? [Math.max(2, Math.min(end - w - 6, stageW - 2 - w)), edge[0]];
  return [{ k: "rect", key: `t:${id}:tag${line}`, rect: { x, y: ty, w, h: TAG_H }, fill: "soft", tone: "accent", edge: "role", r: TAG_H / 2, cls: `eng-line-tag eng-top${dim}` },
    { k: "text", key: `t:${id}:tag${line}:w`, x: x + w / 2, y: ty + 12.5, lines: [word], font: "chip", anchor: "middle", ink: "tone", tone: "accent", cls: `eng-tag-word eng-top${dim}` }];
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
