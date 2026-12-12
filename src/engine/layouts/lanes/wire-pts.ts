// B1/B3 (pass 19): where a drawn line really runs. The stage keeps a connector's turning points; the renderer draws curves
// through them (items.ts pathD), so words that must keep off a line are measured against the curve, not the chord.
import type { Item } from "../../../core/stage-core";
import { pathD } from "./items";

export type Pt = [number, number];
/** a path d (M, L, H, V, C, Q: what the stage writes) as points, 12 per curve */
export function pathPts(d: string): Pt[] {
  const t = d.match(/[MLHVCQZ]|-?\d*\.?\d+(?:e-?\d+)?/gi) ?? [];
  const out: Pt[] = []; let i = 0, cmd = "", x = 0, y = 0;
  const num = () => Number(t[i++]);
  const push = (px: number, py: number) => { out.push([px, py]); x = px; y = py; };
  while (i < t.length) {
    if (/^[A-Za-z]$/.test(t[i])) cmd = t[i++];
    if (cmd === "M" || cmd === "L") push(num(), num());
    else if (cmd === "H") push(num(), y);
    else if (cmd === "V") push(x, num());
    else if (cmd === "C") { const [x1, y1, x2, y2, x3, y3] = [num(), num(), num(), num(), num(), num()], n = 12, x0 = x, y0 = y; for (let s = 1; s <= n; s++) { const u = s / n, v = 1 - u; push(v * v * v * x0 + 3 * v * v * u * x1 + 3 * v * u * u * x2 + u * u * u * x3, v * v * v * y0 + 3 * v * v * u * y1 + 3 * v * u * u * y2 + u * u * u * y3); } }
    else if (cmd === "Q") { const [x1, y1, x2, y2] = [num(), num(), num(), num()], n = 8, x0 = x, y0 = y; for (let s = 1; s <= n; s++) { const u = s / n, v = 1 - u; push(v * v * x0 + 2 * v * u * x1 + u * u * x2, v * v * y0 + 2 * v * u * y1 + u * u * y2); } }
    else i++;
  }
  return out;
}
const cache = new WeakMap<Item, Pt[]>();
/** a connector item's curve as points (cached per item) */
export function wirePts(it: Extract<Item, { k: "path" }>): Pt[] {
  let p = cache.get(it); if (!p) { p = pathPts(pathD(it.pts, it.curve)); cache.set(it, p); }
  return p;
}
