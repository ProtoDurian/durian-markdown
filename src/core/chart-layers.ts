// chart-layers (B25, lane P8): a ```chart fence's `layers:` list, its `legend:` and `annotations-on:` words, read and checked.
// A `layers:` chart is turned (once, before steps and the evaluator) into the plain chart the old evaluator already
// understands: kind = the first layer's kind, one series per layer series, each series carrying its layer's kind. The layers
// themselves travel on as a small descriptor (`layers` = { flat: true, list, errors }) that prepareOne turns into ext.layers,
// and fromLegacy (engine/charts/xy/legacy.ts) turns into `spec.opts.layers` (the JSON the chart core reads: core/read.ts LayerJson).
// Pure: the browser flattens with the same code doccheck checks with.
import { label, SERIES_KEYS } from "./chart";
import { charge } from "./chart-work";

const isObj = (v: any) => v && typeof v === "object" && !Array.isArray(v);

export const LAYER_CAP = 8;
/** the words a layer takes: what a series takes, plus the layer's own (`kind`, `series`, `stacked`) and the series style words */
export const LAYER_KEYS = ["kind", "name", "label", "data", "values", "tone", "axis", "line", "marker", "stacked", "series"];
/** the words a series inside a layer takes (its kind is its layer's) */
export const LAYER_SERIES_KEYS = SERIES_KEYS.filter((k) => k !== "kind").concat(["line", "marker"]);
export const LEGEND_KEYS = ["at", "hidden"];
export const LEGEND_AT = ["top", "bottom", "right"];

/** one layer after reading: its kind, how many series it holds (they sit in layer order, from the first series on), its axis and stacking */
export interface LayerDesc { kind: string; count: number; /** the names of its series (a step's `off:` may name a layer by one of them) */ names?: string[]; axis?: "y" | "y2"; stacked?: boolean | "percent" }
/** what `layers` holds in a chart that was flattened: the layers, and the problems found while flattening */
export interface Flat { flat: true; list: LayerDesc[]; errors: string[] }
export const isFlat = (v: any): v is Flat => isObj(v) && v.flat === true && Array.isArray(v.list);

// which layer kinds can overlay a chart that starts with a layer of this kind (design 2b, the part this build draws).
// The coordinate systems: a layer of another one never fits. The rest are in LATER: a cartesian overlay the preset lanes have not
// drawn yet; each leaves the table when its preset is merged (the message says so).
const CATEGORY = ["bar", "line", "area"];
const FITS: Record<string, string[]> = {
  bar: [...CATEGORY, "scatter"], line: [...CATEGORY, "scatter"], area: [...CATEGORY, "scatter"],
  candlestick: ["line", "bar", "area"], scatter: ["scatter", "bubble", "line"], bubble: ["scatter", "bubble", "line"],
};
/** the charts whose x axis is a number (the rest have names or times) */
const X_NUMBER = ["scatter", "bubble", "histogram"];
const COORD: Record<string, string> = {
  bar: "cartesian", line: "cartesian", area: "cartesian", scatter: "cartesian", bubble: "cartesian", candlestick: "cartesian", heatmap: "cartesian",
  histogram: "cartesian", boxplot: "cartesian", violin: "cartesian", waterfall: "cartesian", sparkline: "cartesian",
  pie: "polar", doughnut: "polar", polar: "polar", radar: "polar", sunburst: "polar",
  treemap: "partition", funnel: "partition", units: "partition", calendar: "calendar",
};
const ROUND_WORD: Record<string, string> = { polar: "a round frame (angle and radius)", partition: "its own frame (the shape is the value)", calendar: "a calendar grid", cartesian: "axes" };

