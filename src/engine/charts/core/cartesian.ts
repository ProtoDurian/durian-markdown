// The cartesian coordinate system (design 2a): x (band, time or number), y, optional y2. One frame for every cartesian chart:
// the axes, ticks, grid, the words under the plot, the room for the legend and the annotation tags, with the scales fitted to every
// layer's extent over the whole story. Owner: P1. It joins the three frames of 0.10.0:
//   - the xy look (bar, line, area, scatter, bubble, candlestick): ../xy/frame.ts makeFrame (classes xy-*);
//   - the kinds' look (histogram, box plot, violin, waterfall): `axisFrame` below, moved here from ../kinds/axisframe.ts (which
//     re-exports it), classes kd-*: a duration axis on round units of time, the names under the bands (`nameWords`), a number x
//     with round words (`binWords`, a histogram's bins);
//   - the axis words of parts/chart-kinds/layout.ts (`niceTicks`, `fitTicks`).
// A chart picks the kinds' look by its model: a preset's `model()` (layer 0) sets `XyModel.look` (a KindsLook, below).
import type { Prim, Rect } from "../../types";
import { keyOf, linearScale, tickText, type Scale } from "../axis";
import { durationText } from "../../../parts/chart-kinds/fmt";
import { fitTicks, niceTicks } from "../../../parts/chart-kinds/layout";
import type { Fmt } from "../../../parts/chart-kinds/compute";
import { ANN_ROW, domain, makeFrame, wrapWords, type Ctx, type Extent } from "../xy/frame";
import type { AxisId, KindsLook, XyModel } from "../xy/model";
import type { CartesianFrame } from "./types";

export type { KindsLook };
/** what the axis words need of the chart context */
export type AxCtx = Ctx;

export interface CartesianIn {
  /** the chart-wide xy model at the current numbers, and at the story's largest numbers (ChartCtx.max): the scales never move */
  m: XyModel; mx?: XyModel;
  rect: Rect; ctx: Ctx;
  /** room the legend takes above the plot */
  keyH: number;
  /** p19 wf: the row over the plot the frame asked for (`CartesianFrame.growTop`), now in a chart that is that much taller */
  topRow?: number;
  /** x is a number axis (scatter, bubble). Absent: a scatter or bubble chart's model says so */
  numbers?: boolean;
  /** the value axis keeps 0 in (bars, areas, stacks, any chart that moves). The kinds' look takes its own (`KindsLook.zero`) */
  zeroBase: boolean;
  /** a layer draws bars in the band (a time axis then pads half a band at each end) */
  bandBars: boolean;
  /** the values every layer needs to fit, per axis (the core sums the layers' `extent`) */
  extent: Extent;
  /** pass 19 TAGS: extra rows of tags above the plot (a tag with no free spot by its place; buildCartesian grows the chart for them) */
  tagRows?: number;
}

/** the frame of a chart in the kinds' look: a CartesianFrame plus what those presets read besides (the y title's line, bare ms ticks) */
export interface KindsFrame extends CartesianFrame { look: "kinds"; top: number; bare: boolean; /** y of the first line of words under the plot */ under: number }

/** a series that needs 0 on its value axis: a bar or an area that starts at 0 (a floating bar or a band, with a low end, does not) */
const zeroSer = (s: XyModel["sers"][number]): boolean => (s.kind === "bar" || s.kind === "area") && !s.lo;

export function cartesianFrame(i: CartesianIn): CartesianFrame {
  const { m } = i;
  if (m.look) return kindsFrame(i, m.look);
  const numbers = i.numbers ?? (m.kind === "scatter" || m.kind === "bubble");
  const candles = m.sers.some((s) => s.kind === "candles");
  // points and candles never force 0 (prices, measurements): only an axis that holds a bar or an area does, even in a story
  // (0.10.0 drew scatter, bubble and candlestick without 0, steps or not)
  const zeroBase = numbers || candles ? (axis: AxisId) => i.zeroBase && m.sers.some((s) => s.axis === axis && zeroSer(s)) : i.zeroBase;
  const f = makeFrame({ ...i, numbers, zeroBase, bandBars: i.bandBars || candles });
  return { ...f, coord: "cartesian" };
}

// ------------------------------------------------------------------ the kinds' look
/** A chart in the kinds' look: the y domain is the layers' extent (now and over the story); the rest from the model's `look`.
 *  x: names under n bands (`mid(i)`, `size`), or a number axis lo..hi edge to edge (`xs`, `px`) with round words, or nothing. */
