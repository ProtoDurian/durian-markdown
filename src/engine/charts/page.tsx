// The chart part (```chart) on our renderer: the chart is primitives (src/engine/charts/*) painted as SVG with the page's tokens,
// the reader's controls (slider, dropdown, step, toggle) set new numbers and the primitives glide to them by key (every kind:
// bars, lines, slices, radar corners), one popover per mark (a bar's category, a point, a slice, an annotation), the key's
// buttons show and hide a series, static and print draw one step whole with no motion and no popovers, reduced motion draws
// the end state. The numbers still come from the old evaluator (core/chart11.ts) through ./legacy.ts, so formulas, steps,
// formats and the calculator layout mean what they meant. `ChartCanvas` is the drawing alone; the chart-kinds part uses it too.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ChartSpec, Rect } from "../types";
import { chartMeta, type ChartControl } from "../../core/chart";
import { fmtValue, EMPTY_EXT } from "../../core/chart11";
import { PopSlot, usePopover } from "../../parts/kit/popover";
import { Controls } from "../../ui/parts";
import { onSize, runJobs, type Job } from "../../ui/measure";
import { useBreakout, Calculator, ScaleToggle, PW, ResetIco, rangePct } from "../../ui/pagecharts";
import type { Val } from "../../core/expr";
import type { Ui } from "../../ui/ui";
import { useStatic, StaticSteps, type StaticProp } from "../../parts/kit/static";
import { toggleOf, applyScale, caseValues } from "../../core/pagecharts";
import { dataMeasure, probeScale, setFaceScale } from "./data-type";
import { atSizes } from "../render/font";
import { evalChart11 } from "../../core/chart11";
import { flattenLayers } from "../../core/chart-layers";
import { chartFrom, type Legacy } from "./legacy";
import { buildChart, kindHeight, kindWidth, isKindsChart, type BuildCtx, type PMark } from "./build";
import { Prims, useGlide } from "./paint";
import { Marks } from "./marks";
import { useLegend, startHidden } from "./legend-state";
import { AnnList, useAnnSwitch } from "./ann-ui";
import { ANN_PIN_W } from "./xy/frame";
import { useLinkedNotes } from "../../parts/kit/linked-notes";
import { LADDER, bandsOf, holdStyle, type Band } from "../../ui/hold";

type Pop = ReturnType<typeof usePopover>;
/** the width a chart is drawn at before the first measure (the server's HTML) */
export const FIRST_WIDTH = 640;
const exactWidth = (el: HTMLElement): number => { const r = el.getBoundingClientRect().width; return Math.abs(r - el.clientWidth) < 1 ? r : el.clientWidth; };
const PHONE_W = 480;
// p21g TYPE: a chart's words are measured in the data face at the size and weight they are drawn at (data-type.ts: the table made from the face, tabular
// figures), on the server and in the browser alike: the first drawing and the one after the fonts load are the same, nothing moves. (It used to measure the
// stage's Poppins estimate, a tenth wider for the kinds, then a canvas measure of the page face.)
const reduced = (): boolean => typeof matchMedia === "function" && (matchMedia("(prefers-reduced-motion: reduce)").matches || !!document.querySelector('[data-dh-motion="off"]'));

/** the height of a chart that is not one of the eight kinds (it never depends on the width inside a phone or desktop class) */
/** the height a chart is drawn: its own (0.10.0's), or more when its drawing needs more (a legend that grows); pass 21: exactly what the
 *  drawing fills when it says so (`fit`: a phone's radar, as tall as it is wide, with no blank band under its legend) */
export function chartH(own: number, built: { h?: number; fit?: boolean }): number { return built.fit && built.h ? built.h : Math.max(own, built.h ?? 0); }

export function heightOf(spec: ChartSpec, d: any, narrow: boolean): number {
  const n = spec.x.length, ns = spec.series.length;
  if (spec.kind === "heatmap") return Math.max(narrow ? 200 : 220, 70 + ns * (narrow ? 34 : 40)) + 60;
  if (d?.horizontal) return Math.max(narrow ? 240 : 260, 64 + n * (d.stacked ? 34 : 18 + 20 * Math.max(1, ns))) + 40;
  return narrow ? 300 : 340;
}

type Step = { spec: ChartSpec; values: number[][] };
const extraSeen = new WeakMap<Step[], WeakMap<object, Map<string, number>>>();
/** pass 19 TAGS: a stepped chart's room above its own height, decided once per story and size: the most any step needs over its own height
 *  (its legend's growth, its rows of event tags and of tags with no free spot; each step drawn once, at its own height `baseOf`, with the
 *  story's largest numbers). Every step is drawn its own height plus that (ctx.keepH), so the rows never change between steps; a step's own
 *  height still follows its series as in 0.10.0 (a sideways bar chart that adds a series in a step grows, as it did). Cached on the steps
 *  list, the measure and the width: the scan runs once per width, not on every step. `build`: the drawing (a test counts its calls). */
