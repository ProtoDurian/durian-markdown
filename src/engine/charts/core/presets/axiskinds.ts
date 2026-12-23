// Histogram, box plot, violin, waterfall (cartesian; ../../kinds/*.ts today) and heatmap (cartesian band x band, colour scale). Owner: P2.
// Each preset is a layer kind on the cartesian coordinate system (CONTRACT.md "Adding a preset"):
//   model(spec, values): the chart-wide xy model of a kinds chart's View (opts.view), with the View and its numbers on it;
//   frame(input):        the chart's own frame (the kinds' axes, a heatmap's grid) as a CartesianFrame, until the one frame holds that look;
//   extent(layer, m, axis): what the value axis must reach (for that one frame);
//   draw(input):         the very same shapes the old drawing made (../../kinds/*.ts histDraw, statsDraw, wfDraw; heatDraw below).
// Keys are today's (`bin:<i>:<series>`, `box:<name>:<part>`, `wf:<name>`, `h:<row>:<col>`), so a step that changes the numbers glides.
import type { Rect } from "../../../types";
import { keyOf, tickText } from "../../axis";
import { ANN_ROW, LINE_PX, wrapWords } from "../../xy/frame";
import { packTags, tagLeft, tagW } from "../annotations";
import { defaultRole, readAnnOpts, readXy, DEFAULT_WORDS, type Ann, type AxisInfo, type Ser, type XyModel } from "../../xy/model";
import { valueText } from "../../xy/shared";
import { HEAT_LEVELS, heatClass, heatInk } from "../../xy/others";
import { clip } from "../../axis";
import type { View } from "../../../../parts/chart-kinds/compute";
import { viewOf, numbersOf, type KBuilt, type KCtx } from "../../kinds/common";
import { fullOf, nameLines, paint, r2, tickOf, uniqKeys } from "../../kinds/axisframe";
import { histDraw, histMax, type HistDrawGeo } from "../../kinds/histogram";
import { statsDraw, statsGeoOf, statsRange, type StatsDrawGeo } from "../../kinds/boxplot";
import { wfDraw, wfGeoOf, wfItem, wfRange, type WfDrawGeo } from "../../kinds/waterfall";
import { kindsFrame, type CartesianIn, type KindsLook } from "../cartesian";
import type { AxisId, CartesianFrame, LayerIn, LayerOut, LayerSpec, Mark, Preset, PresetName, Tagged } from "../types";

type H = Extract<View, { kind: "histogram" }>;
type S = Extract<View, { kind: "boxplot" | "violin" }>;
type W = Extract<View, { kind: "waterfall" }>;
/** the xy model of a kinds chart, with its View and numbers (the model the core's legend, frame and annotations read) */
export type KModel = XyModel & { view: View; values: number[][] };
/** a frame that carries the geometry its kind drew its axes with (the layer reads it back: one frame, one geometry) */
type KFramed<G> = CartesianFrame & { kgeo: G };

// ------------------------------------------------------------------ the model
const axis = (label: string, format: string, currency?: string): AxisInfo => ({ label, log: false, time: false, format, currency: currency ?? "USD" });
/** the part of a View's model every kind shares: names on x, no annotations (the View's `marks:` draw as the kinds' dashed lines for now) */
function baseModel(v: View, x: string[], sers: Ser[], xLabel: string, yLabel: string, opts: Record<string, string> = {}): KModel {
  // `marks: [p50, p95, mean, 120]` are annotations (design 4): a histogram's value is on x (an x line), a box plot's and violin's on y (a y line)
  const marks = "marks" in v ? v.marks : [];
  // then the fence's own `annotations:` (their JSON is `opts.ann`: the same list every cartesian chart reads), after the marks so `ann:<i>` keeps its keys
  const anns: Ann[] = marks.map((mk): Ann => ({ kind: v.kind === "histogram" ? "event" : "threshold", label: mk.label, text: mk.text ?? "", tone: "muted", when: fullOf(v.fmt, mk.value), ...(v.kind === "histogram" ? { from: mk.value } : { y: mk.value }), axis: "y" })).concat(readAnnOpts(opts));
  return {
    kind: v.kind, x, xt: null, tz: "UTC", sers, ax: { x: axis(xLabel, "number"), y: axis(yLabel, v.fmt.format, v.fmt.currency), y2: axis("", "number") },
    horizontal: false, stacked: false, showValues: false, hasY2: false, axisTicks: null, title: null, anns, heat: {}, words: { ...DEFAULT_WORDS }, keyReserve: [],
    view: v, values: [],
  };
}
const hiddenOf = (spec: { opts: Record<string, string> }): Set<number> => new Set((spec.opts.hidden ?? "").split(",").map((s) => s.trim()).filter(Boolean).map(Number));
const serOf = (i: number, name: string, role: string, y: number[], hidden: boolean): Ser => ({ i, name, role, kind: "bar", axis: "y", line: "solid", marker: "", hidden, y, lo: null, pts: null, candles: null });

