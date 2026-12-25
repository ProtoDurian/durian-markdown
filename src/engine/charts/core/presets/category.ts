// The bar, line and area presets on the cartesian coordinate system (the port of ../../xy/category.ts buildCategory through the
// core): grouped, stacked, 100% stacked, floating, horizontal, second axis, time axis, (time, value) points. Owner: P1 (written
// by core as the worked example). Keys are today's (`b:<cat>:<series>`, `l:<series>`, `a:<series>`, `m:<series>:<i>`,
// `v:<cat>:<series>`, `pt:<series>:<i>`); the core prefixes `L<n>:` for a `layers:` layer n >= 1.
import type { Prim, Rect } from "../../../types";
import { keyOf, tickText } from "../../axis";
import { r2, type Frame } from "../../xy/frame";
import type { Ser, XyModel } from "../../xy/model";
import { litCls, valueText } from "../../xy/shared";
import { linePoints, linePrims } from "../../xy/category";
import type { AxisId, CartesianFrame, LayerIn, LayerOut, LayerSpec, Mark, Preset, Tagged } from "../types";

/** the series of a layer in a model (the current numbers, or the story's largest) */
export const layerSers = (l: LayerSpec, m: XyModel): Ser[] => l.series.map((i) => m.sers[i]).filter((s): s is Ser => !!s);
/** a layer a step has taken away (its words `off: "1"`): it draws nothing, but its numbers still fit the scales, so nothing else moves
 *  when it leaves or comes back (design 2b: "a step may add or remove a layer"; the fence reader keeps every layer of the story in each step) */
export const isOff = (l: LayerSpec): boolean => l.opts.off === "1";
export const NOTHING: LayerOut = { data: [], labels: [], marks: [] };
/** a series that stacks in its layer: the layer stacks, it is on y, not a floating range, not (time, value) points */
const stackable = (l: LayerSpec, s: Ser): boolean => !!l.stacked && s.axis === "y" && s.lo === null && !s.pts;

/** the stack of a layer: each stacking series' bottom and top per category, and the category totals (for 100%) */
export function stackOf(l: LayerSpec, m: XyModel): { total: number[]; top: Record<number, number[]>; bot: Record<number, number[]> } {
  const vis = layerSers(l, m).filter((s) => !s.hidden);
  const total = m.x.map((_, i) => vis.filter((s) => stackable(l, s)).reduce((a, s) => a + (Number.isFinite(s.y[i]) ? Math.abs(s.y[i]) : 0), 0));
  const top: Record<number, number[]> = {}, bot: Record<number, number[]> = {};
  if (l.stacked) {
    const pos = m.x.map(() => 0), neg = m.x.map(() => 0);
    for (const s of vis.filter((x) => stackable(l, x))) {
      top[s.i] = []; bot[s.i] = [];
      s.y.forEach((raw, i) => {
        const v = Number.isFinite(raw) ? (l.stacked === "percent" && total[i] ? (100 * raw) / total[i] : raw) : 0;
        if (v >= 0) { bot[s.i][i] = pos[i]; pos[i] += v; top[s.i][i] = pos[i]; } else { bot[s.i][i] = neg[i]; neg[i] += v; top[s.i][i] = neg[i]; }
        if (!Number.isFinite(raw)) top[s.i][i] = bot[s.i][i];
      });
    }
  }
  return { total, top, bot };
}

/** the values a bar, line or area layer needs on an axis: a stack's running totals (0 and 100 for 100%), every other number.
 *  Hidden series count too (design 3: hiding a series in the legend keeps the scales still) */
export function categoryExtent(l: LayerSpec, m: XyModel, axis: AxisId): number[] {
  const all: number[] = [];
  const on = layerSers(l, m).filter((s) => s.axis === axis);
  const stack = !!l.stacked && axis === "y";
  const st = on.filter((s) => s.lo === null);
  if (stack) {
    const pos = m.x.map(() => 0), neg = m.x.map(() => 0);
    for (const s of st) s.y.forEach((v, i) => { if (Number.isFinite(v)) (v >= 0 ? (pos[i] += v) : (neg[i] += v)); });
    if (l.stacked === "percent") all.push(0, 100); else all.push(...pos, ...neg);
  }
  for (const s of on) {
    if (stack && st.includes(s)) continue;
    if (s.pts) { for (const p of s.pts) all.push(p.y); continue; }
    for (const v of s.y) if (Number.isFinite(v)) all.push(v);
    if (s.lo) for (const v of s.lo) if (Number.isFinite(v)) all.push(v);
  }
  return all;
}

