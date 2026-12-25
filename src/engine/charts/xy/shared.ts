// What every xy kind returns, and the parts they share: the key, the marks (one popover each), and annotations.
import type { Prim, Rect } from "../../types";
import { fullText, keyOf, clip, tickText } from "../axis";
import type { Ctx, Frame, KeyItem } from "./frame";
import { ANN_ROW, FIXED_FROM, LEGEND_MAX, keyLayout, keyNo, LINE_PX, r2 } from "./frame";
import type { Ann, XyModel } from "./model";
import { fmtTime } from "../../../core/chart-time";
import { funnelWordBox } from "../../render/font";

/** A mark the page can put one popover on: a bar, a point, a candle, a cell, an annotation, a key item. */
export interface Mark { key: string; kind: "bar" | "point" | "candle" | "cell" | "ann" | "key"; rect: Rect; title: string; meta?: string; text?: string; series?: number; rows?: { label: string; value: string; role?: string }[]; guide?: number }
export interface Built { prims: Prim[]; marks: Mark[] }

export const GLYPH_W = 22;

/** the key above the plot: a glyph and the series' name; a hidden series is struck (cls xy-off) */
export function keyPrims(items: KeyItem[], rect: Rect): { prims: Prim[]; marks: Mark[] } {
  const prims: Prim[] = [], marks: Mark[] = [];
  for (const it of items) {
    const x = rect.x + it.rect.x, y = rect.y + it.rect.y, cy = y + LINE_PX / 2 + 1, off = it.hidden ? " xy-off" : "";
    const k = it.shape === "more" ? "key:more" : `key:${keyNo(it.i)}`;
    if (it.shape === "bar") prims.push({ k: "rect", key: `${k}:g`, rect: { x, y: cy - 5, w: 12, h: 10 }, fill: "role", role: it.role, edge: "none", r: 3, cls: `xy-key${off}` });
    else if (it.shape === "up") prims.push({ k: "rect", key: `${k}:g`, rect: { x, y: cy - 5, w: 12, h: 10 }, fill: "soft", role: "good", edge: "role", r: 2, cls: `xy-key xy-up${off}` });
    else if (it.shape === "down") prims.push({ k: "rect", key: `${k}:g`, rect: { x, y: cy - 5, w: 12, h: 10 }, fill: "role", role: "bad", edge: "role", r: 2, cls: `xy-key xy-down${off}` });
    // charts2: an area's swatch is its faint fill with its line round it, as the area is drawn (format/16: a mint fill beside a dark green line swatch)
    else if (it.shape === "area") prims.push({ k: "rect", key: `${k}:g`, rect: { x, y: cy - 5, w: 12, h: 10 }, fill: "soft", role: it.role, edge: "role", r: 2, cls: `xy-key xy-key-area${off}` });
    // charts2: a bubble chart's size key: a small and a large circle, the label names the smallest and largest size (format/26 had no key)
    else if (it.shape === "more") { /* words only: "+N more" */ }
    else if (it.shape === "size") { prims.push({ k: "dot", key: `${k}:g`, x: x + 3, y: cy + 2, r: 2.5, role: "muted", cls: `xy-key xy-bubble${off}` }); prims.push({ k: "dot", key: `${k}:m`, x: x + 11, y: cy, r: 5, role: "muted", cls: `xy-key xy-bubble${off}` }); }
    else if (it.shape === "line") {
      prims.push({ k: "path", key: `${k}:g`, d: `M${r2(x)} ${r2(cy)}L${r2(x + 16)} ${r2(cy)}`, role: it.role, dashed: it.line === "dashed", width: "line", cls: `xy-key ${it.line === "dotted" ? "xy-dotted" : ""}${off}` });
      if (it.marker && it.marker !== "none") prims.push({ k: "dot", key: `${k}:m`, x: x + 8, y: cy, r: 3, role: it.role, cls: `xy-key${off}` });
    } else prims.push({ k: "dot", key: `${k}:g`, x: x + 6, y: cy, r: 4.5, role: it.role, cls: `xy-key${off}` });
    prims.push({ k: "text", key: `${k}:t`, x: x + (it.shape === "more" ? 4 : GLYPH_W), y: cy + 4, lines: [it.label], font: "sub", anchor: "start", ink: "muted", cls: `xy-keytext${off}` });
    if (it.shape !== "more") marks.push({ key: k, kind: "key", rect: { x, y, w: it.rect.w, h: it.rect.h }, title: it.label, series: it.i });
  }
  return { prims, marks };
}

export interface KeyBuild { items: KeyItem[]; h: number }
/** the fixed key items a kind adds after its series: a candlestick's up and down, a bubble chart's size range (over the whole story) */
export function keyExtras(m: XyModel, ctx: Ctx): { label: string; shape: KeyItem["shape"]; role: string }[] {
  if (m.kind === "candlestick") return [{ label: m.words.up, shape: "up", role: "good" }, { label: m.words.down, shape: "down", role: "bad" }];
  if (m.kind !== "bubble") return [];
  // charts2: a bubble chart's key says what a bubble's size means: the smallest and the largest size (over every state, so it never moves)
  const story = ctx.max?.length ? m.sers.flatMap((s) => { const v = ctx.max![s.i] ?? [], r: (number | undefined)[] = []; for (let j = 0; j + 3 <= v.length; j += 3) r.push(v[j + 2]); return r; }) : [];
  const sizes = [...m.sers.flatMap((s) => (s.pts ?? []).map((p) => p.r)), ...story].filter((v): v is number => Number.isFinite(v));
  const plainNum = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return sizes.length ? [{ label: `${m.words.size}: ${plainNum(Math.min(...sizes))} to ${plainNum(Math.max(...sizes))}`, shape: "size", role: "muted" }] : [];
}
export function buildKey(m: XyModel, rect: Rect, ctx: Ctx, extra: { label: string; shape: KeyItem["shape"]; role: string }[] = keyExtras(m, ctx), skip?: ReadonlySet<number>): KeyBuild {
  const every = m.sers.filter((s) => !(s.kind === "candles")).map((s) => ({
    i: s.i, label: s.name, role: s.role, shape: (s.kind === "line" ? "line" : s.kind === "scatter" || s.kind === "bubble" ? "point" : s.kind === "area" ? "area" : "bar") as KeyItem["shape"],
    line: s.line, marker: s.marker, hidden: s.hidden,
  }));
  // a layer a step turned off has no button (its series are `skip`); whether there is a key at all, and its room, are those of the whole chart, so the plot does not move
  const base = skip?.size ? every.filter((s) => !skip.has(s.i)) : every;
  const show = every.length > 1 || extra.length > 0 || every.some((s) => s.marker || s.line !== "solid");
  const fixed = extra.map((e, j) => ({ i: FIXED_FROM + j, label: e.label, role: e.role, shape: e.shape, line: "solid", marker: "", hidden: false }));
  // at most LEGEND_MAX series are listed; the rest are the word "+N more"
  const listing = (xs: typeof every): Omit<KeyItem, "rect">[] => [...(show ? xs.slice(0, LEGEND_MAX) : []), ...(show && xs.length > LEGEND_MAX ? [{ i: FIXED_FROM + 999, label: `+${xs.length - LEGEND_MAX} more`, role: "muted", shape: "more" as const, line: "solid", marker: "", hidden: false }] : []), ...fixed];
  const items = listing(base);
  let k = keyLayout(items, rect.w, ctx);
  if (base !== every) k = { items: k.items, h: Math.max(k.h, keyLayout(listing(every), rect.w, ctx).h) };
  if (m.keyReserve.length < 2) return k;
  const room = keyLayout(m.keyReserve.map((label, i) => ({ i, label, role: "c1", shape: "bar" as const, line: "solid", marker: "", hidden: false })), rect.w, ctx).h;
  return { items: k.items, h: Math.max(k.h, room) };
}

/** `when` words for an annotation, in the chart's zone */
export function whenText(a: Ann, m: XyModel): string {
  if (a.when) return a.when;
  const f = (v: number | undefined) => (v === undefined ? "" : m.xt ? fmtTime(v, "yyyy-MM-dd HH:mm", m.tz) : m.x[Math.round(v)] ?? String(v));
  if (a.kind === "range") return `${f(a.from)} to ${f(a.to)}`;
  if (a.kind === "event") return f(a.from);
  return a.y2 !== undefined ? `${a.y} to ${a.y2}` : String(a.y);
}

/** pass 20 ANNOT: a tag's words say which part of the chart they mean: the author's words, then the value or range the tag is pinned to,
 *  after a middle dot ("Team target · 20", "Release week · Wed–Thu", "Busy · Tue: 22"); left as written when the words already hold it
 *  (every number or name of the value is in them as a whole word: "Goal 120" does not hold 20). At most `max` letters: only the author's
 *  words are clipped (a short word of 6 letters or fewer stays whole); the value is never cut, a range keeps both ends. */
