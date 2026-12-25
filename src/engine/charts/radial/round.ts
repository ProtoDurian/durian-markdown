// pie, doughnut, polar (lane chradial): our own SVG. A slice is one path with the same commands whatever its angle
// (common.ringPath), keyed by its category, so a slice that grows or shrinks glides; the legend and the labels keep
// their keys too. More than one series draws one ring per series (pie and doughnut), the first series in the middle.
// B25: the drawing is cut in pieces (layout, decor, data, ticks, key) so the polar presets (core/presets/round.ts) and the old
// ChartDraw below draw with the same code, in the same order.
import type { ChartDraw, ChartKind, ChartSpec, Prim, Rect } from "../../types";
import { type DrawCtx, optN, TAU, cats, circlePath, fmtNum, key, legend, legendCols, niceTicks, num, pt, ringPath, roleOf, tickText, wholeShares, type LegendEntry } from "./common";

const PAD = 8, PITCH = 20;
export interface RoundBox { cx: number; cy: number; R: number; key: Rect; cols: number }
/** where the circle and its key go inside the rect: side by side when wide, the key below when not */
export function roundBox(r: Rect, labels: string[], ctx: DrawCtx): RoundBox {
  const side = r.w >= 380 && r.w >= 1.3 * r.h;
  if (side) {
    const D = Math.max(60, Math.min(r.h - 2 * PAD, r.w * 0.5 - PAD)), lh = labels.length * PITCH, kw = r.w - D - 4 * PAD;
    return { cx: r.x + PAD + D / 2, cy: r.y + r.h / 2, R: D / 2, key: { x: r.x + D + 3 * PAD, y: r.y + Math.max(PAD, (r.h - lh) / 2), w: kw, h: lh }, cols: 1 };
  }
  const cols = legendCols(labels, r.w - 2 * PAD, ctx, 2), lh = Math.ceil(labels.length / cols) * PITCH;
  const D = Math.max(60, Math.min(r.w - 2 * PAD, r.h - lh - 3 * PAD));
  return { cx: r.x + r.w / 2, cy: r.y + PAD + D / 2, R: D / 2, key: { x: r.x + PAD, y: r.y + 2 * PAD + D, w: r.w - 2 * PAD, h: lh }, cols };
}

// ------------------------------------------------------------------ pie and doughnut
/** the circle in a plot rect that has no key of its own (the one legend has carved its room out): centred, as big as fits */
export function roundCircle(r: Rect): RoundBox {
  const D = Math.max(60, Math.min(r.w - 2 * PAD, r.h - 2 * PAD));
  return { cx: r.x + r.w / 2, cy: r.y + r.h / 2, R: D / 2, key: { x: r.x, y: r.y, w: 0, h: 0 }, cols: 1 };
}
/** what the core adds to a drawing: the plot (the key's room already taken) and the categories (or series) the reader hid */
export interface RoundOpts { plot?: Rect; hidden?: Set<number> }
export interface PieGeom { box: RoundBox; names: string[]; labels: string[]; rows: number[][]; hole: number; hidden: Set<number>; /** p21e: the widest words each key item can show (its share at 100%): the room its cell keeps, so no item moves when shares change */ rooms: string[] }
/** the names, the key's words and the circle's place of a pie or doughnut */
export function pieGeom(kind: "pie" | "doughnut", spec: ChartSpec, values: number[][], rect: Rect, ctx: DrawCtx, o: RoundOpts = {}): PieGeom {
  const rows = values.length ? values : [[]], n = Math.max(...rows.map((v) => v.length), spec.x.length), names = cats(spec, n), hidden = o.hidden ?? new Set<number>();
  // a hidden slice leaves: the shares are over what shows (the key says so too)
  const vs = (rows[0] ?? []).map((v, i) => (hidden.has(i) ? 0 : Math.max(0, num(v)))), total = vs.reduce((a, b) => a + b, 0);
  const sh0 = wholeShares(names.map((_, i) => vs[i] ?? 0)); // charts2: the shares add up to 100%
  const labels = names.map((nm, i) => `${nm}  ${fmtNum(spec, num(rows[0]?.[i]), ctx)}${total > 0 && !hidden.has(i) ? ` (${sh0[i]}%)` : ""}`);
  const any = (rows[0] ?? []).some((v) => num(v) > 0), rooms = names.map((nm, i) => `${nm}  ${fmtNum(spec, num(rows[0]?.[i]), ctx)}${any ? " (100%)" : ""}`);
  return { box: o.plot ? roundCircle(o.plot) : roundBox(rect, labels, ctx), names, labels, rows, hole: kind === "doughnut" ? 0.55 : 0, hidden, rooms };
}
/** the slices (and the percent words that fit in them), one ring per series */
export function pieData(g: PieGeom, ctx: DrawCtx): Prim[] {
  const { box: f, names, rows } = g, prims: Prim[] = [], inner = f.R * g.hole, band = (f.R - inner) / rows.length;
  rows.forEach((row, s) => {
    const sv = names.map((_, i) => (g.hidden.has(i) ? 0 : Math.max(0, num(row[i])))), st = sv.reduce((a, b) => a + b, 0), sh = wholeShares(sv);
    let a = 0;
    sv.forEach((v, i) => {
      if (g.hidden.has(i)) return; // a hidden slice is not drawn (its neighbours glide to fill the ring)
      const sweep = st > 0 ? (v / st) * TAU : 0, a0 = a, a1 = a + sweep; a = a1;
      const r0 = inner + band * s, r1 = r0 + band;
      prims.push({ k: "path", key: key("slice", s, i), d: ringPath(f.cx, f.cy, r0, r1, a0, a1), role: roleOf(i), fill: "role", cls: "ch-slice" });
      const rm = (r0 + r1) / 2, [lx, ly] = pt(f.cx, f.cy, rm, (a0 + a1) / 2), txt = `${st > 0 ? sh[i] : 0}%`;
      // a percentage sits in its slice only when it fits there; the key always carries it
      if (st > 0 && v > 0 && sweep * rm >= ctx.measure(txt, "sub") + 6 && band >= 16) prims.push({ k: "text", key: key("pct", s, i), x: lx, y: ly + 4, lines: [txt], font: "sub", anchor: "middle", ink: "ink", role: roleOf(i) });
    });
  });
  return prims;
}
/** the entries of a round chart's key: one per category */
export const roundEntries = (names: string[], labels: string[]): LegendEntry[] => names.map((_, i) => ({ id: String(i), label: labels[i], role: roleOf(i) }));
export const roundKey = (names: string[], labels: string[], box: RoundBox, ctx: DrawCtx): Prim[] => legend(roundEntries(names, labels), box.key, box.cols, ctx, PITCH).prims;

