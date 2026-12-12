// What histogram, boxplot, violin and waterfall share: the frame with a value axis (grid, ticks, an axis title above it, the base
// line, the x title), the words under the bars, the key of a histogram's series and the dashed marks (p50, p95) with their chip.
// Port of src/parts/chart-kinds/view.tsx YAxis / Marks / XLabels, drawn as primitives (no rotated words: a long name wraps to two
// lines or the row is thinned, as the xy charts do). Keys are fixed names, so a step that moves the scale glides.
// B25 (P1): the frame, the duration ticks and the words under the plot moved to ../core/cartesian.ts (the one cartesian frame); they
// are re-exported here unchanged, so every kind and test that imports them keeps working.
import type { Font, Prim, Rect, Tone } from "../../types";
import type { Fmt, Mark } from "../../../parts/chart-kinds/compute";
import { fmtValue } from "../../../parts/chart-kinds/fmt";
import type { KCtx, KMark } from "./common";
import { r2, LINE } from "../core/cartesian";

export { LINE, r2, shortDuration, tickOf, roundTicksAcross, uniqKeys, nameLines, nameWords, axisFrame as frame } from "../core/cartesian";
export type { AxisFrameIn as FrameIn, AxisFrame as Frame } from "../core/cartesian";
/** a share as a percent with at most one decimal and no trailing zero: 0.82 is 82%, 0.0125 is 1.3% */
export const pct = (x: number): string => `${Math.round(x * 1000) / 10}%`;
/** a value as a card shows it (full, never compact) */
export const fullOf = (f: Fmt, x: number): string => fmtValue(x, f.format, f.currency);
/** a View's tone word (c1..c8, acc, good, warn, bad, muted) as the role, the tone and the class a primitive carries */
export function paint(tone: string): { role: string | null; tone: Tone | null; cls: string } {
  const t = tone === "acc" ? "accent" : tone;
  const cls = `kd-t-${tone === "accent" ? "acc" : tone}`;
  if (/^c[1-8]$/.test(t)) return { role: t, tone: null, cls };
  if (t === "good" || t === "bad" || t === "warn" || t === "accent") return { role: t, tone: t, cls };
  if (t === "muted") return { role: "muted", tone: null, cls };
  return { role: "c1", tone: null, cls: "kd-t-c1" };
}


/** the key of a histogram with several series: a swatch and a name each, wrapped to rows */
export function seriesKey(items: { name: string; tone: string }[], rect: Rect, ctx: KCtx): { prims: Prim[]; h: number } {
  const prims: Prim[] = [];
  let x = 0, row = 0;
  items.forEach((it, i) => {
    const w = 18 + ctx.measure(it.name, "sub") + 14;
    if (x > 0 && x + w > rect.w) { x = 0; row++; }
    const p = paint(it.tone), cy = rect.y + row * (LINE + 2) + LINE / 2 + 1;
    prims.push({ k: "rect", key: `key:${i}:g`, rect: { x: r2(rect.x + x), y: r2(cy - 5), w: 12, h: 10 }, fill: "role", role: p.role, tone: p.tone, edge: "none", r: 3, cls: `kd-key ${p.cls}` });
    prims.push({ k: "text", key: `key:${i}:t`, x: r2(rect.x + x + 18), y: r2(cy + 4), lines: [it.name], font: "sub", anchor: "start", ink: "muted", cls: "kd-keytext" });
    x += w;
  });
  return { prims, h: items.length ? (row + 1) * (LINE + 2) : 0 };
}

/** a chip's width: its words and the stage's chip padding */
export const chipWidth = (words: string, ctx: KCtx): number => Math.ceil(ctx.measure(words, "chip" as Font)) + 14;
export const CHIP_H = 18;
/** a chip primitive sits at its centre (x) and the baseline of its words (y), 13 px under its top, as the xy charts' goal chips and the chart painter draw it */
const CHIP_BASE = 13;

/** the dashed marks (p50, p95 ...): a line over the whole plot and a chip with the name, one popover each. `vertical`: the value is on the
 *  x axis (a histogram); else on the y axis. */
export function markPrims(marks: Mark[], plot: Rect, pos: (v: number) => number, vertical: boolean, ctx: KCtx): { prims: Prim[]; marks: KMark[] } {
  const prims: Prim[] = [], out: KMark[] = [];
  marks.forEach((m, i) => {
    const k = `mark:${i}`, cw = Math.max(34, chipWidth(m.label, ctx));
    const p = pos(m.value);
    if (vertical) {
      prims.push({ k: "path", key: `${k}:l`, d: `M${r2(p)} ${r2(plot.y - 4)}L${r2(p)} ${r2(plot.y + plot.h)}`, role: null, dashed: true, width: "line", cls: "kd-mark" });
      prims.push({ k: "chip", key: `${k}:c`, x: r2(Math.min(plot.x + plot.w - cw, Math.max(plot.x, p - 20)) + cw / 2), y: r2(plot.y - 22 + CHIP_BASE), words: m.label, role: null, cls: "kd-chip" });
      out.push({ key: k, kind: "mark", rect: { x: r2(p - 12), y: r2(plot.y - 24), w: 24, h: r2(plot.h + 24) }, title: m.label, text: m.text });
    } else {
      prims.push({ k: "path", key: `${k}:l`, d: `M${r2(plot.x)} ${r2(p)}L${r2(plot.x + plot.w)} ${r2(p)}`, role: null, dashed: true, width: "line", cls: "kd-mark" });
      prims.push({ k: "chip", key: `${k}:c`, x: r2(plot.x + plot.w - cw / 2), y: r2(p - 22 + CHIP_BASE), words: m.label, role: null, cls: "kd-chip" });
      out.push({ key: k, kind: "mark", rect: { x: r2(plot.x), y: r2(p - 24), w: r2(plot.w), h: 36 }, title: m.label, text: m.text });
    }
  });
  return { prims, marks: out };
}
