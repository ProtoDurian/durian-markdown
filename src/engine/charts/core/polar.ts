// The polar coordinate system (design 2a: pie, doughnut, polar area, radar, sunburst). Owner: P4.
// A chart of polar layers is: the frame of its first layer's preset (centre, radii, rings and spokes, drawn once) -> each layer draws on
// it -> one paint order (decor, data by z, labels, key) -> one mark list. See ./build.ts buildCartesian for the cartesian worked example.
import type { CoordBuild } from "./build";
import { PRESETS } from "./presets/index";
import { keyPrefix, ownLayers } from "./read";
import { annotationsOf, drawAnnotations, wordBoxes } from "./annotations";
import { prefixKeys, sortZ } from "./polar-frame";
import { dataObstacles, placeTags } from "../xy/shared";
import type { PolarModel, PolarPreset } from "./presets/round";
import type { ChartModel, CoreCtx, LayerSpec, Mark, Prim } from "./types";
import { ANN_ROW } from "../xy/frame";

/** the model of one layer: the chart's own numbers, or (a `layers:` list) the spec and numbers of the layer's series only */
function layerModel(model: ChartModel, l: LayerSpec): PolarModel {
  const { spec, values } = model;
  if (!ownLayers(spec)) return { spec, values };
  const sel = <T,>(a: T[]) => l.series.map((i) => a[i]).filter((x) => x !== undefined);
  return { spec: { ...spec, series: sel(spec.series) }, values: l.series.map((i) => values[i] ?? []) };
}

/** a chart whose layer 0 is a polar preset: frame, layers, key, marks */
export const buildPolar: CoordBuild = (model, rect, ctx0) => {
  const ctx = { step: 0, prev: null, max: [], lit: [], ...ctx0 } as CoreCtx;
  const ls = model.layers.map((l, n) => ({ l, n, p: PRESETS[l.kind] as PolarPreset, m: layerModel(model, l) }));
  const first = ls[0], radar = first.l.kind === "radar", anns = annotationsOf(model.spec.opts);
  // pass 19 TAGS: a radar's tag with no free spot takes a row above the chart (the chart grows by it); rows are added until none is stuck,
  // at most one per annotation; a stepped chart keeps the tallest step's height (ctx.keepH): a shorter step's rest is empty rows
  let rows = 0, out = drawPolar(rows);
  while (radar && out.stuck > 0 && rows < anns.length) { rows = Math.min(anns.length, rows + out.stuck); out = drawPolar(rows); }
  if (ctx0.keepH !== undefined && ctx0.keepH > out.h + 0.5) { rows += (ctx0.keepH - out.h) / ANN_ROW; out = drawPolar(rows); }
  return { prims: out.prims, marks: out.marks, ...(out.h > rect.h ? { h: out.h } : {}), ...(rows ? { tagRows: rows } : {}) };

  function drawPolar(rows: number): { prims: Prim[]; marks: Mark[]; h: number; stuck: number } {
  const g = rows * ANN_ROW, frame = first.p.layout(first.m, g ? { ...rect, y: rect.y + g } : rect, ctx);
  // annotations (P7): rings at a value, and points, labels and notes `on:` a named slice, wedge, axis or arc
  const outs = ls.map((x) => prefixKeys(x.p.draw({ layer: x.l, index: x.n, model: x.m, frame, ctx }), keyPrefix(model.spec, x.n)));
  // a note's pin keeps off the words the layers drew (r1b)
  const an = drawAnnotations(frame, anns, ctx, first.p.anchors?.(first.m, frame, ctx) ?? {}, model.opts.annotationsOn, wordBoxes([...frame.decor, ...[...outs.flatMap((o) => o.data), ...outs.flatMap((o) => o.labels)].flatMap((t) => t.v as any[])], ctx));
  const data = sortZ(outs.flatMap((o) => o.data)).flatMap((t) => t.v), labels = sortZ(outs.flatMap((o) => o.labels)).flatMap((t) => t.v);
  // pass 19 TAGS: a point's tag, a label and a pin keep off the drawn data (a radar's outlines and points) and the rings
  // (a radar only: a pie's or a ring's point tag marks its slice and sits on it)
  const stuck = radar ? placeTags(an, dataObstacles([...data, ...labels, ...frame.decor.filter((q) => q.k === "text" || /^ring:/.test(q.key))], ctx), frame.plot, ctx, { row: rows >= 1 ? { top: rect.y + g - Math.floor(rows + 1e-6) * ANN_ROW, rows: Math.floor(rows + 1e-6) } : undefined, grid: true }).length : 0;
  // the legend's marks first (as on every chart), then the layers' own
  const marks = [...frame.leg.marks, ...an.marks, ...sortZ(outs.flatMap((o) => o.marks)).map((t) => t.v)];
  return { prims: [...an.under, ...frame.decor, ...data, ...an.over, ...labels, ...frame.leg.prims], marks, h: Math.max(rect.h, (frame as { h?: number }).h ?? 0) + g, stuck };
  }
};