export function tagText(label: string, value: string, max = 28): string {
  const v = value.trim(), low = (t: string) => t.toLowerCase().replace(/,/g, "").trim();
  const parts = v.split(/–|: |, /).map(low).filter(Boolean), l = low(label);
  // (whole words, signs kept: the part's words appear one after another among the label's; "Goal +20" does not hold -20, "+20" is 20)
  // (a sign touching a word stays the number's: "Goal−20" is goal, -20)
  const toks = (t: string) => t.replace(/[\u2212\u2012\u2013](?=\d)/g, "-").replace(/([\p{L}])([+-]\d)/gu, "$1 $2").split(/[^\p{L}\p{N}.+-]+/u).flatMap((w) => (/^[+-]?\d/.test(w) ? [w] : w.split(/[+-]+/)))
    .map((w) => w.replace(/\.$/, "").replace(/^\+(?=\d)/, "")).filter((w) => /[\p{L}\p{N}]/u.test(w));
  // (only the words that survive shortening count: "Peak demand during the roll…" no longer holds the 20 the clip cut off)
  const shown = clip(label, max), lt = toks(low(shown.endsWith("…") ? shown.slice(0, -1).replace(/\S*$/, "") : shown));
  const holds = (q: string) => { const qt = toks(q); return qt.length > 0 && lt.some((_, i) => qt.every((w, j) => lt[i + j] === w)); };
  if (!v || (parts.length && parts.every(holds))) return shown;
  // (shortened here, once, to at most `max` letters: the author's words first, then the words of each end of the value (a name, "Copy an
  // old repo…"); a number, a date or a time is never cut, and a range always keeps both ends)
  const lab = label.trim(), minL = lab ? Math.min(6, lab.length) : 0;
  const room = max - (lab ? minL + 3 : 0), ends = v.split("–"), fixed = (e: string) => /\d/.test(e) && !/: /.test(e);
  // (two ends that start with the same words keep the part that differs: "Production cluster A–Production cluster B" -> "…cluster A–…B")
  const shared = (): string | null => {
    if (ends.length !== 2 || fixed(ends[0]) || fixed(ends[1])) return null;
    const aw = ends[0].split(" "), bw = ends[1].split(" ");
    let k = 0; while (k < aw.length - 1 && k < bw.length - 1 && aw[k] === bw[k]) k++;
    if (!k) return null;
    const b = "…" + bw.slice(k).join(" ");
    for (let j = 0; j <= k; j++) { const a = j ? "…" + aw.slice(j).join(" ") : ends[0]; if (a.length + 1 + b.length <= room) return `${a}–${b}`; }
    return `…${aw.slice(k).join(" ")}–${b}`;
  };
  const words = ends.filter((e) => !fixed(e)), rest = room - (ends.length - 1) - ends.filter(fixed).reduce((n, e) => n + e.length, 0);
  const each = Math.max(8, Math.floor(rest / Math.max(1, words.length)));
  const end = (e: string): string => { if (fixed(e) || e.length <= each) return e; const m = /^(.*): (.+)$/.exec(e); return m ? `${clip(m[1], Math.max(4, each - m[2].length - 2))}: ${m[2]}` : clip(e, each); };
  const vv = v.length <= room ? v : shared() ?? ends.map(end).join("–");
  const L = lab ? clip(lab, Math.max(minL, 4, max - vv.length - 3)) : ""; // (the author's words take the room the value leaves)
  return L ? `${L} · ${vv}` : vv;
}
/** a number short enough for a tag: three significant figures, whole numbers from 100 (194.03 -> 194, 12.345 -> 12.3, 0.00412 -> 0.00412,
 *  0.004 -> 0.004); the popover has it in full */
const tagNum = (v: number): number => { const a = Math.abs(v); return a === 0 || !Number.isFinite(v) ? v : a >= 100 ? Math.round(v) : Number(v.toPrecision(3)); };
/** a time's words: its clock on a chart of one day or two whose times are not all at midnight (a date-only chart keeps its dates), else its day */
const timeWords = (m: XyModel, vs: number[], full = false): string[] => {
  const t = (m.xt ?? []).filter(Number.isFinite), all = [...t, ...vs], mid = all.every((v) => fmtTime(v, "HH:mm", m.tz) === "00:00");
  const day = !mid && (t.length ? Math.max(...t) - Math.min(...t) <= 2 * 864e5 : true);
  return vs.map((v) => fmtTime(v, full ? (mid ? "MMM d" : "MMM d HH:mm") : day ? "HH:mm" : "MMM d", m.tz));
};
/** a place on the x axis in words: a category's name, a time (its clock on a chart of one day or two, else its day), or a number */
export function xWords(m: XyModel, v: number, numberX = false): string {
  if (m.xt) return timeWords(m, [v])[0];
  if (numberX) return tickText(tagNum(v), m.ax.x.format, m.ax.x.currency);
  return m.x[Math.round(v)] ?? String(v);
}
/** a value on a y axis as its ticks show it (the unit kept, numbers short) */
export const yWords = (m: XyModel, v: number, axis: "y" | "y2" = "y"): string => tickText(tagNum(v), m.ax[axis].format, m.ax[axis].currency);
/** the value or range an old-words annotation is pinned to, in words: an event's place, a range's two ends, a goal's value or band */
export function annValue(a: Ann, m: XyModel, numberX = false): string {
  if (a.kind === "event" && a.from !== undefined) return xWords(m, a.from, numberX);
  if (a.kind === "range" && a.from !== undefined && a.to !== undefined) {
    // (both ends always: two that read the same in short words are written in full, "Nov 17 09:00–15:00": the day once when both are on it)
    let [x0, x1] = m.xt ? timeWords(m, [a.from, a.to]) : [xWords(m, a.from, numberX), xWords(m, a.to, numberX)];
    if (x0 === x1 && a.from !== a.to) [x0, x1] = m.xt ? timeWords(m, [a.from, a.to], true) : numberX ? [String(a.from), String(a.to)] : [x0, x1];
    if (m.xt && x0 !== x1 && x0.slice(0, x0.lastIndexOf(" ")) === x1.slice(0, x1.lastIndexOf(" ")) && / \d\d:\d\d$/.test(x1)) x1 = x1.slice(x1.lastIndexOf(" ") + 1);
    return x0 === x1 ? x0 : `${x0}–${x1}`;
  }
  if (a.kind === "threshold" && a.y !== undefined) { const ax = a.axis === "y2" ? "y2" : "y"; return a.y2 !== undefined ? `${yWords(m, Math.min(a.y, a.y2), ax)}–${yWords(m, Math.max(a.y, a.y2), ax)}` : yWords(m, a.y, ax); }
  return "";
}

/** Goal lines, bands, events and ranges: faint fills under the data, dashed edges over it, a chip for each goal's name.
 *  Returns the two layers so a kind can put the data between them. */
export function annotations(m: XyModel, f: Frame, ctx: Ctx): { under: Prim[]; over: Prim[]; marks: Mark[]; to: Record<number, Target> } {
  const under: Prim[] = [], over: Prim[] = [], marks: Mark[] = [], to: Record<number, Target> = {};
  const p = f.plot, horizontal = f.horizontal;
  // B25: a number x (scatter, bubble: annotations draw there through the core) puts an x line or band at its value, as the points sit
  const xOf = (v: number): number => (f.time ? f.time(v) : f.xs ? f.px(v) : p.x + ((v + 0.5) * p.w) / Math.max(1, f.n));
  const half = f.time || f.xs ? 0 : p.w / Math.max(1, f.n) / 2;
  // charts2: the tag rows sit in the frame's band above the plot (row r of the event and range tags), else at the plot's top as before
  let tagRow = 0;
  // pass 20 ANNOT: the row nearest the plot first (a tag's pointer then never runs past the rows under it)
  const tagTop = (): number => { const n = f.annH ? Math.max(1, Math.min(3, Math.floor(f.annH / 22 + 1e-6))) : 3, r = tagRow++ % n; return f.annH ? p.y - (r + 1) * 22 + 1 : p.y + 4 + r * 22; };
  m.anns.forEach((a, i) => {
    const k = `ann:${i}`, role = a.tone === "acc" ? "accent" : a.tone;
    // eng-stagebars: a hit area never reaches past the plot's right edge (an event at the edge made the page scroll sideways at 390)
    const mk = (r0: Rect) => { const rect = { ...r0, x: Math.max(0, Math.min(r0.x, p.x + p.w - r0.w)) }; marks.push({ key: k, kind: "ann", rect, title: a.label, meta: whenText(a, m) + (f.time ? ` (${m.tz})` : ""), text: a.text }); };
    if (a.kind === "event" && a.from !== undefined) {
      const x = r2(xOf(a.from));
      over.push({ k: "path", key: `${k}:l`, d: `M${x} ${r2(p.y)}L${x} ${r2(p.y + p.h)}`, role, dashed: true, width: "line", cls: "xy-ann" });
      over.push({ k: "box", key: `${k}:m`, shape: "diamond", rect: { x: x - 5, y: p.y + p.h - 12, w: 10, h: 10 }, role, tone: null, cls: "xy-ann-mark" });
      const words = tagText(a.label, annValue(a, m)), cw = Math.min(p.w - 8, ctx.measure(words, "chip") * 1.15 + 24), right = x + 6 + cw <= p.x + p.w, cx = right ? x + 6 : x - 6 - cw, cy = tagTop();
      over.push({ k: "chip", key: `${k}:c`, x: r2(cx + cw / 2), y: r2(cy + 14), words, role, cls: "xy-ann-chip" });
      to[i] = { lines: [[[x, p.y], [x, p.y + p.h]]] };
      mk({ x: x - 12, y: p.y + p.h - 24, w: 24, h: 24 });
    } else if (a.kind === "range" && a.from !== undefined && a.to !== undefined) {
      const x0 = Math.max(p.x, xOf(a.from) - half), x1 = Math.min(p.x + p.w, xOf(a.to) + half);
      under.push({ k: "rect", key: `${k}:r`, rect: { x: r2(x0), y: p.y, w: r2(Math.max(2, x1 - x0)), h: p.h }, fill: "soft", role, edge: "none", cls: "xy-ann-fill" });
      over.push({ k: "path", key: `${k}:l`, d: `M${r2(x0)} ${r2(p.y)}L${r2(x0)} ${r2(p.y + p.h)}M${r2(x1)} ${r2(p.y)}L${r2(x1)} ${r2(p.y + p.h)}`, role, dashed: true, width: "thin", cls: "xy-ann" });
      over.push({ k: "box", key: `${k}:m`, shape: "box", rect: { x: r2(x0), y: p.y + p.h - 5, w: r2(Math.max(2, x1 - x0)), h: 5 }, role, tone: null, cls: "xy-ann-mark" });
      const words = tagText(a.label, annValue(a, m)), cw = Math.min(p.w - 8, ctx.measure(words, "chip") * 1.15 + 24), cx = Math.max(p.x + 2, Math.min(p.x + p.w - cw - 2, x0 + 4)), cy = tagTop();
      over.push({ k: "chip", key: `${k}:c`, x: r2(cx + cw / 2), y: r2(cy + 14), words, role, cls: "xy-ann-chip" });
      to[i] = { box: { x: x0, y: p.y, w: Math.max(2, x1 - x0), h: p.h } };
      mk({ x: x0, y: p.y + p.h - 24, w: Math.max(24, x1 - x0), h: 24 });
    } else if (a.kind === "threshold" && a.y !== undefined) {
      const ax = a.axis === "y2" && f.scale.y2 ? "y2" : "y";
      const y1 = f.val(ax, a.y), y2 = a.y2 !== undefined ? f.val(ax, a.y2) : y1;
      const x0 = a.goal && a.from !== undefined ? Math.max(p.x, xOf(a.from) - half) : p.x, x1 = a.goal && a.to !== undefined ? Math.min(p.x + p.w, xOf(a.to) + half) : p.x + p.w;
      if (horizontal) return;
      if (a.y2 !== undefined) under.push({ k: "rect", key: `${k}:r`, rect: { x: r2(x0), y: r2(Math.min(y1, y2)), w: r2(x1 - x0), h: r2(Math.abs(y2 - y1)) }, fill: "soft", role, edge: "none", cls: "xy-ann-fill" });
      else if (a.fill === "above") under.push({ k: "rect", key: `${k}:r`, rect: { x: r2(x0), y: p.y, w: r2(x1 - x0), h: r2(Math.max(0, y1 - p.y)) }, fill: "soft", role, edge: "none", cls: "xy-ann-fill" });
      else if (a.fill === "below") under.push({ k: "rect", key: `${k}:r`, rect: { x: r2(x0), y: r2(y1), w: r2(x1 - x0), h: r2(Math.max(0, p.y + p.h - y1)) }, fill: "soft", role, edge: "none", cls: "xy-ann-fill" });
      over.push({ k: "path", key: `${k}:l`, d: `M${r2(x0)} ${r2(y1)}L${r2(x1)} ${r2(y1)}${a.y2 !== undefined ? `M${r2(x0)} ${r2(y2)}L${r2(x1)} ${r2(y2)}` : ""}`, role, dashed: true, width: "line", cls: "xy-ann" });
      const words = tagText(a.label, annValue(a, m)), top = Math.min(y1, y2), w = Math.min(p.w - 8, ctx.measure(words, "chip") * 1.15 + 24);
      const cx = Math.max(p.x, Math.min(p.x + p.w - w - 4, x1 - w - 4)), cy = top - 20 < p.y ? Math.max(y1, y2) + 3 : top - 20;
      over.push({ k: "chip", key: `${k}:c`, x: r2(cx + w / 2), y: r2(cy + 14), words, role, cls: "xy-ann-chip" });
      to[i] = a.y2 !== undefined ? { lines: [[[x0, y1], [x1, y1]], [[x0, y2], [x1, y2]]], box: { x: x0, y: Math.min(y1, y2), w: x1 - x0, h: Math.abs(y2 - y1) } } : { lines: [[[x0, y1], [x1, y1]]] };
      mk({ x: cx, y: cy, w, h: 18 });
    }
  });
  return { under, over, marks, to };
}

