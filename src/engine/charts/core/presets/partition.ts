// Treemap, funnel, units (partition) and calendar (calendar). Owner: P5. Each preset is a layer kind on its coordinate system
// (CONTRACT.md "Adding a preset"). The drawing code is still the kinds' own (../../kinds/treemap.ts funnel.ts calendar.ts,
// ../../radial/units.ts): a preset reads the chart's numbers, calls it and tags what comes back; the frame, legend, annotations
// and paint order are the core's. Keys are the old ones (`tile:<id>`, `stage:<i>`, `day:<date>`, `u:<i>`), so a step glides as before.
import type { ChartCtx, ChartSpec } from "../../../types";
import { viewOf, zoomOf, type KCtx } from "../../kinds/common";
import { treemap } from "../../kinds/treemap";
import { funnel } from "../../kinds/funnel";
import { calDays, calKey, type CalGeom } from "../../kinds/calendar";
import { UNITS } from "../../radial/units";
import type { View } from "../../../../parts/chart-kinds/compute";
import { hiddenIds, itemsOfCategories } from "../legend";
import { toneProps, type TreeView } from "../../kinds/treemap";
import type { Shown } from "../../kinds/funnel";
import type { TNode } from "../../../../parts/chart-kinds/layout";
import type { CalFrame } from "../calendar";
import type { LayerIn, LayerOut, LegendItem, Mark, PartitionFrame, Preset, PresetName } from "../types";

/** a kinds chart's model: the View as it draws (a legend item the reader hid is gone from it), the View whole (the legend lists every item), and
 *  for a tree the node it is zoomed to. Hiding keeps the scales still: a funnel's widths stay relative to its first stage, whatever shows. */
export interface KindModel { view: View; full: View; zoom: number }
const kindModel = (spec: ChartSpec): KindModel => { const full = viewOf(spec), zoom = zoomOf(spec); return { view: hide(full, zoom, hiddenIds(spec.opts)), full, zoom }; };
/** the chart context a kind draws with: the common ChartCtx fields filled in, and the tree's zoom */
const kctx = (ctx: LayerIn["ctx"], zoom: number): KCtx => ({ step: 0, prev: null, max: [], lit: [], ...ctx, zoom }) as KCtx;
const tag = <T,>(v: T, z = 10, s = 0) => ({ z, s, v });
const marks = (ms: Mark[]) => ms.map((m) => tag(m));

const tree = (impl: typeof treemap | typeof funnel, name: PresetName): Preset<PartitionFrame, KindModel> => ({
  name, coord: "partition",
  model: (spec) => kindModel(spec),
  draw({ model, frame, ctx }): LayerOut {
    const b = impl.build(model.view, frame.plot, kctx(ctx, model.zoom));
    return { data: [tag(b.prims)], labels: [], marks: marks(b.marks) };
  },
});

/** units: counted squares (a grid with a key, or a panel of rows). Animation only; it has no marks. Its model is the spec and its numbers. */
const units: Preset<PartitionFrame, { spec: ChartSpec; values: number[][] }> = {
  name: "units", coord: "partition",
  model: (spec, values) => ({ spec, values }),
  draw({ model, frame, ctx }): LayerOut {
    return { data: [tag(UNITS.draw(model.spec, model.values, frame.plot, ctx as ChartCtx))], labels: [], marks: [] };
  },
};

/** calendar: the days, then the key. The weekday and month words are the frame's. */
const calendar: Preset<CalFrame, { view: Extract<View, { kind: "calendar" }> }> = {
  name: "calendar", coord: "calendar",
  model: (spec) => { const v = viewOf(spec); if (v.kind !== "calendar") throw new Error("calendar: not a calendar view"); return { view: v }; },
  draw({ frame, ctx }): LayerOut {
    const g: CalGeom = frame.geom, days = calDays(g);
    return { data: [tag(days.prims)], labels: [tag(calKey(g, ctx))], marks: marks(days.marks) };
  },
};

export const PRESETS: Partial<Record<PresetName, Preset<any, any>>> = { treemap: tree(treemap, "treemap"), funnel: tree(funnel, "funnel"), units, calendar };

// ------------------------------------------------------------------ the legend's items (design 3) and what hiding one does
type Tree = TreeView;
/** the top-level groups of a tree (depth 1, in order): the legend's items */
const groupsOf = (v: Tree): TNode[] => v.nodes[0].children.map((c) => v.nodes[c]);
/** the View without what the reader hid: a funnel's stages (the rest move up, keys and colours stay each stage's own) or a tree's top-level
 *  groups (the rest refill the room). A tree zoomed into a hidden group shows it anyway. All hidden: nothing is drawn. */
function hide(v: View, zoom: number, hidden: Set<number>): View {
  if (!hidden.size) return v;
  if (v.kind === "funnel") {
    const ids = v.stages.map((_, i) => i).filter((i) => !hidden.has(i));
    if (ids.length === v.stages.length) return v;
    const shown: Shown = { ids, n: v.stages.length, first: v.stages[0].value, all: v.stages };
    // the stage before is the one before that still shows: the words under the bars and the card of each stage say the same share, and the first one
    // that shows has no stage before (its card gives its share of the first stage, as its number column does)
    return { ...v, stages: ids.map((i, k) => ({ ...v.stages[i], ofPrev: k && v.stages[ids[k - 1]].value ? v.stages[i].value / v.stages[ids[k - 1]].value : null })), shown } as View;
  }
  if (v.kind === "treemap") {
    const top = v.nodes[0].children, gone = new Set(top.filter((_, i) => hidden.has(i)));
    if (!gone.size) return v;
    const inGone = (id: number): boolean => { for (let n = id; n > 0; n = v.nodes[n].parent) if (gone.has(n)) return true; return false; };
    if (inGone(zoom)) return v;
    const keep = top.filter((c) => !gone.has(c));
    return { ...v, nodes: v.nodes.map((n) => (n.id === 0 ? { ...n, children: keep, value: keep.reduce((a, c) => a + v.nodes[c].value, 0) } : n)) };
  }
  return v;
}
/** the legend's items of a chart: a funnel's stages, a tree's top-level groups. None for the others (units: an animation's key has no
 *  reader to click it; calendar: its colour ramp is a key, not buttons) and none for a single item. */
export function legendItemsOf(model: KindModel, spec: ChartSpec): LegendItem[] {
  const v = model.full;
  if (v.kind === "funnel") {
    const role = toneProps(v.tone).role;
    return itemsOfCategories(spec, v.stages.map((s) => s.name), v.stages.map(() => role)).filter(() => v.stages.length > 1);
  }
  if (v.kind === "treemap") {
    const g = groupsOf(v);
    return g.length > 1 ? itemsOfCategories(spec, g.map((n) => n.name), g.map((n) => toneProps(n.tone).role)) : [];
  }
  return [];
}
