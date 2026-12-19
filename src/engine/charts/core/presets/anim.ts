// Sparkline (parts/spark), stage bars (../../xy/stagebars.ts), dots (columns), spans: the small and animation presets. Owner: P3.
// Each is a layer kind on its coordinate system (CONTRACT.md "Adding a preset"). They keep their own layout code (hand-tuned stage
// geometry, words that must fit): the core gives them the chart's words, its numbers, the rect and the context, and they give back
// the whole drawing through `own` (no xy frame, no legend, no category popover: the frame there is the preset's own).
// Keys are today's, so a step still glides: `b:<label>:s0`, `peak:line` ... (stage bars), `col:<i>`, `dot:<i>:<d>` (dots), `span:<i>` (spans).
import type { ChartCtx, ChartDraw, ChartSpec, Rect } from "../../../types";
import { drawStageBars } from "../../xy/stagebars";
import { DOTS } from "../../radial/dots";
import { SPANS } from "../../radial/spans";
import { SPARKLINE } from "../../../../parts/spark/preset";
import type { Built, ChartModel, CoreCtx, Preset, PresetName } from "../types";

/** the stage context a drawing needs, with the defaults the page path always gave (step 0, nothing before, nothing lit) */
const stageCtx = (ctx: CoreCtx): ChartCtx => ({ step: 0, prev: null, max: [], lit: [], ...ctx }) as ChartCtx;

/** a preset whose old drawing is one `(spec, values, rect, ctx) => Prim[]`: the layer is the whole chart */
function whole(name: PresetName, draw: (spec: ChartSpec, values: number[][], rect: Rect, ctx: ChartCtx) => ReturnType<ChartDraw["draw"]>): Preset<any, any> {
  return {
    name, coord: "cartesian",
    own: (m: ChartModel, rect: Rect, ctx: CoreCtx): Built => ({ prims: draw(m.spec, m.values, rect, stageCtx(ctx)), marks: [] }),
    draw: () => ({ data: [], labels: [], marks: [] }),
  };
}

export const stagebars = whole("stagebars", drawStageBars);
export const dots = whole("dots", DOTS.draw);
export const spans = whole("spans", SPANS.draw);

export const PRESETS: Partial<Record<PresetName, Preset<any, any>>> = { stagebars, dots, spans, sparkline: SPARKLINE };
