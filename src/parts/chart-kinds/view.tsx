// The chart-kinds part's view (format version 11): histogram, boxplot, violin, funnel, waterfall, treemap, sunburst and
// calendar. The numbers come from compute.ts (read once, when the part is parsed); the drawing is primitives from
// src/engine/charts/kinds (the same renderer the chart part uses), painted as SVG with the page's tokens, one popover on every
// bin, box, stage, block, arc and day (hover, tap, focus), the arrow keys to walk the data, steps through the kit's player
// (a step glides to the next), a tree opened by a click with its path above. Static draws one step whole.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Stepper, stepKeys, useSteps, usePopover } from "../kit/view";
import { PopSlot } from "../kit/popover";
import { reducedMotion } from "../../ui/parts";
import type { PartViewProps } from "../types";
import { fmtValue } from "./fmt";
import { pct as pctText, FUNNEL_STYLES, type FunnelStyle, type View } from "./compute";
import { SelectorRow } from "../kit/selector";
import type { ChartKindsData } from "./part";
import { ChartCanvas, pinWords } from "../../engine/charts/page";
import { specOfView, numbersOf, crumbs, treeHint, fmtOf as kindFmt } from "../../engine/charts/kinds";

import type { PMark } from "../../engine/charts/build";
import { useLegend, startHidden } from "../../engine/charts/legend-state";
import { legendOpts } from "../../core/chart-layers";
import { AnnList, useAnnSwitch, type AnnItem } from "../../engine/charts/ann-ui";
import { fullOf } from "../../engine/charts/kinds/axisframe";
import { useLinkedNotes } from "../kit/linked-notes";

type Fmt = (x: number, compact?: boolean) => string;
const W = { cannot: "This chart cannot be drawn:", table: "Table", style: "Funnel style", bars: "Bars", funnel: "Funnel" };
const fmtOf = (v: { fmt: { format: string; currency?: string } }): ((x: number) => string) => kindFmt(v);
/** p21j: a view's `marks:` (p50, p95, mean ...) are the first annotations of its drawing; in a narrow chart they are pins too, so the key lists them first */
const markNotes = (v: View): AnnItem[] => ("marks" in v ? v.marks : []).map((mk) => ({ label: mk.label, when: fullOf(v.fmt, mk.value), text: mk.text ?? "", kind: v.kind === "histogram" ? "event" : "threshold", tone: "muted" }));

// ---------------------------------------------------------------- the table (the text form) and the frame
function tableOf(v: View): { cols: string[]; rows: string[][] } {
  const f = fmtOf(v);
  switch (v.kind) {
    case "histogram": return { cols: ["from", "to", ...v.series.map((s) => (v.series.length > 1 ? s.name : "count"))], rows: v.series[0].counts.map((_, i) => [f(v.edges[i]), f(v.edges[i + 1]), ...v.series.map((s) => String(s.counts[i]))]) };
    case "boxplot": case "violin": return { cols: ["category", "min", "p25", "median", "p75", "max", "outliers"], rows: v.stats.map((s) => [s.name, f(s.min), f(s.q1), f(s.median), f(s.q3), f(s.max), s.outliers.length ? s.outliers.slice(0, 12).map((o) => f(o)).join(", ") + (s.outliers.length > 12 ? `, ... (${s.outliers.length})` : "") : "none"]) };
    case "funnel": return { cols: ["stage", "count", "of the first", "of the one before"], rows: v.stages.map((s) => [s.name, f(s.value), pctText(s.ofFirst), s.ofPrev === null ? "" : pctText(s.ofPrev)]) };
    case "waterfall": return { cols: ["step", "change", "running total"], rows: v.rows.map((r) => [r.name, r.type === "total" ? "total" : f(r.change), f(r.total)]) };
    case "treemap": case "sunburst": return { cols: ["name", "value", "share", "path"], rows: v.nodes.slice(1).map((n) => [`${"· ".repeat(n.depth - 1)}${n.name}`, f(n.value), pctText(n.share), n.path]) };
    case "calendar": return { cols: ["date", "value"], rows: v.days.filter((d) => d.value !== null).map((d) => [d.date, f(d.value!)]) };
  }
}

