// One arrow look for the parts that draw their own lines (pass 20, lane route): the stage's own numbers, so a gantt, a graph
// still and a diagram arrow read as one family. A line is 1.6 px (thin 1.2), a corner has a radius of 8, and a head is a
// filled triangle 10 long and 0.6 wide each side (the stage's headAt in engine/render/svg.tsx). The last stretch into a target
// is straight for STRAIGHT px before the tip: the head's 10 and 10 more of line.
export const ARROW = { line: 1.6, thin: 1.2, radius: 8, head: 10, headSide: 0.6, straight: 20 } as const;

export interface Pt { x: number; y: number }
const f = (n: number) => String(Math.round(n * 10) / 10);

/** the head at `b`, pointing along a to b (the stage's shape: 10 long, 0.6 of that on each side) */
export function headD(a: Pt, b: Pt, s: number = ARROW.head): string {
  let dx = b.x - a.x, dy = b.y - a.y; const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
  const q = ARROW.headSide;
  return `M${f(b.x)} ${f(b.y)}L${f(b.x - dx * s - dy * s * q)} ${f(b.y - dy * s + dx * s * q)}L${f(b.x - dx * s + dy * s * q)} ${f(b.y - dy * s - dx * s * q)}Z`;
}

/** a polyline with its corners rounded to `r` (never more than half of either side), as a path. The last point is where the
 *  LINE ends: put it one head length short of the tip when a head follows (headD draws the head from there to the tip). */
export function roundedD(pts: Pt[], r: number = ARROW.radius): string {
  if (pts.length < 2) return "";
  let d = `M${f(pts[0].x)} ${f(pts[0].y)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1];
    const l1 = Math.hypot(b.x - a.x, b.y - a.y), l2 = Math.hypot(c.x - b.x, c.y - b.y);
    const k = Math.min(r, l1 / 2, l2 / 2);
    if (k < 0.5 || l1 === 0 || l2 === 0) { d += `L${f(b.x)} ${f(b.y)}`; continue; }
    const p = { x: b.x - ((b.x - a.x) / l1) * k, y: b.y - ((b.y - a.y) / l1) * k }, q = { x: b.x + ((c.x - b.x) / l2) * k, y: b.y + ((c.y - b.y) / l2) * k };
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    d += `L${f(p.x)} ${f(p.y)}A${f(k)} ${f(k)} 0 0 ${cross > 0 ? 1 : 0} ${f(q.x)} ${f(q.y)}`;
  }
  const z = pts[pts.length - 1];
  return d + `L${f(z.x)} ${f(z.y)}`;
}

/** the length of the straight run that ends a polyline (its last stretch, to the end), after rounding its corners to r */
export function straightEnd(pts: Pt[], r: number = ARROW.radius): number {
  const n = pts.length;
  if (n < 2) return 0;
  const l = Math.hypot(pts[n - 1].x - pts[n - 2].x, pts[n - 1].y - pts[n - 2].y);
  if (n < 3) return l;
  const prev = Math.hypot(pts[n - 2].x - pts[n - 3].x, pts[n - 2].y - pts[n - 3].y);
  return l - Math.min(r, prev / 2, l / 2);
}