/** pass 19 TAGS (after B1, router lane): an annotation's tag never sits on the chart's data. A goal's, an event's, a range's or a ring's
 *  tag (a chip on its own line), a point's tag, a label's words and a note's pin are each checked after the data is drawn against every
 *  drawn thing: bars, candles, cells, points, markers, value words, series lines and outlines, filled shapes, another annotation's line,
 *  marks and tags (and on a radar its grid rings). One that touches any tries a fixed list of spots in a fixed order (along its own line, or
 *  round its point), at most a few hundred, each checked against bounds first. With none free it goes to the row of tags above the plot
 *  (`row`; the caller opens one when there is none: buildCartesian grows the chart), else to a coarse grid over the room (`grid`); a tag
 *  with no free spot at all stays and is reported (`placeTags` returns it), never moved onto data. */
type Pt = [number, number];
/** a drawn line: one subpath's points and their bounds; `fill`: a filled shape (its inside counts too) */
export interface Line { pts: Pt[]; box: Rect; fill?: boolean }
export interface Obstacles { lines: Line[]; boxes: Rect[]; cells: Rect[]; words?: Rect[]; grid?: Line[] } // (grid: the chart's grid lines, which a label's bare words keep off)
/** pass 20 ANNOT: what an annotation's tag points at: its line(s) (a goal, an event, a ring), its band's box, a point (a ring of radius r),
 *  or a cell (a heatmap or calendar cell a note marks; outlined when the pin sits away from it) */
export interface Target { lines?: Pt[][]; box?: Rect; pt?: { x: number; y: number; r: number }; cell?: Rect; marks?: Rect[] } // (marks: data a pointer never runs through)
/** a path's subpaths as polylines (curves and arcs as points) */
export const polysOf = (d: string): Pt[][] => {
  const t = d.match(/[MLHVCQAZ]|-?\d*\.?\d+(?:e-?\d+)?/gi) ?? [], all: Pt[][] = []; let out: Pt[] = [], i = 0, cmd = "", x = 0, y = 0, sx = 0, sy = 0;
  const push = (px: number, py: number) => { out.push([px, py]); x = px; y = py; };
  while (i < t.length) {
    if (/^[A-Za-z]$/.test(t[i])) { cmd = t[i++].toUpperCase(); if (cmd === "Z") { if (out.length) push(sx, sy); continue; } }
    if (cmd === "M") { if (out.length) all.push(out); out = []; push(Number(t[i++]), Number(t[i++])); sx = x; sy = y; cmd = "L"; }
    else if (cmd === "L") push(Number(t[i++]), Number(t[i++]));
    else if (cmd === "H") push(Number(t[i++]), y); else if (cmd === "V") push(x, Number(t[i++]));
    else if (cmd === "C") { const [x1, y1, x2, y2, x3, y3] = t.slice(i, i + 6).map(Number), x0 = x, y0 = y; i += 6; for (let s = 1; s <= 16; s++) { const u = s / 16, v = 1 - u; push(v * v * v * x0 + 3 * v * v * u * x1 + 3 * v * u * u * x2 + u * u * u * x3, v * v * v * y0 + 3 * v * v * u * y1 + 3 * v * u * u * y2 + u * u * u * y3); } }
    else if (cmd === "A") { const [rr, , , , sw, x3, y3] = t.slice(i, i + 7).map(Number), x0 = x, y0 = y; i += 7; const cx = (x0 + x3) / 2, cy = (y0 + y3) / 2, half = Math.hypot(x3 - x0, y3 - y0) / 2;
      // a half circle (a ring's arc) as 16 points round its centre; any other arc as its chord
      if (Math.abs(half - rr) < 1) { const a0 = Math.atan2(y0 - cy, x0 - cx), dir = sw ? 1 : -1; for (let q = 1; q <= 16; q++) { const u = a0 + (dir * Math.PI * q) / 16; push(cx + rr * Math.cos(u), cy + rr * Math.sin(u)); } } else push(x3, y3); }
    else if (cmd === "Q") { const [x1, y1, x2, y2] = t.slice(i, i + 4).map(Number), x0 = x, y0 = y; i += 4; for (let s = 1; s <= 12; s++) { const u = s / 12, v = 1 - u; push(v * v * x0 + 2 * v * u * x1 + u * u * x2, v * v * y0 + 2 * v * u * y1 + u * u * y2); } }
    else i++;
  }
  if (out.length) all.push(out);
  return all;
};
/** does a polyline come within m px of r */
export const nearRect = (pts: Pt[], r: Rect, m: number): boolean => {
  const x0 = r.x - m, y0 = r.y - m, x1 = r.x + r.w + m, y1 = r.y + r.h + m;
  for (let j = 1; j < pts.length; j++) {
    const [ax, ay] = pts[j - 1], [bx, by] = pts[j], dx = bx - ax, dy = by - ay; let u0 = 0, u1 = 1, ok = true;
    for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dy, ay - y0], [dy, y1 - ay]] as [number, number][]) {
      if (p === 0) { if (q < 0) { ok = false; break; } continue; }
      const s = q / p; if (p < 0) { if (s > u1) { ok = false; break; } if (s > u0) u0 = s; } else { if (s < u0) { ok = false; break; } if (s < u1) u1 = s; }
    }
    if (ok && u1 >= u0) return true;
  }
  return pts.length === 1 && pts[0][0] >= x0 && pts[0][0] <= x1 && pts[0][1] >= y0 && pts[0][1] <= y1;
};
const boundsOf = (pts: Pt[]): Rect => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }; };
const meet = (a: Rect, b: Rect, g = 2): boolean => a.x < b.x + b.w + g && b.x < a.x + a.w + g && a.y < b.y + b.h + g && b.y < a.y + a.h + g;
export const inPoly = (x: number, y: number, pts: Pt[]): boolean => { let c = false; for (let j = 0, k = pts.length - 1; j < pts.length; k = j++) { const [xa, ya] = pts[j], [xb, yb] = pts[k]; if (ya > y !== yb > y && x < ((xb - xa) * (y - ya)) / (yb - ya) + xa) c = !c; } return c; };
/** does a drawn line (or filled shape) touch r, m px round it; its bounds first */
export const lineHits = (l: Line, r: Rect, m: number): boolean => meet(l.box, r, m) && (nearRect(l.pts, r, m) || (!!l.fill && inPoly(r.x + r.w / 2, r.y + r.h / 2, l.pts)));
/** the box a small drawn thing takes (a chip, a dot, a mark, words, a bar); null for a path */
export function primBox(q: Prim, ctx: { measure: Ctx["measure"] }): Rect | null {
  if (q.k === "chip") { const w = ctx.measure(q.words, "chip") * 1.15 + 24; return { x: q.x - w / 2, y: q.y - 14, w, h: 18 }; }
  if (q.k === "dot") return { x: q.x - q.r, y: q.y - q.r, w: 2 * q.r, h: 2 * q.r };
  if (q.k === "rect" || q.k === "box") return q.rect;
  if (q.k === "text") { const f = funnelWordBox(q); if (f) return f; const w = Math.max(...q.lines.map((l) => ctx.measure(l, q.font))), x = q.anchor === "end" ? q.x - w : q.anchor === "middle" ? q.x - w / 2 : q.x; return { x, y: q.y - 11, w, h: 14 * q.lines.length }; }
  return null;
}
/** drawn things as obstacles: every path a line (a filled one, `fill: role`, with its inside), every rect, box, dot, chip and words a box;
 *  a heatmap's cells (keys h:) are also `cells` (a note's pin may sit inside the cell it marks) */
