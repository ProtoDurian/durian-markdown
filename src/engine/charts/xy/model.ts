// Reads a ChartSpec + numbers (types.ts ChartDraw) into the one model every xy kind draws from.
// The input words are listed in ./INPUT.md (what `opts` and the number layout mean). Pure.
import type { ChartSpec } from "../../types";
import { parseTime } from "../../../core/chart-time";

export type SerKind = "bar" | "line" | "area" | "candles" | "scatter" | "bubble";
export type AxisId = "y" | "y2";
export interface AxisInfo { /** the reader can switch this axis between log and linear: the room for its tick words is the larger of the two */ toggle?: boolean; unit?: string; every?: number; label: string; min?: number; max?: number; log: boolean; time: boolean; format: string; currency: string }
export interface Pt { x: number; y: number; r?: number }
export interface Ser {
  i: number; name: string; role: string; kind: SerKind; axis: AxisId;
  line: "solid" | "dashed" | "dotted"; marker: string; hidden: boolean;
  /** category kinds: one number per category (NaN = no value); a floating bar's low end is `lo`, its high end `y` */
  y: number[]; lo: number[] | null;
  /** scatter, bubble, and category series written as (time, value) points */
  pts: Pt[] | null;
  /** candles: [open, high, low, close] per period (null = none) */
  candles: (number[] | null)[] | null;
}
export interface Ann {
  kind: "event" | "range" | "threshold"; label: string; text: string; tone: string; when: string;
  from?: number; to?: number; y?: number; y2?: number; axis: AxisId; fill?: "above" | "below"; goal?: boolean;
}
export interface XyModel {
  kind: string; x: string[]; xt: number[] | null; tz: string;
  sers: Ser[]; ax: { x: AxisInfo; y: AxisInfo; y2: AxisInfo };
  horizontal: boolean; stacked: false | true | "percent"; showValues: boolean; hasY2: boolean;
  /** the author's own ticks of the value axis (a stage bar chart's `axis 0, 0.5, 1`) */
  axisTicks: number[] | null; title: string | null;
  anns: Ann[]; heat: { diverge?: number; tone?: string };
  words: Record<string, string>;
  /** the names of every series the story ever shows (`key.reserve`, JSON): the key keeps room for them all, so a step that adds a series does not move the plot */
  keyReserve: string[];
  /** B25 (P1): the kinds' look (histogram, box plot, violin, waterfall) of the one cartesian frame (../core/cartesian.ts kindsFrame).
   *  Absent: the xy look. A preset's `model()` sets it; readXy never does. */
  look?: KindsLook;
}
/** How a chart in the kinds' look draws its frame (classes kd-*). The y domain is the layers' extent, now and over the story. */
export interface KindsLook {
  /** the y format: a duration axis steps on round units of time and drops "ms" from its ticks on a phone (named in its title) */
  fmt: { format: string; currency?: string };
  /** "number": the y ticks are plain numbers whatever `fmt` is (a histogram's counts) */
  tick?: "number";
  /** the y axis keeps 0 in (a histogram, a waterfall that is not cut); never forced by a story */
  zero?: boolean;
  /** whole-number ticks only (counts) */
  whole?: boolean;
  /** px above the plot besides the legend and the y title (the chips of p50, p95 marks) */
  topExtra?: number;
  /** lines of words under the plot (1 or 2; see ../kinds/axisframe.ts nameLines) */
  lines: number;
  /** the x axis: names under n equal bands (box plot, violin, waterfall; `keys` default: uniqKeys(names)), or a number axis from lo to hi
   *  edge to edge with round words (a histogram's bins; `bare`: millisecond words without "ms"). Absent: no x words. */
  x?: { names: string[]; keys?: string[] } | { lo: number; hi: number; fmt: { format: string; currency?: string }; bare?: boolean };
}

const num = (s: string | undefined): number | undefined => { if (s === undefined || s === "") return undefined; const n = Number(s); return Number.isFinite(n) ? n : undefined; };
const axisOf = (o: Record<string, string>, id: string): AxisInfo => ({
  toggle: o[`${id}.toggle`] === "1", unit: o[`${id}.unit`], every: num(o[`${id}.every`]), label: o[`${id}.label`] ?? "", min: num(o[`${id}.min`]), max: num(o[`${id}.max`]),
  log: o[`${id}.scale`] === "log", time: o[`${id}.scale`] === "time", format: o[`${id}.format`] ?? "number", currency: o[`${id}.currency`] ?? "USD",
});
export const DEFAULT_WORDS: Record<string, string> = { open: "Open", high: "High", low: "Low", close: "Close", up: "Up: close at or above open", down: "Down: close below open", size: "Size", empty: "no value" };

/** the kind each series is read as in a `layers:` chart (opts.layers, JSON `[{ kind, series: [i] }]`): a layer of the
 *  cartesian presets; a series of any other layer (box plot, histogram ...) is read as the chart's kind */
