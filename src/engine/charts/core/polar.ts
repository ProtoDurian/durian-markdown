// The polar coordinate system (design 2a: pie, doughnut, polar area, radar, sunburst). Owner: P4.
// A chart of polar layers is: the frame of its first layer's preset (centre, radii, rings and spokes, drawn once) -> each layer draws on
// it -> one paint order (decor, data by z, labels, key) -> one mark list. See ./build.ts buildCartesian for the cartesian worked example.
import type { CoordBuild } from "./build";
import { PRESETS } from "./presets/index";
import { keyPrefix, ownLayers } from "./read";
import { annotationsOf, drawAnnotations, wordBoxes } from "./annotations";
import { prefixKeys, sortZ } from "./polar-frame";
import { dataObstacles, inPoly, lineHits, placeTags, pointTags, primBox } from "../xy/shared";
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
  while (out.stuck > 0 && rows < anns.length) { /* (pass 20 ANNOT: a pie's or a ring's point tag too) */ rows = Math.min(anns.length, rows + out.stuck); out = drawPolar(rows); }
  for (let r = rows - 1; r >= 0; r--) { const o2 = drawPolar(r); if (o2.stuck > out.stuck) break; out = o2; rows = r; } // pass 20 ANNOT: no empty rows
  // p21e PIE: a hidden slice's tag leaves but its row stays (the rows the chart needs with nothing hidden): hiding a slice moves nothing, so a
  // second press on the same legend item shows it again (its tag's row closed and the whole chart, legend too, moved up by it)
  if ((model.spec.opts.hidden ?? "").trim() !== "" && ctx0.keepH === undefined) {
    const all = buildPolar({ ...model, spec: { ...model.spec, opts: { ...model.spec.opts, hidden: "" } } }, rect, ctx0) as { tagRows?: number };
    if ((all.tagRows ?? 0) > rows) { rows = all.tagRows!; out = drawPolar(rows); }
  }
  if (ctx0.keepH !== undefined && ctx0.keepH > out.h + 0.5) { rows += (ctx0.keepH - out.h) / ANN_ROW; out = drawPolar(rows); }
  // pass 21: a phone's radar is as tall as it is wide, so its own height left a blank band under its legend (up to 120 px): it is drawn as tall
  // as what it draws (its tags' rows, the radar, its legend), no taller (not a stepped one: its steps keep one height)
  if (radar && ctx0.phone && ctx0.keepH === undefined) {
    const bottom = Math.max(...out.prims.map((q) => { const b = primBox(q, ctx); return b ? b.y + b.h : -Infinity; }));
    if (Number.isFinite(bottom) && Math.ceil(bottom - rect.y + 8) < out.h) return { prims: out.prims, marks: out.marks, h: Math.ceil(bottom - rect.y + 8), fit: true, ...(rows ? { tagRows: rows } : {}) };
  }
  return { prims: out.prims, marks: out.marks, ...(out.h > rect.h ? { h: out.h } : {}), ...(rows ? { tagRows: rows } : {}) };

  function drawPolar(rows: number): { prims: Prim[]; marks: Mark[]; h: number; stuck: number } {
  const g = rows * ANN_ROW, frame = first.p.layout(first.m, g ? { ...rect, y: rect.y + g } : rect, ctx);
  // annotations (P7): rings at a value, and points, labels and notes `on:` a named slice, wedge, axis or arc
  const outs = ls.map((x) => prefixKeys(x.p.draw({ layer: x.l, index: x.n, model: x.m, frame, ctx }), keyPrefix(model.spec, x.n)));
  // a note's pin keeps off the words the layers drew (r1b)
  const an = drawAnnotations(frame, anns, ctx, first.p.anchors?.(first.m, frame, ctx) ?? {}, model.opts.annotationsOn, wordBoxes([...frame.decor, ...[...outs.flatMap((o) => o.data), ...outs.flatMap((o) => o.labels)].flatMap((t) => t.v as any[])], ctx));
  const data = sortZ(outs.flatMap((o) => o.data)).flatMap((t) => t.v), labels = sortZ(outs.flatMap((o) => o.labels)).flatMap((t) => t.v);
  // pass 20 ANNOT: a scale number an annotation's ring (a goal ring) or a slice's or an outline's edge runs through slides along its spoke to the
  // nearest place clear of every ring and edge (left blank when there is none)
  const annRings = [...dataObstacles([...an.under, ...an.over].filter((q) => q.k === "path" && /ca-ring/.test(q.cls ?? "")), ctx).lines,
    ...dataObstacles(data.filter((q) => q.k === "path"), ctx).lines.map((l) => ({ ...l, fill: false }))];
  if (annRings.length) {
    const rings = [...annRings, ...dataObstacles(frame.decor.filter((q) => q.k === "path"), ctx).lines], on = (q: Prim, ls: typeof rings) => { const b = primBox(q, ctx); return !!b && ls.some((l) => lineHits(l, b, 1)); };
    labels.forEach((q, j) => {
      if (q.k !== "text" || !/(^|:)tick:\d+$/.test(q.key) || !on(q, annRings)) return;
      const dx = q.x - frame.cx, dy = q.y - 4 - frame.cy, d = Math.hypot(dx, dy) || 1;
      // (a number beside the first spoke, or half way to the next, may also take the same place on its other side, mirrored)
      const mirror = q.anchor === "start" && Math.abs(q.x - 3 - frame.cx) < 1 ? { ...q, x: Math.round((2 * frame.cx - q.x) * 100) / 100, anchor: "end" as const } : q.anchor === "middle" ? { ...q, x: Math.round((2 * frame.cx - q.x) * 100) / 100 } : null;
      if (mirror && !on(mirror, rings)) { labels[j] = mirror; return; }
      for (let s = 1; s <= 12; s++) for (const k of [s * 2, -s * 2]) for (const o of mirror ? [q, mirror] : [q]) { const c = { ...o, x: Math.round((o.x + (dx / d) * k * (o === mirror ? -1 : 1)) * 100) / 100, y: Math.round((o.y + (dy / d) * k) * 100) / 100 }; if (!on(c, rings)) { labels[j] = c; return; } }
      labels[j] = { ...q, lines: [""] }; // (no clear place: left blank, its key kept; the other numbers give the scale)
    });
  }
  // pass 19 TAGS: a point's tag, a label and a pin keep off the drawn data (a radar's outlines and points) and the rings
  // (a radar only: a pie's or a ring's point tag marks its slice and sits on it)
  // pass 20 ANNOT: a radar's tags stay above its legend when the legend sits under the outline (no tag under the key, far from its ring)
  const legTop = Math.min(...frame.leg.prims.map((q) => primBox(q, ctx)?.y ?? Infinity)), room = legTop > frame.cy && legTop < frame.plot.y + frame.plot.h ? { ...frame.plot, h: legTop - 4 - frame.plot.y } : frame.plot;
  const stuck = radar ? placeTags(an, dataObstacles([...data, ...labels, ...frame.decor.filter((q) => q.k === "text" || /^ring:/.test(q.key)), ...frame.leg.prims.filter((q) => q.k !== "rect")], ctx), room, ctx, { row: rows >= 1 ? { top: rect.y + g - Math.floor(rows + 1e-6) * ANN_ROW, rows: Math.floor(rows + 1e-6) } : undefined, grid: true, to: an.to }).length
    // pass 20 ANNOT: on a pie, a ring or a polar area a point's tag (or a note's pin) sits on its own slice (it marks it) but never across that
    // slice's edge, on another slice, a ring or a word; with no room there it takes the nearest free spot off the chart, with a pointer
    : (() => {
      const base = dataObstacles([...data, ...labels, ...frame.decor.filter((q) => q.k === "text" || /^ring:/.test(q.key))], ctx);
      let n = 0;
      // (a ring's tag first, along its ring: then a point's tag or a pin, whose pointer then keeps off it)
      for (const [js, t] of Object.entries(an.to ?? {}).sort((a, b) => +!!a[1].pt - +!!b[1].pt)) {
        if (!t.pt && !t.lines?.some((l) => l.length > 20)) continue;
        const px = t.pt ? t.pt.x + (frame.cx - t.pt.x) * 0.08 : NaN, py = t.pt ? t.pt.y + (frame.cy - t.pt.y) * 0.08 : NaN; // (just inside the rim: its own slice)
        n += placeTags(an, { ...base, lines: base.lines.map((l) => (t.pt && l.fill && inPoly(px, py, l.pts) ? { ...l, fill: false } : l)) }, room, ctx, { row: rows >= 1 ? { top: rect.y + g - Math.floor(rows + 1e-6) * ANN_ROW, rows: Math.floor(rows + 1e-6) } : undefined, grid: true, to: an.to, only: (k) => k === Number(js) }).length;
      }
      return n;
    })();
  pointTags(an, ctx); // pass 20 ANNOT: a tag away from its ring or point points at it
  // the legend's marks first (as on every chart), then the layers' own
  const marks = [...frame.leg.marks, ...an.marks, ...sortZ(outs.flatMap((o) => o.marks)).map((t) => t.v)];
  return { prims: [...an.under, ...frame.decor, ...data, ...an.over, ...labels, ...frame.leg.prims], marks, h: Math.max(rect.h, (frame as { h?: number }).h ?? 0) + g, stuck };
  }
};
