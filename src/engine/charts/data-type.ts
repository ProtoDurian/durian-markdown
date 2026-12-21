// The chart text's ONE type scale and face (pass 21g TYPE, Kirin: "text and numbers look very ugly"). Chart words (axes, ticks, legends, labels,
// notes, the funnel's names and counts) are drawn in the DATA face (--font-data, example/site.css "DMD Data": Inter by default, tabular figures),
// on the data scale 12 / 13 / 14 / 16 px, at the weights the face has (400 plain, 500 labels and percents, 600 values), the same size on a
// phone and on a desktop (the older phone sizes of 11 px are gone). One place: a chart's measuring (page.tsx), its painting (paint.tsx) and
// the funnel's columns (render/font.ts) all read these tables, so a word is measured at the size and weight it is drawn at.
import { dataW } from "../../core/data-face";
import type { Font } from "../types";

/** the data scale, in px: ticks, keys, chips and small labels 12; body 13; titles and labels 14; big numbers 16 */
export const DATA_PX: Record<Font, number> = { sub: 12, chip: 12, "small-b": 12, mono: 12, body: 13, lane: 13, title: 14, big: 16 };
/** the weight each chart font is drawn at (the face's own: no faux bold) */
export const DATA_WEIGHT: Record<Font, number> = { sub: 400, body: 400, mono: 400, chip: 500, lane: 500, title: 500, "small-b": 600, big: 600 };
/** the least a box made from these widths may be short of the drawn run: the face may load late (a system face for a moment) and rounds differently (hinting) */
export const DATA_SLACK = 1.03;
/** the width of a chart word at its font's size and weight, as the data face draws it (tabular figures; never narrower than drawn) */
export const dataMeasure = (s: string, f: Font): number => (f === "mono" ? [...s].length * DATA_PX.mono * 0.6 : dataW(s, DATA_PX[f], DATA_WEIGHT[f]) * DATA_SLACK);
/** the data face's family, as every chart text names it */
export const DATA_FAMILY = "var(--font-data, var(--font-sans))";