export function stepExtra(steps: Step[], w: number, baseOf: (s: Step) => number, ctx: Omit<BuildCtx, "step" | "prev" | "lit" | "max"> & { at?: number }, build: typeof buildChart = buildChart): number {
  const byMeas = extraSeen.get(steps) ?? new WeakMap<object, Map<string, number>>(); extraSeen.set(steps, byMeas);
  const seen = byMeas.get(ctx.measure as object) ?? new Map<string, number>(); byMeas.set(ctx.measure as object, seen);
  const key = `${w}|${ctx.phone}|${ctx.at ?? ""}|${ctx.look}`, hit = seen.get(key);
  if (hit !== undefined) return hit;
  const max: number[][] = [];
  for (const s of steps) s.values.forEach((row, i) => row.forEach((x, j) => { max[i] ??= []; if (Number.isFinite(x) && !(max[i][j] >= x)) max[i][j] = x; }));
  const extra = Math.max(0, ...steps.map((s) => { const h = baseOf(s); try { return (build(s.spec, s.values, { x: 0, y: 0, w, h }, { ...ctx, max, step: 0, prev: null, lit: [] }).h ?? h) - h; } catch { return 0; } }));
  seen.set(key, extra);
  return extra;
}

/** p21k: the words of each annotation pin as a phone draws them ("Team target · 20"), read from one phone-size drawing. The notes key of a
 *  narrow chart has them, and the server HTML draws that key (CSS shows it under ANN_PIN_W) so the rows are there from the first paint.
 *  Empty when the chart has no annotations (nothing is drawn then). */
export function pinWords(spec: ChartSpec, values: number[][], o: { max?: number[][]; legacy?: any; at?: number }): Record<number, string> {
  try {
    const kinds = isKindsChart(spec.kind), w0 = 360, need = kinds ? kindWidth(spec) : null;
    const h = kinds ? kindHeight(spec, w0) : heightOf(spec, o.legacy, true);
    const b = atSizes(true, () => buildChart(spec, values, { x: 0, y: 0, w: Math.max(w0, need ?? 0), h }, { phone: true, pins: true, look: "stage", oneLine: true, measure: dataMeasure, step: 0, prev: null, max: o.max ?? [], lit: [], at: o.at } as any));
    return Object.fromEntries(b.marks.flatMap((m) => (m.said !== undefined && /^ann:\d+$/.test(m.key) ? [[Number(m.key.slice(4)), m.said] as const] : [])));
  } catch { return {}; }
}

// ------------------------------------------------------------------ the drawing: primitives, glide, marks
export interface CanvasProps {
  spec: ChartSpec; values: number[][];
  /** the largest numbers over every state the reader can reach (scales stay still); absent when nothing moves (charts2: a drawing then
   *  knows the chart is still, so a lines-only axis fits its numbers; it was the current numbers, which read as "moves") */
  max?: number[][]; lit?: string[]; step?: number;
  /** the px height; absent: the kind's own */
  height?: number;
  animate: boolean; interactive: boolean;
  label: string; pop: Pop;
  /** a click or Enter on a mark: return true when it is handled (a key toggles a series, a tree opens a node) and no card opens */
  onMark?: (m: PMark) => boolean | void;
  /** set on a series' key buttons: which series are hidden (for aria-pressed) */
  hidden?: number[];
  /** the data's own height rule for charts that are not the eight kinds */
  legacy?: any;
  /** a day or node to keep in view (calendar) */
  at?: number;
  /** pass 19 TAGS: every step's chart (a stepped chart): the rows of tags above the plot are the most any step needs, so no step changes the height */
  steps?: { spec: ChartSpec; values: number[][] }[];
  /** p21j: told when the part is narrower than ANN_PIN_W (annotations then draw as numbered pins and the key under the chart has their words) */
  onPins?: (on: boolean, said?: Record<number, string>) => void;
  /** the part's own node: marks sit inside it (the popover's host) */
}
/** p21k: everything about a chart's size that follows from the width w it is drawn at: the phone and pin classes, the part's own height
 *  `h`, the width the drawing needs `W` (a calendar wider than its room), and a stepped chart's room. ONE pure function, used by the
 *  drawing at its real width and by the server for each width band (hold: `canvasHeightAt`), so the two cannot drift apart. */
