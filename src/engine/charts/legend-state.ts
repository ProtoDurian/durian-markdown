// The reader's legend state, shared by both chart part frames (page.tsx ChartView and parts/chart-kinds/view.tsx): which series or
// categories are hidden (the item ids of core/legend.ts), a key mark's click toggling one, "Show all", the writer's start state
// (`legend: { hidden: [names] }`) and a step's `hidden:`. Owner: P6. Space and Enter come free: the key marks are buttons.
//
// HOW A FRAME USES IT (P8's files):
//   const legend = useLegend(startHidden(spec, legendOpts.hidden));      // the writer's names -> ids, once
//   spec.opts.hidden = legend.hidden.join(",") whenever legend.touched or legend.hidden.length   (the drawing reads it: hiddenIds())
//   <ChartCanvas ... onMark={(m) => legend.onMark(m)} hidden={legend.hidden} />
//   a step with `hidden: [names]`:  legend.set(startHidden(spec, names))
import { useState } from "react";
import type { ChartSpec, Mark } from "./core/types";
import { SHOW_ALL, FIXED_FROM } from "./core/legend";

export interface LegendState {
  hidden: number[];
  /** the reader has used the legend: the frame writes `hidden` even when it is empty, so "Show all" is not undone by the writer's start list */
  touched: boolean;
  /** a click or Enter on a mark: true when it was a key item (it toggled its item and no card opens) */
  onMark(m: Mark): boolean;
  showAll(): void;
  /** replace the list (a step's `hidden:`) */
  set(ids: number[]): void;
}
export function useLegend(start: number[] = []): LegendState {
  const [hidden, setHidden] = useState<number[]>(start);
  const [touched, setTouched] = useState(false);
  const onMark = (m: Mark): boolean => {
    if (m.kind !== "key") return false;
    if (m.series === SHOW_ALL) { setTouched(true); setHidden([]); return true; }
    if (m.series === undefined || m.series >= FIXED_FROM || m.series < 0) return true;
    setTouched(true);
    setHidden((h) => (h.includes(m.series!) ? h.filter((x) => x !== m.series) : [...h, m.series!]));
    return true;
  };
  return { hidden, touched, onMark, showAll: () => { setTouched(true); setHidden([]); }, set: (ids) => setHidden([...new Set(ids)]) };
}

// ------------------------------------------------------------------ the writer's names -> item ids
/** the words of a chart's legend items in id order (see the table at the top of core/legend.ts), read from the spec alone, so the start
 *  state exists before the first drawing. A chart with no legend gives []. */
export function legendNames(spec: Pick<ChartSpec, "kind" | "x" | "series" | "opts">): string[] {
  const k = spec.kind as string;
  if (k === "pie" || k === "doughnut" || k === "polar" || k === "units") return spec.x.slice();
  if (k === "waterfall") return ["Rise", "Fall", "Total"];
  if (k === "funnel" || k === "treemap" || k === "sunburst" || k === "histogram") {
    let v: any; try { v = JSON.parse(spec.opts.view ?? "null"); } catch { v = null; }
    if (!v) return [];
    if (k === "funnel") return (v.stages ?? []).map((s: { name: string }) => s.name);
    if (k === "histogram") return (v.series ?? []).map((s: { name: string }) => s.name);
    const nodes: { depth: number; name: string }[] = v.nodes ?? [];
    // a treemap's legend (and what it hides) follows the root's children, which are sorted by size; a sunburst's follows the depth-1 nodes in the order read
    if (k === "treemap" && nodes[0] && Array.isArray((nodes[0] as any).children)) return ((nodes[0] as any).children as number[]).map((c) => nodes[c]?.name ?? "");
    return nodes.filter((n) => n.depth === 1).map((n) => n.name);
  }
  return spec.series.map((s) => s.name);
}
const SYN: Record<string, number> = { rise: 0, up: 0, increase: 0, fall: 1, down: 1, decrease: 1, total: 2 };
/** the ids of the items the writer named (`legend: { hidden: [Volume, Fees] }`): a name matches an item's words, ignoring case; a number is an id;
 *  a name that matches nothing is left out (doccheck says so) */
export function startHidden(spec: Pick<ChartSpec, "kind" | "x" | "series" | "opts">, names: string[] | undefined): number[] {
  if (!names?.length) return [];
  const all = legendNames(spec).map((s) => s.trim().toLowerCase()), out: number[] = [];
  for (const raw of names) {
    const n = String(raw).trim().toLowerCase();
    let i = all.indexOf(n);
    if (i < 0 && (spec.kind as string) === "waterfall" && n in SYN) i = SYN[n];
    if (i >= 0 && !out.includes(i)) out.push(i);
  }
  return out;
}
