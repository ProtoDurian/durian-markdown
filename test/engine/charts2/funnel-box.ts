// A word's box as the page draws it (p21g TYPE): the data face at the size and weight of its class (render/font.ts funnelTextMetrics), a line as tall as its size, the baseline
// a little under the middle; lines `pitch` apart. Other chart words (a legend's, a note's) are boxed at their font's data size.
import { funnelMeasure, funnelTextMetrics } from "../../../src/engine/render/font";
import { DATA_PX, dataMeasure } from "../../../src/engine/charts/data-type";
import type { Prim } from "../../../src/engine/types";
type T = Extract<Prim, { k: "text" }>;
export const wordBox = (p: T): { x0: number; x1: number; y0: number; y1: number } => {
  const f = funnelTextMetrics(p.cls), size = f?.size ?? DATA_PX[p.font], pitch = f?.pitch ?? 18;
  const w = Math.max(...p.lines.map((l) => (f ? funnelMeasure(l, p.cls ?? "") : dataMeasure(l, p.font))));
  const x0 = p.anchor === "end" ? p.x - w : p.anchor === "middle" ? p.x - w / 2 : p.x;
  return { x0, x1: x0 + w, y0: p.y - Math.round(size * 1.05), y1: p.y + Math.round(size * 0.3) + (p.lines.length - 1) * pitch };
};