const k = (c: unknown): KCtx => c as KCtx;
const marksOf = (ms: KBuilt["marks"]): Tagged<Mark>[] => ms.map((v) => ({ z: 10, s: 0, v: v as Mark }));
const out = (b: KBuilt): LayerOut => ({ data: [{ z: 10, s: 0, v: b.prims }], labels: [], marks: marksOf(b.marks) });

// ------------------------------------------------------------------ histogram
const histogram: Preset<CartesianFrame, KModel> = {
  name: "histogram", coord: "cartesian", zero: true,
  model(spec, values) {
    const v = viewOf(spec) as H, hid = hiddenOf(spec);
    const sers = v.series.map((s, i) => serOf(i, s.name, paint(s.tone).role ?? defaultRole(i), values[i] ?? s.counts, hid.has(i)));
    return { ...baseModel(v, [], sers, v.xLabel, v.yLabel, spec.opts), values };
  },
  extent: (_l: LayerSpec, m: KModel) => [0, Math.max(1, ...m.sers.flatMap((s) => s.y))], // hiding a series never moves the scale
  frame(i: CartesianIn): CartesianFrame {
    const m = i.m as KModel, v = m.view as H, ctx = k(i.ctx), f = v.fmt, e = v.edges, n = e.length - 1;
    // charts2: on a phone a millisecond axis names its unit once, in the title ("latency (ms)"), and its words are bare numbers
    const bare = ctx.phone && f.format === "duration-ms" && e[n] < 1000, xLabel = bare && v.xLabel && !/\(ms\)/.test(v.xLabel) ? `${v.xLabel} (ms)` : v.xLabel;
    // pfix: the tags (p50, p95, the fence's x lines) sit on their lines in as few rows as fit (one, as 0.10.0, when none touch): the band above the plot is that many rows
    const pins = !!(i.ctx as { pins?: boolean }).pins, evs = m.anns.filter((a) => a.kind === "event" && a.from !== undefined), tags = pins ? [] : evs; // (p21j: a narrow chart has pins, no tag rows: one row over the plot for the pins of its lines)
    const maxC = histMax(v, ctx.max);
    const make = (rows: number) => kindsFrame({ ...i, m: { ...m, ax: { ...m.ax, x: { ...m.ax.x, label: xLabel } } }, mx: undefined, extent: () => [0, maxC] }, { fmt: f, tick: "number", zero: true, whole: true, topExtra: rows * ANN_ROW, lines: 1, x: { lo: e[0], hi: e[n], fmt: f, bare } });
    let fr = make(tags.length || (pins && evs.length) ? 1 : 0), rows = tags.length || (pins && evs.length) ? 1 : 0;
    if (tags.length > 1) {
      const p = fr.plot, need = Math.max(...packTags(tags.map((a) => { const w = tagW(a.label, ctx, p.w); return { x: tagLeft(fr.px(a.from!), w, p), w }; }))) + 1;
      if (need > 1) { rows = need; fr = make(rows); }
    }
    const kgeo: HistDrawGeo = { e, n, plot: fr.plot, mx: fr.px, y: (c) => fr.val("y", c), word: (x) => (bare ? String(x) : tickOf(f, x)), rect: i.rect };
    return { ...fr, annH: (rows + (i.tagRows ?? 0)) * ANN_ROW, annPack: true, kgeo } as KFramed<HistDrawGeo>;
  },
  draw({ model: m, frame, ctx }: LayerIn<CartesianFrame, KModel>): LayerOut {
    const g = (frame as KFramed<HistDrawGeo>).kgeo;
    return out(histDraw(m.view as H, g, k(ctx), (si) => !!m.sers[si]?.hidden, false));
  },
};
void histMax;

