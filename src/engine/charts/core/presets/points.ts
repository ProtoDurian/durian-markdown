// Scatter, bubble and candlestick on the cartesian coordinate system (the port of ../../xy/others.ts buildPoints and buildCandles
// through the core). Owner: P1. Keys are today's: points `p:<series>:<n>`, candles `c:<category>` and wicks `w:<category>`; the core
// prefixes `L<n>:` for a `layers:` layer n >= 1.
//   scatter, bubble: a number x (the frame's `xs`, `px`). As a layer over a band or time x (design 2b: points on a bar, line or area
//     chart) a series of one number per category sits at the category's middle; (time, value) points sit at their time.
//   candlestick: the candles of its first shown candle series, on the band (or time) x. The line layer on top is the line preset
//     (old syntax: a `kind: line` series of a candlestick chart, ../read.ts). Candles paint at z 15, under lines (20), as before.
import type { Prim } from "../../../types";
import { keyOf } from "../../axis";
import { r2, type Frame } from "../../xy/frame";
import type { Pt, Ser, XyModel } from "../../xy/model";
import { litCls, valueText } from "../../xy/shared";
import { isOff, layerSers, NOTHING } from "./category";
import type { AxisId, CartesianFrame, LayerIn, LayerOut, LayerSpec, Mark, Preset, PresetName, Tagged } from "../types";

/** candles paint over bars (10) and under lines and areas (20): a moving average on top stays readable (0.10.0's order) */
export const Z_CANDLES = 15;
const Z_POINTS = 30;

// ------------------------------------------------------------------ scatter and bubble
/** the values a point layer needs on an axis: every point's y (or a category series' numbers), hidden or not (the scales stay still) */
function pointsExtent(l: LayerSpec, m: XyModel, axis: AxisId): number[] {
  const out: number[] = [];
  for (const s of layerSers(l, m)) {
    if (s.axis !== axis) continue;
    if (s.pts) for (const p of s.pts) out.push(p.y);
    else for (const v of s.y) if (Number.isFinite(v)) out.push(v);
  }
  return out;
}

/** the points of a bubble row as readXy reads them: [x, y, r] triples */
const triples = (v: number[]): Pt[] => { const out: Pt[] = []; for (let j = 0; j + 3 <= v.length; j += 3) out.push({ x: v[j], y: v[j + 1], r: v[j + 2] }); return out; };
/** the largest bubble size of the chart, now and over the story (ChartCtx.max), so a bubble's size never jumps between steps */
export function bubbleMax(m: XyModel, max?: number[][]): number {
  const now = m.sers.flatMap((s) => (s.pts ?? []).map((p) => p.r ?? 0));
  const story = max?.length ? m.sers.flatMap((s) => triples(max[s.i] ?? []).map((p) => p.r ?? 0)) : [];
  return Math.max(1, ...now, ...story);
}

function drawPoints({ layer: l, model: m, frame: f0, ctx }: LayerIn<CartesianFrame, XyModel>): LayerOut {
  const f = f0 as unknown as Frame;
  if (isOff(l)) return NOTHING;
  const bubble = l.kind === "bubble";
  const maxR = bubble ? bubbleMax(m, ctx.max) : 1;
  const data: Tagged<Prim[]>[] = [], marks: Tagged<Mark>[] = [];
  // points on a band axis (design 2b: points over bars or lines) join their category's one popover, as a line's values do
  const cat: Tagged<string>[][] = m.x.map(() => []);
  let onBand = false;
  for (const s of layerSers(l, m)) {
    if (s.hidden) continue;
    const sk = keyOf(s.name) || `s${s.i}`, ps: Prim[] = [];
    // where a point sits: a number x (scatter), a time (a (time, value) series), else its category's middle
    const at: { x: number; y: number; r?: number; i: number; xv: number | string }[] = s.pts
      ? s.pts.map((p, i) => ({ x: f.xs ? f.px(p.x) : f.time ? f.time(p.x) : NaN, y: f.val(s.axis, p.y), r: p.r, i, xv: p.x }))
      : s.y.map((v, i) => ({ x: f.mid(i), y: f.val(s.axis, v), i, xv: m.x[i] ?? String(i) }));
    for (const p of at) {
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
      const pt = s.pts?.[p.i];
      const r = bubble ? 4 + 20 * Math.sqrt((p.r ?? 0) / maxR) : 4;
      const key = `p:${sk}:${p.i}`;
      ps.push({ k: "dot", key, x: r2(p.x), y: r2(p.y), r: r2(r), role: s.role, cls: (bubble ? "xy-bubble" : "xy-point") + (s.pts ? "" : litCls(ctx, m.x[p.i])) });
      if (!s.pts) { onBand = true; cat[p.i]?.push({ z: 0, s: s.i, v: `${s.name}: ${valueText(m, s.y[p.i], s.axis)}` }); continue; }
      const hit = Math.max(r, 8);
      const text = pt && f.xs
        ? `(${valueText(m, pt.x, "x")}, ${valueText(m, pt.y)})${bubble ? `, ${m.words.size.toLowerCase()} ${valueText(m, pt.r ?? 0)}` : ""}`
        : valueText(m, pt ? pt.y : s.y[p.i], s.axis);
      marks.push({ z: Z_POINTS, s: s.i, v: { key, kind: "point", series: s.i, title: s.name, ...(pt && f.xs ? {} : { meta: String(p.xv) }), text, rect: { x: p.x - hit, y: p.y - hit, w: 2 * hit, h: 2 * hit } } });
    }
    data.push({ z: Z_POINTS, s: s.i, v: ps });
  }
  return { data, labels: [], marks, ...(onBand ? { cat } : {}) };
}

