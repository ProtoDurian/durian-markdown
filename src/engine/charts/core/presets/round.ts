// Pie, doughnut, polar area, radar, sunburst (polar; ../../radial/*.ts, ../../kinds/sunburst.ts). Owner: P4. Each preset here is a layer kind
// on the polar coordinate system (../polar.ts builds the chart: frame, layers, legend, marks). The drawing code is the radial lane's own pieces
// (radial/round.ts, radial/radar.ts: layout, decor, data, ring numbers), so the drawing is the same as 0.10.0's; what the core adds is the one
// legend (every item a button; a hidden slice or series leaves, the scale stays still) and the frame/layers/marks structure (CONTRACT.md §3).
import type { ChartSpec, Prim, Rect } from "../../../types";
import type { ChartCtx } from "../../../types";
import type { CoreCtx, LayerIn, LayerOut, LegendItem, Mark, Preset, PresetName } from "../types";
import { carveLegend, legendSide, roundFrame, roundMarks, type RoundFrame } from "../polar-frame";
import { buildLegend, hiddenIds, itemsOfCategories } from "../legend";
import { chartOpts } from "../read";
import type { Anchor } from "../annotations";
import { pieGeom, pieData, pieAnchors, pieSlices, polarGeom, polarDecor, polarData, polarTicks, polarAnchors, polarSlices, type PieGeom, type PolarGeom, type SliceGeo } from "../../radial/round";
import { radarGeom, radarDecor, radarData, radarTicks, radarAnchors, type RadarGeom } from "../../radial/radar";
import { pt, roleOf } from "../../radial/common";
import { HIT_MIN, hideGroups, hitsOf, sunburst as sunburstKind, sunburstAnchors } from "../../kinds/sunburst";
import { viewOf, zoomOf } from "../../kinds/common";
import { toneProps } from "../../kinds/treemap";

/** the chart-wide model of a polar chart: the spec (its words) and the numbers of the layer's series */
export interface PolarModel { spec: ChartSpec; values: number[][] }
/** a polar preset: a Preset plus its layout (the frame: centre, radii, decor, legend) */
export interface PolarPreset<G = unknown> extends Preset<RoundFrame<G>, PolarModel> {
  layout(m: PolarModel, rect: Rect, ctx: CoreCtx): RoundFrame<G>;
  /** where each named thing is (a slice's edge, a wedge's tip, an axis, an arc's middle): the annotations' `on:` places */
  anchors?(m: PolarModel, frame: RoundFrame<G>, ctx: CoreCtx): Record<string, Anchor>;
}
const ctxOf = (c: CoreCtx): ChartCtx => ({ step: 0, prev: null, max: [], lit: [], look: "stage", ...c }) as ChartCtx;
const model = (spec: ChartSpec, values: number[][]): PolarModel => ({ spec, values });
const out = (data: Prim[], labels: Prim[], marks: Mark[]): LayerOut => ({
  data: [{ z: 10, s: 0, v: data }], labels: labels.length ? [{ z: 10, s: 0, v: labels }] : [], marks: marks.map((v) => ({ z: 10, s: 0, v })),
});
const noLegend = { prims: [], marks: [], h: 0, w: 0 };
/** p21e PIE: a slice mark takes a tap only on its own slice (`hit`), as a sunburst arc does: its button was the slice's bounding box, and the boxes
 *  of a round chart overlap (a press on one slice opened its neighbour; a doughnut's inner ring lay wholly under the outer ring's boxes). Its card
 *  points at the middle of the slice (`card`), not at the top of its box. A slice too small for a finger also gets a bigger `help` shape under
 *  every slice's own shape (`under`, review 21e: a sunburst's lies over the big arcs; here a press inside any drawn slice is that slice): it takes
 *  a press only where no slice is drawn, out past the outer ring or in the hole. A polar wedge's grows outward only (every wedge is as wide). */