export function dataObstacles(prims: Prim[], ctx: { measure: Ctx["measure"] }): Obstacles {
  const lines: Line[] = [], boxes: Rect[] = [], cells: Rect[] = [], words: Rect[] = [];
  for (const q of prims) {
    if (q.k === "path") { for (const pts of polysOf(q.d)) if (pts.length) lines.push({ pts, box: boundsOf(pts), fill: q.fill === "role" || q.fill === "soft" }); continue; } // a filled shape, soft too (a funnel's stage, a radar's area): its inside
    const b = primBox(q, ctx); if (!b) continue;
    boxes.push(b); if (q.k === "rect" && /(^|:)h:/.test(q.key)) cells.push(b);
    if (q.k === "text") words.push(b); // pass 20 ANNOT: a pointer keeps off words
  }
  return { lines, boxes, cells, words };
}

interface Spot { r: Rect; set: () => void }
/** Place every annotation tag in `an` off the data (see above). `room`: where a tag may sit (the plot and its row band); `row`: the row band
 *  above the plot (its top and row count); `grid`: try a coarse grid over the room before giving up; `only`: the annotations to place.
 *  Moves prims and marks in place; returns the annotations whose tag found no free spot (left where they were). */
type PlaceOpt = { row?: { top: number; rows: number }; grid?: boolean; only?: (i: number) => boolean; to?: Record<number, Target> };
export function placeTags(an: { over: Prim[]; marks: { key: string; rect: Rect }[] }, data: Obstacles, room: Rect, ctx: { measure: Ctx["measure"] }, opt: PlaceOpt = {}): number[] {
  // pass 20 ANNOT: a tag whose pointer would have to run under another tag (pointOne leaves such a pointer out) is placed again first, nearest
  // the plot, where its way to its value is free; the layout with the fewest tags stuck or without a pointer wins (the first on a tie)
  const save = () => ({ over: an.over.slice(), marks: an.marks.slice() }), load = (x: ReturnType<typeof save>) => { an.over.splice(0, an.over.length, ...x.over); an.marks.splice(0, an.marks.length, ...x.marks); };
  const lost = (): number[] => { if (!opt.to) return []; for (const [j, t] of Object.entries(opt.to)) pointOne(an, Number(j), t, ctx); return an.over.filter((q) => /ca-hid/.test(q.cls ?? "")).map((q) => Number(/^ann:(\d+):/.exec(q.key)![1])); };
  // (a layout where a tag sits on another annotation's line or leader counts that tag as stuck)
  const clash = (): number[] => an.over.filter((q) => q.k === "chip" && /^ann:\d+:c$/.test(q.key)).flatMap((c) => {
    const i = /^ann:(\d+):/.exec(c.key)![1], b = primBox(c, ctx); if (!b) return [];
    const ls = dataObstacles(an.over.filter((q) => q.k === "path" && /^ann:\d+:l$/.test(q.key) && /^ann:(\d+):/.exec(q.key)![1] !== i), ctx).lines;
    return ls.some((l) => lineHits(l, b, 1)) ? [Number(i)] : [];
  });
  const once = (fst: number[]): number[] => { const st = placeOnce(an, data, room, ctx, opt, fst); return [...new Set([...st, ...clash()])]; };
  // (round 5: a pointer never runs through the data's marks, a candle's body or a bar: each target carries them, but not the one it is on)
  if (opt.to) for (const t of Object.values(opt.to)) if (!t.marks) {
    const own = (b: Rect) => (t.cell && meet(b, t.cell, 0)) || (t.box && meet(b, t.box, 0)) || (t.pt && t.pt.x >= b.x - t.pt.r && t.pt.x <= b.x + b.w + t.pt.r && t.pt.y >= b.y - t.pt.r && t.pt.y <= b.y + b.h + t.pt.r);
    t.marks = data.boxes.filter((b) => b.w > 0 && b.h > 0 && !own(b));
  }
  const snap = save();
  let stuck = once([]), hid = lost(), best = save(), first: number[] = [];
  for (let k = 0; k < 2 && hid.length; k++) {
    first = [...first, ...hid.filter((i) => !first.includes(i))];
    load(snap);
    const st = once(first), h = lost();
    if (st.length + h.length < stuck.length + hid.length) { stuck = st; hid = h; best = save(); }
  }
  // still without a pointer: the tag keeps the author's words whole and leaves its value to the dot on its line and the popover
  // ("Team target · 20" -> "Team target"; round 6: never cut with …, never the value alone: the 0.11.0 preview showed these words whole)
  // (round by round, up to three: a tag that loses its pointer to the shorter one is cut too)
  const cut: number[] = [];
  for (let k = 0, h = hid; k < 3 && h.length; k++) {
    load(snap);
    const short = (w: string) => { const at = w.lastIndexOf(" · "); return at > 0 && !w.slice(0, at).endsWith("…") ? w.slice(0, at) : w; };
    const more = h.filter((i) => !cut.includes(i) && an.over.some((q) => q.key === `ann:${i}:c` && q.k === "chip" && short(q.words) !== q.words));
    if (!more.length) break;
    cut.push(...more);
    an.over.forEach((q, n) => { const m = /^ann:(\d+):c$/.exec(q.key); if (m && q.k === "chip" && cut.includes(Number(m[1]))) an.over[n] = { ...q, words: short(q.words) }; });
    const st = once(first); h = lost();
    if (st.length + h.length < stuck.length + hid.length) { stuck = st; hid = h; best = save(); }
  }
  load(best);
  return stuck;
}
function placeOnce(an: { over: Prim[]; marks: { key: string; rect: Rect }[] }, data: Obstacles, room: Rect, ctx: { measure: Ctx["measure"] }, opt: PlaceOpt, first: number[]): number[] {
  const stuck: number[] = [];
  // pass 20 ANNOT: the tags with fewest spots first: a point's tag and a note's pin (round one place), then a label's words, then the tags
  // of events, ranges and bands (their pointer is fixed early), then plain goal lines (anywhere along their line); in each group by number
  const rank = (i: number): number => {
    const t = opt.to?.[i];
    if (t?.pt || t?.cell || an.over.some((q) => q.key === `ann:${i}:m` && q.k === "dot")) return 0;
    if (an.over.some((q) => q.key === `ann:${i}:t` && /ca-label/.test(q.cls ?? ""))) return 1;
    return t?.box ? 2 : t?.lines?.some((l) => l.length === 2 && Math.abs(l[0][0] - l[1][0]) < 0.5) ? 3 : 4;
  };
  const ids = [...new Set(an.over.map((q) => /^ann:(\d+):/.exec(q.key)?.[1]).filter((v): v is string => !!v))].map(Number).map((i) => [i, first.includes(i) ? -10 + first.indexOf(i) / 100 : rank(i)] as const).sort((a, b) => a[1] - b[1] || a[0] - b[0]).map(([i]) => i);
  const within = (r: Rect, b: Rect) => r.x >= b.x - 0.5 && r.y >= b.y - 0.5 && r.x + r.w <= b.x + b.w + 0.5 && r.y + r.h <= b.y + b.h + 0.5;
  const strip = opt.row ? { x: room.x, y: opt.row.top, w: room.w, h: opt.row.rows * ANN_ROW } : null, inRoom = (r: Rect) => within(r, room) || (!!strip && within(r, strip));
  // a tag not placed yet is in no one's way (it moves when its turn comes); its line and marks are
  // (one this call does not place, `only`, stays where it is: it counts as placed)
  const placed = new Set<number>(opt.only ? ids.filter((j) => !opt.only!(j)) : []);
  for (const j of placed) if (opt.to?.[j]) pointOne(an, j, opt.to[j], ctx); // (their pointers are in the way of the rest, as a placed tag's)
  const tagPrim = (q: Prim): boolean => /:(c|t|n)$/.test(q.key) || (/:m$/.test(q.key) && /ca-pin/.test(q.cls ?? "")) || (/:l$/.test(q.key) && /ca-leader/.test(q.cls ?? ""));
  for (const i of ids) {
    if (opt.only && !opt.only(i)) continue;
    const at = (s: string) => an.over.findIndex((q) => q.key === `ann:${i}:${s}`);
    const other = dataObstacles(an.over.filter((q) => { const n = /^ann:(\d+):/.exec(q.key)?.[1]; return n !== undefined && Number(n) !== i && (placed.has(Number(n)) || !tagPrim(q)); }), ctx);
    placed.add(i);
    // the way up from the top of an event's line not placed yet is kept for its pointer (a point's tag, a pin or a label, placed first, never covers it)
    const up = (x: number, top: number): Line => ({ pts: [[x, top], [x, room.y]], box: { x, y: room.y, w: 0, h: top - room.y } });
    const keep: Line[] = rank(i) > 1 ? [] : Object.entries(opt.to ?? {}).filter(([j]) => !placed.has(Number(j))).flatMap(([, t]) => [
      ...(t.lines ?? []).filter((l) => l.length === 2 && Math.abs(l[0][0] - l[1][0]) < 0.5 && Math.abs(l[0][1] - l[1][1]) > 1).map((l) => up(l[0][0], Math.min(l[0][1], l[1][1])))]);
    const mi = at("m"), dot = an.over[mi], ci = at("c"), chip = an.over[ci], ti = at("t"), text = an.over[ti], ni = at("n"), num = an.over[ni], li = at("l"), lead = an.over[li];
    const mk = an.marks.findIndex((q) => q.key === `ann:${i}`);
    let cur: Rect, home: Rect | undefined, own: Line[] = [], near: Spot[] = [], moveTo: (r: Rect) => void;
    // (a label's words have no chip behind them: a grid line would run through them, so they keep off it while a spot allows)
    const bare = !!(text && text.k === "text" && /ca-label/.test(text.cls ?? ""));
    const inside = (r: Rect, b: Rect) => r.x >= b.x && r.y >= b.y && r.x + r.w <= b.x + b.w && r.y + r.h <= b.y + b.h;
    let leadOf: ((r: Rect) => Pt[]) | null = null, leadAvoid: Rect[] = []; // a label's leader to words at r: it keeps off other annotations' tags too
    const clear = (r: Rect) => inRoom(r) && (!home || inside(r, home) || !meet(r, home, 0)) && !data.lines.some((l) => lineHits(l, r, 1)) && !data.boxes.some((b) => b !== home && meet(r, b))
      && !(leadOf && strict && leadAvoid.some((b) => nearRect(leadOf!(r), b, 1))) && !other.lines.some((l) => lineHits(l, r, 1)) && !other.boxes.some((b) => meet(r, b)) && !own.some((l) => lineHits(l, r, 0))
      && !ptrHits(r) && !keep.some((l) => lineHits(l, r, 1)) && !(bare && (strict || half) && (data.grid ?? []).some((l) => lineHits(l, r, 1)))
      && !(bare && dot && dot.k === "dot" && meet(r, { x: dot.x - 8, y: dot.y - 8, w: 16, h: 16 }, 0)); // (nor on their own dot)
    // pass 20 ANNOT: the pointer a spot needs (to its value) never runs over another annotation's tag or mark
    const tgt = opt.to?.[i], isPin = !!(dot && dot.k === "dot" && /ca-pin/.test(dot.cls ?? "") && num);
    // (strict: the pointer crosses no tag and no word; half: no other tag, it may pass a word of the chart's own, an axis name or scale number)
    let strict = true, half = false;
    function ptrHits(r: Rect): boolean {
      if ((!strict && !half) || !tgt || (chip?.k !== "chip" && !isPin)) return false;
      const pp = pointerFor(isPin ? { x: r.x + 1, y: r.y + 1, w: r.w - 2, h: r.h - 2 } : r, tgt, isPin, other.boxes); if (!pp) return false;
      const seg: Pt[] = [pp.s, pp.e];
      return [...other.boxes, ...(half ? [] : data.words ?? [])].some((b) => !meet(b, r, 0) && nearRect(seg, b, 1));
    }
    const ring = (x: number, y: number, w: number, h: number, ds: number[]): Rect[] => ds.flatMap((d) => [[0, -1], [0, 1], [1, 0], [-1, 0], [1, -1], [-1, -1], [1, 1], [-1, 1]].map(([dx, dy]) => { const k = dx && dy ? 0.75 : 1; return { x: x + dx * (d + w / 2) * k - w / 2, y: y + dy * (d + h / 2) * k - h / 2, w, h }; }));
    if (dot && dot.k === "dot" && /ca-pin/.test(dot.cls ?? "") && num && num.k === "text") {
      // a note's numbered pin: round its place, eight ways, a step further each round; inside the heatmap cell it marks it may sit on that cell
      const R = dot.r + 1; cur = { x: dot.x - R, y: dot.y - R, w: 2 * R, h: 2 * R };
      home = data.cells.find((b) => dot.x > b.x && dot.x < b.x + b.w && dot.y > b.y && dot.y < b.y + b.h && b.w >= 2 * R && b.h >= 2 * R);
      moveTo = (r) => { const nx = r.x + R, ny = r.y + R; an.over[mi] = { ...dot, x: r2(nx), y: r2(ny) }; an.over[ni] = { ...num, x: r2(nx), y: r2(ny + 4) }; if (mk >= 0) an.marks[mk] = { ...an.marks[mk], rect: { x: Math.max(0, nx - 12), y: Math.max(0, ny - 12), w: 24, h: 24 } }; };
      // (then above or below it and a little to one side: the gap over a calendar's month, beside its name)
      const side: Rect[] = [];
      for (const dy of [-18, -22, -26, -30, -34, -38, -42, -46, -52, 18, 26, 38, 52]) for (const dx of [0, 12, -12, 18, -18, 24, -24, 36, -36, 48, -48, 60, -60]) side.push({ x: dot.x + dx - R, y: dot.y + dy - R, w: 2 * R, h: 2 * R });
      near = [...ring(dot.x, dot.y, 2 * R, 2 * R, [8, 16, 26, 38, 52]), ...side, ...ring(dot.x, dot.y, 2 * R, 2 * R, [66, 80])].map((r) => ({ r, set: () => moveTo(r) }));
    } else if (text && text.k === "text" && /ca-label/.test(text.cls ?? "") && dot && dot.k === "dot" && lead && lead.k === "path") {
      // a label's words: the four corners round its dot, a step further each round; the leader follows
      // (its words' width with room to spare: a browser's face can run 8% wider than the measure; the checker found them on their own dot)
      const w = ctx.measure(text.lines[0] ?? "", text.font) * 1.2, x = dot.x, y = dot.y;
      const boxAt = (right: boolean, tx: number, ty: number): Rect => ({ x: right ? tx - 2 : tx - w - 2, y: ty - 14, w: w + 4, h: 20 });
      const put = (right: boolean, tx: number, ty: number) => { const r = boxAt(right, tx, ty), up = ty < y; an.over[ti] = { ...text, x: r2(tx), y: r2(ty), anchor: right ? "start" : "end" }; an.over[li] = { ...lead, d: `M${r2(x)} ${r2(y)}L${r2(tx + (right ? -3 : 3))} ${r2(ty + (up ? 4 : -9))}` }; if (mk >= 0) { const x0 = Math.min(r.x, x - 12), y0 = Math.min(r.y, y - 12); an.marks[mk] = { ...an.marks[mk], rect: { x: Math.max(0, x0), y: Math.max(0, y0), w: Math.max(r.x + r.w, x + 12) - x0, h: Math.max(r.y + r.h, y + 12) - y0 } }; } };
      cur = boxAt(text.anchor === "start", text.x, text.y);
      // (not a dot it starts in: two labels on one point share their dot, each leader starts in the other's)
      leadAvoid = other.boxes.filter((b) => !(x >= b.x - 1 && x <= b.x + b.w + 1 && y >= b.y - 1 && y <= b.y + b.h + 1));
      leadOf = (r) => { const right = r.x + 2 >= x, up = r.y + 14 < y, tx = right ? r.x + 2 : r.x + r.w - 2, ty = r.y + 14; return [[x, y], [tx + (right ? -3 : 3), ty + (up ? 4 : -9)]]; };
      for (const d of [20, 32, 44, 56, 68]) for (const [right, up] of [[true, true], [false, true], [true, false], [false, false]] as [boolean, boolean][]) { const tx = right ? x + d : x - d, ty = up ? y - d : y + d + 4; near.push({ r: boxAt(right, tx, ty), set: () => put(right, tx, ty) }); }
      moveTo = (r) => { const right = r.x + 2 >= x; put(right, right ? r.x + 2 : r.x + r.w - 2, r.y + 14); };
    } else if (chip && chip.k === "chip") {
      const b = primBox(chip, ctx)!, w = Math.min(b.w, room.w - 4), h = 18; cur = { x: chip.x - w / 2, y: chip.y - 14, w, h };
      const inX = (x: number) => Math.max(room.x + 2, Math.min(room.x + room.w - w - 2, x));
      const point = dot && dot.k === "dot" ? dot : null, curMark = mk >= 0 ? an.marks[mk].rect : null;
      moveTo = (r) => {
        an.over[ci] = { ...chip, x: r2(r.x + w / 2), y: r2(r.y + 14) };
        if (mk < 0) return;
        if (point) { const x0 = Math.min(r.x, point.x - 12), y0 = Math.min(r.y, point.y - 12); an.marks[mk] = { ...an.marks[mk], rect: { x: Math.max(0, x0), y: Math.max(0, y0), w: Math.max(r.x + r.w, point.x + 12) - x0, h: Math.max(r.y + h, point.y + 12) - y0 } }; }
        else if (curMark && curMark.h === h) an.marks[mk] = { ...an.marks[mk], rect: { x: r.x, y: r.y, w, h } }; // a mark that was the tag's own box follows it
      };
      if (point) {
        // a point's tag: above, below, right, left of its ring, a step further each round
        for (const d of [0, 8, 16, 24, 36, 50]) near.push(...[{ x: inX(point.x - w / 2), y: point.y - 26 - d }, { x: inX(point.x - w / 2), y: point.y + 12 + d }, { x: inX(point.x + 12 + d), y: point.y - 9 }, { x: inX(point.x - 12 - d - w), y: point.y - 9 }].map((p) => ({ r: { ...p, w, h }, set: () => moveTo({ ...p, w, h }) })));
      } else if (lead && lead.k === "path") {
        // a tag on its own line (a goal, an event or range on a sideways chart, a radar's ring): along the line, above, below, right or
        // left of it, nearest its place first; it never crosses its own line
        own = polysOf(lead.d).filter((p) => p.length > 1).map((pts) => ({ pts, box: boundsOf(pts) }));
        const segs = own.flatMap((l) => l.pts.slice(1).map((p, j) => [l.pts[j], p] as [Pt, Pt])), len = segs.reduce((s, [a, c]) => s + Math.hypot(c[0] - a[0], c[1] - a[1]), 0);
        const samples: Pt[] = [];
        for (let n = 0; n <= 24 && len > 0; n++) { let t = (len * n) / 24; for (const [a, c] of segs) { const l = Math.hypot(c[0] - a[0], c[1] - a[1]); if (t <= l + 1e-6) { const u = l ? t / l : 0; samples.push([a[0] + (c[0] - a[0]) * u, a[1] + (c[1] - a[1]) * u]); break; } t -= l; } }
        const cands = samples.flatMap(([sx, sy]) => [{ x: inX(sx - w / 2), y: sy - 20 }, { x: inX(sx - w / 2), y: sy + 3 }, { x: inX(sx + 4), y: sy - 9 }, { x: inX(sx - w - 4), y: sy - 9 }]);
        const dist = (p: { x: number; y: number }) => Math.abs(p.x - cur.x) + 3 * Math.abs(p.y - cur.y);
        near = cands.map((p, n) => [p, n] as const).sort((a, c) => dist(a[0]) - dist(c[0]) || a[1] - c[1]).map(([p]) => ({ r: { ...p, w, h }, set: () => moveTo({ ...p, w, h }) }));
      } else near = ring(chip.x, chip.y - 5, w, h, [8, 20, 34]).map((r) => ({ r, set: () => moveTo(r) }));
    } else continue;
    // a spot whose pointer runs over no other tag first (by the tag's place, then the margins), then any spot clear of the data
    const nearBy = (): (() => void) | null => { if (clear(cur)) return () => {}; const hit = near.find((q) => clear(q.r)); return hit ? hit.set : null; };
    // the margin: the row band above the plot (at most 40 spots a row), pass 20 ANNOT: nearest the place the tag points at first (a cell's
    // left edge, the gap its pointer runs down), so its pointer is short and straight
    const margin = (): Rect | null => {
      let far: Rect | null = null, row: Rect | null = null;
      if (opt.row?.rows) {
        const aim = aimX(opt.to?.[i], cur), step = Math.max(8, room.w / 40), xs: number[] = [];
        for (let x = room.x + room.w - cur.w - 2; x >= room.x; x -= step) xs.push(x);
        xs.push(Math.max(room.x, Math.min(room.x + room.w - cur.w - 2, aim - cur.w / 2)));
        const order = xs.map((x, n) => [x, n] as const).sort((a, c) => Math.abs(a[0] + cur.w / 2 - aim) - Math.abs(c[0] + cur.w / 2 - aim) || a[1] - c[1]).map(([x]) => x);
        // the row nearest the plot first: a tag higher up then has its pointer run past the lower rows' tags, never under a later one
        for (let r0 = opt.row.rows - 1; r0 >= 0 && !far; r0--) for (const x of order) { const r = { x, y: opt.row.top + r0 * ANN_ROW + 1, w: cur.w, h: cur.h }; if (clear(r)) { far = r; break; } }
      }
      // and a coarse grid over the room (at most 16 x 16 spots), nearest the tag's place first; pass 20 ANNOT: the nearer of the two to what
      // the tag points at wins (the row on a tie): a calendar's pin in the gap over its month, not over the first month
      row = far; far = null;
      if (opt.grid) {
        const gx = Math.max(8, room.w / 16), gy = Math.max(8, room.h / 16), cs: Rect[] = [];
        for (let y = room.y; y + cur.h <= room.y + room.h + 0.5; y += gy) for (let x = room.x; x + cur.w <= room.x + room.w + 0.5; x += gx) cs.push({ x, y, w: cur.w, h: cur.h });
        // pass 20 ANNOT: nearest what the tag points at (its pointer shortest), else nearest the tag's place
        const d = (r: Rect) => { if (!tgt) return Math.hypot(r.x - cur.x, r.y - cur.y); const pp = pointerFor(r, tgt, isPin); return pp ? Math.hypot(pp.e[0] - pp.s[0], pp.e[1] - pp.s[1]) : 0; };
        far = cs.map((r, n) => [r, n] as const).sort((a, c) => d(a[0]) - d(c[0]) || a[1] - c[1]).map(([r]) => r).find(clear) ?? null;
      }
      if (!row || !far) return row ?? far;
      const reach = (r: Rect): number => { if (!tgt) return Math.hypot(r.x - cur.x, r.y - cur.y); const pp = pointerFor(r, tgt, isPin, other.boxes); return pp ? Math.hypot(pp.e[0] - pp.s[0], pp.e[1] - pp.s[1]) : 0; };
      return reach(far) < reach(row) - 8 ? far : row;
    };
    // in turn: by its place, then the margins, with a clean pointer; then (last tries) the same where its pointer or leader may pass under a tag
    let set = nearBy(), far: Rect | null = null;
    const lax = (!!tgt || !!leadOf) && !!opt.grid; // (only once the caller has opened its rows: a free row first)
    if (!set) far = margin();
    if (!set && !far && lax) { strict = false; half = true; set = nearBy(); if (!set) far = margin(); half = false; if (!set && !far) { set = nearBy(); if (!set) far = margin(); } strict = true; }
    if (set) { set(); if (tgt) pointOne(an, i, tgt, ctx); continue; }
    if (far) moveTo(far); else stuck.push(i);
    if (tgt) pointOne(an, i, tgt, ctx);
  }
  return stuck;
}
/** the x a tag in the row band above the plot aims for: a cell's left edge (the gap between columns), a point's x, the nearest x of its
 *  line or band to where the tag was */