/** the chart with its `layers:` read into the plain chart (see the top). Returns `d` itself when it has no `layers`, or when it was already flattened. */
export function flattenLayers(d: any): any {
  if (!isObj(d) || d.layers === undefined || isFlat(d.layers)) return d;
  const errors: string[] = [];
  const out: any = { ...d };
  const fail = (): any => { out.layers = { flat: true, list: [], errors } satisfies Flat; return out; };
  const list = d.layers;
  if (!Array.isArray(list)) { errors.push(`layers must be a list: each layer is a kind with its data (layers: [{ kind: bar, name: Sales, data: [1, 2] }])`); return fail(); }
  if (!list.length) { errors.push(`layers is empty; add a layer, or remove layers`); return fail(); }
  if (list.length > LAYER_CAP) { errors.push(`at most ${LAYER_CAP} layers (this chart has ${list.length}); merge some`); return fail(); }
  charge(2 + list.length * 2, list.length);
  if (d.series !== undefined) errors.push(`a chart has layers or series, not both; put each series in its layer`);
  const base: string | undefined = typeof d.kind === "string" ? d.kind : undefined;
  const first = isObj(list[0]) && typeof list[0].kind === "string" ? list[0].kind : base;
  if (base && isObj(list[0]) && typeof list[0].kind === "string" && list[0].kind !== base) errors.push(`kind: ${base} does not match the first layer (${list[0].kind}); the chart's kind is the first layer's: remove kind, or make the first layer ${base}`);
  const series: any[] = [], descs: LayerDesc[] = [];
  list.forEach((l: any, i: number) => {
    const at = `layer ${i + 1}`;
    if (!isObj(l)) { errors.push(`${at} must be an object with a kind and its data`); descs.push({ kind: first ?? "bar", count: 0 }); return; }
    for (const k of Object.keys(l)) if (!LAYER_KEYS.includes(k)) errors.push(`${at}: unknown key "${label(k, 60)}" (keys: ${LAYER_KEYS.join(", ")})`);
    const kind = typeof l.kind === "string" ? l.kind : i === 0 ? first : base;
    if (typeof kind !== "string") { errors.push(`${at} needs a kind (bar, line, area ...)`); descs.push({ kind: first ?? "bar", count: 0 }); return; }
    if (l.axis !== undefined && l.axis !== "y" && l.axis !== "y2") errors.push(`${at}: axis must be y or y2 (a chart has at most two value axes)`);
    if (l.stacked !== undefined && l.stacked !== true && l.stacked !== false && l.stacked !== "percent") errors.push(`${at}: stacked must be true, false or percent`);
    const axis = l.axis === "y2" ? "y2" : l.axis === "y" ? "y" : undefined;
    const own: any[] = Array.isArray(l.series) ? l.series : [];
    if (l.series !== undefined && !Array.isArray(l.series)) errors.push(`${at}: series must be a list`);
    if (Array.isArray(l.series) && (l.name !== undefined || l.label !== undefined || l.data !== undefined || l.values !== undefined)) errors.push(`${at} holds series, so its own name and data are not read; move them into a series, or remove series`);
    const rows: any[] = Array.isArray(l.series) ? own : [{ name: l.name, label: l.label, data: l.data, values: l.values, tone: l.tone, line: l.line, marker: l.marker, axis: l.axis }];
    let n = 0; const names: string[] = [];
    for (const r of rows) {
      if (!isObj(r)) { errors.push(`${at}: a series must be an object with a name and data`); continue; }
      if (Array.isArray(l.series)) for (const k of Object.keys(r)) if (!LAYER_SERIES_KEYS.includes(k)) errors.push(`${at}: series "${label(r.name ?? r.label ?? "", 60)}": unknown key "${label(k, 60)}" (keys: ${LAYER_SERIES_KEYS.join(", ")}; the kind is the layer's)`);
      const s: any = {};
      for (const k of Object.keys(r)) if (r[k] !== undefined) s[k] = r[k];
      if (s.name === undefined && s.label === undefined) errors.push(`${at} needs a name`);
      if (s.data === undefined && s.values === undefined) errors.push(`${at}${s.name !== undefined ? ` (${label(s.name, 40)})` : ""} needs data`);
      if (axis && s.axis === undefined) s.axis = axis;
      // the series' own kind: the layer's, left out when it is the chart's (so a one-kind chart reads as the old syntax does)
      if (kind !== first) s.kind = kind; else delete s.kind;
      series.push(s); n++; if (s.name !== undefined || s.label !== undefined) names.push(label(s.name ?? s.label, 60));
    }
    descs.push({ kind, count: n, names, ...(axis ? { axis } : {}), ...(l.stacked === true || l.stacked === "percent" ? { stacked: l.stacked } : {}) });
  });
  delete out.layers;
  if (first) out.kind = first;
  // stacking is the first layer's, in the old words (the chart's `stacked`); a later layer's is its own, said in the descriptor
  const s0 = isObj(list[0]) ? list[0].stacked : undefined;
  if (s0 !== undefined) {
    if (d.stacked !== undefined && d.stacked !== s0) errors.push(`stacked is set on the chart and on the first layer, and they differ; say it once`);
    else if (s0 === true || s0 === "percent" || s0 === false) out.stacked = s0;
  }
  out.series = series;
  out.layers = { flat: true, list: descs, errors } satisfies Flat;
  return out;
}