/** the popover lines of category i for a layer's series (one line each), tagged by series so the core lists them in series order */
function catLines(l: LayerSpec, m: XyModel, total: number[]): Tagged<string>[][] {
  const vis = layerSers(l, m).filter((s) => !s.hidden);
  return m.x.map((_, i) => {
    const out: Tagged<string>[] = [];
    for (const s of vis) {
      if (s.pts) continue;
      const raw = s.y[i];
      if (!Number.isFinite(raw)) continue;
      const ax = s.axis;
      let t: string;
      if (s.lo) t = `${valueText(m, s.lo[i], ax)} to ${valueText(m, raw, ax)}`;
      else if (l.stacked === "percent" && stackable(l, s)) t = `${Math.round((100 * raw / (total[i] || 1)) * 10) / 10}% (${valueText(m, raw, ax)})`;
      else t = valueText(m, raw, ax);
      out.push({ z: 0, s: s.i, v: `${s.name}: ${t}` });
    }
    return out;
  });
}

// ------------------------------------------------------------------ bar
/** the band slots a bar layer takes: one per bar series, a stack takes one */
function barSlots(l: LayerSpec, m: XyModel): number {
  if (isOff(l)) return 0;
  const bars = layerSers(l, m).filter((s) => !s.hidden);
  return l.stacked ? bars.filter((s) => !stackable(l, s)).length + (bars.some((s) => stackable(l, s)) ? 1 : 0) : bars.length;
}
function drawBars({ layer: l, model: m, frame: f0, ctx, slots }: LayerIn<CartesianFrame, XyModel>): LayerOut {
  if (isOff(l)) return NOTHING;
  const f = f0 as unknown as Frame, horizontal = m.horizontal, n = m.x.length;
  const bars = layerSers(l, m).filter((s) => !s.hidden);
  const { total, top, bot } = stackOf(l, m);
  const all = slots?.total ?? barSlots(l, m);
  let slot = slots?.first ?? 0; const stackSlot = new Map<number, number>();
  for (const s of bars) { if (l.stacked && stackable(l, s)) { if (!stackSlot.has(-1)) stackSlot.set(-1, slot++); stackSlot.set(s.i, stackSlot.get(-1)!); } else stackSlot.set(s.i, slot++); }
  const groupW = Math.min(f.size * 0.82, all * 84), slotW = groupW / Math.max(1, all), barW = Math.min(slotW * 0.9, 76);
  const data: Tagged<Prim[]>[] = [], labels: Tagged<Prim[]>[] = [];
  for (const s of bars) {
    const j = stackSlot.get(s.i) ?? 0, sk = keyOf(s.name) || `s${s.i}`, bp: Prim[] = [], lp: Prim[] = [];
    for (let i = 0; i < n; i++) {
      const c = f.mid(i) - groupW / 2 + j * slotW + (slotW - barW) / 2;
      let lo: number, hi: number;
      const raw = s.y[i];
      if (l.stacked && stackable(l, s)) { lo = bot[s.i][i]; hi = top[s.i][i]; if (hi < lo) [lo, hi] = [hi, lo]; }
      else if (s.lo) { lo = s.lo[i]; hi = raw; }
      else { lo = 0; hi = raw; if (hi < lo) [lo, hi] = [hi, lo]; }
      const empty = !Number.isFinite(hi) || !Number.isFinite(lo);
      const a = empty ? f.val(s.axis, 0) : f.val(s.axis, lo), b = empty ? a : f.val(s.axis, hi);
      let r: Rect;
      if (horizontal) r = { x: r2(Math.min(a, b)), y: r2(c), w: r2(Math.abs(b - a)), h: r2(barW) };
      else r = { x: r2(c), y: r2(Math.min(a, b)), w: r2(barW), h: r2(Math.abs(b - a)) };
      const rad = Math.max(0, Math.min(5, (horizontal ? r.h : r.w) / 2, (horizontal ? r.w : r.h) / 2));
      bp.push({ k: "rect", key: `b:${keyOf(m.x[i]) || i}:${sk}`, rect: r, fill: "role", role: s.role, edge: "none", r: rad, cls: (empty ? "xy-bar xy-gap" : "xy-bar") + litCls(ctx, m.x[i]) });
      if (m.showValues && !empty) {
        const label = tickText(s.lo ? hi : raw, m.ax.y.format, m.ax.y.currency);
        const w = ctx.measure(label, "small-b");
        const inside = !!(l.stacked && stackable(l, s));
        if (horizontal ? (inside ? r.w > w + 6 : true) : w <= slotW + 10) {
          if (horizontal) lp.push({ k: "text", key: `v:${keyOf(m.x[i]) || i}:${sk}`, x: inside ? r.x + r.w / 2 : r.x + r.w + 4, y: r.y + r.h / 2 + 4, lines: [label], font: "small-b", anchor: inside ? "middle" : "start", ink: "ink", cls: "xy-value" });
          else if (!inside || r.h > 18) lp.push({ k: "text", key: `v:${keyOf(m.x[i]) || i}:${sk}`, x: r.x + r.w / 2, y: inside ? r.y + r.h / 2 + 4 : r.y - 4, lines: [label], font: "small-b", anchor: "middle", ink: "ink", cls: "xy-value" });
        }
      }
    }
    data.push({ z: 10, s: s.i, v: bp });
    labels.push({ z: 10, s: s.i, v: lp });
  }
  return { data, labels, marks: [], cat: catLines(l, m, total) };
}