// ------------------------------------------------------------------ polar area
export interface PolarGeom { box: RoundBox; names: string[]; labels: string[]; vs: number[]; n: number; ticks: number[]; top: number; hidden: Set<number> }
export function polarGeom(spec: ChartSpec, values: number[][], rect: Rect, ctx: DrawCtx, o: RoundOpts = {}): PolarGeom {
  const row = values[0] ?? [], n = Math.max(row.length, spec.x.length), names = cats(spec, n);
  const vs = names.map((_, i) => Math.max(0, num(row[i]))), hi = Math.max(optN(spec, "max", 0), ...vs, ...ctx.max.flat(), 1e-9), ticks = niceTicks(0, hi, 4), top = ticks[ticks.length - 1];
  const labels = names.map((nm, i) => `${nm}  ${fmtNum(spec, vs[i], ctx)}`);
  // the scale is fitted to every wedge, hidden or not (it stays still)
  return { box: o.plot ? roundCircle(o.plot) : roundBox(rect, labels, ctx), names, labels, vs, n, ticks, top, hidden: o.hidden ?? new Set<number>() };
}
/** the rings and the spokes behind the wedges */
export function polarDecor(g: PolarGeom): Prim[] {
  const f = g.box, prims: Prim[] = [];
  g.ticks.slice(1).forEach((t, i) => prims.push({ k: "path", key: key("ring", i), d: circlePath(f.cx, f.cy, (t / g.top) * f.R), role: null, width: "thin", fill: "none", cls: "ch-grid" }));
  for (let i = 0; i < g.n; i++) { const [x, y] = pt(f.cx, f.cy, f.R, (i / g.n) * TAU); prims.push({ k: "path", key: key("spoke", i), d: `M${f.cx} ${f.cy}L${x} ${y}`, role: null, width: "thin", fill: "none", cls: "ch-grid" }); }
  return prims;
}
export function polarData(g: PolarGeom): Prim[] {
  const f = g.box;
  return g.names.flatMap((_, i) => (g.hidden.has(i) ? [] : [{ k: "path", key: key("slice", 0, i), d: ringPath(f.cx, f.cy, 0, (g.vs[i] / g.top) * f.R, (i / g.n) * TAU, ((i + 1) / g.n) * TAU), role: roleOf(i), fill: "role", cls: "ch-slice" } as Prim]));
}
/** the ring numbers on the first spoke, over the wedges */
export function polarTicks(spec: ChartSpec, g: PolarGeom, ctx: DrawCtx): Prim[] {
  const f = g.box;
  // pass 20 ANNOT: a number sits just under its ring, clear of it (the ring bends down to the right of the spoke: the number's far end is the lowest point)
  return g.ticks.slice(1).map((t, i) => { const words = tickText(spec, t, ctx), r = (t / g.top) * f.R, far = Math.min(r, 3 + ctx.measure(words, "sub")); return { k: "text", key: key("tick", i), x: f.cx + 3, y: f.cy - Math.sqrt(r * r - far * far) + 13, lines: [words], font: "sub", anchor: "start", ink: "muted", cls: "ch-halo" } as Prim; });
}