/** the rules the layers must follow whatever their data is: each message names the fix (design 5, 2b) */
export function checkLayers(f: Flat, base: string): string[] {
  const out: string[] = [];
  f.list.forEach((l, i) => {
    const at = `layer ${i + 1} (${l.kind})`;
    if (!(l.kind in COORD)) { out.push(`${at}: ${JSON.stringify(l.kind)} is not a chart kind (bar, line, area, scatter, bubble, candlestick, heatmap, histogram, boxplot, violin, waterfall, pie, doughnut, polar, radar, treemap, funnel, sunburst, units, calendar)`); return; }
    if (i === 0) {
      if (!(l.kind in FITS) && COORD[l.kind] === "cartesian") out.push(`layers start with a bar, line, area, scatter, bubble or candlestick layer in this version; ${l.kind} cannot take layers yet. Draw it as its own chart (kind: ${l.kind}) without layers`);
      else if (COORD[l.kind] !== "cartesian") out.push(`${at}: a ${l.kind} chart is drawn on ${ROUND_WORD[COORD[l.kind]]}; it takes no layers yet. Draw it as its own chart (kind: ${l.kind}) without layers`);
      return;
    }
    const b = f.list[0].kind;
    if (COORD[l.kind] !== COORD[b]) { out.push(`${at}: a ${l.kind} is drawn on ${ROUND_WORD[COORD[l.kind]]} and a ${b} chart on ${ROUND_WORD[COORD[b]]}; they cannot share a chart. Put the ${l.kind} in its own chart`); return; }
    if (l.kind === "candlestick") { out.push(`${at}: a candlestick chart starts with its candles; make the candles the first layer (the other layers go on top)`); return; }
    if (!(FITS[b] ?? []).includes(l.kind)) {
      // the x axis decides first: points over numbers never share a chart with bars over categories
      if (X_NUMBER.includes(b) !== X_NUMBER.includes(l.kind) && !(CATEGORY.includes(b) && l.kind === "scatter")) out.push(`${at}: a ${l.kind} layer does not fit a ${b} chart: its x axis is ${X_NUMBER.includes(l.kind) ? "a number" : "a list of names"} and the ${b} chart's is ${X_NUMBER.includes(b) ? "a number" : "a list of names"}; put the ${l.kind} in its own chart`);
      else out.push(`${at}: ${l.kind} layers over a ${b} chart are not drawn yet (a ${b} chart takes ${(FITS[b] ?? []).join(", ")}); remove the layer, or draw it as its own chart`);
    }
  });
  const y2 = f.list.filter((l) => l.axis === "y2").length;
  if (f.list.length > 1 && y2 && y2 === f.list.length) out.push(`every layer is on y2, so y has nothing; leave the first layer on y (remove its axis: y2)`);
  return out;
}

/** the LLM view's words for the layers: "Layers: 1 bar (Revenue); 2 line on y2 (Margin)." (series are counted from the first, in layer order) */
export function layerWords(list: LayerDesc[], names: string[]): string {
  let at = 0;
  return `Layers: ${list.map((l, i) => { const own = names.slice(at, at + l.count); at += l.count; return `${i + 1} ${l.kind}${l.axis === "y2" ? " on y2" : ""}${l.stacked ? l.stacked === "percent" ? ", 100% stacked" : ", stacked" : ""} (${own.join(", ")})`; }).join("; ")}.`;
}
/** the nearest of `names` to a typed name (case and spaces ignored), when it is close enough to be a typo (a few letters off); else null */
export function nearestName(word: string, names: string[]): string | null {
  const w = word.trim().toLowerCase();
  if (!w || w.length > 60) return null;
  let best: string | null = null, bd = Infinity;
  for (const n of names.slice(0, 200)) {
    const t = n.trim().toLowerCase();
    if (!t || t.length > 60) continue;
    const row = Array.from({ length: t.length + 1 }, (_, j) => j);
    for (let i = 1; i <= w.length; i++) { let prev = row[0]; row[0] = i; for (let j = 1; j <= t.length; j++) { const tmp = row[j]; row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (w[i - 1] === t[j - 1] ? 0 : 1)); prev = tmp; } }
    if (row[t.length] < bd) { bd = row[t.length]; best = n; }
  }
  return best !== null && bd <= Math.max(1, Math.floor(w.length / 3)) ? best : null;
}
/** the problems of a `legend.hidden` list against the legend's item names (B25, S19): a name that is no item hides nothing, so it is an error that names
 *  the nearest item when it looks like a typo. A name matches an item's words ignoring case and spaces (as the legend does). `synonyms`: other words an item takes. */