// ------------------------------------------------------------------ line and area
function drawLines({ layer: l, model: m, frame: f0 }: LayerIn<CartesianFrame, XyModel>): LayerOut {
  if (isOff(l)) return NOTHING;
  const f = f0 as unknown as Frame;
  const vis = layerSers(l, m).filter((s) => !s.hidden);
  const { total, top, bot } = stackOf(l, m);
  const data: Tagged<Prim[]>[] = [], marks: Tagged<Mark>[] = [];
  for (const s of vis.filter((x) => x.kind === "area" || x.kind === "line")) {
    const area = s.kind === "area";
    const stacked = !!l.stacked && stackable(l, s);
    const pts = linePoints(m, f, s, stacked ? top[s.i] : undefined);
    // an area with a low end (a range, B25 design 2b "area band"): filled from its low line up to its high line
    const floor = f.val(s.axis, 0);
    const base = stacked ? (bot[s.i] ?? []).map((v) => f.val(s.axis, v)) : area && s.lo ? s.lo.map((v) => (Number.isFinite(v) ? f.val(s.axis, v) : floor)) : null;
    // a line over candles has no markers (0.10.0: a moving average is a plain line)
    const drawn = linePrims(f, { ...s, marker: s.marker }, pts, base, area, m.kind !== "candlestick");
    // pass 21g: the fill of an area lies under the bars of a bar-and-area chart (z 5, bars are 10); its line and dots stay above (z 20)
    const fill = drawn.filter((p) => p.key.startsWith("a:"));
    if (fill.length) data.push({ z: 5, s: s.i, v: fill });
    data.push({ z: 20, s: s.i, v: fill.length ? drawn.filter((p) => !p.key.startsWith("a:")) : drawn });
  }
  for (const s of vis) if (s.pts) s.pts.forEach((p, i) => {
    if (!Number.isFinite(p.y)) return;
    if (f.time) marks.push({ z: 20, s: s.i, v: { key: `pt:${keyOf(s.name)}:${i}`, kind: "point", title: s.name, meta: String(p.x), text: valueText(m, p.y, s.axis), series: s.i, rect: { x: f.time(p.x) - 8, y: f.val(s.axis, p.y) - 8, w: 16, h: 16 } } });
    // a line over a scatter (number x, B25): each point says its x and y as the scatter's do
    else if (f.xs && Number.isFinite(p.x)) marks.push({ z: 20, s: s.i, v: { key: `pt:${keyOf(s.name)}:${i}`, kind: "point", title: s.name, text: `(${valueText(m, p.x, "x")}, ${valueText(m, p.y, s.axis)})`, series: s.i, rect: { x: f.px(p.x) - 8, y: f.val(s.axis, p.y) - 8, w: 16, h: 16 } } });
  });
  return { data, labels: [], marks, cat: catLines(l, m, total) };
}

export const bar: Preset<CartesianFrame, XyModel> = { name: "bar", coord: "cartesian", zero: true, extent: categoryExtent, slots: barSlots, draw: drawBars };
export const line: Preset<CartesianFrame, XyModel> = { name: "line", coord: "cartesian", zero: false, extent: categoryExtent, draw: drawLines };
export const area: Preset<CartesianFrame, XyModel> = { name: "area", coord: "cartesian", zero: true, extent: categoryExtent, draw: drawLines };
