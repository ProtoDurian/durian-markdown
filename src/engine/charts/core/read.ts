// A ChartSpec as layers (design 5): the chart's shared words stay in the spec, each layer names its preset and its series.
// Two sources, one result:
//   1. `spec.opts.layers` (JSON, written by the fence reader from a ```chart `layers:` list: P8 owns that reading in
//      ../legacy.ts / ../xy/legacy.ts / core/chart11.ts) — the format is LayerJson below;
//   2. the old syntax (every 0.10.0 fence and animation chart), mapped here (design 5b), so it draws exactly as before.
// Owner: P8 (after core READY): the `layers:` JSON, `legend` / `annotations-on` words, and the old mappings below.
import type { ChartSpec } from "../../types";
import { PRESET_NAMES, type ChartOpts, type LayerSpec, type LegendOpts, type PresetName } from "./types";

/** one layer in `spec.opts.layers` (JSON array). `series`: chart-wide series indexes; `opts`: the layer's own words as strings. */
export interface LayerJson { kind: string; series: number[]; axis?: "y" | "y2"; stacked?: boolean | "percent"; opts?: Record<string, string> }

const isPreset = (k: string): k is PresetName => (PRESET_NAMES as readonly string[]).includes(k);
const CATEGORY = ["bar", "line", "area"];

/** the layers of a chart: its `layers:` list when it has one, else the old syntax mapped (design 5b) */
export function layersOf(spec: ChartSpec): LayerSpec[] {
  const own = fromJson(spec);
  if (own) return own;
  const all = spec.series.map((_, i) => i);
  // the stage's bars block (kind bar, opts.stage "bars", ../xy/stagebars.ts): the stagebars preset (P3)
  if (spec.opts.stage === "bars") return [{ kind: "stagebars", series: all, stacked: false, opts: {} }];
  if (CATEGORY.includes(spec.kind)) {
    // a bar, line or area chart: layer 0 holds the series of the chart's kind (it takes the chart's `stacked`), then one layer per
    // other kind a series names (`kind: line` in a bar chart), in the order they first appear
    const kindOf = (i: number): string => { const k = spec.opts[`s${i}.kind`]; return k && CATEGORY.includes(k) ? k : spec.kind; };
    const flags = new Set(spec.flags);
    const stacked: LayerSpec["stacked"] = flags.has("percent") ? "percent" : flags.has("stacked") ? true : false;
    const out: LayerSpec[] = [{ kind: spec.kind as PresetName, series: all.filter((i) => kindOf(i) === spec.kind), stacked, opts: {} }];
    for (const i of all) {
      const k = kindOf(i);
      if (k === spec.kind) continue;
      const l = out.find((x) => x.kind === k);
      if (l) l.series.push(i); else out.push({ kind: k as PresetName, series: [i], stacked: false, opts: {} });
    }
    return out;
  }
  // candlestick + `kind: line` series: a candlestick layer (layer 0) and a line layer (design 5b)
  if (spec.kind === "candlestick") {
    const own = (i: number): string | undefined => { const k = spec.opts[`s${i}.kind`]; return k === "line" || k === "bar" || k === "area" ? k : undefined; };
    const out: LayerSpec[] = [{ kind: "candlestick", series: all.filter((i) => !own(i)), stacked: false, opts: {} }];
    for (const i of all) { const k = own(i); if (!k) continue; const l = out.find((x) => x.kind === k); if (l) l.series.push(i); else out.push({ kind: k as PresetName, series: [i], stacked: false, opts: {} }); }
    return out;
  }
  // TODO(P2..P5): the eight kinds, round charts and animation kinds are one layer of their kind (the old drawing, unchanged)
  return isPreset(spec.kind) ? [{ kind: spec.kind, series: all, stacked: false, opts: {} }] : [];
}

function fromJson(spec: ChartSpec): LayerSpec[] | null {
  const j = spec.opts.layers;
  if (!j) return null;
  let a: unknown;
  try { a = JSON.parse(j); } catch { return null; }
  if (!Array.isArray(a) || !a.length) return null;
  const out: LayerSpec[] = [];
  for (const l of a as LayerJson[]) {
    if (!l || typeof l !== "object" || !isPreset(String(l.kind)) || !Array.isArray(l.series)) return null;
    out.push({ kind: l.kind as PresetName, series: l.series.filter((i) => Number.isInteger(i) && i >= 0 && i < spec.series.length), axis: l.axis === "y2" ? "y2" : l.axis === "y" ? "y" : undefined, stacked: l.stacked === "percent" ? "percent" : !!l.stacked, opts: { ...(l.opts ?? {}) } });
  }
  return out;
}

/** true when the layers came from a `layers:` list: layer n >= 1 then prefixes its keys `L<n>:` (old syntax keeps today's keys) */
export const ownLayers = (spec: ChartSpec): boolean => !!fromJson(spec);
/** the key prefix of layer n (design: stable keys `L<layer>:<kind>:<row>`; layer 0 and every old-syntax layer keep today's keys) */
export const keyPrefix = (spec: ChartSpec, n: number): string => (n > 0 && ownLayers(spec) ? `L${n}:` : "");

/** the chart's shared reader words. TODO(P8): read `legend:` and `annotations-on:` from the fence into these opts
 *  (`legend.off` "1", `legend.at` top|bottom|right, `legend.hidden` JSON list of names, `annotations-on` "0"). */
export function chartOpts(spec: ChartSpec): ChartOpts {
  const o = spec.opts;
  let hidden: string[] = [];
  try { const h = JSON.parse(o["legend.hidden"] ?? "[]"); if (Array.isArray(h)) hidden = h.map(String); } catch { /* none */ }
  const at = o["legend.at"];
  const legend: LegendOpts = { off: o["legend.off"] === "1", at: at === "top" || at === "bottom" || at === "right" ? at : "auto", hidden };
  return { legend, annotationsOn: o["annotations-on"] !== "0" };
}
