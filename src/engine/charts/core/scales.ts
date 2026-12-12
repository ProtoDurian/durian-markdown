// The five scales of the framework (design 2): band, time, linear, log, colour. One set per chart, shared by every layer.
// Pure: numbers in, 0..1 out. Linear and log reuse ../axis.ts (nice ticks, compact words); the colour ramp is the heatmap's
// (20 classes xy-h0..19, or xy-hp/xy-hn around a diverging middle). Owner: lane core (P1 may add options; ask the lead first).
import { linearScale as lin, logScale as lg, allWhole } from "../axis";
import type { BandScale, ColourScale, TimeScale, ValueScale } from "./types";

export { allWhole };

/** categories: band i's centre (0..1) and one band's width */
export function bandScale(domain: string[]): BandScale {
  const n = Math.max(1, domain.length);
  return { kind: "band", domain, at: (i) => (i + 0.5) / n, size: 1 / n };
}

/** time in ms between lo and hi (an empty span becomes one minute, as the xy frame does) */
export function timeScale(lo: number, hi: number, tz = "UTC"): TimeScale {
  const h = hi > lo ? hi : lo + 60_000;
  return { kind: "time", lo, hi: h, tz, at: (t) => (t - lo) / (h - lo) };
}

/** a linear value scale with nice ticks (count is how many ticks it aims for); `zero` keeps 0 in, `whole` whole-number ticks */
export function linearScale(lo: number, hi: number, count: number, o: { min?: number; max?: number; zero?: boolean; whole?: boolean } = {}): ValueScale {
  return { kind: "linear", ...lin(lo, hi, count, o) };
}

/** a log value scale (powers of ten); `phone` thins the tick words */
export function logScale(lo: number, hi: number, o: { min?: number; max?: number; phone?: boolean } = {}): ValueScale {
  return { kind: "log", ...lg(lo, hi, o) };
}

export const COLOUR_STEPS = 20;
/** a colour ramp: low to high in COLOUR_STEPS classes (`xy-h<k>`), or two ramps around `diverge` (`xy-hp<k>` above, `xy-hn<k>` below) */
export function colourScale(lo: number, hi: number, diverge?: number): ColourScale {
  const q = (t: number) => Math.max(0, Math.min(COLOUR_STEPS - 1, Math.round(t * (COLOUR_STEPS - 1))));
  const at = (v: number): number => {
    if (diverge === undefined) return q(hi > lo ? (v - lo) / (hi - lo) : 1);
    if (v >= diverge) return q(hi > diverge ? (v - diverge) / (hi - diverge) : 1);
    return q(diverge > lo ? (diverge - v) / (diverge - lo) : 1);
  };
  const cls = (v: number): string => (diverge === undefined ? `xy-h${at(v)}` : v >= diverge ? `xy-hp${at(v)}` : `xy-hn${at(v)}`);
  return { kind: "colour", lo, hi, diverge, steps: COLOUR_STEPS, at, cls };
}