export function sizesAt(p: Pick<CanvasProps, "spec" | "height" | "legacy" | "at" | "steps">, w: number) {
  const phone = w < PHONE_W, kinds = isKindsChart(p.spec.kind);
  // p21j: under ANN_PIN_W an annotation is its mark and a numbered pin; its words are in the key under the chart (ann-ui.tsx)
  const pins = w < ANN_PIN_W;
  const h = p.height ?? (kinds ? kindHeight(p.spec, w) : heightOf(p.spec, p.legacy, phone));
  const need = kinds ? kindWidth(p.spec) : null, W = Math.max(w, need ?? 0);
  // pass 19 TAGS: a stepped chart's height: this step's own (0.10.0's) plus the most room any step needs over its own, scanned once per width
  let extra: number | undefined;
  try { extra = p.steps && p.steps.length > 1 && p.height === undefined ? atSizes(phone, () => stepExtra(p.steps!, W, (s) => (kinds ? kindHeight(s.spec, w) : heightOf(s.spec, p.legacy, phone)), { phone, pins, look: "stage", oneLine: true, measure: dataMeasure, at: p.at } as any)) : undefined; } catch { extra = undefined; }
  return { phone, pins, kinds, h, need, W, keepH: extra === undefined ? undefined : h + extra };
}
/** the drawing at the sizes of `sizesAt` (primitives, marks, the height it asks for); `prev` the numbers before (the glide) */
export function buildAt(p: Pick<CanvasProps, "spec" | "values" | "max" | "lit" | "step" | "at">, s: { phone: boolean; pins: boolean; W: number; h: number; keepH?: number }, prev: number[][] | null) {
  try { return atSizes(s.phone, () => ({ ...buildChart(p.spec, p.values, { x: 0, y: 0, w: s.W, h: s.h }, { phone: s.phone, pins: s.pins, look: "stage", oneLine: true, measure: dataMeasure, step: p.step ?? 0, prev, max: p.max ?? [], lit: p.lit ?? [], at: p.at, keepH: s.keepH } as any), error: "" })); } // phone sizes scoped (review 2)
  catch (e) { return { prims: [], marks: [] as PMark[], h: undefined as number | undefined, error: e instanceof Error ? e.message : String(e) }; }
}
/** p21k: the bands of a chart's canvas box: for each ladder rung the tallest the drawing is anywhere in the rung's range (at its start and its
 *  last px), or, when it is as tall as it is wide (a phone's radar: `fit`), a + 1 * w. The first rung is read from 200 px (a narrow phone), the last
 *  up to 1400, every 8 px between (4 px under 312). A drawing taller than its band would be clipped, so a rung takes the larger of its two ends; one that is shorter keeps room under it. */
export function chartBands(p: Parameters<typeof canvasHeightAt>[0]): Band[] | undefined {
  try {
    return bandsOf((from) => {
      const i = LADDER.indexOf(from as (typeof LADDER)[number]), lo = from === 0 ? 200 : from, hi = Math.max(lo, (LADDER[i + 1] ?? 1401) - 1);
      // most drawings are flat or exactly as tall as wide over a rung: three reads say so; any other rung is read every 8 px (4 under 312)
      const mid = Math.floor((lo + hi) / 2), h3 = hi > lo ? [lo, mid, hi].map((w) => canvasHeightAt(p, w)) : [canvasHeightAt(p, lo)];
      const flat = h3.every((h) => Math.abs(h - h3[0]) < 0.5), lin = hi > lo && Math.abs(h3[1] - h3[0] - (mid - lo)) < 0.5 && Math.abs(h3[2] - h3[0] - (hi - lo)) < 0.5;
      if (flat) return { a: h3[0], b: 0 };
      if (lin) return { a: h3[0] - lo, b: 1 };
      const ws = [lo]; for (let w = lo + (from === 0 ? 4 : 8); w < hi; w += from === 0 ? 4 : 8) ws.push(w); if (hi > lo) ws.push(hi);
      let hs = ws.map((w) => canvasHeightAt(p, w));
      // a step inside two reads (a legend that wraps one row less from some width on: the drawing is 25 px lower from that px, and the read before it was the tallest the rung has):
      // a pair that is neither flat nor one slope is read at every px between, so the rung's tallest is never missed
      const fine: number[] = [], fineH: number[] = [];
      ws.forEach((w, k) => { fine.push(w); fineH.push(hs[k]); const n = ws[k + 1]; if (n === undefined || n - w < 2) return; const dh = hs[k + 1] - hs[k], dw = n - w; if (Math.abs(dh) < 0.5 || Math.abs(dh - dw) < 0.5) return; for (let x = w + 1; x < n; x++) { fine.push(x); fineH.push(canvasHeightAt(p, x)); } });
      if (fine.length !== ws.length) { ws.length = 0; ws.push(...fine); hs = fineH; }
      return ws.length > 1 && hs.every((h, k) => Math.abs(h - hs[0] - (ws[k] - lo)) < 0.5) ? { a: hs[0] - lo, b: 1 } : { a: Math.max(...hs), b: 0 };
    });
  } catch { return undefined; }
}
/** p21k: the px height of a chart's canvas box at the width w: what `ChartCanvas` sets as its height, for any w (the server asks it for each width band) */
export function canvasHeightAt(p: Pick<CanvasProps, "spec" | "values" | "max" | "lit" | "step" | "height" | "legacy" | "at" | "steps">, w: number): number {
  const s = sizesAt(p, w);
  return chartH(s.h, buildAt(p, s, null)) + (s.need && s.need > w ? 14 : 0);
}

const useIsoEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
export function ChartCanvas(p: CanvasProps) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(FIRST_WIDTH);
  // pass 21k: drawn at the box's own width yet? (the first client render is at FIRST_WIDTH: a held box must not grow for that drawing, it
  // would stand 40 px taller for a frame on a phone, every chart at once)
  const [sized, setSized] = useState(false);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const set: Job = () => { const now = Math.max(120, Math.floor(exactWidth(el) || FIRST_WIDTH)); /* exact: clientWidth rounds up across a band edge */ return () => { setW(now); setSized(true); }; };
    runJobs([set]);
    return onSize(el, set);
  }, []);
  // p21k: the server's markup holds the box's height (data-dh-held); known once mounted, until then the first render is the server's
  const [held, setHeld] = useState(false);
  useIsoEffect(() => { setHeld(!!box.current?.hasAttribute("data-dh-held")); }, []);
  const bands = useMemo(() => (typeof window === "undefined" ? chartBands(p) : undefined), []);
  const told = useRef<string>(""); // p21k: "" so the first effect always tells the frame (it keeps both notes keys until then)
  // the face really drawn is probed once the page is up and again when its fonts are in: with the data face loaded the scale is exactly 1 (the table is its widths), so
  // nothing moves; a host that has not loaded it draws a wider system face and the words are planned for it. Hydration-safe: the state starts at 1 (the server's measure), the
  // probe only runs in an effect after hydration, and a probe that reads 1 again is no state change (no re-render, no layout shift). The module's scale is this chart's own at
  // every render (charts on one page share a family, but each chart plans its words from its own state).
  const [faces, setFaces] = useState(1);
  setFaceScale(faces);
  useEffect(() => {
    let dead = false;
    const probe = () => { if (!dead) setFaces(probeScale(box.current?.querySelector(".chart-svg") ?? box.current)); };
    // (p21k: only once the page's fonts are in: probed earlier, a slow page read its fallback face, and every chart that woke after it drew
    // its first render at that scale while the server drew at 1: "hydration failed" on a busy page)
    (document.fonts?.ready ?? Promise.resolve()).then(probe);
    return () => { dead = true; };
  }, []);
  // p21k: every size that follows from the width is ONE pure function (sizesAt), the one the server also asks for each width band (canvasHeightAt)
  const { phone, pins, kinds, h, need, W, keepH } = sizesAt(p, w);
  const meas = dataMeasure;
  const prev = useRef<number[][] | null>(null);
  const built = useMemo(() => buildAt(p, { phone, pins, W, h, keepH }, prev.current), [p.spec, p.values, p.max, p.lit, p.step, W, h, phone, pins, p.at, meas, keepH, faces]);
  // pfix: a legend that needs more room than 0.10.0's grows the chart (the plot keeps its size)
  const H = chartH(h, built);
  // p21j: told with the laptop tags' words of every pin (the key under the chart says "Team target · 20", not "y = 20")
  const said = useMemo(() => (pins ? Object.fromEntries(built.marks.flatMap((m) => (m.said !== undefined && /^ann:\d+$/.test(m.key) ? [[Number(m.key.slice(4)), m.said] as const] : []))) : {}), [built, pins]);
  useEffect(() => { if (!sized) return; const now = JSON.stringify([pins, said]); if (told.current !== now) { told.current = now; p.onPins?.(pins, said); } }, [pins, said, sized]); // (pass 21k: not for the first drawing at FIRST_WIDTH: the page would show the wide key for a frame)
  useEffect(() => { prev.current = p.values; }, [p.values]);
  // a calendar wider than its room starts at its newest week
  useEffect(() => { const el = box.current; if (el && need && need > w) el.scrollLeft = el.scrollWidth; }, [p.spec.kind, need, w]);
  // p21k: the band is the drawing's height by the server's measure of its words. If the browser's real face draws it taller (a legend that wraps
  // one row more), the box grows to the drawing for this size, never clips it: the rare mismatch shows as a jump, not as a missing row.
  const [grow, setGrow] = useState<{ key: string; px: number }>({ key: "", px: 0 });
  useIsoEffect(() => { const el = box.current, key = `${W}|${H}`; if (!el || !held || !sized || grow.key === key) return; const d = H - el.clientHeight; if (d > 1) setGrow({ key, px: Math.ceil(el.offsetHeight + d) }); });
  const drawn = useGlide(built.prims, p.animate, 520, `${W}|${phone}|${pins}|${faces}`); // width, not height: a style switch (bars to funnel) changes the height and must still glide
  // a mark the arrow keys skip is not drawn, except a tree's "up" (the centre of a sunburst: a tap there goes up one level)
  // p21j: and no mark (a pin's 24 px hit box at the right edge of the plot) reaches past the drawing, or the canvas scrolls sideways by those px (Kirin's test, 5b)
  const marks = built.marks.filter((m) => (!m.skip || m.kind === "up") && m.rect.w > 0 && m.rect.h > 0)
    .map((m) => (m.rect.x + m.rect.w > W || m.rect.x < 0 ? { ...m, rect: clampX(m.rect, W) } : m));
  const lit = useMemo(() => new Set((p.lit ?? []).map((c) => c)), [p.lit]);
  return (
    // p21k: the canvas box has its final height from the first paint: the server writes its height bands (hold.ts: --dh-a/--dh-b by the
    // container's width, picked by CSS) and the box then keeps them; a drawing taller than its band is clipped, a shorter one has room below.
    // Drawn without the server (no data-dh-held), the box is as tall as the drawing, as before. suppressHydrationWarning: the server's
    // style and class are kept as they are; the first client render writes the inline height they replace.
    <div className="dh-cbox"><div className={`chart-canvas${need && need > w ? " chart-scroll" : ""}${held || bands ? " dh-hold" : ""}`} ref={box} suppressHydrationWarning {...(bands ? { "data-dh-held": "", style: holdStyle(bands) } : held ? (grow.key === `${W}|${H}` ? { style: { minHeight: grow.px } } : {}) : { style: { height: H + (need && need > w ? 14 : 0) } })}>
      <div className="chart-frame" style={{ width: W, height: H }}>
        <svg className="chart-svg" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={p.label} data-dh-slot="chart-svg" xmlns="http://www.w3.org/2000/svg">
          <Prims drawn={drawn} phone={phone} lit={lit} />
        </svg>
        {built.error && <div className="cw-error" role="alert">{built.error}</div>}
        {p.interactive && <Marks marks={marks} pop={p.pop} onMark={p.onMark} hidden={p.hidden} prims={built.prims} />}
      </div>
    </div></div>
  );
}

