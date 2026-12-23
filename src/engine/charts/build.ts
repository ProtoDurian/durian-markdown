// One entry for the page: primitives and marks of a chart of any kind. xy kinds give their own marks (a bar's category, a point,
// a candle, a cell, an annotation, a key item); the eight kinds of ./kinds.ts give theirs; pie, doughnut, polar and radar get
// theirs here from the primitives (a slice, a radar corner). The marks are what the page puts one popover on.
import type { ChartCtx, ChartKind, ChartSpec, Prim, Rect } from "../types";
import { CHART } from "./index";
import { xyBuild } from "./xy";
import { kindBuild, kindHeight, kindWidth, KIND_NAMES, type KMark } from "./kinds";
import { RADIAL_KINDS } from "./legacy";
import { coreBuild } from "./core/build";
import { roundMarks } from "./core/polar-frame";

/** a popover place: `kind` says what it is; `series` a key item's series; `zoom` a tree's node to open; `skip` is not walked by the arrow keys */
export type PMark = { key: string; kind: string; rect: Rect; title: string; meta?: string; text?: string; said?: string; rows?: { label: string; value: string; role?: string }[]; lead?: boolean; guide?: number; note?: number; series?: number; zoom?: number; skip?: boolean; hit?: string; help?: { rect: Rect; hit: string }; card?: { x: number; y: number }; under?: boolean };
export type BuildCtx = Omit<ChartCtx, "step" | "prev" | "max" | "lit"> & Partial<Pick<ChartCtx, "step" | "prev" | "max" | "lit">> & { zoom?: number; keepH?: number; pins?: boolean };
export const XY_NAMES: string[] = ["bar", "line", "area", "scatter", "bubble", "candlestick", "heatmap"];
export const isKindsChart = (k: string): boolean => KIND_NAMES.includes(k as ChartKind);

/** `h` (when set): the height the chart needs, more than `rect.h` (a legend that grows the chart, so the plot keeps its size) */
export function buildChart(spec: ChartSpec, values: number[][], rect: Rect, ctx: BuildCtx): { prims: Prim[]; marks: PMark[]; h?: number; tagRows?: number; fit?: boolean } {
  // B25: a chart whose layers are all ported draws through the core (core/build.ts); the rest below, unchanged
  const viaCore = coreBuild(spec, values, rect, ctx);
  if (viaCore) return viaCore;
  const k = spec.kind;
  if (XY_NAMES.includes(k)) { const b = xyBuild(spec, values, rect, ctx); return { prims: b.prims, marks: b.marks }; }
  if (isKindsChart(k)) { const b = kindBuild(spec, rect, { step: 0, prev: null, max: [], lit: [], ...ctx }); return { prims: b.prims, marks: b.marks as KMark[] }; }
  const d = CHART[k as ChartKind];
  if (!d) throw new Error(`chart: no drawing for ${k}`);
  const prims = d.draw(spec, values, rect, { step: 0, prev: null, max: [], lit: [], ...ctx });
  return { prims, marks: RADIAL_KINDS.includes(k) ? roundMarks(spec, values, prims) : [] };
}
export { kindHeight, kindWidth };
