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
/** how much wider than the data face the face the page really draws is: 1 when the data face is loaded (the table is its widths); more when a host has not loaded it and the
 *  chart's words fall to a system face (wider than Inter): the page measures that once (probeScale) and every width below grows by it, so boxes still hold the words */
let faceScale = 1;
export const getFaceScale = (): number => faceScale;
export const setFaceScale = (s: number): void => { faceScale = s; };
/** the width of a chart word at its font's size and weight, as the data face draws it (tabular figures; never narrower than drawn) */
export const dataMeasure = (s: string, f: Font): number => (f === "mono" ? [...s].length * DATA_PX.mono * 0.6 : dataW(s, DATA_PX[f], DATA_WEIGHT[f]) * DATA_SLACK * faceScale);
/** p21k: a legend's rows are split by the TABLE's widths only (the face scale left out): the server's rows are the one truth, a browser whose face is a little wider keeps the
 *  same rows (the cells have 10 percent of room), it never makes a new row */
export const tableMeasure = (m: (s: string, f: Font) => number): ((s: string, f: Font) => number) => (s, f) => m(s, f) / (faceScale || 1);
/** p21k: `fn` at the width table's own scale (1), as the server has it: a box's held height (hold bands) is read this way on both sides, so the
 *  first client render is the server's whatever scale the page's probe found (hydration); the probe only changes the drawing after */
export function atTableScale<T>(fn: () => T): T { const s = faceScale; faceScale = 1; try { return fn(); } finally { faceScale = s; } }
/** the browser's own measure of a few probe words in the family an element is drawn in, against the table: 1 when they agree (the data face is in), else the ratio (at most 1.5).
 *  A canvas cannot set tabular figures, which only widens the table's digits: a face that is Inter itself reads under 1 here. */
export function probeScale(el: Element | null): number {
  try {
    const c = document.createElement("canvas").getContext("2d");
    if (!c || !el) return 1;
    const fam = getComputedStyle(el).fontFamily || "sans-serif";
    let worst = 1;
    for (const [w, px, s] of [[500, 14, "Opened the sign-up page Created an account"], [600, 16, "Average Revenue Visitors"], [400, 12, "Mon Tue Wed Thu Fri Sat Sun visitors minutes"]] as const) {
      c.font = `${w} ${px}px ${fam}`;
      worst = Math.max(worst, c.measureText(s).width / dataW(s, px, w));
    }
    return worst > 1.03 ? Math.min(1.5, worst * 1.02) : 1;
  } catch { return 1; }
}
/** the data face's family, as every chart text names it */
export const DATA_FAMILY = "var(--font-data, var(--font-sans))";