// ------------------------------------------------------------------ the numbers every state can reach
/** the largest number of every series and category over the controls' cases (or the chart's steps): a scale that stays still while a
 *  slider moves. charts2: only the sliders move (a dropdown, a toggle or a button picks another view, which gets its own scale: format/31
 *  "per call" drew its 0-6 bars on the 0-250 axis of "running total" at 20 questions), and only states with the same series and
 *  categories as now count (a slider that adds categories moves the frame anyway, so its far end must not flatten the bars) */
export function reach(spec: any, controls: ChartControl[], start: Record<string, Val>, nSteps: number, now: number[][]): number[][] {
  const out = now.map((r) => r.slice());
  const sameShape = (v: number[][]) => v.length === now.length && v.every((row, s) => row.length === now[s].length);
  const merge = (v: number[][]) => { if (nSteps <= 1 && !sameShape(v)) return; v.forEach((row, s) => { out[s] ??= []; row.forEach((x, j) => { if (Number.isFinite(x) && !(out[s][j] >= x)) out[s][j] = x; }); }); };
  const tries: [Record<string, Val>, number][] = [];
  if (nSteps > 1) for (let k = 0; k < nSteps; k++) tries.push([start, k]);
  else {
    controls = controls.filter((c) => c.kind === "slider");
    for (const c of caseValues(controls, 40)) tries.push([{ ...start, ...c }, 0]);
    // eng-stagebars: and every mix of the controls' extremes (a slider's ends with each option of a select ...), when there are few enough, so the
    // scale and the room for its words are the same in every state the reader can reach (format/31: a running total at 20 questions)
    const ext = controls.filter((c) => c.kind !== "button").map((c): [string, Val[]] => [c.name, c.kind === "slider" ? [c.min as number, c.max as number] : c.kind === "select" ? ((c.options ?? []) as Val[]) : [false, true]]);
    let mixes: Record<string, Val>[] = [{}];
    for (const [name, vs] of ext) { if (mixes.length * vs.length > 64) { mixes = []; break; } mixes = mixes.flatMap((m) => vs.map((v) => ({ ...m, [name]: v }))); }
    for (const m of mixes) tries.push([{ ...start, ...m }, 0]);
  }
  for (const [vals, k] of tries.slice(0, 110)) { try { const lg = chartFrom(spec, vals, k); if (lg && !lg.error) merge(lg.values); } catch { /* a state the evaluator refuses is not reachable */ } }
  return out;
}