function aimX(t: Target | undefined, cur: Rect): number {
  const c = cur.x + cur.w / 2;
  if (!t) return c;
  if (t.cell) return t.cell.x;
  if (t.pt) return t.pt.x;
  const xs = [...(t.lines ?? []).flat().map((q) => q[0]), ...(t.box ? [t.box.x, t.box.x + t.box.w] : [])];
  return xs.length ? Math.max(Math.min(...xs), Math.min(Math.max(...xs), c)) : c;
}
const GAP = 7;
const clampTo = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
/** the point of r nearest (px, py), and how far it is */
const toRect = (px: number, py: number, r: Rect): { x: number; y: number; d: number } => { const x = clampTo(px, r.x, r.x + r.w), y = clampTo(py, r.y, r.y + r.h); return { x, y, d: Math.hypot(px - x, py - y) }; };
/** pass 20 ANNOT: every annotation's tag visibly points at the value or range it means. A tag that does not touch its place (more than
 *  7 px off it: moved off the data, or into the row band above the plot) gets a short pointer in its own colour, drawn under the tag: from
 *  the tag to the nearest point of its line (with a dot there: the value), of its band (a dot on the band's edge), to the ring round its
 *  point, or to the cell a note marks (the cell then gets an outline in that colour). A label's words have their own leader already.
 *  `skip`: annotations left alone (another lane's charts). Adds prims `ann:<i>:p` (pointer), `ann:<i>:pd` (its dot), `ann:<i>:po` (a cell's outline). */