// ------------------------------------------------------------------ box plot and violin
function statsPreset(name: "boxplot" | "violin"): Preset<CartesianFrame, KModel> {
  return {
    name, coord: "cartesian", zero: false,
    model(spec, values) { const v = viewOf(spec) as S; return { ...baseModel(v, v.stats.map((s) => s.name), [], v.xLabel, v.yLabel, spec.opts), values }; },
    extent: (_l: LayerSpec, m: KModel) => { const v = m.view as S; return [...v.stats.flatMap((s) => [s.min, s.max]), ...v.marks.map((x) => x.value)]; },
    frame(i: CartesianIn): CartesianFrame {
      const v = (i.m as KModel).view as S, ctx = k(i.ctx), names = v.stats.map((x) => x.name), { lo, hi } = statsRange(v, ctx.max);
      const look: KindsLook = { fmt: v.fmt, topExtra: v.marks.length ? 6 : 0, lines: nameLines(names), x: { names, keys: uniqKeys(names) } };
      const fr = kindsFrame({ ...i, mx: undefined, extent: () => [lo, hi] }, look);
      return { ...fr, kgeo: statsGeoOf(v, fr.plot, (x) => fr.val("y", x), fr.size, fr.mid, i.rect) } as KFramed<StatsDrawGeo>;
    },
    draw({ model: m, frame, ctx }: LayerIn<CartesianFrame, KModel>): LayerOut { return out(statsDraw(m.view as S, (frame as KFramed<StatsDrawGeo>).kgeo, k(ctx), name === "violin", false)); },
  };
}

// ------------------------------------------------------------------ waterfall
const waterfall: Preset<CartesianFrame, KModel> = {
  name: "waterfall", coord: "cartesian", zero: true,
  // the legend (B25, design 3): one button for Rise, Fall and Total (ids 0, 1, 2), each only when the chart has a bar of it
  model(spec, values) {
    const v = viewOf(spec) as W, hid = hiddenOf(spec), tone = ["good", "bad", "acc"], words = ["Rise", "Fall", "Total"];
    const sers = [0, 1, 2].filter((id) => v.rows.some((r) => wfItem(r) === id)).map((id) => serOf(id, words[id], paint(tone[id]).role ?? defaultRole(id), [], hid.has(id)));
    return { ...baseModel(v, v.rows.map((r) => r.name), sers, v.xLabel, v.yLabel, spec.opts), values };
  },
  extent: (_l: LayerSpec, m: KModel) => [0, ...(m.view as W).rows.flatMap((r) => [r.from, r.to])],
  frame(i: CartesianIn): CartesianFrame {
    const v = (i.m as KModel).view as W, ctx = k(i.ctx), names = v.rows.map((r) => r.name), r = wfRange(v, ctx.max);
    // p19 wf: `topRow`: the row over the plot this frame asked for (below), in a chart the core made that much taller
    const row = i.topRow ?? 0, look: KindsLook = { fmt: v.fmt, zero: !r.cut, lines: nameLines(names), x: { names, keys: uniqKeys(names) } };
    const at = (extra: number, rect: Rect) => {
      const fr = kindsFrame({ ...i, rect, mx: undefined, extent: () => [r.lo, r.hi] }, { ...look, topExtra: extra });
      return { fr, kgeo: wfGeoOf(v, fr.plot, (x) => fr.val("y", x), ctx, r.cut, rect, extra) }; // the row is label room for the values
    };
    const { fr, kgeo } = at(row, i.rect);
    // a value with no room over, under or beside its bar (nor in a free row of its column, inside the card) asks for one 14 px row over the
    // plot, but only when that row places more values (a dry run in the chart the core would make, 14 px taller): the chart grows by it and
    // the plot keeps its height. A chart whose values all fit, or that the row does not help, is laid out as before; a value still left out
    // is in its bar's card and in the table.
    const hid = new Set((i.m as KModel).sers.filter((x) => x.hidden).map((x) => x.i)), total = v.rows.filter((x) => !hid.has(wfItem(x))).length;
    const placed = (g: WfDrawGeo): number => wfDraw(v, g, ctx, false, hid).prims.filter((p) => p.k === "text" && /^wf:.*:v$/.test(p.key)).length;
    let need = false;
    if (!row) { const n0 = placed(kgeo); if (n0 < total) need = placed(at(14, { ...i.rect, h: i.rect.h + 14 }).kgeo) > n0; }
    return { ...fr, kgeo, ...(need ? { growTop: 14 } : {}) } as KFramed<WfDrawGeo>;
  },
  draw({ model: m, frame, ctx }: LayerIn<CartesianFrame, KModel>): LayerOut {
    // pass 20 ANNOT: the values keep off the grid lines when they can (labels never sit on lines)
    const gridYs = frame.decor.flatMap((q) => (q.k === "path" && /kd-grid/.test(q.cls ?? "") ? [Number(/^M[-\d.]+ ([-\d.]+)/.exec(q.d)?.[1])].filter(Number.isFinite) : []));
    return out(wfDraw(m.view as W, (frame as KFramed<WfDrawGeo>).kgeo, k(ctx), false, new Set(m.sers.filter((x) => x.hidden).map((x) => x.i)), gridYs));
  },
};

