// Test helper (pass 20, C3 "arrow heads are bent too early"): for every arrow a frame draws, how long the line runs straight
// into its head, and whether the head points along the line's own last stretch.
import type { Prim } from "../../src/engine/types";
import { pathPts, type Pt } from "../../src/engine/layouts/lanes/wire-pts";
import { curvePoints as pathPoints } from "../../src/engine/render/route";

export interface Head { key: string; run: number; tilt: number; tip: Pt }
const ang = (a: Pt, b: Pt) => Math.atan2(b[1] - a[1], b[0] - a[0]);
const dAng = (a: number, b: number) => { let d = Math.abs(a - b) % (2 * Math.PI); if (d > Math.PI) d = 2 * Math.PI - d; return (d * 180) / Math.PI; };
/** one end of a drawn line: the straight run before its tip (px) and the angle between the drawn head and the line's last stretch */
export function headOf(d: string, back = false): { run: number; tilt: number; tip: Pt } | null {
  let pts = pathPts(d).filter((p, i, a) => !i || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > 0.05);
  let pp = pathPoints(d); if (back) { pts = pts.slice().reverse(); pp = pp.slice().reverse(); }
  if (pts.length < 2 || pp.length < 2) return null;
  const tip = pts.at(-1)!, end = ang(pts.at(-2)!, tip);
  let run = 0;
  for (let i = pts.length - 1; i > 0; i--) { const a = pts[i - 1], b = pts[i]; if (dAng(ang(a, b), end) > 2) break; run += Math.hypot(b[0] - a[0], b[1] - a[1]); }
  const drawn = Math.atan2(pp.at(-1)!.y - pp.at(-2)!.y, pp.at(-1)!.x - pp.at(-2)!.x);
  return { run, tilt: dAng(drawn, end), tip };
}
/** every arrow end of a frame */
export function headsOf(frame: Prim[]): Head[] {
  const out: Head[] = [];
  for (const p of frame) {
    if (p.k !== "path" || !p.arrow) continue;
    const h = headOf(p.d); if (h) out.push({ key: p.key, ...h });
    if (p.arrow === "both") { const t = headOf(p.d, true); if (t) out.push({ key: p.key + "<", ...t }); }
  }
  return out;
}