export default function ChartKindsView({ data, ui, static: stp }: PartViewProps<ChartKindsData>) {
  const host = useRef<HTMLDivElement>(null);
  const pop = usePopover(host, ui.close);
  const n = data.stepped ? data.steps.length : 0;
  const titles = useMemo(() => data.steps.map((s) => s.title), [data]);
  const st = useSteps(n, stp, titles);
  const [zoom, setZoom] = useState(0);
  useEffect(() => { setZoom(0); }, [data]);
  const [anim, setAnim] = useState(true);
  useEffect(() => { setAnim(!reducedMotion()); }, []);
  const cur = data.steps[Math.min(st.i, data.steps.length - 1)];
  // the funnel's look: the writer's `style:` to start, then the reader's toggle (every step draws in the look in force; the stages keep their keys, so the switch glides)
  const [look, setLook] = useState<FunnelStyle | null>(null);
  const styled = (x: View | undefined): View | undefined => (x && x.kind === "funnel" && look && x.style !== look ? { ...x, style: look } : x);
  const v = useMemo(() => styled(cur?.view), [cur, look]);
  // the drawing of every step, read once: a step glides to the next because the primitives keep their keys
  // one part frame (B25): the legend state (P6) and the annotation switch (P7) are the chart part's; their state reaches the drawing in opts
  // the writer's `legend: { hidden: [names] }` starts the legend; a step's `hidden:` sets it when the step changes
  const startIds = useMemo(() => { const f = data.steps[0]; return f?.view ? startHidden(specOfView(f.view, { zoom: 0 }).spec, f.legend?.hidden) : []; }, []);
  const legend = useLegend(startIds);
  // marks: (p50, p95, mean) draw as annotations too, so a chart with only marks gets the switch
  const [said, setSaid] = useState<Record<number, string>>({});
  const [pins, setPins] = useState<boolean | null>(null); // p21k: null until the drawing has measured its width (both notes keys are drawn); p21j: the drawing is under ANN_PIN_W wide: its annotations are numbered pins and the key has all their words
  const annSw = useAnnSwitch((cur?.anns?.length ?? 0) > 0 || data.steps.some((s) => !!s.view && "marks" in s.view && (s.view.marks?.length ?? 0) > 0), data.annOn !== false);
  const stepNames = JSON.stringify(cur?.legend?.hidden ?? []);
  const lastNames = useRef(JSON.stringify(data.steps[0]?.legend?.hidden ?? []));
  useEffect(() => {
    if (stepNames === lastNames.current || !v) return;
    lastNames.current = stepNames;
    legend.set(startHidden(specOfView(v, { zoom: 0 }).spec, cur?.legend?.hidden));
  }, [stepNames]);
  const drawn = useMemo(() => {
    if (!v) return null;
    const d = specOfView(v, { zoom });
    const o: Record<string, string> = legendOpts(cur?.legend, undefined);
    if (cur?.anns?.length) o.ann = JSON.stringify(cur.anns);
    if (legend.hidden.length || legend.touched) o.hidden = legend.hidden.join(",");
    if (!annSw.on) o["annotations-on"] = "0";
    return Object.keys(o).length ? { ...d, spec: { ...d.spec, opts: { ...d.spec.opts, ...o } } } : d;
  }, [v, zoom, legend.hidden, legend.touched, annSw.on, cur]);
  // pass 19 TAGS: every step's drawing, with the reader's switches as now: the canvas keeps the tallest step's height in every step
  const steps = useMemo(() => (n > 1 && !st.sx.on ? data.steps.filter((s) => !!s.view).map((s) => {
    const d = specOfView(styled(s.view)!, { zoom }), o: Record<string, string> = legendOpts(s.legend, undefined);
    if (s.anns?.length) o.ann = JSON.stringify(s.anns);
    if (legend.hidden.length || legend.touched) o.hidden = legend.hidden.join(",");
    if (!annSw.on) o["annotations-on"] = "0";
    return { spec: { ...d.spec, opts: { ...d.spec.opts, ...o } }, values: d.values };
  }) : undefined), [data, n, st.sx.on, zoom, legend.hidden, legend.touched, annSw.on, look]);
  const maxv = useMemo(() => {
    if (!data.steps.length) return undefined;
    const out: number[][] = [];
    for (const s of data.steps) numbersOf(s.view).forEach((row, i) => row.forEach((x, j) => { out[i] ??= []; if (Number.isFinite(x) && !(out[i][j] >= x)) out[i][j] = x; }));
    return out;
  }, [data]);
  const noteTip = useLinkedNotes(host, drawn, !st.sx.on || (stp === undefined && !st.sx.print), false, "", pop);
  const saidNarrow = useMemo(() => (pins === null && drawn && ((cur?.anns?.length ?? 0) > 0 || (v && "marks" in v && (v.marks?.length ?? 0) > 0)) ? pinWords(drawn.spec, drawn.values, { max: maxv }) : {}), [pins === null, drawn, maxv]); // p21k: the narrow notes key is drawn from the first paint
  if (data.errors.length || !cur || !v || !drawn) return <div className="ck"><div className="cw-error">{W.cannot} {data.errors[0]?.msg ?? "it has no data"}</div></div>;
  const t = tableOf(v), tree = v.kind === "treemap" || v.kind === "sunburst";
  const path = tree ? crumbs(v, zoom) : [];
  const onMark = (m: PMark): boolean => { if (legend.onMark(m)) return true; if (m.zoom !== undefined && tree) { pop.hide(); setZoom(m.zoom); return true; } return false; };
  const label = v.title || `${v.kind} chart`;
  return (
    <div className={`ck ck-${v.kind} dh-pop-host`} ref={host} {...noteTip.bind} data-dh-kind={v.kind} data-dh-static={st.sx.on || undefined} tabIndex={n > 1 ? 0 : undefined} onKeyDown={(e) => { if (tree && e.key === "Backspace" && zoom !== 0) { e.preventDefault(); setZoom(v.nodes[zoom].parent); } else stepKeys(st, n)(e); }}>
      {v.title && <div className="ck-title">{v.title}</div>}
      {tree && <nav className="ck-crumbs" aria-label={v.kind === "sunburst" ? "Sunburst path" : "Treemap path"}>{path.map((c, i) => i < path.length - 1
        ? <React.Fragment key={c.id}><button type="button" className="ck-crumb" onClick={() => setZoom(c.id)}>{c.name}</button><span aria-hidden="true">›</span></React.Fragment>
        : <span key={c.id} className="ck-crumb-now" aria-current="true">{c.name}</span>)}</nav>}
      <div className="ck-box">
        <ChartCanvas steps={steps} spec={drawn.spec} values={drawn.values} max={maxv} step={st.i} animate={anim && !st.sx.on} interactive={!st.sx.on || (stp === undefined && !st.sx.print)} label={label} pop={pop} onMark={onMark} hidden={legend.hidden} onPins={(on, s) => { setPins(on); setSaid(s ?? {}); }} />
      </div>
      <PopSlot pop={pop} />
      {tree && <p className="ck-hint">{treeHint(v)}</p>}
      <Stepper n={n} titles={titles} st={st} ui={ui} plain={pins === true} />
      {v.kind === "funnel" && (!st.sx.on || (stp === undefined && !st.sx.print)) && (
        <SelectorRow className="ck-style" role="group" aria-label={W.style} data-dh-slot="funnel-style">
          <span className="ck-style-label dh-control" aria-hidden="true">{W.style}</span>
          <span className="ck-seg dh-control">{FUNNEL_STYLES.map((k) => <button key={k} type="button" className="ck-seg-b dh-control" aria-pressed={v.style === k} onClick={() => setLook(k)}>{W[k]}</button>)}</span>
        </SelectorRow>
      )}
      {(!st.sx.on || (stp === undefined && !st.sx.print)) && annSw.node}
      <AnnList anns={cur.anns ?? []} base={cur.view && "marks" in cur.view ? cur.view.marks?.length ?? 0 : 0} pins={pins === true} said={said} both={pins === null} saidNarrow={saidNarrow} lead={cur.view && "marks" in cur.view ? markNotes(cur.view) : undefined} />
      {noteTip.node}
      <details className="chart-table"><summary>{ui.table || W.table}</summary>
        <div className="table-wrap"><table><thead><tr>{t.cols.map((c) => <th key={c}>{c}</th>)}</tr></thead><tbody>{t.rows.map((row, i) => <tr key={i}>{row.map((c, j) => (j === 0 ? <th key={j}>{c}</th> : <td key={j}>{c}</td>))}</tr>)}</tbody></table></div>
      </details>
      {pop.node}
    </div>
  );
}
