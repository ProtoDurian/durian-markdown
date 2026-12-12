// Test helper (pass 19, B1/B3): where a drawn line runs and which words sit on it. Works on a frame's prims (what the
// renderer draws): a wire is a path of the frame's relations (key rel:...), a label chip is a rect with class stg-chip.
import type { Prim, Rect } from "../../src/engine/types";
import { pathPts, type Pt } from "../../src/engine/layouts/lanes/wire-pts";

export { pathPts, type Pt };
/** does a polyline run through r (shrunk by m)? */
export function through(pts: Pt[], r: Rect, m = 1): boolean {
  const x0 = r.x + m, y0 = r.y + m, x1 = r.x + r.w - m, y1 = r.y + r.h - m;
  for (let j = 1; j < pts.length; j++) {
    const [ax, ay] = pts[j - 1], [bx, by] = pts[j];
    let t0 = 0, t1 = 1; const dx = bx - ax, dy = by - ay; let ok = true;
    for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dy, ay - y0], [dy, y1 - ay]] as [number, number][]) {
      if (p === 0) { if (q < 0) { ok = false; break; } continue; }
      const t = q / p;
      if (p < 0) { if (t > t1) { ok = false; break; } if (t > t0) t0 = t; } else { if (t < t0) { ok = false; break; } if (t < t1) t1 = t; }
    }
    if (ok && t1 > t0) return true;
  }
  return false;
}
/** the words chips of a frame that a line of the frame runs through: "chip key x line key" */
export function chipsOnLines(frame: Prim[]): string[] {
  const wires = frame.filter((p): p is Extract<Prim, { k: "path" }> => p.k === "path" && p.key.startsWith("rel:") && !/eng-shared/.test(p.cls ?? ""));
  const chips = frame.filter((p): p is Extract<Prim, { k: "rect" }> => p.k === "rect" && /(^|\s)stg-chip(\s|$)/.test(p.cls ?? "") && /(^|\s)eng-top(\s|$)/.test(p.cls ?? ""));
  const out: string[] = [];
  for (const c of chips) for (const w of wires) if (through(pathPts(w.d), c.rect, 1)) out.push(`${c.key} x ${w.key}`);
  return out;
}
