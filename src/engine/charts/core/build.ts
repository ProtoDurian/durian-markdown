// The core's one entry: a ChartSpec and its numbers -> primitives and marks, through layers on a coordinate system.
//   readModel (layers, shared words) -> the coordinate system's frame (scales fitted to every layer over the whole story) ->
//   each layer draws -> one paint order (annotations under, decor, data by z, annotations over, labels, legend) -> one mark list.
// `coreBuild` returns null when a chart's presets are not all ported yet: the caller (../build.ts, ../xy.ts) then draws it the old way.
// Owner: lane core. The cartesian composition below is the worked example a coordinate system follows.
import type { Prim } from "../../types";
import { KEY_GAP, LINE_PX, type Ctx } from "../xy/frame";
import { keyOf } from "../axis";
import { readMax, readXy, type XyModel } from "../xy/model";
import { catTitle, rowsOfLines, cleanPointers, dataObstacles, liftChips, footMarksOff, placeTags, pointTags, primBox } from "../xy/shared";
import { ANN_ROW } from "../xy/frame";
import type { Frame } from "../xy/frame";
import { cartesianFrame, type CartesianIn } from "./cartesian";
import { cartesianLegend, cartesianLegendRoom } from "./legend";
import { cartesianAnnotations, wordBoxes } from "./annotations";
import { chartOpts, keyPrefix, layersOf, ownLayers } from "./read";
import { PRESETS } from "./presets/index";
import { isOff, layerSers } from "./presets/category";
import { buildPolar } from "./polar";
import { buildPartition } from "./partition";
import { buildCalendar } from "./calendar";
import type { AxisId, Built, CartesianFrame, ChartModel, ChartSpec, CoordName, CoreCtx, LayerOut, LayerSpec, Mark, Preset, PresetName, Rect, Tagged } from "./types";

/** a coordinate system's chart build (cartesian below; polar, partition, calendar: their lanes' files) */
export type CoordBuild = (model: ChartModel, rect: Rect, ctx: CoreCtx) => Built;
const COORDS: Record<CoordName, CoordBuild | null> = { cartesian: (m, r, c) => buildCartesian(m, r, c), polar: buildPolar, partition: buildPartition, calendar: buildCalendar };

/** the chart as the core reads it: its layers (old syntax mapped), shared reader words and coordinate system */
export function readModel(spec: ChartSpec, values: number[][]): ChartModel | null {
  const layers = usable(layersOf(spec));
  if (!layers.length) return null;
  const p0 = PRESETS[layers[0].kind];
  return { spec, values, layers, opts: chartOpts(spec), coord: (p0?.coord ?? "cartesian") as CoordName };
}

/** true when layer 0 has a ported preset whose coordinate system can build (else the old path draws the chart). Old syntax never has
 *  an unported layer after a ported layer 0; a `layers:` layer that is not ported yet, or of another coordinate system, is left out
 *  (`usable`; doccheck refuses the second case: P8) */
export function ported(spec: ChartSpec): boolean {
  const p0 = PRESETS[layersOf(spec)[0]?.kind as PresetName];
  return !!p0 && !!COORDS[p0.coord];
}
const usable = (ls: LayerSpec[]): LayerSpec[] => ls.filter((l) => PRESETS[l.kind]?.coord === PRESETS[ls[0].kind]?.coord);

/** primitives and marks of a chart through the core, or null when it is not ported */
export function coreBuild(spec: ChartSpec, values: number[][], rect: Rect, ctx: CoreCtx): Built | null {
  if (!ported(spec)) return null;
  const model = readModel(spec, values);
  const b = model && COORDS[model.coord];
  return model && b ? b(model, rect, ctx) : null;
}

/** sort tagged pieces by z then series (stable: same z and series keep their layer and emit order) */
export const byZ = <T,>(xs: Tagged<T>[]): Tagged<T>[] => xs.map((x, n) => [x, n] as const).sort((a, b) => a[0].z - b[0].z || a[0].s - b[0].s || a[1] - b[1]).map(([x]) => x);
/** a layer's keys with its prefix (`L<n>:` for a `layers:` layer n >= 1) */
function prefixed(out: LayerOut, pre: string): LayerOut {
  if (!pre) return out;
  const p = (x: Prim): Prim => ({ ...x, key: pre + x.key });
  return { ...out, data: out.data.map((t) => ({ ...t, v: t.v.map(p) })), labels: out.labels.map((t) => ({ ...t, v: t.v.map(p) })), marks: out.marks.map((t) => ({ ...t, v: { ...t.v, key: pre + t.v.key } })) };
}