// ------------------------------------------------------------------ heatmap (band x band, a colour ramp key; the rows are series of the xy model)
/** a heatmap's model: the xy model of its spec, with the rows set aside (no legend buttons: a ramp is a key, design 3) */
type HModel = XyModel & { rows: Ser[]; hx: Rect };
interface HeatGeo { grid: Rect; rowLabelW: number; catLines: number; mx: HModel | null; rect: Rect }
const KEY_H = LINE_PX + 10;
function heatGeo(m: HModel, mx: HModel | null, rect: Rect, ctx: KCtx): HeatGeo {
  const rows = m.rows, cols = m.x, catLines = 2;
  const rowLabelW = Math.min(rect.w * 0.3, Math.max(0, ...rows.map((s) => ctx.measure(clip(s.name, 14), "sub"))) + 8);
  const top = m.ax.y.label ? LINE_PX + 4 : 0;
  const grid: Rect = { x: rect.x + rowLabelW, y: rect.y + top, w: Math.max(40, rect.w - rowLabelW), h: Math.max(40, rect.h - top - KEY_H - (m.ax.x.label ? LINE_PX : 0) - catLines * LINE_PX - 10) };
  void cols;
  return { grid, rowLabelW, catLines, mx, rect };
}
const heatmap: Preset<CartesianFrame, HModel> = {
  name: "heatmap", coord: "cartesian", zero: false,
  model(spec, values) { const m = readXy(spec, values); return { ...m, rows: m.sers, sers: [], keyReserve: [], hx: { x: 0, y: 0, w: 0, h: 0 } }; },
  extent: (_l: LayerSpec, m: HModel) => m.rows.flatMap((s) => s.y),
  frame(i: CartesianIn): CartesianFrame {
    const m = i.m as HModel, g = heatGeo(m, (i.mx as HModel | undefined) ?? null, i.rect, k(i.ctx));
    const n = Math.max(1, m.x.length), cw = g.grid.w / n;
    return { coord: "cartesian", plot: g.grid, decor: [], horizontal: false, n: m.x.length, mid: (j) => g.grid.x + (j + 0.5) * cw, size: cw, time: null, scale: { y: { lo: 0, hi: m.rows.length, log: false, ticks: [], at: (r: number) => r / Math.max(1, m.rows.length) }, y2: null }, val: (_a: AxisId, r: number) => g.grid.y + ((r + 0.5) * g.grid.h) / Math.max(1, m.rows.length), xs: null, px: () => NaN, kgeo: g } as KFramed<HeatGeo>;
  },
  draw({ model: m, frame, ctx }: LayerIn<CartesianFrame, HModel>): LayerOut { return out(heatDraw(m, (frame as KFramed<HeatGeo>).kgeo, k(ctx))); },
};
/** the cells, the words, the ramp key and the titles of a heatmap (port of ../../xy/others.ts buildHeat on a given grid) */
export function heatDraw(m: HModel, g: HeatGeo, ctx: KCtx): KBuilt {
  const { rows, x: cols } = m, { grid, catLines, mx, rect } = g;
  const nums = [...rows.flatMap((s) => s.y), ...(mx ? mx.rows.flatMap((s) => s.y) : [])].filter(Number.isFinite);
  const lo = nums.length ? Math.min(...nums) : 0, hi = nums.length ? Math.max(...nums) : 1;
  const prims: KBuilt["prims"] = [], marks: Mark[] = [];
  const cw = grid.w / Math.max(1, cols.length), ch = grid.h / Math.max(1, rows.length);
  // column labels, thinned to fit
  let stride = 1; const widest = Math.max(0, ...cols.map((c) => ctx.measure(clip(c, 12), "sub")));
  while (stride < cols.length && cw * stride < widest + 6) stride++;
  cols.forEach((c, j) => { if (j % stride === 0) wrapWords(c, cw * stride - 4, ctx, catLines).forEach((l, kk) => prims.push({ k: "text", key: `c:${keyOf(c) || j}:${kk}`, x: r2(grid.x + (j + 0.5) * cw), y: r2(grid.y + grid.h + LINE_PX + kk * LINE_PX), lines: [l], font: "sub", anchor: "middle", ink: "muted", cls: "xy-cat" })); });
  rows.forEach((s, r) => prims.push({ k: "text", key: `r:${keyOf(s.name) || r}`, x: r2(grid.x - 6), y: r2(grid.y + (r + 0.5) * ch + 4), lines: [clip(s.name, 14)], font: "sub", anchor: "end", ink: "muted", cls: "xy-cat" }));
  rows.forEach((s, r) => cols.forEach((c, j) => {
    const v = s.y[j], ok = Number.isFinite(v);
    const rc: Rect = { x: r2(grid.x + j * cw + 0.5), y: r2(grid.y + r * ch + 0.5), w: r2(Math.max(0, cw - 1)), h: r2(Math.max(0, ch - 1)) };
    const hc = ok ? heatClass(v, lo, hi, m.heat.diverge) : null;
    const key = `h:${keyOf(s.name) || r}:${keyOf(c) || j}`;
    prims.push({ k: "rect", key, rect: rc, fill: ok ? "role" : "none", role: m.heat.tone ?? "c1", edge: "none", r: 2, cls: hc ? `xy-heat ${hc.cls}` : "xy-heat xy-empty" });
    if (ok && rc.w >= 28 && rc.h >= 28) prims.push({ k: "text", key: `n:${key}`, x: r2(rc.x + rc.w / 2), y: r2(rc.y + rc.h / 2 + 4), lines: [tickText(v, m.ax.y.format, m.ax.y.currency)], font: "small-b", anchor: "middle", ink: "ink", cls: `xy-num ${heatInk(hc!)}` });
    marks.push({ key, kind: "cell", title: `${s.name} · ${c}`, text: ok ? valueText(m, v) : m.words.empty, series: s.i, rect: rc });
  }));
  // the key: low, a ramp, high
  const ky = grid.y + grid.h + catLines * LINE_PX + 10 + (m.ax.x.label ? LINE_PX : 0), loT = tickText(lo), hiT = tickText(hi), rw = Math.min(160, rect.w - ctx.measure(loT, "sub") - ctx.measure(hiT, "sub") - 24);
  const x0 = rect.x + rect.w / 2 - (rw + ctx.measure(loT, "sub") + ctx.measure(hiT, "sub") + 16) / 2;
  prims.push({ k: "text", key: "hk:lo", x: r2(x0), y: r2(ky + 12), lines: [loT], font: "sub", anchor: "start", ink: "muted", cls: "xy-tick" });
  const rx = x0 + ctx.measure(loT, "sub") + 8;
  for (let kk = 0; kk < HEAT_LEVELS; kk++) {
    const cls = m.heat.diverge === undefined ? `xy-h${kk}` : (kk < HEAT_LEVELS / 2 ? `xy-hn${HEAT_LEVELS - 1 - 2 * kk}` : `xy-hp${2 * (kk - HEAT_LEVELS / 2)}`);
    prims.push({ k: "rect", key: `hk:${kk}`, rect: { x: r2(rx + (kk * rw) / HEAT_LEVELS), y: r2(ky + 2), w: r2(rw / HEAT_LEVELS + 0.5), h: 10 }, fill: "role", role: m.heat.tone ?? "c1", edge: "none", cls: `xy-heat ${cls}` });
  }
  prims.push({ k: "text", key: "hk:hi", x: r2(rx + rw + 8), y: r2(ky + 12), lines: [hiT], font: "sub", anchor: "start", ink: "muted", cls: "xy-tick" });
  if (m.ax.x.label) prims.push({ k: "text", key: "title:x", x: r2(grid.x + grid.w), y: r2(grid.y + grid.h + catLines * LINE_PX + LINE_PX + 4), lines: [m.ax.x.label], font: "sub", anchor: "end", ink: "muted", cls: "xy-title" });
  if (m.ax.y.label) prims.push({ k: "text", key: "title:y", x: r2(rect.x), y: r2(rect.y + 12), lines: [m.ax.y.label], font: "sub", anchor: "start", ink: "muted", cls: "xy-title" });
  return { prims, marks };
}

void numbersOf; void r2;
export const PRESETS: Partial<Record<PresetName, Preset<any, any>>> = { histogram, boxplot: statsPreset("boxplot"), violin: statsPreset("violin"), waterfall, heatmap };
void numbersOf;
