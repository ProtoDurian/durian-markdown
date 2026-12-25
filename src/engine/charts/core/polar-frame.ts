// What the polar presets and the polar build share (B25, lane P4): the round frame, a slice's popover marks, the key prefix and the
// paint order. Kept apart from ./polar.ts so a preset (./presets/round.ts) never imports the build (no import cycle).
import type { Prim, Rect } from "../../types";
import { wholeShares } from "../radial/common";
import { buildLegend, columnH, FIXED_FROM } from "./legend";
import type { CoreCtx, LayerOut, LegendItem, LegendOpts, LegendOut, Mark, PolarFrame, Tagged } from "./types";

/** The polar frame every polar preset draws on. `angle(t)`: t is a fraction of the turn, 0..1 (category i of n is `i / n`; a pie slice's
 *  start is its running share), 0 at 12 o'clock, clockwise. `radius(v)`: the preset's value to px from the centre (a pie: 0..1 of its
 *  ring; polar area and radar: the scale's value). `leg` is the one legend. `g` is the preset's own geometry (read by its `draw`). */
export interface RoundFrame<G = unknown> extends PolarFrame { /** the one legend (core/legend.ts), already placed; its room is out of `plot` */ leg: LegendOut; g: G; /** the chart's height (taller than its rect when the legend grew it: carveLegend) */ h?: number }
const TAU = Math.PI * 2;
/** a round frame from its centre, outer radius and the preset's radius scale */
export function roundFrame<G>(i: { h?: number; plot: Rect; cx: number; cy: number; r0?: number; r1: number; radius?: (v: number) => number; decor?: Prim[]; leg: LegendOut; g: G }): RoundFrame<G> {
  const r0 = i.r0 ?? 0, r1 = i.r1;
  return { coord: "polar", plot: i.plot, decor: i.decor ?? [], cx: i.cx, cy: i.cy, r0, r1, angle: (t) => t * TAU, radius: i.radius ?? ((v) => r0 + (r1 - r0) * v), leg: i.leg, g: i.g, h: i.h };
}

// ------------------------------------------------------------------ marks of the round kinds (moved from ../build.ts roundMarks)
const bbox = (d: string): Rect => {
  const n = (d.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) ?? []).map(Number);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i + 1 < n.length; i += 2) { x0 = Math.min(x0, n[i]); x1 = Math.max(x1, n[i]); y0 = Math.min(y0, n[i + 1]); y1 = Math.max(y1, n[i + 1]); }
  return Number.isFinite(x0) ? { x: x0, y: y0, w: Math.max(2, x1 - x0), h: Math.max(2, y1 - y0) } : { x: 0, y: 0, w: 0, h: 0 };
};
const num = (v: unknown, fmt: (v: number) => string): string => (typeof v === "number" && Number.isFinite(v) ? fmt(v) : "no value");
/** marks of the round kinds: a slice (its category and number), a radar corner (its axis, series and number), read from the primitives */
export function roundMarks(spec: { kind: string; x: string[]; series: { name: string }[]; opts: Record<string, string> }, values: number[][], prims: Prim[], hidden: Set<number> = new Set()): Mark[] {
  const names = (n: number) => spec.x[n] ?? String(n + 1), out: Mark[] = [];
  const fmt = (v: number) => (spec.opts.format === "percent" ? `${+v.toFixed(2)}%` : v.toLocaleString("en-US", { maximumFractionDigits: 2 }));
  for (const p of prims) {
    const m = /^slice:(\d+):(\d+)$/.exec(p.key), q = /^pt:(\d+):(\d+)$/.exec(p.key);
    if (m && p.k === "path") {
      const s = +m[1], i = +m[2], v = values[s]?.[i], row = (values[s] ?? []).filter((x, j) => Number.isFinite(x) && x > 0 && !hidden.has(j)), total = row.reduce((a, b) => a + b, 0);
      if (!(v > 0)) continue;
      const shown = hidden.size && spec.kind !== "polar" ? " of the shown" : "";
      // the share is the key's own (whole percents that add up to 100: wholeShares), not a rounding of its own: the key said 36% where the card said 35%
      const share = wholeShares((values[s] ?? []).map((x, j) => (hidden.has(j) || !(x > 0) ? 0 : x)))[i], hasShare = spec.kind !== "polar" && total > 0;
      const role = p.role ?? undefined, series = spec.series[s]?.name;
      out.push({ key: p.key, kind: "slice", rect: bbox(p.d), title: names(i), meta: spec.series.length > 1 ? series : undefined, text: `${num(v, fmt)}${hasShare ? ` · ${share}%${shown}` : ""}`,
        rows: [{ label: series ?? "Value", value: num(v, fmt), role }, ...(hasShare ? [{ label: `Share${shown}`, value: `${share}%`, role }] : [])] });
    } else if (q && p.k === "dot") {
      const s = +q[1], i = +q[2];
      out.push({ key: p.key, kind: "point", rect: { x: p.x - 10, y: p.y - 10, w: 20, h: 20 }, title: names(i), meta: spec.series.length > 1 ? spec.series[s]?.name : undefined, text: num(values[s]?.[i], fmt),
        rows: [{ label: spec.series[s]?.name ?? "Value", value: num(values[s]?.[i], fmt), role: p.role ?? undefined }] });
    }
  }
  return out;
}

