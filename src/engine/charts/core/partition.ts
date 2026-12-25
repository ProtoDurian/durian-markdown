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
import { funnel } from "../kinds/funnel";
import { annotationsOf, drawAnnotations, wordBoxes, type Anchor } from "./annotations";
import { dataObstacles, placeTags, pointTags } from "../xy/shared";
import { ANN_ROW } from "../xy/frame";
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
  // a funnel knows how wide its whole part is (a key at the right narrows its plot, not the part): a part under 560 px has the phone layout, a wide one keeps the laptop layout
  if (m && "full" in m && m.view?.kind === "funnel") { m.view = { ...m.view, outer: rect0.w } as unknown as typeof m.view; m.full = { ...m.full, outer: rect0.w } as unknown as typeof m.full; }
  const items = m && "full" in m ? legendItemsOf(m, model.spec) : [];
  let legend = model.opts.legend;
  let lg = items.length ? buildLegend({ items, rect, ctx, opts: legend }) : { prims: [], marks: [], h: 0, w: 0 } as LegendOut;
  // Readable funnel columns need their room: a side key flows above them on a narrow chart, and a side key on a wide one
  // can make names wrap onto more lines. Measure the actual plot width before giving the funnel its height.
  if (m?.view?.kind === "funnel" && legendAt(legend) === "right" && carve(rect, lg, legend).w < 240) {
    legend = { ...legend, at: "top" };
    lg = buildLegend({ items, rect, ctx, opts: legend });
  }
  // pfix: a treemap or funnel had no legend in 0.10.0: its legend (above or below) grows the chart by its whole height, so the blocks and bands keep their room
  if (lg.h > 0 && legendAt(legend) !== "right") { rect = { ...rect, h: rect.h + lg.h }; lg = buildLegend({ items, rect, ctx, opts: legend }); }
  if (m?.view?.kind === "funnel") {
    const plot = carve(rect, lg, legend), extra = Math.max(0, funnel.height(m.full, plot.w) - plot.h);
    if (extra) { rect = { ...rect, h: rect.h + extra }; lg = buildLegend({ items, rect, ctx, opts: legend }); }
  }
  // pass 19 TAGS: a funnel's tag with no free spot off the stages takes a row above them (the chart grows by it), at most one per annotation;
  // a chart in steps keeps the tallest step's height (ctx.keepH: a shorter step's rest is empty rows)
  const rect1 = rect;
  const draw = (rows: number) => {
    const g = rows * ANN_ROW, r = Math.floor(rows + 1e-6), R = g ? { ...rect1, h: rect1.h + g } : rect1;
    const L = g && items.length ? buildLegend({ items, rect: R, ctx, opts: legend }) : lg, c = carve(R, L, legend);
    const frame = partitionFrame(g ? { ...c, y: c.y + g, h: c.h - g } : c);
    return { R, L, b: annotate(model, frame, composeLayers(model, frame, m, ctx), ctx, r ? { top: c.y + g - r * ANN_ROW, rows: r } : undefined) };
  };
  let rows = 0, out = draw(0);
  const n = annotationsOf(model.spec.opts).length;
  while (model.layers[0].kind === "funnel" && (out.b.stuck ?? 0) > 0 && rows < n) { rows = Math.min(n, rows + (out.b.stuck ?? 0)); out = draw(rows); }
  if (ctx.keepH !== undefined && ctx.keepH > out.R.h + 0.5) { rows += (ctx.keepH - out.R.h) / ANN_ROW; out = draw(rows); }
  const { R, L, b } = out;
  return { prims: [...b.prims, ...L.prims], marks: [...L.marks, ...b.marks], ...(R.h > rect0.h ? { h: R.h } : {}) };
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
export function anchorsOf(model: ChartModel, built: Built, anns: Annotation[], dayRects = false): Record<string, Anchor> {
  const out: Record<string, Anchor> = {}, kind = model.layers[0].kind;
  if (kind === "calendar") {
    const days = built.marks.filter((m) => m.kind === "day").map((m) => ({ date: m.key.slice(4), rect: m.rect }));
    for (const d of days) out[d.date] = dayRects ? { ...centre(d.rect), rect: d.rect } : centre(d.rect); // (p21j: a narrow chart outlines the day a note marks and puts its pin beside the cell)
    for (const a of anns) {
      if (a.kind !== "band" || !a.on?.includes("|")) continue;
      const [from, to] = a.on.split("|"), inside = days.filter((d) => d.date >= from && d.date <= to);
      if (!inside.length) continue;
      const x0 = Math.min(...inside.map((d) => d.rect.x)), y0 = Math.min(...inside.map((d) => d.rect.y)), x1 = Math.max(...inside.map((d) => d.rect.x + d.rect.w)), y1 = Math.max(...inside.map((d) => d.rect.y + d.rect.h));
      const rect = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
      out[a.on] = { ...centre(rect), rect };
    }
  } else if (kind === "treemap" || kind === "funnel") {
    // pfix: a funnel stage is its drawn bar, not the whole width of its row (a note's pin went to the row's far corner, away from the bar); the pin
    // starts just past the bar's end and its ghost (the loss out to the stage before): a bar is wider than the pin's search ring, from its middle every spot was on the bar
    const band = (key: string): Rect | undefined => { const p = built.prims.find((q) => q.k === "path" && q.key === key); return p && p.k === "path" ? boxOf(p.d) : undefined; };
    const ghost = (key: string): number => { const g = band(`${key}:lost`); return g ? g.x + g.w : -Infinity; };
    for (const m of built.marks) if ((m.kind === "tile" || m.kind === "stage") && !(m.title in out)) { const r = (m.kind === "stage" && band(m.key)) || m.rect; out[m.title] = m.kind === "stage" ? { ...centre(r), ...(m.pin ?? { x: Math.round((Math.max(r.x + r.w, ghost(m.key)) + 14) * 100) / 100 }), rect: r } : { ...centre(r), rect: r }; }
  }
  return out;
}