const fmtChartNum = (v: any): string => (typeof v === "number" ? (Number.isInteger(v) ? v.toLocaleString() : v.toLocaleString(undefined, { maximumFractionDigits: 2 })) : String(v ?? ""));
// ------------------------------------------------------------------ the chart part
export function ChartView({ spec: specRaw, controls, initial, ui, static: stp }: { spec: any; controls: ChartControl[]; initial: any; ui: Ui; static?: StaticProp }) {
  const pw = PW(ui);
  const specIn = useMemo(() => flattenLayers(specRaw), [specRaw]); // B25: a `layers:` chart as the plain chart (core/chart-layers.ts)
  const tg = useMemo(() => toggleOf(specIn), [specIn]);
  const [logOn, setLogOn] = useState(tg?.start === "log");
  const start = useMemo(() => Object.fromEntries(controls.filter((c) => c.kind !== "button").map((c) => [c.name, c.value as Val])), []);
  // B25: the writer's `legend: { hidden: [names] }` (or step 1's `hidden:`) becomes the legend's start state, once
  const startNames = useMemo(() => { try { const g = chartFrom(specIn, start, 0); return g ? startHidden(g.spec, g.data.ext.legend?.hidden) : []; } catch { return []; } }, []);
  const legend = useLegend(startNames), hidden = legend.hidden;
  const [vals, setVals] = useState<Record<string, Val>>(start);
  const nSteps = Array.isArray(specIn.steps) ? specIn.steps.length : 0;
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const titles = Array.isArray(specIn.steps) ? specIn.steps.map((x: any) => String(x?.title ?? "")) : [];
  const sx = useStatic(stp, nSteps, titles), shown = sx.on ? sx.i : step, used = sx.on ? start : vals;
  const logNow = tg ? (sx.on ? tg.start === "log" : logOn) : false;
  const spec = useMemo(() => (tg ? applyScale(specIn, tg, logNow ? "log" : "linear") : specIn), [specIn, logNow]);
  const calc = useMemo(() => (spec.layout === "calculator" ? (evalChart11(spec, start, 0).ext.pc?.calc ?? null) : null), [spec]);
  useEffect(() => { if (sx.on) setPlaying(false); }, [sx.on]);
  const lg: Legacy | null = useMemo(() => { try { return chartFrom(spec, used, shown); } catch { return null; } }, [spec, used, shown]);
  // the page's own first evaluation carries the error text and the extras; ours is the same evaluator at the same values
  const data = lg?.data ?? (initial && !initial.error ? { ...initial, ext: initial.ext ?? EMPTY_EXT } : { x: [], series: [], vars: {}, error: initial?.error, ext: EMPTY_EXT });
  // pass 18: a calculator with no chart under it has no chart kind, so chartFrom gives null and `data` is the page's first evaluation:
  // its rows and result stayed at the start values while the inputs moved. Its own evaluation at the current inputs, as the chart's is.
  const calcData = useMemo(() => (calc && !lg ? evalChart11(spec, used, 0) : null), [calc, lg, spec, used]);
  const calcOut = calcData ?? data;
  const annSw = useAnnSwitch(data.ext.anns.length > 0, data.ext.annOn !== false);
  const [pins, setPins] = useState<boolean | null>(null); // p21j: the drawing is under ANN_PIN_W wide: its annotations are numbered pins and the key has all their words; p21k: null until the drawing has measured its width (both keys are drawn)
  const [said, setSaid] = useState<Record<number, string>>({});
  // a step that changes the legend's `hidden:` sets the list when the step changes (not on every redraw, so the reader's own clicks stay)
  const stepHidden = useRef<string>(JSON.stringify(data.ext.legend?.hidden ?? []));
  useEffect(() => {
    const now = JSON.stringify(lg?.data.ext.legend?.hidden ?? []);
    if (now !== stepHidden.current && lg) { stepHidden.current = now; legend.set(startHidden(lg.spec, lg.data.ext.legend?.hidden)); }
  }, [lg]);
  const cspec = useMemo<ChartSpec | null>(() => {
    if (!lg) return null;
    const wantOff = lg.spec.opts["annotations-on"] === "0";
    const o: Record<string, string> = {};
    if (hidden.length || legend.touched) o.hidden = hidden.join(",");
    if (!annSw.on) o["annotations-on"] = "0"; else if (wantOff) o["annotations-on"] = "1";
    return Object.keys(o).length ? { ...lg.spec, opts: { ...lg.spec.opts, ...o } } : lg.spec;
  }, [lg, hidden, legend.touched, annSw.on]);
  // charts2: the scale holds the current dropdown, toggle and button values (`used`) and the current shape: it changes when they do
  const held = JSON.stringify(controls.filter((c) => c.kind !== "slider").map((c) => used[c.name])), shapeNow = lg?.values.map((r) => r.length).join(",");
  const maxv = useMemo(() => (lg && (controls.length > 0 || nSteps > 1) && !sx.on ? reach(spec, controls, nSteps > 1 ? start : used, nSteps, lg.values) : lg?.values), [spec, controls, nSteps, sx.on, held, shapeNow]);
  // pass 19 TAGS: every step's chart, with the reader's switches (annotations, hidden series) as now: the canvas opens the same rows of tags in every step
  const extra = useMemo(() => (cspec && lg ? Object.fromEntries(Object.entries(cspec.opts).filter(([k, v]) => lg.spec.opts[k] !== v)) : {}), [cspec, lg]);
  const steps = useMemo(() => (nSteps > 1 && !sx.on ? Array.from({ length: nSteps }, (_, k) => { try { const g = chartFrom(spec, start, k); return g && !g.error ? { spec: { ...g.spec, opts: { ...g.spec.opts, ...extra } }, values: g.values } : null; } catch { return null; } }).filter((x): x is { spec: ChartSpec; values: number[][] } => !!x) : undefined), [spec, nSteps, sx.on, JSON.stringify(extra)]);
  const maxNow = useMemo(() => (maxv && lg ? maxv.map((r, s) => r.map((x, j) => (Number.isFinite(lg.values[s]?.[j]) ? Math.max(x, lg.values[s][j]) : x))) : undefined), [maxv, lg]);
  // p21k: the narrow notes key is drawn from the first paint, so its words are read from a phone-size drawing while the width is not yet known
  const saidNarrow = useMemo(() => (pins === null && cspec && lg && data.ext.anns.length > 0 ? pinWords(cspec, lg.values, { max: maxNow, legacy: spec }) : {}), [pins === null, cspec, lg, maxNow]);
  const host = useRef<HTMLDivElement>(null);
  useBreakout(host, !!calc);
  const pop = usePopover(host, ui.close);
  const noteTip = useLinkedNotes(host, cspec, !sx.on || (stp === undefined && !sx.print), false, "", pop);
  const [anim, setAnim] = useState(true);
  useEffect(() => { setAnim(!reduced()); }, []);
  useEffect(() => {
    if (!playing) return;
    if (step >= nSteps - 1) { setPlaying(false); return; }
    const t = window.setTimeout(() => setStep((s) => s + 1), 1800);
    return () => clearTimeout(t);
  }, [playing, step, nSteps]);
  const meta = chartMeta(spec.kind === "heatmap" ? { ...spec, kind: "bar" } : spec);
  const heat = spec.kind === "heatmap";
  const set = (k: string, v: Val) => setVals((s) => ({ ...s, [k]: v }));
  const toggleKey = (m: PMark) => legend.onMark(m);
  const f = (v: any, axis: "x" | "y" | "y2" = "y") => { const o = data.ext.formats[axis]; return o ? fmtValue(v, o.format, o.currency) : fmtChartNum(v); };
  const fmtNum = fmtChartNum;
  const ok = !data.error && cspec && lg;
  return (
    <div className="chart" ref={host} {...noteTip.bind} data-dh-part="chart" data-dh-layout={calc ? "calculator" : undefined} data-dh-static={sx.on || undefined}>
      {spec.title && <div className="chart-title">{spec.title}</div>}
      {calc && <Calculator calc={calc} controls={controls} vals={used} set={set} reset={() => setVals(start)} vars={calcOut.vars} isStatic={sx.on} w={pw} error={calcOut.error} />}
      {ok && (!calc || calc.hasChart) && (
        <div data-dh-scale={tg ? (logNow ? "log" : "linear") : undefined}>
          <ChartCanvas steps={steps} spec={cspec!} values={lg!.values} max={controls.length > 0 || nSteps > 1 ? maxNow : undefined} step={shown} animate={anim && !sx.on} interactive={!sx.on || (stp === undefined && !sx.print)} label={spec.title ?? ui.chart} pop={pop} onMark={toggleKey} hidden={hidden} legacy={spec} onPins={(on, s) => { setPins(on); setSaid(s ?? {}); }} />
          <PopSlot pop={pop} />
        </div>
      )}
      {tg && !sx.on && !data.error && <ScaleToggle log={logNow} onChange={setLogOn} w={pw} />}
      {(!sx.on || (stp === undefined && !sx.print)) && annSw.node}
      {data.error && !calc && <div className="cw-error">{data.error}</div>}
      {nSteps > 1 && sx.on && <StaticSteps titles={titles} i={sx.i} print={sx.print} plain={pins === true} />}
      {nSteps > 1 && !sx.on && (
        <div className="chart-steps">
          <Controls ui={ui} i={step} n={nSteps} stepNames={titles} onGo={(k) => { setPlaying(false); setStep(Math.max(0, Math.min(nSteps - 1, k))); }} playing={playing} onPlay={() => { if (playing) setPlaying(false); else { setStep(step >= nSteps - 1 ? 0 : step + 1); setPlaying(true); } }} />
          <p className="step-cap" aria-live="polite">{spec.steps[step]?.title}</p>
        </div>
      )}
      {controls.length > 0 && !sx.on && !calc && (
        <div className="chart-ctl">
          {controls.map((c) => {
            if (c.kind === "slider") return (
              <label key={c.name} className="cc cc-slider"><span className="cc-label">{c.label ?? c.name}</span>
                <input type="range" min={c.min} max={c.max} step={c.step ?? 1} value={vals[c.name] as number} style={{ ["--pct" as any]: rangePct(vals[c.name], c.min, c.max) }} onChange={(e) => set(c.name, +e.currentTarget.value)} />
                <output className="cc-val">{fmtNum(vals[c.name])}</output></label>
            );
            if (c.kind === "select") return (
              <label key={c.name} className="cc"><span className="cc-label">{c.label ?? c.name}</span>
                <select value={String(vals[c.name])} onChange={(e) => set(c.name, c.options!.find((o) => String(o) === e.currentTarget.value)!)}>{c.options!.map((o) => <option key={String(o)} value={String(o)}>{String(o)}</option>)}</select></label>
            );
            if (c.kind === "toggle") return <label key={c.name} className="cc cc-toggle"><input type="checkbox" checked={!!vals[c.name]} onChange={(e) => set(c.name, e.currentTarget.checked)} /><span className="cc-label">{c.label ?? c.name}</span></label>;
            return <button key={c.name} type="button" className="btn btn-s" onClick={() => setVals((s) => ({ ...s, ...(c.set as any) }))}>{c.label ?? c.name}</button>;
          })}
          {controls.some((c) => c.kind !== "button") && <button type="button" className="btn btn-s btn-quiet" onClick={() => setVals(start)}><ResetIco />{ui.reset}</button>}
        </div>
      )}
      {(!calc || calc.hasChart) && <details className="chart-table"><summary>{ui.table}</summary>
        <div className="table-wrap">
          {heat ? (
            <table><thead><tr><th>{`${spec.y?.label ?? ""}${spec.y?.label && spec.x?.label ? " \\ " : ""}${spec.x?.label ?? ""}`}</th>{data.x.map((x: any) => <th key={String(x)}>{String(x)}</th>)}</tr></thead>
              <tbody>{data.series.map((s: any) => <tr key={s.name}><th>{s.name}</th>{s.data.map((v: any, j: number) => <td key={j}>{v === null ? "" : fmtNum(v)}</td>)}</tr>)}</tbody></table>
          ) : meta.candle ? (
            <table><thead><tr><th>{(spec.x?.label) ?? ui.candlePeriod ?? "period"}</th>{["open", "high", "low", "close"].map((x) => <th key={x}>{ui.candleWords?.[x] ?? x}</th>)}{data.series.filter((s: any) => s.kind === "line").map((s: any) => <th key={s.name}>{s.name}</th>)}</tr></thead>
              <tbody>{data.x.map((x: any, j: number) => { const c = data.series.find((s: any) => s.kind !== "line")?.data[j]; return <tr key={j}><th>{String(x)}</th>{[0, 1, 2, 3].map((i) => <td key={i}>{c ? f(c[i]) : ""}</td>)}{data.series.filter((s: any) => s.kind === "line").map((s: any) => <td key={s.name}>{f(s.data[j], s.axis === "y2" ? "y2" : "y")}</td>)}</tr>; })}</tbody></table>
          ) : meta.points ? (
            <table><thead><tr><th>series</th><th>{(spec.x?.label) ?? "x"}</th><th>{spec.y?.label ?? "y"}</th>{spec.kind === "bubble" && <th>size</th>}</tr></thead>
              <tbody>{data.series.flatMap((s: any) => s.data.map((q: any, j: number) => <tr key={s.name + j}><th>{s.name}</th><td>{f(q.x, "x")}</td><td>{f(q.y)}</td>{spec.kind === "bubble" && <td>{fmtNum(q.r)}</td>}</tr>))}</tbody></table>
          ) : (
            <table><thead><tr><th>{(spec.xLabel ?? spec.x?.label) ?? ""}</th>{data.series.map((s: any) => <th key={s.name}>{s.name}</th>)}</tr></thead>
              <tbody>{data.x.map((x: any, j: number) => <tr key={j}><th>{String(x)}</th>{data.series.map((s: any) => { const ax = s.axis === "y2" ? "y2" : "y"; return <td key={s.name}>{Array.isArray(s.data[j]) ? `${f(s.data[j][0], ax)}–${f(s.data[j][1], ax)}` : f(s.data[j], ax)}</td>; })}</tr>)}</tbody></table>
          )}
        </div>
      </details>}
      <AnnList anns={data.ext.anns} pins={pins === true} said={said} both={pins === null} saidNarrow={saidNarrow} />
      {noteTip.node}
      {pop.node}
    </div>
  );
}
export type { Rect };

/** a rect kept inside 0..W across: moved in when it is narrower than W, else trimmed */
function clampX(r: { x: number; y: number; w: number; h: number }, W: number) {
  const w = Math.min(r.w, W), x = Math.max(0, Math.min(r.x, W - w));
  return { ...r, x, w };
}