export function kindsFrame(i: CartesianIn, look: KindsLook): KindsFrame {
  const { m, mx, rect, ctx, keyH, extent } = i;
  const d = domain(m, "y", mx, extent);
  const fr = axisFrame({
    rect, ctx, fmt: look.fmt, lo: d.lo, hi: d.hi, zero: look.zero, whole: look.whole, yLabel: m.ax.y.label, xLabel: m.ax.x.label,
    topExtra: (look.topExtra ?? 0) + (i.tagRows ?? 0) * ANN_ROW, keyH, lines: look.lines, tick: look.tick === "number" ? (t) => tickOf({ format: "number" }, t) : undefined,
  });
  const { plot } = fr, under = plot.y + plot.h + LINE, decor = [...fr.decor];
  const x = look.x;
  const n = x && "names" in x ? x.names.length : 0, band = plot.w / Math.max(1, n);
  const mid = (j: number): number => plot.x + band * (j + 0.5);
  let xs: CartesianFrame["xs"] = null, px = (_v: number): number => NaN;
  if (x && "names" in x) decor.push(...nameWords(x.names, x.keys ?? uniqKeys(x.names), mid, under, band, ctx, look.lines, [rect.x, rect.x + rect.w])); // charts2: inside the edges
  else if (x) {
    const lo = x.lo, span = x.hi - x.lo || 1;
    px = (v) => plot.x + ((v - lo) / span) * plot.w;
    const w = binWords(x, plot.w, px, ctx);
    xs = { lo, hi: x.hi, log: false, ticks: w.ticks, at: (v) => (v - lo) / span };
    for (const t of w.ticks) {
      const label = w.word(t), tw = ctx.measure(label, "sub");
      decor.push({ k: "text", key: `t:x:${keyOf(String(t))}`, x: r2(Math.max(rect.x + tw / 2, Math.min(rect.x + rect.w - tw / 2, px(t)))), y: r2(under), lines: [label], font: "sub", anchor: "middle", ink: "muted", cls: "kd-tick" });
    }
  }
  const y = fr.scale;
  return {
    coord: "cartesian", look: "kinds", plot, decor, horizontal: false, n, mid, size: band, time: null,
    scale: { y, y2: null }, val: (_a, v) => fr.y(v), xs, px, annH: (i.tagRows ?? 0) * ANN_ROW, top: fr.top, bare: fr.bare, under,
  };
}

/** the words of a number x from lo to hi (a histogram's bins): durations on round units of time as many as fit with a gap, other formats
 *  round numbers (up to 5 on a phone, 6 else), each kept only where it clears the one before. `bare`: millisecond words without the unit */
export function binWords(x: { lo: number; hi: number; fmt: Fmt; bare?: boolean }, w: number, px: (v: number) => number, ctx: AxCtx): { ticks: number[]; word: (v: number) => string } {
  const word = (v: number): string => (x.bare ? String(v) : tickOf(x.fmt, v));
  const across = roundTicksAcross(x.lo, x.hi, w, x.fmt, word, ctx);
  const ticks = across.length ? across : fitTicks(niceTicks(x.lo, x.hi, ctx.phone ? 5 : 6).filter((v) => v >= x.lo - 1e-9 && v <= x.hi + 1e-9), px, word);
  return { ticks, word };
}

