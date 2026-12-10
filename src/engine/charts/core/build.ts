// The core's one entry: a ChartSpec and its numbers -> primitives and marks, through layers on a coordinate system.
//   readModel (layers, shared words) -> the coordinate system's frame (scales fitted to every layer over the whole story) ->
//   each layer draws -> one paint order (annotations under, decor, data by z, annotations over, labels, legend) -> one mark list.
// `coreBuild` returns null when a chart's presets are not all ported yet: the caller (../build.ts, ../xy.ts) then draws it the old way.
// Owner: lane core. The cartesian composition below is the worked example a coordinate system follows.
import type { Prim } from "../../types";
import { LINE_PX, type Ctx } from "../xy/frame";
import { keyOf } from "../axis";
import { readMax, readXy, type XyModel } from "../xy/model";
import { catTitle, tagsOffData } from "../xy/shared";
import type { Frame } from "../xy/frame";
import { cartesianFrame } from "./cartesian";
import { cartesianLegend, cartesianLegendRoom } from "./legend";
import { cartesianAnnotations, wordBoxes } from "./annotations";
import { chartOpts, keyPrefix, layersOf, ownLayers } from "./read";
import { PRESETS } from "./presets/index";
import { isOff } from "./presets/category";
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
  const grow = Math.max(0, room.placed ? room.placed.grow ?? 0 : room.h - (room.plain ?? room.h));
  if (grow > 0) { R = { ...rect, h: rect.h + grow }; room = cartesianLegendRoom(m, R, ctx, model.opts?.legend, offSer); }
  const slotsOf = layers.map((x) => x.p.slots?.(x.l, m) ?? 0), totalSlots = slotsOf.reduce((a, b) => a + b, 0);
  // a chart of lines only does not force 0 into its value axis; bars, areas, stacks and any chart that moves (mx) do
  const stacked = !!m.stacked || model.layers.some((l) => !!l.stacked);
  const linesOnly = !mx && !stacked && m.sers.length > 0 && layers.every((x) => x.p.zero === false);
  const extent = (mm: XyModel, axis: AxisId) => layers.flatMap((x) => x.p.extent?.(x.l, mm, axis) ?? []);
  const fin = { m, mx, rect: room.frame ?? R, ctx, keyH: room.h, zeroBase: !linesOnly, bandBars: totalSlots > 0, extent };
  const f = layers[0].p.frame ? layers[0].p.frame(fin) : cartesianFrame(fin);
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
  const an = cartesianAnnotations(m, f, ctx, model.opts.annotationsOn, wordBoxes([...data, ...labels], ctx));
  tagsOffData(m, f as unknown as Frame, ctx, an, [...data, ...labels]); // B1 (router pass): a goal's tag keeps off the data drawn
  const prims: Prim[] = [...an.under, ...f.decor, ...data, ...an.over, ...labels, ...leg.prims];
  // one popover per category on a band (or time-category) axis: every layer's series there, in series order
  const cats: Mark[] = [];
  if (outs.some((o) => o.cat)) {
    for (let i = 0; i < m.x.length; i++) {
      const lines = outs.flatMap((o) => o.cat?.[i] ?? []).map((t, n) => [t, n] as const).sort((a, b) => a[0].s - b[0].s || a[1] - b[1]).map(([t]) => t.v);
      const mid = f.mid(i), sz = f.size;
      cats.push({ key: `cat:${keyOf(m.x[i]) || i}`, kind: "bar", title: catTitle(m, i), text: lines.join("\n"),
        rect: f.horizontal ? { x: f.plot.x, y: mid - sz / 2, w: f.plot.w, h: sz } : (() => { const x0 = Math.max(f.plot.x, mid - sz / 2), x1 = Math.min(f.plot.x + f.plot.w, mid + sz / 2); return { x: x0, y: f.plot.y, w: Math.max(1, x1 - x0), h: f.plot.h }; })() });
    }
  }
  void LINE_PX;
  return { prims, marks: [...leg.marks, ...an.marks, ...cats, ...own], ...(grow > 0 ? { h: R.h } : {}) };
}
