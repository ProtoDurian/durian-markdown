// The partition coordinate system (design 2a: treemap, funnel, units). Owner: P5.
// No axes: the shape is the value. The frame is the chart's rect (a partition has no decor of its own: its blocks, bands and tiles are
// the data). A chart builds like cartesian does (./build.ts buildCartesian): chart-wide model of layer 0 -> frame -> each layer draws ->
// one paint order (annotations under, decor, data by z, annotations over, labels, legend) -> one mark list.
// `composeLayers` is that last part, shared with ./calendar.ts (same order, same keys, same marks).
// Hooks still to fill when the lanes hand them over: P6's `buildLegend` (groups of a treemap, stages of a funnel, units groups) and
// P7's `drawAnnotations` (`on:` a node, a stage, a unit group). Each has one marked place below.
import type { Prim } from "../../types";
import type { CoordBuild } from "./build";
import { keyPrefix } from "./read";
import { PRESETS } from "./presets/index";
import { buildLegend, legendAt } from "./legend";
import { legendItemsOf, type KindModel } from "./presets/partition";
import { annotationsOf, drawAnnotations, wordBoxes, type Anchor } from "./annotations";
import type { AnyFrame, Annotation, Built, ChartModel, CoordFrame, CoreCtx, LayerOut, LegendOpts, LegendOut, Mark, PartitionFrame, Preset, Rect, Tagged } from "./types";

/** the partition frame: the whole rect is the plot, there is nothing to draw once */
export function partitionFrame(rect: Rect): PartitionFrame { return { coord: "partition", plot: rect, decor: [] }; }

/** sort tagged pieces by z, then series (stable). A copy of build.ts byZ: build.ts imports this file, so it cannot be imported back. */
const byZ = <T,>(xs: Tagged<T>[]): Tagged<T>[] => xs.map((x, n) => [x, n] as const).sort((a, b) => a[0].z - b[0].z || a[0].s - b[0].s || a[1] - b[1]).map(([x]) => x);
/** a layer's keys with its prefix (`L<n>:` for a `layers:` layer n >= 1; old syntax has none) */
function prefixed(out: LayerOut, pre: string): LayerOut {
  if (!pre) return out;
  const p = (x: Prim): Prim => ({ ...x, key: pre + x.key });
  return { ...out, data: out.data.map((t) => ({ ...t, v: t.v.map(p) })), labels: out.labels.map((t) => ({ ...t, v: t.v.map(p) })), marks: out.marks.map((t) => ({ ...t, v: { ...t.v, key: pre + t.v.key } })) };
}

/** every layer draws on the frame; the pieces go in the core's one paint order and mark list */
export function composeLayers<F extends CoordFrame, M>(model: ChartModel, frame: F, m: M, ctx: CoreCtx, extra?: { under?: Prim[]; over?: Prim[]; legend?: Prim[]; marks?: Mark[] }): Built {
  const outs = model.layers.map((l, n) => prefixed((PRESETS[l.kind] as Preset<F, M>).draw({ layer: l, index: n, model: m, frame, ctx }), keyPrefix(model.spec, n)));
  const data = byZ(outs.flatMap((o) => o.data)).flatMap((t) => t.v);
  const labels = byZ(outs.flatMap((o) => o.labels)).flatMap((t) => t.v);
  const own = byZ(outs.flatMap((o) => o.marks)).map((t) => t.v);
  return { prims: [...(extra?.under ?? []), ...frame.decor, ...data, ...(extra?.over ?? []), ...labels, ...(extra?.legend ?? [])], marks: [...(extra?.marks ?? []), ...own] };
}

/** the plot rect left when the legend has taken its room (`at`: above, at the foot, or a column at the right) */
export function carve(rect: Rect, lg: { h: number; w: number }, opts: LegendOpts): Rect {
  const at = legendAt(opts);
  if (at === "right") return { ...rect, w: Math.max(40, rect.w - lg.w) };
  return { x: rect.x, y: at === "top" ? rect.y + lg.h : rect.y, w: rect.w, h: Math.max(40, rect.h - lg.h) };
}

/** a chart whose layer 0 is treemap, funnel or units: legend (its room first) -> frame in what is left -> layers -> annotations -> one mark list */
export const buildPartition: CoordBuild = (model, rect0, ctx) => {
  let rect = rect0;
  const p0 = PRESETS[model.layers[0].kind] as Preset<PartitionFrame, KindModel>;
  const m = p0.model ? p0.model(model.spec, model.values) : undefined;
  const items = m && "full" in m ? legendItemsOf(m, model.spec) : [];
  let lg = items.length ? buildLegend({ items, rect, ctx, opts: model.opts.legend }) : { prims: [], marks: [], h: 0, w: 0 } as LegendOut;
  // pfix: a treemap or funnel had no legend in 0.10.0: its legend (above or below) grows the chart by its whole height, so the blocks and bands keep their room
  if (lg.h > 0 && legendAt(model.opts.legend) !== "right") { rect = { ...rect, h: rect.h + lg.h }; lg = buildLegend({ items, rect, ctx, opts: model.opts.legend }); }
  const frame = partitionFrame(carve(rect, lg, model.opts.legend));
  const b = annotate(model, frame, composeLayers(model, frame, m, ctx), ctx);
  return { prims: [...b.prims, ...lg.prims], marks: [...lg.marks, ...b.marks], ...(rect.h > rect0.h ? { h: rect.h } : {}) };
};