function shaped(marks: Mark[], slices: SliceGeo[], cx: number, cy: number, hole: number, edge: number, polar = false): Mark[] {
  const by = new Map(slices.map((s) => [s.key, s])), lo = Math.min(...slices.map((s) => s.r0)), hi = Math.max(...slices.map((s) => s.r1));
  return marks.map((m) => {
    const s = by.get(m.key);
    if (!s || !(s.r1 > s.r0) || !(s.a1 > s.a0)) return m;
    const [x, y] = pt(cx, cy, (s.r0 + s.r1) / 2, (s.a0 + s.a1) / 2);
    if (polar) {
      // a short wedge: its help is the wedge out to a finger's size (the room past it, under the rings, is empty)
      const h = hitsOf(cx, cy, 0, edge, 0, s.r1, s.a0, s.a1), far = Math.min(edge, Math.max(s.r1, HIT_MIN));
      return { ...m, rect: h.rect, hit: h.hit, ...(far > s.r1 + 0.5 ? { help: hitsOf(cx, cy, 0, edge, 0, far, s.a0, s.a1), under: true } : {}), card: { x, y } };
    }
    // a ring grows into the hole only when it is the innermost, past the edge only when it is the outermost
    const h = hitsOf(cx, cy, s.r0 <= lo + 0.5 ? hole : s.r0, s.r1 >= hi - 0.5 ? edge : s.r1, s.r0, s.r1, s.a0, s.a1);
    return { ...m, rect: h.rect, hit: h.hit, ...(h.help ? { help: { rect: h.help.rect, hit: h.help.hit }, under: true } : {}), card: { x, y } };
  });
}

// ------------------------------------------------------------------ pie and doughnut
const pie = (kind: "pie" | "doughnut"): PolarPreset<PieGeom> => ({
  name: kind, coord: "polar", model,
  layout: (m, rect, ctx) => {
    const c = ctxOf(ctx), hidden = hiddenIds(m.spec.opts);
    // the key's words first (they say the shares of what shows), then the circle in what the legend leaves
    const g0 = pieGeom(kind, m.spec, m.values, rect, c, { hidden });
    // p21e PIE: each item keeps the room of its widest words (its share at 100%: hiding a slice makes the others' shares grow), so hiding a
    // slice moves no item: a second press on the same spot shows it again
    const rooms = g0.rooms, bases = hidden.size ? pieGeom(kind, m.spec, m.values, rect, c).labels : g0.labels;
    const { leg, plot, rect: R } = carveLegend(itemsOfCategories(m.spec, g0.labels, g0.names.map((_, i) => roleOf(i)), rooms, bases), rect, ctx, chartOpts(m.spec).legend);
    const g = pieGeom(kind, m.spec, m.values, R, c, { hidden, plot });
    return roundFrame({ h: R.h, plot, cx: g.box.cx, cy: g.box.cy, r0: g.box.R * g.hole, r1: g.box.R, leg, g });
  },
  draw: ({ model: m, frame, ctx }: LayerIn<RoundFrame<PieGeom>, PolarModel>) => {
    const data = pieData(frame.g, ctxOf(ctx));
    const b = frame.g.box;
    return out(data, [], shaped(roundMarks(m.spec, m.values, data, frame.g.hidden), pieSlices(frame.g), b.cx, b.cy, Math.max(0, b.R * frame.g.hole - 14), b.R + 4));
  },
  anchors: (_m, f) => pieAnchors(f.g),
});

// ------------------------------------------------------------------ polar area
const polarArea: PolarPreset<PolarGeom> = {
  name: "polar", coord: "polar", model,
  layout: (m, rect, ctx) => {
    const c = ctxOf(ctx), hidden = hiddenIds(m.spec.opts), g0 = polarGeom(m.spec, m.values, rect, c, { hidden });
    const { leg, plot, rect: R } = carveLegend(itemsOfCategories(m.spec, g0.labels, g0.names.map((_, i) => roleOf(i))), rect, ctx, chartOpts(m.spec).legend);
    const g = polarGeom(m.spec, m.values, R, c, { hidden, plot }), b = g.box;
    return roundFrame({ h: R.h, plot, cx: b.cx, cy: b.cy, r1: b.R, radius: (v) => (v / g.top) * b.R, decor: polarDecor(g), leg, g });
  },
  draw: ({ model: m, frame, ctx }) => {
    const data = polarData(frame.g);
    const b = frame.g.box;
    return out(data, polarTicks(m.spec, frame.g, ctxOf(ctx)), shaped(roundMarks(m.spec, m.values, data), polarSlices(frame.g), b.cx, b.cy, 0, b.R, true));
  },
  anchors: (_m, f) => polarAnchors(f.g),
};

