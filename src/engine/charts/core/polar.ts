// The polar coordinate system (design 2a: pie, doughnut, polar area, radar, sunburst). Owner: P4.
// A chart of polar layers is: the frame of its first layer's preset (centre, radii, rings and spokes, drawn once) -> each layer draws on
// it -> one paint order (decor, data by z, labels, key) -> one mark list. See ./build.ts buildCartesian for the cartesian worked example.
import type { CoordBuild } from "./build";
import { PRESETS } from "./presets/index";
import { keyPrefix, ownLayers } from "./read";
import { annotationsOf, drawAnnotations, wordBoxes } from "./annotations";
import { prefixKeys, sortZ } from "./polar-frame";
import type { PolarModel, PolarPreset } from "./presets/round";
import type { ChartModel, CoreCtx, LayerSpec } from "./types";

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
  const first = ls[0], frame = first.p.layout(first.m, rect, ctx);
  // annotations (P7): rings at a value, and points, labels and notes `on:` a named slice, wedge, axis or arc
  const outs = ls.map((x) => prefixKeys(x.p.draw({ layer: x.l, index: x.n, model: x.m, frame, ctx }), keyPrefix(model.spec, x.n)));
  // a note's pin keeps off the words the layers drew (r1b)
  const an = drawAnnotations(frame, annotationsOf(model.spec.opts), ctx, first.p.anchors?.(first.m, frame, ctx) ?? {}, model.opts.annotationsOn, wordBoxes([...frame.decor, ...[...outs.flatMap((o) => o.data), ...outs.flatMap((o) => o.labels)].flatMap((t) => t.v as any[])], ctx));
  const data = sortZ(outs.flatMap((o) => o.data)).flatMap((t) => t.v), labels = sortZ(outs.flatMap((o) => o.labels)).flatMap((t) => t.v);
  // the legend's marks first (as on every chart), then the layers' own
  const marks = [...frame.leg.marks, ...an.marks, ...sortZ(outs.flatMap((o) => o.marks)).map((t) => t.v)];
  return { prims: [...an.under, ...frame.decor, ...data, ...an.over, ...labels, ...frame.leg.prims], marks, ...((frame as { h?: number }).h ?? 0) > rect.h ? { h: (frame as { h?: number }).h } : {} };
};
