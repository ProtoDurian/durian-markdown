// The sparkline as a chart preset (B25, lane P3): "cartesian, line or bar layer, no axes, no legend". Pure and small: it imports only
// types, so the inline `:spark[...]` never loads the popover, the legend or the rest of the chart core. The geometry is one function
// (`sparkGeometry`); the inline view draws it as plain SVG, and the preset (`SPARKLINE.own`) gives the same shapes as primitives, so a
// chart that holds a sparkline layer (a stats tile) draws the same line.
import type { Built, ChartModel, CoreCtx, Preset, Prim, Rect } from "../../engine/charts/core/types";

/** the sparkline's own size in a sentence (SVG units) and its inner margin */
export const SPARK_W = 64, SPARK_H = 16, SPARK_PAD = 2;
export interface SparkBar { x: number; y: number; w: number; h: number }
/** what a writer can add to the numbers (design 4: a reference line or band, and the last / lowest / highest point); all optional */
export interface SparkExtras { points?: readonly ("last" | "min" | "max")[]; ref?: number; band?: readonly [number, number] }
/** the shapes: `ref`, `band`, `dots` (line style: the lowest / highest point) and `hot` (bar style: the bars to stress) are there only when asked for */
export interface SparkGeo {
  bars: SparkBar[]; points: string; last: { x: number; y: number } | null;
  ref?: number; band?: { y: number; h: number }; dots?: { kind: "min" | "max"; x: number; y: number }[]; hot?: number[];
}

/** the shapes of one sparkline in a box of `w` x `h`: bars (bar style) or a polyline and its last point (line style); a reference or band widens the scale to hold it */
export function sparkGeometry(v: number[], style: "line" | "bar", w = SPARK_W, h = SPARK_H, pad = SPARK_PAD, x: SparkExtras = {}): SparkGeo {
  const ends = [...v, ...(x.ref !== undefined ? [x.ref] : []), ...(x.band ?? [])];
  const lo = Math.min(...ends), hi = Math.max(...ends), span = hi - lo || 1;
  const y = (n: number) => h - pad - ((n - lo) / span) * (h - pad * 2);
  const xs = (i: number) => pad + (v.length > 1 ? i / (v.length - 1) : 0) * (w - pad * 2);
  const out: SparkGeo = { bars: [], points: "", last: null };
  if (style === "bar") {
    const bw = (w - pad * 2) / v.length;
    out.bars = v.map((n, i) => { const bh = Math.max(1.5, h - pad - y(n)); return { x: pad + i * bw + bw * 0.15, y: h - pad - bh, w: bw * 0.7, h: bh }; });
  } else {
    out.points = v.map((n, i) => `${xs(i).toFixed(1)},${y(n).toFixed(1)}`).join(" ");
    out.last = { x: xs(v.length - 1), y: y(v[v.length - 1]) };
  }
  if (x.ref !== undefined) out.ref = y(x.ref);
  if (x.band) out.band = { y: y(x.band[1]), h: Math.max(0.5, y(x.band[0]) - y(x.band[1])) };
  if (x.points?.length) {
    const at = { last: v.length - 1, min: v.indexOf(Math.min(...v)), max: v.indexOf(Math.max(...v)) };
    if (style === "bar") out.hot = [...new Set(x.points.map((p) => at[p]))].sort((p, q) => p - q);
    else {
      const dots = (["min", "max"] as const).filter((p) => x.points!.includes(p) && at[p] !== v.length - 1).map((p) => ({ kind: p, x: xs(at[p]), y: y(v[at[p]]) }));
      if (dots.length) out.dots = dots;
    }
  }
  return out;
}

const r1 = (n: number) => Math.round(n * 10) / 10;
/** the sparkline layer: the chart's first series is the numbers, `opts.style` is `line` or `bar`, its role is the colour word */
function own(m: ChartModel, rect: Rect, _ctx: CoreCtx): Built {
  const v = (m.values[0] ?? []).filter((x) => Number.isFinite(x));
  if (!v.length) return { prims: [], marks: [] };
  const style = m.spec.opts.style === "bar" ? "bar" : "line", role = m.spec.series[0]?.role ?? "acc";
  const o = m.spec.opts, band = o.band?.split("..").map(Number), points = (o.points ?? "").split(" ").filter((p): p is "last" | "min" | "max" => p === "last" || p === "min" || p === "max");
  const extras: SparkExtras = { ...(points.length ? { points } : {}), ...(o.ref !== undefined && Number.isFinite(+o.ref) ? { ref: +o.ref } : {}), ...(band?.length === 2 && band.every(Number.isFinite) ? { band: [band[0], band[1]] as const } : {}) };
  const g = sparkGeometry(v, style, rect.w, rect.h, SPARK_PAD, extras), prims: Prim[] = [];
  if (g.band) prims.push({ k: "rect", key: "band:0", rect: { x: r1(rect.x), y: r1(rect.y + g.band.y), w: r1(rect.w), h: r1(g.band.h) }, fill: "soft", role, edge: "none", cls: "xy-band" });
  if (g.ref !== undefined) prims.push({ k: "path", key: "ref:0", d: `M${r1(rect.x)} ${r1(rect.y + g.ref)}L${r1(rect.x + rect.w)} ${r1(rect.y + g.ref)}`, role: null, width: "thin", dashed: true, cls: "xy-ref" });
  if (style === "bar") g.bars.forEach((b, i) => prims.push({ k: "rect", key: `b:${i}:0`, rect: { x: r1(rect.x + b.x), y: r1(rect.y + b.y), w: r1(b.w), h: r1(b.h) }, fill: "role", role, edge: "none", r: 1, cls: g.hot && !g.hot.includes(i) ? "xy-bar xy-dim" : "xy-bar" }));
  else {
    const d = g.points.split(" ").map((p, i) => { const [x, y] = p.split(",").map(Number); return `${i ? "L" : "M"}${r1(rect.x + x)} ${r1(rect.y + y)}`; }).join("");
    prims.push({ k: "path", key: "l:0", d, role, width: "line", cls: "xy-line" });
    if (g.last) prims.push({ k: "dot", key: "m:0:last", x: r1(rect.x + g.last.x), y: r1(rect.y + g.last.y), r: 2.2, role });
    for (const d of g.dots ?? []) prims.push({ k: "dot", key: `m:0:${d.kind}`, x: r1(rect.x + d.x), y: r1(rect.y + d.y), r: 2.2, role });
  }
  return { prims, marks: [] };
}

export const SPARKLINE: Preset<any, any> = { name: "sparkline", coord: "cartesian", own, draw: () => ({ data: [], labels: [], marks: [] }) };
