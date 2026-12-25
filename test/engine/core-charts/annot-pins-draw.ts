// p21j helper: the annotated charts of the Format page (test/fixtures/annot-pins-fences.json: every `chart` fence there with `annotations:`),
// drawn through the page's own path at a width, with or without pins. Shared by the pins test and the script that made the wide digests.
import { measure, setPhoneFont } from "../../../src/core/stage-core";
import { Budget } from "../../../src/core/budget";
import { LIMITS } from "../../../src/index";
import { parseChartKinds } from "../../../src/parts/chart-kinds/part";
import { buildChart, isKindsChart, kindHeight } from "../../../src/engine/charts/build";
import { specOfView } from "../../../src/engine/charts/kinds";
import { chartFrom } from "../../../src/engine/charts/legacy";
import fences from "../../fixtures/annot-pins-fences.json";

export const FENCES: string[] = fences;
const big = () => new Budget({ steps: 1e12, values: 1e12, chars: 1e12 });
export interface Drawn { rectH: number; lead: number; src: string; kind: string; prims: any[]; marks: any[]; h?: number; tagRows?: number; anns: { label: string; when?: string; text?: string; kind?: string; tone?: string }[] }
/** one fence drawn at width `w` (`pins`: what the chart part tells the drawing when it is under 560 px) */
export function draw(src: string, w: number, pins?: boolean): Drawn {
  const y = Bun.YAML.parse(src) as any, kind = String(y.kind ?? "");
  setPhoneFont(w < 480);
  const ctx = { phone: w < 480, look: "stage", measure, step: 0, prev: null, max: [], lit: [], ...(pins === undefined ? {} : { pins }) } as any;
  let spec: any, values: number[][], anns: Drawn["anns"], lead = 0;
  if (isKindsChart(kind)) {
    const data = parseChartKinds(src, 1, 1, LIMITS, big()), s = data.steps[0], d = specOfView(s.view);
    spec = { ...d.spec, opts: { ...d.spec.opts, ...(s.anns?.length ? { ann: JSON.stringify(s.anns) } : {}) } }; values = d.values; anns = (s.anns ?? []) as any; lead = "marks" in s.view ? s.view.marks.length : 0;
  } else { const lg = chartFrom(y, {}, 0)!; spec = lg.spec; values = lg.values; anns = lg.data.ext.anns as any; }
  const rectH = isKindsChart(kind) ? kindHeight(spec, w) : w < 480 ? 300 : 340; // (a kind draws in its own height: a calendar is far taller than 300)
  const b = buildChart(spec, values, { x: 0, y: 0, w, h: rectH }, ctx);
  return { rectH, lead, src, kind, prims: b.prims, marks: b.marks, h: b.h, tagRows: b.tagRows, anns };
}
export const digest = (d: Drawn): string => new Bun.CryptoHasher("sha256").update(JSON.stringify({ p: d.prims, m: d.marks, h: d.h, t: d.tagRows })).digest("hex").slice(0, 16);