export function pointTags(an: { over: Prim[]; to?: Record<number, Target> }, ctx: { measure: Ctx["measure"] }, skip?: (i: number) => boolean): void {
  if (!an.to) return;
  for (const [is, t] of Object.entries(an.to)) { const i = Number(is); if (!skip?.(i)) pointOne(an, i, t, ctx); }
}
/** round 7 ANNOT, a phone held upright: a pointer is drawn only when it is short and clean. One that crosses or runs along (within 3 px)
 *  another annotation's line (a band's dashed edge, a goal line, an event's dashed marker) or another pointer (within 4.5 px it reads as a doubled line), or passes through a mark
 *  (a bar, a candle's body) or a dot, is left out: the tag's words stay whole and the dot or ring in its colour marks the value, as 0.11.0's
 *  preview did. Pointers are checked in order, so of two that cross the first one stays. */
export function cleanPointers(an: { over: Prim[] }, data: Obstacles): void {
  type Seg = [Pt, Pt];
  const segsOf = (d: string): Seg[] => polysOf(d).flatMap((pl) => pl.slice(1).map((q, n) => [pl[n] as Pt, q as Pt] as Seg));
  const dist = (p: Pt, [a, b]: Seg) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0; return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
  const num = (k: string) => /^ann:(\d+):/.exec(k)?.[1];
  for (let n = 0; n < an.over.length; n++) {
    const q = an.over[n];
    if (q.k !== "path" || !/^ann:\d+:p$/.test(q.key) || /ca-hid/.test(q.cls ?? "")) continue;
    const seg = segsOf(q.d)[0]; if (!seg) continue;
    const [[sx, sy], [ex, ey]] = seg, len = Math.hypot(ex - sx, ey - sy); if (len < 1) continue;
    const i = num(q.key)!;
    const lines = an.over.filter((o) => o.k === "path" && num(o.key) !== undefined && num(o.key) !== i && (/:l$/.test(o.key) || (/:p$/.test(o.key) && !/ca-hid/.test(o.cls ?? "")))).flatMap((o) => segsOf((o as Extract<Prim, { k: "path" }>).d));
    const dots = an.over.filter((o) => o.k === "dot" && num(o.key) !== i && o.r > 0 && !/ca-pin/.test(o.cls ?? "")) as Extract<Prim, { k: "dot" }>[];
    const own = (b: Rect) => ex >= b.x - 2 && ex <= b.x + b.w + 2 && ey >= b.y - 2 && ey <= b.y + b.h + 2;
    const marks = data.boxes.filter((b) => b.w > 0 && b.h > 0 && !own(b));
    let near = 0, along = 0, bad = false;
    for (let t = 1; t <= len - 3 && !bad; t += 1) { // (the last 3 px reach the value: its own line, and whatever meets it there)
      const p: Pt = [sx + ((ex - sx) * t) / len, sy + ((ey - sy) * t) / len];
      const d = Math.min(Infinity, ...lines.map((l) => dist(p, l)));
      if (d < 1) bad = true; else if ((d < 4.5 && ++near > 6) || (d < 6 && ++along > 20)) bad = true; // (a long run 6 px off still reads doubled) // (3 px, and the eye reads up to 4.5 as a doubled line: the review saw 3.5)
      if (dots.some((o) => Math.hypot(o.x - p[0], o.y - p[1]) < o.r + 1.5)) bad = true;
      if (marks.some((b) => p[0] > b.x + 1 && p[0] < b.x + b.w - 1 && p[1] > b.y + 1 && p[1] < b.y + b.h - 1)) bad = true;
    }
    if (bad) an.over[n] = { ...q, d: `M${r2(ex)} ${r2(ey)}L${r2(ex)} ${r2(ey)}`, cls: `${q.cls ?? ""} ca-hid ca-clean`.trim() }; // (ca-clean: left out for its looks, not for room: the rows above the plot do not grow for it)
  }
}
/** pass 21: a chip in the rows above the plot that ends up 3 px over a bar reaching the plot's top reads as resting on it: it moves up to 4 px
 *  off when nothing is there, its pointer's start with it (still under the chip). Run last, once the layout and its pointers are chosen: moving
 *  the rows themselves changed which tags fit (a note's pin lost its place by Thu at 390) */