// ------------------------------------------------------------------ the kinds' axis (moved unchanged from ../kinds/axisframe.ts)
/** the height of one line of 12 px type, as the stage's `sub` line */
export const LINE = 16;
export const r2 = (v: number): number => Math.round(v * 100) / 100;
// charts2: durations step on round units of time and their tick words are short ("300ms", "1m30s", not "300 ms", "1m 30s")
const isDur = (f: Fmt): boolean => f.format === "duration" || f.format === "duration-ms";
/** round steps of time, in the format's own unit: seconds for `duration`, milliseconds for `duration-ms` (10 s, 15 s, 30 s, 1 min, 2 min, 5 min ...) */
const STEPS_S = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 14400, 21600, 43200, 86400, 172800, 604800];
const STEPS_MS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000, 15000, 30000, 60000, 120000, 300000, 600000, 900000, 1800000, 3600000];
const stepsOf = (f: Fmt): number[] => (f.format === "duration-ms" ? STEPS_MS : STEPS_S);
/** a duration as a tick word: seconds or milliseconds in, "300ms", "45s", "1m30s", "2h" out */
export function shortDuration(x: number, ms: boolean): string {
  const s = ms ? x / 1000 : x;
  if (s === 0) return "0";
  if (Math.abs(s) < 1) return `${+(s * 1000).toFixed(2)}ms`;
  return durationText(s).replace(/ /g, "");
}
/** a value as an axis tick shows it (short) */
export const tickOf = (f: Fmt, x: number): string => (isDur(f) ? shortDuration(x, f.format === "duration-ms") : tickText(x, f.format, f.currency));
/** a linear scale for a duration axis on round time steps (null for any other format); at most `count` ticks */
function durationScale(lo: number, hi: number, count: number, f: Fmt, zero?: boolean): Scale | null {
  if (!isDur(f) || !Number.isFinite(lo) || !Number.isFinite(hi)) return null;
  if (zero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
  if (hi <= lo) hi = lo + 1;
  const steps = stepsOf(f);
  for (const st of steps) {
    const a = Math.floor(lo / st + 1e-9) * st, b = Math.ceil(hi / st - 1e-9) * st, n = Math.round((b - a) / st) + 1;
    if (n > Math.max(2, count)) continue;
    const ticks: number[] = [];
    for (let k = 0; k < n; k++) ticks.push(+(a + k * st).toPrecision(12));
    return { lo: a, hi: b, log: false, ticks, at: (v) => (b === a ? 0 : (v - a) / (b - a)) };
  }
  return null;
}
/** round values inside [lo, hi] for a horizontal axis `w` px long: the finest step whose words (measured) fit side by side with 12 px between; at least two when two fit */
export function roundTicksAcross(lo: number, hi: number, w: number, f: Fmt, word: (x: number) => string, ctx: AxCtx): number[] {
  const steps = isDur(f) ? stepsOf(f) : null;
  const ticksOf = (st: number): number[] => { const out: number[] = []; for (let k = Math.ceil(lo / st - 1e-9), i = 0; k * st <= hi + 1e-9 && i < 80; k++, i++) out.push(+(k * st).toPrecision(12)); return out; };
  const fits = (ts: number[]): boolean => ts.length * (Math.max(0, ...ts.map((t) => ctx.measure(word(t), "sub"))) + 12) <= w + 12;
  if (steps) { for (const st of steps) { const ts = ticksOf(st); if (ts.length >= 2 && fits(ts)) return ts; if (ts.length < 2) break; } }
  return [];
}

/** keys that stay unique when two categories share a name */
export function uniqKeys(names: string[]): string[] {
  const seen = new Set<string>();
  return names.map((n, i) => { let k = keyOf(n) || String(i); if (seen.has(k)) k = `${k}~${i}`; seen.add(k); return k; });
}

/** the lines of words under the bars: 2 when any name is long or has a space (decided from the names only, so the height never depends on the width) */
export const nameLines = (names: string[]): number => (names.some((n) => n.length > 6 || n.includes(" ")) ? 2 : 1);

/** the words under the bars: wrapped to the band, thinned (every k-th) when even one word is wider than its band */
/** charts2: the words under the bars, kept inside `room` (the chart's left and right edge): a name wider than its band at either end
 *  slides in instead of being cut by the drawing's edge (format/66 at 390: "Novembe") */
export function nameWords(names: string[], keys: string[], cx: (i: number) => number, y: number, band: number, ctx: AxCtx, maxLines: number, room?: [number, number]): Prim[] {
  const out = nameWordsFree(names, keys, cx, y, band, ctx, maxLines);
  if (!room) return out;
  return out.map((p) => {
    if (p.k !== "text") return p;
    const half = (Math.max(...p.lines.map((l) => ctx.measure(l, "sub"))) * 1.12) / 2 + 1; // the page's face is a little wider than the measure
    return { ...p, x: r2(Math.max(room[0] + half, Math.min(room[1] - half, p.x))) };
  });
}
function nameWordsFree(names: string[], keys: string[], cx: (i: number) => number, y: number, band: number, ctx: AxCtx, maxLines: number): Prim[] {
  // a name wraps at its spaces and is cut with an ellipsis past the band; names are dropped (every k-th kept) only when even a short cut does not fit
  const widest = Math.max(0, ...names.map((n) => Math.max(0, ...n.split(/\s+/).map((wd) => ctx.measure(wd, "sub")))));
  // names of one word that are wider than their band but fit two bands: every second one sits a line lower (nothing cut, nothing dropped)
  // (eng-stagebars: also names with a space, when each fits one line of two bands)
  if (maxLines >= 2 && names.length > 1 && widest > band - 4 && widest <= 2 * band - 8 && names.every((n) => ctx.measure(n, "sub") <= 2 * band - 4)) {
    const w2 = 2 * band - 4, st: Prim[] = [];
    names.forEach((n, i) => wrapWords(n, w2, ctx, 1).forEach((l) => st.push({ k: "text", key: `c:${keys[i]}:0`, x: r2(cx(i)), y: r2(y + (i % 2) * LINE), lines: [l], font: "sub", anchor: "middle", ink: "muted", cls: "kd-cat" })));
    return st;
  }
  let stride = 1;
  while (stride < names.length && band * stride < Math.min(widest, 34) + 4) stride++;
  const w = Math.max(24, band * stride - 4), out: Prim[] = [];
  names.forEach((n, i) => {
    if (i % stride) return;
    wrapWords(n, w, ctx, maxLines).forEach((l, j) => out.push({ k: "text", key: `c:${keys[i]}:${j}`, x: r2(cx(i)), y: r2(y + j * LINE), lines: [l], font: "sub", anchor: "middle", ink: "muted", cls: "kd-cat" }));
  });
  return out;
}

export interface AxisFrameIn {
  rect: Rect; ctx: AxCtx; fmt: Fmt;
  /** the value domain (the scale reaches round numbers around it) */
  lo: number; hi: number; zero?: boolean; whole?: boolean;
  yLabel: string; xLabel: string;
  /** px above the plot besides the key and the y title (a histogram's chips) */
  topExtra?: number; keyH?: number;
  /** lines of words under the plot (0 when the kind draws its own x words) */
  lines: number;
  /** a tick's words (default: the short form of the format) */
  tick?: (t: number) => string;
}
export interface AxisFrame { plot: Rect; scale: Scale; y(v: number): number; decor: Prim[]; top: number; /** the unit is in the axis title, not on the ticks */ bare: boolean }

/** room, scale and the decor: grid lines, tick words, the base line, the axis titles */
export function axisFrame(a: AxisFrameIn): AxisFrame {
  const { rect, ctx } = a;
  const gap = ctx.phone ? 4 : 6, keyH = a.keyH ?? 0;
  const titleH = a.yLabel ? LINE + 2 : 0;
  const top = keyH + (keyH ? 6 : 0) + titleH + (a.topExtra ?? 0) + (a.yLabel ? 11 : 6);
  const bottom = a.lines * LINE + 8 + (a.xLabel ? LINE + 2 : 0);
  const h = Math.max(60, rect.h - top - bottom);
  const count = Math.max(3, Math.min(6, Math.floor(h / 40)));
  const scale = durationScale(a.lo, a.hi, count, a.fmt, a.zero) ?? linearScale(a.lo, a.hi, count, { zero: a.zero, whole: a.whole });
  // charts2: on a phone a millisecond axis drops the unit from its ticks ("100", "200", "300") and names it in the axis title: "response (ms)"
  const bareMs = ctx.phone && !a.tick && a.fmt.format === "duration-ms" && scale.ticks.every((t) => Math.abs(t) < 1000);
  const word = a.tick ?? (bareMs ? (t: number) => String(t) : (t: number) => tickOf(a.fmt, t));
  const yTitle = bareMs && a.yLabel && !/\(ms\)/.test(a.yLabel) ? `${a.yLabel} (ms)` : a.yLabel;
  const tw = Math.max(0, ...scale.ticks.map((t) => ctx.measure(word(t), "sub")));
  const left = Math.ceil(tw) + gap + 2;
  const plot: Rect = { x: rect.x + left, y: rect.y + top, w: Math.max(40, rect.w - left - 8), h };
  const y = (v: number): number => plot.y + (1 - scale.at(v)) * plot.h;
  const decor: Prim[] = [];
  for (const t of scale.ticks) {
    const p = y(t), k = keyOf(String(t));
    decor.push({ k: "path", key: `g:y:${k}`, d: `M${r2(plot.x)} ${r2(p)}L${r2(plot.x + plot.w)} ${r2(p)}`, role: null, width: "thin", cls: "kd-grid" });
    decor.push({ k: "text", key: `t:y:${k}`, x: r2(plot.x - gap), y: r2(p + 4), lines: [word(t)], font: "sub", anchor: "end", ink: "muted", cls: "kd-tick" });
  }
  const by = plot.y + plot.h;
  decor.push({ k: "path", key: "axis:base", d: `M${r2(plot.x)} ${r2(by)}L${r2(plot.x + plot.w)} ${r2(by)}`, role: null, width: "thin", cls: "kd-axis" });
  if (a.yLabel) decor.push({ k: "text", key: "title:y", x: rect.x, y: rect.y + keyH + (keyH ? 6 : 0) + LINE - 3, lines: [yTitle], font: "sub", anchor: "start", ink: "muted", cls: "kd-title" });
  if (a.xLabel) decor.push({ k: "text", key: "title:x", x: r2(plot.x + plot.w), y: rect.y + rect.h - 3, lines: [a.xLabel], font: "sub", anchor: "end", ink: "muted", cls: "kd-title" });
  return { plot, scale, y, decor, top, bare: bareMs };
}