// ------------------------------------------------------------------ radar
const radar: PolarPreset<RadarGeom> = {
  name: "radar", coord: "polar", model,
  layout: (m, rect, ctx) => {
    const c = ctxOf(ctx), hidden = hiddenIds(m.spec.opts), n = m.values.length;
    // a key for several series (one outline needs none); every item hides or shows its outline, the scale stays fitted to all
    const items: LegendItem[] = n > 1 ? m.values.map((_, s) => ({ i: s, label: m.spec.series[s]?.name ?? `series ${s + 1}`, role: m.spec.series[s]?.role ?? roleOf(s), shape: "point", line: "solid", marker: "", hidden: hidden.has(s) }) as LegendItem) : [];
    const lo0 = chartOpts(m.spec).legend, lo = lo0.at === "auto" ? { ...lo0, at: "bottom" as const } : lo0; // a radar is wide, not tall: its key goes under it (as in 0.10.0)
    let { leg, plot, rect: R } = carveLegend(items, rect, ctx, lo);
    const g = radarGeom(m.spec, m.values, plot, c, { hidden, noKey: true });
    // a key below sits right under the axis names, not at the foot of the room (the outline is as wide as the room, not as tall)
    if (leg.h > 0 && legendSide(lo, R) === "bottom") { const end = g.cy + g.R + 38; leg = buildLegend({ items, rect: { ...R, h: Math.min(R.h, end - R.y + leg.h) }, ctx, opts: { ...lo, at: "bottom" } }); }
    return roundFrame({ h: R.h, plot, cx: g.cx, cy: g.cy, r1: g.R, radius: (v) => ((v - g.lo) / g.span) * g.R, decor: radarDecor(g, c), leg, g });
  },
  draw: ({ model: m, frame, ctx }) => {
    const data = radarData(m.spec, frame.g);
    // the marks are the points (a radar corner: its axis, series and number), read from the dots
    return out(data, radarTicks(m.spec, frame.g, ctxOf(ctx)), roundMarks(m.spec, m.values, data));
  },
  anchors: (_m, f) => radarAnchors(f.g),
};

// ------------------------------------------------------------------ sunburst
// A tree (the chart-kinds part's View in `opts.view`): arcs, their words and the centre are the kind's own drawing (kinds/sunburst.ts); the
// frame is the room it is given. Its marks are the arcs (zoom into a branch) and the centre.
const treeOf = (m: PolarModel) => { const v = viewOf(m.spec); return v.kind === "sunburst" || v.kind === "treemap" ? v : null; };
const sunburst: PolarPreset<{ hidden: Set<number> }> = {
  name: "sunburst", coord: "polar", model,
  layout: (m, rect, ctx) => {
    // the legend lists the top-level groups (depth 1, in order); a hidden group leaves and the rest refill the circle
    const v = treeOf(m), hidden = hiddenIds(m.spec.opts), tops = (v?.nodes ?? []).filter((n) => n.depth === 1);
    const { leg, plot, rect: RC } = carveLegend(itemsOfCategories(m.spec, tops.map((n) => n.name), tops.map((n) => toneProps(n.tone).role ?? toneProps(v?.tone ?? "").role ?? "c1")), rect, ctx, chartOpts(m.spec).legend, true);
    const R = Math.max(40, Math.min(plot.w, plot.h, 460)) / 2 - 4;
    return roundFrame({ h: RC.h, plot, cx: plot.x + plot.w / 2, cy: plot.y + plot.h / 2, r1: R, leg, g: { hidden } });
  },
  draw: ({ model: m, frame, ctx }) => {
    const v = treeOf(m)!, b = sunburstKind.build(hideGroups(v, frame.g.hidden), frame.plot, { ...ctxOf(ctx), zoom: zoomOf(m.spec) });
    return out(b.prims, [], b.marks);
  },
  anchors: (m, f) => { const v = treeOf(m); return v ? sunburstAnchors(hideGroups(v, f.g.hidden), f.plot, zoomOf(m.spec)) : {}; },
};

export const PRESETS: Partial<Record<PresetName, Preset<any, any>>> = { pie: pie("pie"), doughnut: pie("doughnut"), polar: polarArea, radar, sunburst };