export function hiddenProblems(hidden: string[], items: string[], where: string, synonyms: string[] = []): string[] {
  const known = new Set([...items, ...synonyms].map((x) => x.trim().toLowerCase())), out: string[] = [];
  const shown = (x: string) => (x.length > 30 ? x.slice(0, 29) + "…" : x);
  for (const h of hidden) {
    if (known.has(h.trim().toLowerCase())) continue;
    const near = nearestName(h, items);
    out.push(`${where} names "${h.length > 60 ? h.slice(0, 59) + "…" : h}", which is not an item of the chart's legend${items.length ? ` (${items.slice(0, 8).map(shown).join(", ")}${items.length > 8 ? ", ..." : ""})` : ""}; ${near ? `did you mean "${shown(near)}"? ` : ""}name one of them`);
  }
  return out;
}
/** the `legend:` word: off, or `{ at, hidden }`. Returns what to keep (ext.legend) and the problems. `hidden` may also come from a step. */
export interface LegendWord { off: boolean; at?: "top" | "bottom" | "right"; hidden: string[] }
export function readLegend(legend: any, stepHidden: any, errors: string[]): LegendWord {
  const out: LegendWord = { off: false, hidden: [] };
  if (legend !== undefined) {
    if (legend === false || legend === "off") out.off = true;
    else if (legend === true || legend === "on") { /* the default */ }
    else if (!isObj(legend)) errors.push(`legend must be off, or an object with at and hidden (legend: { at: bottom, hidden: [Volume] })`);
    else {
      for (const k of Object.keys(legend)) if (!LEGEND_KEYS.includes(k)) errors.push(`legend: unknown key "${label(k, 60)}" (keys: ${LEGEND_KEYS.join(", ")})`);
      if (legend.at !== undefined) { if (!LEGEND_AT.includes(legend.at)) errors.push(`legend.at must be top, bottom or right (not ${JSON.stringify(legend.at)})`); else out.at = legend.at; }
      if (legend.hidden !== undefined) out.hidden = namesOf(legend.hidden, "legend.hidden", errors);
    }
  }
  if (stepHidden !== undefined) out.hidden = namesOf(stepHidden, "hidden", errors);
  return out;
}
function namesOf(v: any, what: string, errors: string[]): string[] {
  if (!Array.isArray(v)) { errors.push(`${what} must be a list of names (${what}: [Volume])`); return []; }
  const names: string[] = [];
  for (const n of v) { if (typeof n !== "string" && typeof n !== "number") { errors.push(`${what}: each name must be text`); break; } names.push(String(n)); }
  return names;
}
/** the opts a ChartSpec carries for these words (core/read.ts chartOpts reads them) */
export function legendOpts(w: LegendWord | undefined, annOn: boolean | undefined): Record<string, string> {
  const o: Record<string, string> = {};
  if (w?.off) o["legend.off"] = "1";
  if (w?.at) o["legend.at"] = w.at;
  if (w?.hidden.length) o["legend.hidden"] = JSON.stringify(w.hidden);
  if (annOn === false) o["annotations-on"] = "0";
  return o;
}
/** `layers:` as the JSON the core reads (`spec.opts.layers`), from the layers and the evaluated series (a step may have added some:
 *  they join the first layer of their kind, else the first layer) */
export function layersJson(list: LayerDesc[], series: { kind?: string }[], chartKind: string, off: number[] = []): string | undefined {
  if (!list.length) return undefined;
  const out = list.map((l) => ({ kind: l.kind, series: [] as number[], ...(l.axis ? { axis: l.axis } : {}), ...(l.stacked ? { stacked: l.stacked } : {}) }));
  for (const i of off) if (out[i]) Object.assign(out[i], { opts: { off: "1" } }); // a layer a step took off: kept (the scales stay fitted), drawn as nothing
  let at = 0;
  list.forEach((l, i) => {
    for (let k = 0; k < l.count && at < series.length; k++) out[i].series.push(at++);
    // a step that sets the kind of every series of a layer (bar, line, area) switches the layer (design 2b)
    const ks = new Set(out[i].series.map((j) => series[j].kind ?? chartKind)), CAT = ["bar", "line", "area"];
    if (ks.size === 1) { const k = [...ks][0]!; if (CAT.includes(k) && CAT.includes(l.kind)) out[i].kind = k; }
  });
  for (; at < series.length; at++) {
    const kind = series[at].kind ?? chartKind;
    (out.find((l) => l.kind === kind) ?? out[0]).series.push(at);
  }
  return JSON.stringify(out);
}