/** the annotations drawn on a built chart: those under the data go first, those over it last, their marks before the layers' marks (the core's mark order) */
export function annotate(model: ChartModel, frame: CoordFrame & { coord: "partition" | "calendar" }, built: Built, ctx: CoreCtx, row?: { top: number; rows: number }): Built & { stuck?: number } {
  let anns = annotationsOf(model.spec.opts);
  if (!anns.length) return built;
  // a calendar band from the old words (`from`/`to`: day numbers, `x: [a, b]`) is `on: "<date>|<date>"` for the drawer
  if (model.layers[0].kind === "calendar") {
    const days = (JSON.parse(model.spec.opts.view ?? "{}").days ?? []) as { day: number; date: string }[], dateOf = (n: number): string | undefined => days.find((d) => d.day === n)?.date;
    anns = anns.map((a) => { if (a.kind !== "band" || a.on !== undefined || !Array.isArray(a.x)) return a; const f = dateOf(a.x[0]), t = dateOf(a.x[1]); return f && t ? { ...a, on: `${f}|${t}` } : a; });
  }
  const an = drawAnnotations(frame as AnyFrame, anns, ctx, anchorsOf(model, built, anns, !!(ctx as { pins?: boolean }).pins), model.opts.annotationsOn, wordBoxes(built.prims, ctx));
  // pass 19 TAGS: a calendar's or a funnel's pin, tag or label keeps off the days and stages (a treemap's, a sunburst's mark sits on its node):
  // a calendar's with no free spot takes a row above (buildCalendar opens it), a funnel's goes to the nearest free spot beside the stages
  const k = model.layers[0].kind, stuck = k === "calendar" || k === "funnel" ? placeTags(an, dataObstacles(built.prims, ctx), frame.plot, ctx, { row, grid: !!row || k === "calendar", to: an.to }).length : 0;
  // pass 20 ANNOT: a pin or tag away from its day or node points at it (a funnel's: lane SF)
  if (k !== "funnel") pointTags(an, ctx);
  return { prims: [...an.under, ...built.prims, ...an.over], marks: [...an.marks, ...built.marks], ...(stuck ? { stuck } : {}) };
}