/** the xy model of a chart whose layers came from a `layers:` list: each series takes its layer's kind, axis and stacking */
function layered(m: XyModel, model: ChartModel): XyModel {
  if (!ownLayers(model.spec)) return m;
  const sers = m.sers.map((s) => ({ ...s }));
  let stacked: XyModel["stacked"] = false;
  for (const l of model.layers) {
    if (l.stacked) stacked = stacked === "percent" || l.stacked === "percent" ? "percent" : true;
    for (const i of l.series) {
      const s = sers[i]; if (!s) continue;
      if (l.kind === "bar" || l.kind === "line" || l.kind === "area") s.kind = l.kind;
      if (l.axis && !model.spec.opts[`s${i}.axis`]) s.axis = l.axis;
    }
  }
  return { ...m, sers, stacked, hasY2: m.hasY2 || sers.some((s) => s.axis === "y2") };
}

// ------------------------------------------------------------------ cartesian
export function buildCartesian(model: ChartModel, rect: Rect, ctx0: CoreCtx): Built {
  // a preset that draws the whole chart itself (stage bars, dots, spans, sparkline)
  const whole = (PRESETS[model.layers[0].kind] as Preset<CartesianFrame, XyModel> | undefined)?.own;
  if (whole && model.layers.length === 1) return whole(model, rect, ctx0);
  const ctx = { look: "stage", ...ctx0 } as Ctx & CoreCtx;
  const { spec, values } = model;
  const layers = model.layers.map((l, n) => ({ l, n, p: PRESETS[l.kind] as Preset<CartesianFrame, XyModel> }));
  // the chart-wide model: layer 0's own reader (a kinds chart) or the xy model; at the story's largest numbers too (scales stay still)
  const ownModel = layers[0].p.model;
  const m = ownModel ? ownModel(spec, values) : layered(readXy(spec, values), model);
  const mx = ctx.max?.length ? (ownModel ? ownModel(spec, ctx.max) : layered(readMax(spec, ctx.max), model)) : undefined;
  // the legend's room first: the frame leaves it above the plot
  // a layer a step has turned off draws nothing and has no legend button (its room stays: the plot does not move)
  const offSer = new Set(model.layers.filter(isOff).flatMap((l) => l.series));
  // pfix: a legend that needs more room than 0.10.0's key (44 px rows on a phone, a "Show all" row) grows the chart by that much: the plot keeps its size and its axis
  let R = rect, room = cartesianLegendRoom(m, rect, ctx, model.opts?.legend, offSer);
  // p19 wf: a key 0.10.0 did not draw at all (a waterfall's Rise, Fall and Total; a `layers:` chart) grows the chart by all its room, the gap too
  const fresh = model.layers[0].kind === "waterfall" || ownLayers(spec);
  const gap = model.layers[0].kind === "waterfall" ? 6 : KEY_GAP; // the gap under the key: axisFrame (kinds) 6, the xy frame KEY_GAP
  const grow = Math.max(0, fresh ? (room.frame ? rect.h - room.frame.h : room.h ? room.h + gap : 0) : room.placed ? room.placed.grow ?? 0 : room.h - (room.plain ?? room.h));
  if (grow > 0) { R = { ...rect, h: rect.h + grow }; room = cartesianLegendRoom(m, R, ctx, model.opts?.legend, offSer); }
  const slotsOf = layers.map((x) => x.p.slots?.(x.l, m) ?? 0), totalSlots = slotsOf.reduce((a, b) => a + b, 0);
  // a chart of lines only does not force 0 into its value axis; bars, areas, stacks and any chart that moves (mx) do
  const stacked = !!m.stacked || model.layers.some((l) => !!l.stacked);
  const linesOnly = !mx && !stacked && m.sers.length > 0 && layers.every((x) => x.p.zero === false);
  const extent = (mm: XyModel, axis: AxisId) => layers.flatMap((x) => x.p.extent?.(x.l, mm, axis) ?? []);
  const R0 = R, room0 = room;
  // pass 19 TAGS: drawn once; a tag that finds no free spot by its place gets a row above the plot, and the chart is drawn again with it
  const pass = (tagRows: number) => drawCartesian(model, layers, m, mx, ctx, R0, room0, offSer, { linesOnly, totalSlots, slotsOf, extent, tagRows });
  let out = pass(0), rows = 0;
  // rows are added until every tag has a free spot: at most one per annotation (the format caps them), one row each is always free
  // pass 20 ANNOT: a layout is better with fewer tags stuck, then fewer pointers left out (every way to the value passed another tag)
  const lost = (o: { prims: Prim[] }) => o.prims.filter((q) => /ca-hid/.test(q.cls ?? "") && !/ca-clean/.test(q.cls ?? "")).length, worse = (a: typeof out, b: typeof out) => a.stuck > b.stuck || (a.stuck === b.stuck && lost(a) > lost(b));
  while (out.stuck > 0 && rows < m.anns.length) { rows = Math.min(m.anns.length, rows + out.stuck); out = pass(rows); }
  // (a pointer left out: one row more, kept if it gives every tag its pointer with no tag stuck)
  if (lost(out) > 0 && rows < m.anns.length) { const o2 = pass(rows + 1); if (worse(out, o2)) { out = o2; rows++; } }
  // then as few rows as do as well (rows added for tags stuck on an early try may be empty: never an empty band)
  for (let r = rows - 1; r >= 0; r--) { const o2 = pass(r); if (worse(o2, out)) break; out = o2; rows = r; }
  // a stepped chart keeps the tallest step's height (ctx.keepH): a shorter step's rest is empty tag rows above its plot (each row adds ANN_ROW)
  if (ctx0.keepH !== undefined && ctx0.keepH > out.R.h + 0.5) { rows += (ctx0.keepH - out.R.h) / ANN_ROW; out = pass(rows); }
  return { prims: out.prims, marks: out.marks, ...(out.R.h > rect.h ? { h: out.R.h } : {}), ...(rows ? { tagRows: rows } : {}) };
}

