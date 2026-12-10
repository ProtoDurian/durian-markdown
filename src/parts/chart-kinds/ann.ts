// The chart kinds' `annotations:` (B25, lane P8): the one annotation model (core/chart-ann.ts) read for the eight kinds of this
// part. A kind has no ChartSpec x of its own, so the names an annotation may use come from its View: a box plot's, violin's and
// waterfall's categories are x values, a funnel's stages and a tree's nodes are the names `on:` takes, a calendar takes days.
import { readChartAnns, type ChartAnn } from "../../core/chart-ann";
import type { Ext } from "../../core/chart11";
import type { View } from "./compute";

/** what the part hands the chart core: the annotations (`spec.opts.ann` is their JSON) and the problems found while reading */
export function kindAnns(spec: any, v: View): { anns: ChartAnn[]; errors: string[]; warnings: string[] } {
  const errors: string[] = [], warnings: string[] = [];
  const ext: Ext = { tz: "UTC", time: false, timePoints: false, timesMs: [], dateOnly: false, formats: { y: { ...v.fmt } }, anns: [], step: 0, steps: 0 };
  let cats: string[] | undefined, names: string[] | undefined;
  switch (v.kind) {
    case "boxplot": case "violin": cats = v.stats.map((s) => s.name); break;
    case "waterfall": cats = v.rows.map((r) => r.name); break;
    case "funnel": names = v.stages.map((s) => s.name); break;
    case "treemap": case "sunburst": names = v.nodes.slice(1).map((n) => n.name); break;
    default: break; // histogram: x is a number; calendar: days
  }
  const d = { kind: v.kind, title: v.title, x: cats ? { values: cats } : undefined, y: spec.y, annotations: spec.annotations };
  readChartAnns(d, {}, ext, "UTC", errors, warnings, names);
  return { anns: ext.anns as ChartAnn[], errors, warnings };
}