export function liftChips(an: { over: Prim[] }, data: Obstacles, band: { top: number; bottom: number } | undefined, ctx: { measure: Ctx["measure"] }): void {
  if (!band) return;
  for (let n = 0; n < an.over.length; n++) {
    const q = an.over[n]; if (q.k !== "chip" || !/^ann:\d+:c$/.test(q.key)) continue;
    const b = primBox(q, ctx); if (!b || b.y + b.h > band.bottom + 0.5) continue; // (the rows' chips only)
    const gap = Math.min(Infinity, ...data.boxes.filter((d) => d.x < b.x + b.w && d.x + d.w > b.x && d.y >= b.y + b.h - 0.5).map((d) => d.y - (b.y + b.h)));
    if (!(gap < 4)) continue;
    const dy = 4 - gap, up = { ...b, y: b.y - dy };
    if (up.y < band.top - 0.5 || an.over.some((o, m) => m !== n && /^ann:\d+:(c|m|t|n)$/.test(o.key) && (() => { const r = primBox(o, ctx); return !!r && meet(up, r, 0); })())) continue;
    an.over[n] = { ...q, y: r2(q.y - dy) };
    const i = /^ann:(\d+):/.exec(q.key)![1], pi = an.over.findIndex((o) => o.key === `ann:${i}:p`), p = an.over[pi];
    if (p && p.k === "path") { const m = /^M([\d.-]+) ([\d.-]+)L([\d.-]+) ([\d.-]+)$/.exec(p.d); if (m && (m[1] !== m[3] || m[2] !== m[4]) && Number(m[2]) >= b.y - 1.5 && Number(m[2]) <= b.y + b.h + 1.5 && !/ca-hid/.test(p.cls ?? "")) an.over[pi] = { ...p, d: `M${m[1]} ${r2(Number(m[2]) - dy)}L${m[3]} ${m[4]}` }; } // (a pointer of no length, a tag on its line, stays)
  }
}
/** the tag of annotation i: its chip, else its numbered pin */
const tagAt = (over: Prim[], i: number): number => { const ci = over.findIndex((q) => q.key === `ann:${i}:c` && q.k === "chip"); return ci >= 0 ? ci : over.findIndex((q) => q.key === `ann:${i}:m` && q.k === "dot" && /ca-pin/.test(q.cls ?? "")); };
/** the pointer from a tag at B (`pin`: a round pin) to its target: from the tag's edge to the target's nearest point (`dot`: a line or band,
 *  a dot goes there), or null when the tag touches its target (7 px or less). Of the points about as near (a line under a wide tag), the one
 *  whose pointer runs past every box in `avoid` (other tags) wins, then the one nearest the tag's middle; a pointer a little longer (up to
 *  40 px more) that runs past them beats a short one under another tag. */
type Ptr = { s: Pt; e: Pt; dot: boolean } | null;
/** (the same question is asked many times while tags are placed: the answers are kept per target, by the tag's box and what it avoids) */
const ptrMemo = new WeakMap<Target, Map<string, Ptr>>();
const rk = (r: Rect) => `${Math.round(r.x * 4)},${Math.round(r.y * 4)},${Math.round(r.w * 4)},${Math.round(r.h * 4)}`;
export function pointerFor(B: Rect, t: Target, pin = false, avoid: Rect[] = []): Ptr {
  let m = ptrMemo.get(t); if (!m) { m = new Map(); ptrMemo.set(t, m); }
  const key = `${rk(B)}|${+pin}|${avoid.map(rk).join(";")}`, had = m.get(key);
  if (had !== undefined) return had;
  const out = pointerOf(B, t, pin, avoid); m.set(key, out); return out;
}
function pointerOf(B: Rect, t: Target, pin: boolean, avoid0: Rect[]): Ptr {
  const avoid = t.marks?.length ? [...avoid0, ...t.marks] : avoid0; // (round 5: nor through a candle's body or a bar)
  const bx = B.x + B.w / 2, by = B.y + B.h / 2, inset = Math.min(9, B.w / 2);
  const cands: { x: number; y: number; d: number; dot: boolean }[] = [];
  if (t.cell) { const q = toRect(bx, by, t.cell), cx = q.x <= t.cell.x + t.cell.w / 2 ? t.cell.x : t.cell.x + t.cell.w, cy = q.y <= t.cell.y + t.cell.h / 2 ? t.cell.y : t.cell.y + t.cell.h; cands.push({ x: cx, y: cy, d: toRect(cx, cy, B).d, dot: false }); }
  else if (t.pt) { const s0 = toRect(t.pt.x, t.pt.y, B), u = s0.d > 1e-6 ? t.pt.r / s0.d : 0; cands.push({ x: t.pt.x + (s0.x - t.pt.x) * u, y: t.pt.y + (s0.y - t.pt.y) * u, d: Math.max(0, s0.d - t.pt.r), dot: false }); }
  else {
    if (t.box) { const s0 = toRect(bx, by, t.box), q = toRect(s0.x, s0.y, B); if (q.d <= GAP || (bx >= t.box.x && bx <= t.box.x + t.box.w && by >= t.box.y && by <= t.box.y + t.box.h)) return null; cands.push({ x: s0.x, y: s0.y, d: q.d, dot: true });
      // (and along the band's top and bottom edges: a pointer may land anywhere on it, where it passes no tag)
      const bb = t.box; for (let x = bb.x; x <= bb.x + bb.w + 0.01; x += 6) for (const y of [bb.y, bb.y + bb.h]) cands.push({ x: Math.min(x, bb.x + bb.w), y, d: toRect(Math.min(x, bb.x + bb.w), y, B).d, dot: true }); }
    for (const pl of t.lines ?? []) for (let j = 1; j < pl.length; j++) {
      const [ax, ay] = pl[j - 1], [cx, cy] = pl[j], n = Math.max(1, Math.ceil(Math.hypot(cx - ax, cy - ay) / 4));
      for (let k = 0; k <= n; k++) { const x = ax + ((cx - ax) * k) / n, y = ay + ((cy - ay) * k) / n; cands.push({ x, y, d: toRect(x, y, B).d, dot: true }); }
    }
  }
  if (!cands.length) return null;
  const minD = Math.min(...cands.map((c) => c.d));
  if (minD <= GAP) return null;
  // it starts on the tag's edge (no line runs under a tag): a pin's rim toward the target; a chip's top or bottom (its straight part), or its end
  const startOf = (c: { x: number; y: number }): Pt => {
    // (1 px out from the edge: the line meets the tag, it never runs into it)
    if (pin) { const d = Math.hypot(c.x - bx, c.y - by) || 1; return [bx + ((c.x - bx) / d) * (B.w / 2 + 1), by + ((c.y - by) / d) * (B.h / 2 + 1)]; }
    if (c.y >= B.y + B.h || c.y <= B.y) return [clampTo(c.x, B.x + inset, B.x + B.w - inset), c.y >= B.y + B.h ? B.y + B.h + 1 : B.y - 1];
    return [c.x < bx ? B.x - 1 : B.x + B.w + 1, by];
  };
  const freeFrom = (st: Pt, c: { x: number; y: number }): boolean => { const seg: Pt[] = [st, [c.x, c.y]]; return !avoid.some((b) => !meet(b, B, 0) && nearRect(seg, b, 3)); }; // (3 px: its end dot too)
  const free = (c: { x: number; y: number }): boolean => freeFrom(startOf(c), c);
  const mid = (c: { x: number; y: number }) => Math.hypot(c.x - bx, c.y - by);
  const pick = (xs: typeof cands) => xs.map((c, n) => [c, n] as const).sort((a, b) => mid(a[0]) - mid(b[0]) || a[1] - b[1])[0]?.[0];
  const near = cands.filter((c) => c.d <= minD + 2), ok = avoid.length ? near.filter(free) : near;
  // (then the nearest that runs past every other tag, at most 60 px further: a longer pointer, never one under a tag)
  const byD = (xs: typeof cands) => xs.map((c, n) => [c, n] as const).sort((p, q) => p[0].d - q[0].d || p[1] - q[1])[0]?.[0];
  const best = (ok.length ? pick(ok) : avoid.length ? pick(cands.filter((c) => c.d <= minD + 40 && free(c))) ?? byD(cands.filter((c) => c.d <= minD + 60 && free(c))) : undefined);
  if (best) return { s: startOf(best), e: [best.x, best.y], dot: best.dot };
  // none straight off the tag runs past the other tags: one slanting from a corner of the tag (the shortest such), else the nearest
  if (avoid.length && !pin) {
    let slant: { s: Pt; c: (typeof cands)[number]; d: number } | null = null;
    for (const c of cands.filter((q) => q.d <= minD + 60)) { // (never far: a tag points at its value from close by)
      const ys = c.y >= B.y + B.h ? [B.y + B.h + 1] : c.y <= B.y ? [B.y - 1] : [];
      for (const y of ys) for (const x of [B.x + inset, B.x + B.w - inset]) { const st: Pt = [x, y], d = Math.hypot(c.x - x, c.y - y); if ((!slant || d < slant.d) && freeFrom(st, c)) slant = { s: st, c, d }; }
    }
    if (slant) return { s: slant.s, e: [slant.c.x, slant.c.y], dot: slant.c.dot };
  }
  const nb = pick(near)!;
  return { s: startOf(nb), e: [nb.x, nb.y], dot: nb.dot };
}
/** the boxes of every other annotation's tag and marks (a pointer runs past them) */
/** the boxes of every other annotation's tag (its chip, label words or pin, with its number) */
const tagBoxes = (over: Prim[], i: number, ctx: { measure: Ctx["measure"] }): Rect[] => over.flatMap((q) => { const m = /^ann:(\d+):(c|t|m|n)$/.exec(q.key); if (!m || Number(m[1]) === i || (m[2] === "t" && !/ca-label/.test(q.cls ?? "")) || (m[2] === "m" && !/ca-pin/.test(q.cls ?? ""))) return []; const b = primBox(q, ctx); return b ? [b] : []; });
const otherBoxes = (over: Prim[], i: number, ctx: { measure: Ctx["measure"] }): Rect[] => over.filter((q) => q.key.startsWith("ann:") && !q.key.startsWith(`ann:${i}:`) && q.k !== "path").map((q) => primBox(q, ctx)).filter((r): r is Rect => !!r);
/** draw (again) annotation i's pointer: its old one goes, a new one goes in under its tag. Its keys are there on every step (a step glides,
 *  keys never come and go): a tag touching its target has a pointer of no length (M and L at one point, so a step glides it), hidden under the tag, a dot of radius 0, a cell
 *  outline of no size */