export const scatter: Preset<CartesianFrame, XyModel> = { name: "scatter", coord: "cartesian", zero: false, extent: pointsExtent, draw: drawPoints };
export const bubble: Preset<CartesianFrame, XyModel> = { name: "bubble", coord: "cartesian", zero: false, extent: pointsExtent, draw: drawPoints };

// ------------------------------------------------------------------ candlestick
/** the candle series of a layer that is drawn: its first shown one */
const candleSer = (l: LayerSpec, m: XyModel): Ser | undefined => layerSers(l, m).find((s) => s.kind === "candles" && !s.hidden);

function candleExtent(l: LayerSpec, m: XyModel, axis: AxisId): number[] {
  const out: number[] = [];
  for (const s of layerSers(l, m)) if (s.kind === "candles" && s.axis === axis) for (const c of s.candles ?? []) if (c) out.push(c[1], c[2]);
  return out;
}

function drawCandles({ layer: l, model: m, frame: f0, ctx }: LayerIn<CartesianFrame, XyModel>): LayerOut {
  const f = f0 as unknown as Frame;
  if (isOff(l)) return NOTHING;
  const s = candleSer(l, m), ax: AxisId = s?.axis ?? "y";
  const bw = Math.max(3, Math.min(f.size * 0.63, 28));
  const ps: Prim[] = [];
  const cat: Tagged<string>[][] = [];
  m.x.forEach((_, i) => {
    const c = s?.candles?.[i], ck = keyOf(m.x[i]) || String(i), x = f.mid(i);
    if (!c) {
      const b = f.plot.y + f.plot.h;
      ps.push({ k: "path", key: `w:${ck}`, d: `M${r2(x)} ${r2(b)}L${r2(x)} ${r2(b)}`, role: "good", width: "line", cls: "xy-wick xy-gap" }, { k: "rect", key: `c:${ck}`, rect: { x: r2(x - bw / 2), y: r2(b), w: r2(bw), h: 0 }, fill: "none", role: "good", edge: "none", cls: "xy-candle xy-gap" });
      cat.push([]);
      return;
    }
    const [o, h, lo, cl] = c, up = cl >= o, role = up ? "good" : "bad";
    const yo = f.val(ax, o), yc = f.val(ax, cl), top = Math.min(yo, yc), hh = Math.max(3, Math.abs(yo - yc));
    ps.push({ k: "path", key: `w:${ck}`, d: `M${r2(x)} ${r2(f.val(ax, h))}L${r2(x)} ${r2(f.val(ax, lo))}`, role, width: "line", cls: `xy-wick ${up ? "xy-up" : "xy-down"}${litCls(ctx, m.x[i])}` });
    ps.push({ k: "rect", key: `c:${ck}`, rect: { x: r2(x - bw / 2), y: r2(top), w: r2(bw), h: r2(hh) }, fill: up ? "soft" : "role", role, edge: "role", r: 2, cls: `xy-candle ${up ? "xy-up" : "xy-down"}${litCls(ctx, m.x[i])}` });
    // the category's popover: open, high, low, close first (the candle series' index orders it before the lines on top)
    cat.push(["open", "high", "low", "close"].map((w, j) => ({ z: 0, s: s!.i, role, v: `${m.words[w]}: ${valueText(m, c[j], ax)}` })));
  });
  return { data: [{ z: Z_CANDLES, s: s?.i ?? l.series[0] ?? 0, v: ps }], labels: [], marks: [], cat };
}

export const candlestick: Preset<CartesianFrame, XyModel> = { name: "candlestick", coord: "cartesian", zero: false, extent: candleExtent, draw: drawCandles };

export const PRESETS: Partial<Record<PresetName, Preset<any, any>>> = { scatter, bubble, candlestick };