const drawPie = (kind: "pie" | "doughnut", spec: ChartSpec, values: number[][], rect: Rect, ctx: DrawCtx): Prim[] => {
  const g = pieGeom(kind, spec, values, rect, ctx);
  return [...pieData(g, ctx), ...roundKey(g.names, g.labels, g.box, ctx)];
};
const drawPolar = (spec: ChartSpec, values: number[][], rect: Rect, ctx: DrawCtx): Prim[] => {
  const g = polarGeom(spec, values, rect, ctx);
  // rings first (behind), then the wedges, then the numbers on the first spoke
  return [...polarDecor(g), ...polarData(g), ...polarTicks(spec, g, ctx), ...roundKey(g.names, g.labels, g.box, ctx)];
};

const llmRound = (name: string) => (spec: ChartSpec, values: number[][]): string[] => {
  const row = values[0] ?? [], names = cats(spec, row.length), t = row.reduce((a, b) => a + Math.max(0, num(b)), 0), sh = wholeShares(names.map((_, i) => num(row[i]))); // charts2
  return [`${name}${spec.title ? `: ${spec.title}` : ""}${spec.unit ? ` (${spec.unit})` : ""}: ${names.map((nm, i) => `${nm} ${num(row[i])}${name === "Polar area" || !(t > 0) ? "" : ` (${sh[i]}%)`}`).join(", ")}.`];
};
const round = (kind: ChartKind, name: string, draw: ChartDraw["draw"]): ChartDraw => ({ kind, draw, llm: llmRound(name) });
export const ROUND: ChartDraw[] = [
  round("pie", "Pie", (s, v, r, c) => drawPie("pie", s, v, r, c)),
  round("doughnut", "Doughnut", (s, v, r, c) => drawPie("doughnut", s, v, r, c)),
  round("polar", "Polar area", (s, v, r, c) => drawPolar(s, v, r, c)),
];

// ------------------------------------------------------------------ where a named slice is (the annotations' `on:` anchors)
/** the outer edge of each shown slice of a pie or doughnut (its outermost ring), by category name */
export function pieAnchors(g: PieGeom): Record<string, { x: number; y: number }> {
  const f = g.box, row = g.rows[g.rows.length - 1] ?? [], out: Record<string, { x: number; y: number }> = {};
  const sv = g.names.map((_, i) => (g.hidden.has(i) ? 0 : Math.max(0, num(row[i])))), st = sv.reduce((a, b) => a + b, 0);
  let a = 0;
  sv.forEach((v, i) => {
    const sweep = st > 0 ? (v / st) * TAU : 0, mid = a + sweep / 2; a += sweep;
    if (v > 0 && !(g.names[i] in out)) { const [x, y] = pt(f.cx, f.cy, f.R, mid); out[g.names[i]] = { x, y }; }
  });
  return out;
}
/** the tip of each shown wedge of a polar area chart, by category name */
export function polarAnchors(g: PolarGeom): Record<string, { x: number; y: number }> {
  const f = g.box, out: Record<string, { x: number; y: number }> = {};
  g.names.forEach((nm, i) => { if (g.hidden.has(i) || nm in out) return; const [x, y] = pt(f.cx, f.cy, Math.max(14, (g.vs[i] / g.top) * f.R), ((i + 0.5) / g.n) * TAU); out[nm] = { x, y }; });
  return out;
}

// ------------------------------------------------------------------ where each drawn slice is (the marks' tap shapes, p21e PIE)
/** one drawn slice or wedge: its key (the same as its path's) and its ring and angles (radians, 0 at the top, clockwise) */
export interface SliceGeo { key: string; r0: number; r1: number; a0: number; a1: number }
/** the slices of a pie or doughnut as pieData draws them (one ring per series; a hidden slice is not there) */
export function pieSlices(g: PieGeom): SliceGeo[] {
  const f = g.box, inner = f.R * g.hole, band = (f.R - inner) / g.rows.length, out: SliceGeo[] = [];
  g.rows.forEach((row, s) => {
    const sv = g.names.map((_, i) => (g.hidden.has(i) ? 0 : Math.max(0, num(row[i])))), st = sv.reduce((a, b) => a + b, 0);
    let a = 0;
    sv.forEach((v, i) => {
      if (g.hidden.has(i)) return;
      const sweep = st > 0 ? (v / st) * TAU : 0, a0 = a; a += sweep;
      out.push({ key: key("slice", s, i), r0: inner + band * s, r1: inner + band * (s + 1), a0, a1: a });
    });
  });
  return out;
}
/** the wedges of a polar area chart as polarData draws them */
export const polarSlices = (g: PolarGeom): SliceGeo[] =>
  g.names.flatMap((_, i) => (g.hidden.has(i) ? [] : [{ key: key("slice", 0, i), r0: 0, r1: (g.vs[i] / g.top) * g.box.R, a0: (i / g.n) * TAU, a1: ((i + 1) / g.n) * TAU }]));