export function pointOne(an: { over: Prim[] }, i: number, t: Target, ctx: { measure: Ctx["measure"] }): void {
  for (let j = an.over.length - 1; j >= 0; j--) if (/^ann:\d+:p[do]?$/.test(an.over[j].key) && an.over[j].key.startsWith(`ann:${i}:p`)) an.over.splice(j, 1);
  const ti = tagAt(an.over, i); if (ti < 0) return;
  const tag = an.over[ti], pin = tag.k === "dot", B = tag.k === "dot" ? { x: tag.x - tag.r, y: tag.y - tag.r, w: 2 * tag.r, h: 2 * tag.r } : primBox(tag, ctx)!;
  const pp = pointerFor(B, t, pin, otherBoxes(an.over, i, ctx)), mid: Pt = [B.x + B.w / 2, B.y + B.h / 2];
  // a pointer that would still run under another tag (a narrow phone, a stack of wide tags) is left out: the marker on the value stays (its
  // dot, the point's ring, the cell's outline, in the tag's colour) and the tag's words name the value; labels never sit on lines
  const hid = !!pp && tagBoxes(an.over, i, ctx).some((b) => nearRect([pp.s, pp.e], b, 0));
  const un = (/ca-un/.test(tag.cls ?? "") ? " ca-un" : "") + (pin ? " ca-to-pin" : ""), role = tag.role ?? null, [sx, sy] = pp?.s ?? mid;
  let [ex, ey] = pp?.e ?? mid;
  // (round 6: a goal line's dot left without its pointer moves along its line, nearest the tag, off the bars: it marks the value in the open)
  if (hid && t.marks?.length) {
    const flat = t.lines?.find((l) => l.length === 2 && Math.abs(l[0][1] - l[1][1]) < 0.5 && Math.abs(l[0][1] - ey) < 0.5);
    const off = (x: number) => !t.marks!.some((m) => x >= m.x - 4 && x <= m.x + m.w + 4 && ey >= m.y - 4 && ey <= m.y + m.h + 4);
    if (flat && !off(ex)) {
      const lo = Math.min(flat[0][0], flat[1][0]) + 3, hi = Math.max(flat[0][0], flat[1][0]) - 3;
      for (let d = 1; d < hi - lo; d++) { const xs = [ex + d, ex - d].filter((x) => x >= lo && x <= hi && off(x)); if (xs.length) { ex = xs[0]; break; } }
    }
  }
  const add: Prim[] = [{ k: "path", key: `ann:${i}:p`, d: pp && !hid ? `M${r2(sx)} ${r2(sy)}L${r2(ex)} ${r2(ey)}` : `M${r2(ex)} ${r2(ey)}L${r2(ex)} ${r2(ey)}`, role, width: "thin", cls: `ca-pointer${un}${hid ? " ca-hid" : ""}` }];
  if (!t.cell && !t.pt) add.push({ k: "dot", key: `ann:${i}:pd`, x: r2(ex), y: r2(ey), r: pp ? 2.5 : 0, role, cls: `ca-pointer-dot${un}` });
  if (t.cell) add.push({ k: "rect", key: `ann:${i}:po`, rect: pp ? { x: r2(t.cell.x - 1), y: r2(t.cell.y - 1), w: r2(t.cell.w + 2), h: r2(t.cell.h + 2) } : { x: r2(t.cell.x + t.cell.w / 2), y: r2(t.cell.y + t.cell.h / 2), w: 0, h: 0 }, fill: "none", role, edge: "role", r: 3, cls: `ca-pointer-cell${un}` });
  an.over.splice(ti, 0, ...add);
}

/** pass 19 TAGS: an event line's foot mark (the diamond at the plot's base) never covers a bar, a point or a line: on data it moves just under
 *  the axis line (`base`), into the tick band, when no axis word is there; else it is left out (its line and its tag stay). Free: it stays. */
export function footMarksOff(over: Prim[], data: Obstacles, words: Rect[], base: number, ctx: { measure: Ctx["measure"] }): Prim[] {
  // one after another: a diamond already moved (or kept) is in the next one's way (two events at one x moved to one spot)
  const cur: (Prim | null)[] = [...over];
  cur.forEach((q, i) => {
    if (!q || q.k !== "box" || q.shape !== "diamond" || !/xy-ann-mark/.test(q.cls ?? "")) return;
    // (another annotation's line, marks and tags count too: an event next to a range's edge)
    const own = q.key.replace(/:m$/, ":"), other = dataObstacles(cur.filter((o): o is Prim => !!o && o.key.startsWith("ann:") && !o.key.startsWith(own)), ctx);
    const on = (r: Rect) => [data, other].some((d) => d.boxes.some((b) => meet(r, b, 0)) || d.lines.some((l) => lineHits(l, r, 0)));
    if (!on(q.rect)) return;
    const r = { ...q.rect, y: base + 2 };
    cur[i] = !on(r) && !words.some((b) => meet(r, b, 0)) ? { ...q, rect: r } : null;
  });
  return cur.filter((q): q is Prim => !!q);
}
/** the old xy drawers' entry (category, others): a goal's tag keeps off the data drawn, the row band above the plot as its margin */
export function tagsOffData<K extends { key: string; rect: Rect }>(m: XyModel, f: Frame, ctx: Ctx, an: { over: Prim[]; marks: K[] }, data: Prim[]): void {
  const p = f.plot, a = f.annH ?? 0;
  // (what the old drawers pass also holds the frame's grid, axis words and key, and the annotations' own bands: those are not data)
  const drawn = data.filter((q) => !q.key.startsWith("key:") && !q.key.startsWith("ann:") && !/xy-(grid|axis|tick|cat|title|key)/.test(q.cls ?? "")), obs = dataObstacles(drawn, ctx);
  const words = data.filter((q) => q.k === "text" && /xy-(tick|cat)/.test(q.cls ?? "")).map((q) => primBox(q, ctx)!);
  an.over.splice(0, an.over.length, ...footMarksOff(an.over, obs, words, p.y + p.h, ctx));
  placeTags(an, obs, { x: p.x, y: p.y - a, w: p.w, h: p.h + a }, ctx, { only: (i) => m.anns[i]?.kind === "threshold", row: a ? { top: p.y - a, rows: Math.round(a / ANN_ROW) } : undefined, grid: true, to: (an as { to?: Record<number, Target> }).to });
  pointTags(an as { over: Prim[]; to?: Record<number, Target> }, ctx);
  if (ctx.phone && p.x + p.w < 480) cleanPointers(an, obs); // (round 7, as the core's entry: a phone held upright)
  liftChips(an, obs, a ? { top: p.y - a, bottom: p.y } : undefined, ctx); // (pass 21, as the core's entry)
}

/** a value as a popover shows it */
export const valueText = (m: XyModel, v: number, axis: "x" | "y" | "y2" = "y"): string => fullText(v, m.ax[axis].format, m.ax[axis].currency);
export const catTitle = (m: XyModel, i: number): string => m.x[i] ?? "";
export { keyOf };

/** the class a mark gets when the step lights some categories: the lit ones `xy-lit`, the rest `xy-dim` */
export const litCls = (ctx: { lit?: string[] }, cat: string): string => (ctx.lit?.length ? (ctx.lit.includes(cat) ? " xy-lit" : " xy-dim") : "");

/** the lines of a category's card as rows (p21g TIPS): a colour dot by the series' role, the name left, the value right. A line is
 *  `{ s, v }` (the series index and "Name: value": the dot is that series' own, so two series with one name keep their tones) or a plain
 *  "name: value" string (a candle's words, no dot). A line that is not "name: value" (or no lines) leaves the card's text as it was (undefined). */
/** pass 21h: a line, an area or a point series is drawn in the family's edge colour (a thin line needs 3:1), so its card's dot is the edge colour too; a bar's is the fill */
const dotRole = (ser: { role: string; kind?: string }): string => { const m = /^(c[1-8])(?:>(c[1-8]))?$/.exec(ser.role); return m && (ser.kind === "line" || ser.kind === "area" || ser.kind === "scatter" || ser.kind === "bubble") ? (m[2] ? `var(--${m[2]}-mark-edge-x, var(--${m[1]}-mark-edge))` : `var(--${m[1]}-mark-edge)`) : ser.role; };
export function rowsOfLines(lines: (string | { s: number; v: string; role?: string })[], sers: { i: number; name: string; role: string; kind?: string }[]): { label: string; value: string; role?: string }[] | undefined {
  if (!lines.length) return undefined;
  const out: { label: string; value: string; role?: string }[] = [];
  for (const l of lines) {
    const text = typeof l === "string" ? l : l.v, ser = typeof l === "string" ? undefined : sers.find((q) => q.i === l.s);
    if (ser && text.startsWith(`${ser.name}: `)) { out.push({ label: ser.name, value: text.slice(ser.name.length + 2), role: dotRole(ser) }); continue; }
    const k = text.indexOf(": ");
    if (k < 1 || k > 40) return undefined;
    const role = typeof l === "string" ? undefined : l.role ?? (ser ? dotRole(ser) : undefined);
    out.push({ label: text.slice(0, k), value: text.slice(k + 2), ...(role ? { role } : {}) }); // (a candle's Open, High, Low, Close take the candle's own colour: up or down)
  }
  return out;
}