function layerKinds(json: string | undefined): Map<number, SerKind> {
  const out = new Map<number, SerKind>();
  if (!json) return out;
  const KIND: Record<string, SerKind> = { bar: "bar", line: "line", area: "area", candlestick: "candles", scatter: "scatter", bubble: "bubble" };
  try {
    const a = JSON.parse(json);
    if (Array.isArray(a)) for (const l of a) { const k = KIND[String(l?.kind)]; if (k && Array.isArray(l.series)) for (const i of l.series) if (Number.isInteger(i) && !out.has(i)) out.set(i, k); }
  } catch { /* the core refuses a bad list (../core/read.ts) */ }
  return out;
}

/** the colour role of series k when it names none: c1..c8 (a ninth starts again) */
export const defaultRole = (k: number): string => `c${(k % 8) + 1}`;
/** pass 21h: the hue (degrees) of each family's chart colour (Chart.js's: blue, red, orange, yellow, teal, purple, grey, green); grey has none */
const MARK_HUE: Record<string, number | null> = { c1: 204, c2: 348, c3: 31, c4: 43, c5: 180, c6: 258, c7: null, c8: 140 };
const hueGap = (a: string, b: string): number => { const x = MARK_HUE[a], y = MARK_HUE[b]; if (x == null || y == null) return a === b ? 0 : 180; const d = Math.abs(x - y) % 360; return Math.min(d, 360 - d); };
export const LINE_CLASH = 50;
/** a role that light mode paints in another family: "c5>c2" is c5 in dark (and everywhere that reads the family) and c2 in light (the `--cN-mark-x` tokens, theme.css: dark leaves them unset, so dark is exactly what it was) */
export const baseOf = (role: string): string => role.split(">")[0];
/** Neighbouring lines of one chart must be easy to tell apart (a thin line has no fill to help). A line or area series that took a family by name (`tone: 5`) and whose colour is within LINE_CLASH degrees of hue of an earlier line's takes the first family (in Chart.js's order) that is clear of all the earlier lines' families. A series with no tone keeps the palette order, which Chart.js already spaces. */
export function apartLines(sers: Ser[], named: (i: number) => boolean): void {
  const used: string[] = [];
  for (const s of sers) {
    if (s.kind !== "line" && s.kind !== "area") continue;
    if (named(s.i) && /^c[1-8]$/.test(s.role) && used.some((u) => hueGap(u, s.role) < LINE_CLASH)) {
      const pick = ["c1", "c2", "c3", "c4", "c5", "c6", "c7", "c8"].find((c) => !used.includes(c) && used.every((u) => hueGap(u, c) >= LINE_CLASH));
      if (pick) { s.role = `${s.role}>${pick}`; used.push(pick); continue; }
    }
    used.push(baseOf(s.role));
  }
}