// ------------------------------------------------------------------ annotations (P7's drawAnnotations; design 4)
const centre = (r: Rect): Anchor => ({ x: Math.round((r.x + r.w / 2) * 100) / 100, y: Math.round((r.y + r.h / 2) * 100) / 100 });
/** the box of a path's points (a funnel band: M, H, L commands with absolute numbers) */
function boxOf(d: string): Rect | undefined {
  const xs: number[] = [], ys: number[] = [];
  let x = 0, y = 0;
  for (const [, c, a] of d.matchAll(/([MLHVZ])([^MLHVZ]*)/g)) {
    const n = a.trim() ? a.trim().split(/[ ,]+/).map(Number) : [];
    if (c === "H") x = n[0]; else if (c === "V") y = n[0]; else if (c === "M" || c === "L") { x = n[0]; y = n[1]; } else continue;
    xs.push(x); ys.push(y);
  }
  return xs.length && xs.every(Number.isFinite) && ys.every(Number.isFinite) ? { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) } : undefined;
}
/** where each named thing of the drawn chart is, read from its marks: a treemap node by name (tile), a funnel stage by name, a calendar
 *  day by date (`2026-11-12`), and a calendar band `<from>|<to>` (its rect is the days' box). A name with no place has no anchor
 *  (units has none: its squares are not named things); the annotation then stays in the list only. */
export function anchorsOf(model: ChartModel, built: Built, anns: Annotation[]): Record<string, Anchor> {
  const out: Record<string, Anchor> = {}, kind = model.layers[0].kind;
  if (kind === "calendar") {
    const days = built.marks.filter((m) => m.kind === "day").map((m) => ({ date: m.key.slice(4), rect: m.rect }));
    for (const d of days) out[d.date] = centre(d.rect);
    for (const a of anns) {
      if (a.kind !== "band" || !a.on?.includes("|")) continue;
      const [from, to] = a.on.split("|"), inside = days.filter((d) => d.date >= from && d.date <= to);
      if (!inside.length) continue;
      const x0 = Math.min(...inside.map((d) => d.rect.x)), y0 = Math.min(...inside.map((d) => d.rect.y)), x1 = Math.max(...inside.map((d) => d.rect.x + d.rect.w)), y1 = Math.max(...inside.map((d) => d.rect.y + d.rect.h));
      const rect = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
      out[a.on] = { ...centre(rect), rect };
    }
  } else if (kind === "treemap" || kind === "funnel") {
    // pfix: a funnel stage is its drawn band, not the whole width of its row (a note's pin went to the row's far corner, away from the band)
    const band = (key: string): Rect | undefined => { const p = built.prims.find((q) => q.k === "path" && q.key === key); return p && p.k === "path" ? boxOf(p.d) : undefined; };
    for (const m of built.marks) if ((m.kind === "tile" || m.kind === "stage") && !(m.title in out)) { const r = (m.kind === "stage" && band(m.key)) || m.rect; out[m.title] = { ...centre(r), rect: r }; }
  }
  return out;
}

/** the annotations drawn on a built chart: those under the data go first, those over it last, their marks before the layers' marks (the core's mark order) */
export function annotate(model: ChartModel, frame: CoordFrame & { coord: "partition" | "calendar" }, built: Built, ctx: CoreCtx): Built {
  let anns = annotationsOf(model.spec.opts);
  if (!anns.length) return built;
  // a calendar band from the old words (`from`/`to`: day numbers, `x: [a, b]`) is `on: "<date>|<date>"` for the drawer
  if (model.layers[0].kind === "calendar") {
    const days = (JSON.parse(model.spec.opts.view ?? "{}").days ?? []) as { day: number; date: string }[], dateOf = (n: number): string | undefined => days.find((d) => d.day === n)?.date;
    anns = anns.map((a) => { if (a.kind !== "band" || a.on !== undefined || !Array.isArray(a.x)) return a; const f = dateOf(a.x[0]), t = dateOf(a.x[1]); return f && t ? { ...a, on: `${f}|${t}` } : a; });
  }
  const an = drawAnnotations(frame as AnyFrame, anns, ctx, anchorsOf(model, built, anns), model.opts.annotationsOn, wordBoxes(built.prims, ctx));
  return { prims: [...an.under, ...built.prims, ...an.over], marks: [...an.marks, ...built.marks] };
}