/** the cartesian chart in its rect: frame, layers, annotations (their tags kept off the data), legend; `stuck`: tags with no free spot */
function drawCartesian(model: ChartModel, layers: { l: LayerSpec; n: number; p: Preset<CartesianFrame, XyModel> }[], m: XyModel, mx: XyModel | undefined, ctx: Ctx & CoreCtx, R0: Rect, room0: ReturnType<typeof cartesianLegendRoom>, offSer: Set<number>,
  o: { linesOnly: boolean; totalSlots: number; slotsOf: number[]; extent: (mm: XyModel, axis: AxisId) => number[]; tagRows: number }): { prims: Prim[]; marks: Mark[]; R: Rect; stuck: number } {
  const { spec } = model, { linesOnly, totalSlots, slotsOf, extent, tagRows } = o;
  let R = R0, room = room0;
  let fin: CartesianIn = { m, mx, rect: room.frame ?? R, ctx, keyH: room.h, zeroBase: !linesOnly, bandBars: totalSlots > 0, extent, tagRows };
  const frameOf = (i: CartesianIn): CartesianFrame => (layers[0].p.frame ? layers[0].p.frame(i) : cartesianFrame(i));
  let f = frameOf(fin), strip: { top: number; rows: number } | undefined;
  // p19 wf: a frame that needs a row over its plot (a waterfall value with no room) grows the chart by that row: the plot keeps its height
  if (f.growTop) { R = { ...R, h: R.h + f.growTop }; room = cartesianLegendRoom(m, R, ctx, model.opts?.legend, offSer); fin = { ...fin, rect: room.frame ?? R, keyH: room.h, topRow: f.growTop }; f = frameOf(fin); }
  // pass 19 TAGS: the rows of tags above the plot grow the chart by their height, as the legend does: the plot keeps 0.10.0's size
  // (a kind with its own frame, the histogram, keeps its own event rows in its height as before: only the extra rows grow it)
  const g = layers[0].p.frame ? tagRows * ANN_ROW : f.annH ?? 0;
  if (g > 0) {
    R = { ...R, h: R.h + g }; room = cartesianLegendRoom(m, R, ctx, model.opts?.legend, offSer);
    fin = { ...fin, rect: room.frame ?? R, keyH: room.h }; f = frameOf(fin);
    // a kind whose own frame keeps no tag rows (the heatmap): it draws below them, and the rows are the grown rect's top
    if (tagRows && layers[0].p.frame && (f.annH ?? 0) < tagRows * ANN_ROW) { const r3 = fin.rect; f = frameOf({ ...fin, rect: { ...r3, y: r3.y + g, h: r3.h - g } }); strip = { top: r3.y + g - Math.floor(tagRows + 1e-6) * ANN_ROW, rows: Math.floor(tagRows + 1e-6) }; }
  }
  const leg = cartesianLegend(m, room, R, model.opts?.legend);
  let first = 0;
  const outs = layers.map((x, j) => {
    const slots = { first, count: slotsOf[j], total: totalSlots }; first += slotsOf[j];
    return prefixed(x.p.draw({ layer: x.l, index: x.n, model: m, frame: f, ctx, slots }), keyPrefix(spec, x.n));
  });
  const data = byZ(outs.flatMap((o) => o.data)).flatMap((t) => t.v);
  const labels = byZ(outs.flatMap((o) => o.labels)).flatMap((t) => t.v);
  const own = byZ(outs.flatMap((o) => o.marks)).map((t) => t.v);
  // a note's pin keeps off the words the layers drew (r1b)
  // p21j: a narrow chart: a pin keeps off the axis words and the legend too, stays whole inside the chart box and off the data drawn
  const pinned = !!(ctx as { pins?: boolean }).pins, pobs = pinned ? dataObstacles([...data, ...labels], ctx) : undefined;
  const an = cartesianAnnotations(m, f, ctx, model.opts.annotationsOn, wordBoxes([...data, ...labels, ...(pinned ? [...f.decor, ...leg.prims] : [])], ctx), pobs ? { box: R, boxes: pobs.boxes, lines: pobs.lines, words: pobs.words ?? [] } : undefined);
  // B1 (router pass), pass 19 TAGS: every annotation's tag keeps off the data drawn; the rows above the plot are its margin
  // pass 19 TAGS: an event line's foot diamond keeps off the bars (under the axis line, or left out)
  const obs = dataObstacles([...data, ...labels], ctx), words = f.decor.filter((q) => q.k === "text").map((q) => primBox(q, ctx)!);
  obs.grid = dataObstacles(f.decor.filter((q) => q.k === "path" && /xy-grid/.test(q.cls ?? "")), ctx).lines;
  an.over = footMarksOff(an.over, obs, words, f.plot.y + f.plot.h, ctx);
  const aH = f.annH ?? 0, stuck = placeTags(an, obs, { x: f.plot.x, y: f.plot.y - aH, w: f.plot.w, h: f.plot.h + aH }, ctx,
    { row: strip ?? (aH ? { top: f.plot.y - aH, rows: Math.floor(aH / ANN_ROW + 1e-6) } : undefined), grid: true, to: an.to }).length;
  // pass 20 ANNOT: a tag that sits away from its value gets a pointer to it
  pointTags(an, ctx);
  // round 7 ANNOT: on a phone held upright (a narrow chart) a pointer is drawn only when it is clean
  if (ctx.phone && f.plot.x + f.plot.w < 480) cleanPointers(an, obs);
  // pass 21: a chip in the rows above that ends up just over a bar reaching the plot's top moves up off it (last: the layout stays)
  liftChips(an, obs, strip || aH ? { top: strip?.top ?? f.plot.y - aH, bottom: f.plot.y } : undefined, ctx);
  const prims: Prim[] = [...an.under, ...f.decor, ...data, ...an.over, ...labels, ...leg.prims];
  // one popover per category on a band (or time-category) axis: every layer's series there, in series order
  const cats: Mark[] = [];
  // p21g: a thin guide line at the hovered x on a chart with a line or area that is drawn (a layer a step turned off, or hidden series, do not count)
  const guided = !f.horizontal && layers.some((x, k) => !isOff(x.l) && !!outs[k]?.cat && layerSers(x.l, m).some((s) => !s.hidden && !s.pts && (s.kind === "line" || s.kind === "area")));
  if (outs.some((o) => o.cat)) {
    for (let i = 0; i < m.x.length; i++) {
      const tagged = outs.flatMap((o) => o.cat?.[i] ?? []).map((t, n) => [t, n] as const).sort((a, b) => a[0].s - b[0].s || a[1] - b[1]).map(([t]) => t), lines = tagged.map((t) => t.v);
      const mid = f.mid(i), sz = f.size;
      cats.push({ key: `cat:${keyOf(m.x[i]) || i}`, kind: "bar", title: catTitle(m, i), text: lines.join("\n"), rows: rowsOfLines(tagged, m.sers), ...(guided ? { guide: mid } : {}),
        rect: f.horizontal ? { x: f.plot.x, y: mid - sz / 2, w: f.plot.w, h: sz } : (() => { const x0 = Math.max(f.plot.x, mid - sz / 2), x1 = Math.min(f.plot.x + f.plot.w, mid + sz / 2); return { x: x0, y: f.plot.y, w: Math.max(1, x1 - x0), h: f.plot.h }; })() });
    }
  }
  void LINE_PX;
  return { prims, marks: [...leg.marks, ...an.marks, ...cats, ...own], R, stuck };
}