/** the annotations of `opts.ann` (the fence reader's JSON); a bad list draws none (the parse lane reports it) */
export function readAnnOpts(o: Record<string, string>): Ann[] {
  const anns: Ann[] = [];
  if (o.ann) { try { const a = JSON.parse(o.ann); if (Array.isArray(a)) for (const n of a) if (n && typeof n === "object") anns.push({ kind: n.kind, label: String(n.label ?? ""), text: String(n.text ?? ""), tone: String(n.tone ?? "accent"), when: String(n.when ?? ""), from: n.from, to: n.to, y: n.y, y2: n.y2, axis: n.axis === "y2" ? "y2" : "y", fill: n.fill, goal: !!n.goal }); } catch { /* a bad list draws none */ } }
  return anns;
}
export function readXy(spec: ChartSpec, values: number[][]): XyModel {
  const o = spec.opts ?? {};
  const kind = spec.kind;
  const ax = { x: axisOf(o, "x"), y: axisOf(o, "y"), y2: axisOf(o, "y2") };
  const tz = o.tz || "UTC";
  const flags = new Set(spec.flags ?? []);
  const hiddenSet = new Set((o.hidden ?? "").split(",").map((s) => s.trim()).filter(Boolean).map(Number));
  const words = { ...DEFAULT_WORDS };
  for (const k of Object.keys(DEFAULT_WORDS)) if (o[`word.${k}`]) words[k] = o[`word.${k}`];
  const category = kind === "bar" || kind === "line" || kind === "area" || kind === "candlestick";
  const x = spec.x.map(String);
  // B25 overlays (design 2b): a `layers:` chart reads each series by its layer's kind (a volume bar under candles is one number per day,
  // not four); on a number x (layer 0 scatter or bubble) a line or area layer is (x, y) points (a trend line)
  const layerOf = layerKinds(o.layers);
  const numberBase = kind === "scatter" || kind === "bubble";
  const sers: Ser[] = [];
  spec.series.forEach((s, i) => {
    const v = values[i] ?? s.values ?? [];
    const pfx = `s${i}.`;
    const own = (o[pfx + "kind"] as SerKind | "line" | undefined);
    const lk = layerOf.get(i);
    const serKind: SerKind = lk ? lk : kind === "candlestick" ? (own === "line" || own === "bar" || own === "area" ? own : "candles") : kind === "scatter" || kind === "bubble" ? kind : (own ?? (kind as SerKind));
    const base: Ser = {
      i, name: s.name, role: s.role ?? o[pfx + "tone"] ?? defaultRole(i), kind: serKind, axis: o[pfx + "axis"] === "y2" ? "y2" : "y",
      line: o[pfx + "line"] === "dashed" || o[pfx + "line"] === "dotted" ? (o[pfx + "line"] as "dashed" | "dotted") : "solid",
      marker: o[pfx + "marker"] ?? "", hidden: hiddenSet.has(i), y: [], lo: null, pts: null, candles: null,
    };
    if ((serKind === "scatter" || serKind === "bubble") && (numberBase || !lk)) {
      const w = serKind === "bubble" ? 3 : 2, pts: Pt[] = [];
      for (let j = 0; j + w <= v.length; j += w) pts.push({ x: v[j], y: v[j + 1], ...(w === 3 ? { r: v[j + 2] } : {}) });
      base.pts = pts;
    } else if (serKind === "candles") {
      base.candles = x.map((_, j) => { const c = v.slice(4 * j, 4 * j + 4); return c.length === 4 && c.every(Number.isFinite) ? c : null; });
    } else if (o[pfx + "points"] === "1" || (lk && numberBase)) {
      const pts: Pt[] = [];
      for (let j = 0; j + 2 <= v.length; j += 2) pts.push({ x: v[j], y: v[j + 1] });
      base.pts = pts;
    } else if (o[pfx + "range"] === "1") {
      base.lo = x.map((_, j) => v[2 * j] ?? NaN); base.y = x.map((_, j) => v[2 * j + 1] ?? NaN);
    } else base.y = x.map((_, j) => (Number.isFinite(v[j]) ? v[j] : NaN));
    sers.push(base);
  });
  // a candlestick chart's lines on top take the palette from c1 (the candles are good and bad, not a palette colour)
  if (kind === "candlestick") sers.filter((s) => s.kind === "line").forEach((s, k) => { if (!spec.series[s.i]?.role && !o[`s${s.i}.tone`]) s.role = defaultRole(k); });
  apartLines(sers, (i) => !!spec.series[i]?.role || !!o[`s${i}.tone`]);
  // a time axis: the categories are times; a series of (time, value) points carries its own
  let xt: number[] | null = null;
  if (ax.x.time && category) {
    const t = x.map((s) => parseTime(s, tz));
    if (t.every((v) => v !== null)) xt = t as number[];
  }
  const anns: Ann[] = readAnnOpts(o);
  // a unit (a stage bar chart's `| ×`) is kept on the value ticks and in the numbers
  if (spec.unit && ax.y.format === "number") ax.y.format = `unit:${spec.unit}`;
  // reference lines (`line average: 1`, one per line): solid goal lines named by their words
  for (const l of (o.line ?? "").split("\n")) { const mm = /^\s*(.+?):\s*(-?[\d.]+)\s*$/.exec(l); if (mm) anns.push({ kind: "threshold", label: mm[1], text: "", tone: "muted", when: "", y: Number(mm[2]), axis: "y", goal: true }); }
  const axisTicks = (o.axis ?? "").split(/[,\s]+/).filter(Boolean).map(Number).filter(Number.isFinite);
  return {
    axisTicks: axisTicks.length >= 2 ? axisTicks : null, title: o.showTitle === "1" && spec.title ? spec.title : null,
    kind, x, xt, tz, sers, ax, horizontal: flags.has("horizontal"),
    stacked: flags.has("percent") ? "percent" : flags.has("stacked") ? true : false,
    showValues: flags.has("values"), hasY2: sers.some((s) => s.axis === "y2") || !!o["y2.label"] || o["y2.scale"] !== undefined,
    anns, heat: { diverge: num(o["heat.diverge"]), tone: o["heat.tone"] }, words,
    keyReserve: (() => { try { const a = JSON.parse(o["key.reserve"] ?? "[]"); return Array.isArray(a) ? a.map(String) : []; } catch { return []; } })(),
  };
}

/** the model of the largest numbers over every state the reader can reach (ChartCtx.max). A control may add categories (a slider that sets
 *  how many bars there are), so the numbers of categories past this state's own count count for the scale too (eng-stagebars) */
export function readMax(spec: ChartSpec, max: number[][]): XyModel {
  const plain = (spec.kind === "bar" || spec.kind === "line" || spec.kind === "area") && !Object.keys(spec.opts ?? {}).some((k) => /^s\d+\.(range|points)$/.test(k));
  const n = plain ? Math.max(spec.x.length, ...max.map((r) => r.length)) : spec.x.length;
  return readXy(n > spec.x.length ? { ...spec, x: Array.from({ length: n }, (_, i) => spec.x[i] ?? String(i + 1)) } : spec, max);
}