// ------------------------------------------------------------------ paint order (the cartesian build's, for the polar build)
/** sort tagged pieces by z then series (stable) */
export const sortZ = <T,>(xs: Tagged<T>[]): Tagged<T>[] => xs.map((x, n) => [x, n] as const).sort((a, b) => a[0].z - b[0].z || a[0].s - b[0].s || a[1] - b[1]).map(([x]) => x);
/** a layer's keys with the prefix of a `layers:` layer n >= 1 */
export function prefixKeys(out: LayerOut, pre: string): LayerOut {
  if (!pre) return out;
  const p = (x: Prim): Prim => ({ ...x, key: pre + x.key });
  return { ...out, data: out.data.map((t) => ({ ...t, v: t.v.map(p) })), labels: out.labels.map((t) => ({ ...t, v: t.v.map(p) })), marks: out.marks.map((t) => ({ ...t, v: { ...t.v, key: pre + t.v.key } })) };
}

// ------------------------------------------------------------------ the one legend, carved out of the chart's rect
/** where the legend sits: the writer's `legend.at`, else beside a wide chart and below a narrow one (the round key's old rule) */
export function legendSide(o: LegendOpts, rect: Rect): "top" | "bottom" | "right" {
  return o.at !== "auto" ? o.at : rect.w >= 380 && rect.w >= 1.3 * rect.h ? "right" : "bottom";
}
/** the legend for `items` placed in `rect`, and the plot that is left (the circle's room). A column at the right is centred along the plot. */
/** pfix: `rect` back is the chart's rect, taller by the legend's `grow` (44 px rows on a phone, a "Show all" row): the circle keeps the room 0.10.0 gave it. */
export function carveLegend(items: LegendItem[], rect0: Rect, ctx: CoreCtx, o: LegendOpts, /** a kind that had no legend in 0.10.0 (sunburst): the chart grows by the whole legend */ whole = false): { leg: LegendOut; plot: Rect; rect: Rect } {
  let rect = rect0;
  if (o.off || !items.length) return { leg: { prims: [], marks: [], h: 0, w: 0 }, plot: rect, rect };
  const at = legendSide(o, rect), opts = { ...o, at };
  // a column is as tall as its items (22 px each, "Show all" last, counted always: the first hide must not move it): centre it, so the circle and its key sit level
  const rows = items.length + (items.some((it) => it.i < FIXED_FROM) ? 1 : 0), colH = columnH(rows, !!ctx.phone);
  const r = at === "right" && colH < rect.h ? { ...rect, y: rect.y + (rect.h - colH) / 2, h: colH } : rect;
  let leg = buildLegend({ items, rect: r, ctx, opts });
  const more = at === "right" ? 0 : whole ? leg.h : leg.grow ?? 0;
  if (more > 0) { rect = { ...rect, h: rect.h + more }; leg = buildLegend({ items, rect, ctx, opts }); }
  if (at === "right" && leg.w > 0) {
    // the circle and its column sit together, level, in the middle of the chart (not a circle at the left and a column far away)
    const colW = leg.w - 8, D = Math.max(60, Math.min(rect.w - leg.w - 24 - 16, rect.h - 16)), total = D + 16 + 24 + colW, start = Math.max(0, (rect.w - total) / 2);
    const r2 = { ...r, w: Math.min(rect.w, start + total) };
    leg = buildLegend({ items, rect: r2, ctx, opts });
    return { leg, plot: { ...rect, x: rect.x + start, w: Math.max(60, Math.min(rect.w - start, D + 16)) }, rect };
  }
  const plot = at === "right" ? { ...rect, w: Math.max(60, rect.w - leg.w) } : at === "top" ? { ...rect, y: rect.y + leg.h, h: Math.max(60, rect.h - leg.h) } : { ...rect, h: Math.max(60, rect.h - leg.h) };
  return { leg, plot, rect };
}
