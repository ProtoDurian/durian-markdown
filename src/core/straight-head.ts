// Move the final cross-leg back without moving either port or changing the router's configured radius.
// Both routers check these candidates against their own obstacles and previously placed lines.
interface Point { x: number; y: number }
export const HEAD_RUN = 20;
export function headCandidates(points: Point[], radius: number): Point[][] {
  const pts: Point[] = [];
  for (const p of points) {
    const b = pts.at(-1), a = pts.at(-2);
    if (b && Math.hypot(p.x - b.x, p.y - b.y) < 0.01) continue;
    if (a && b && Math.abs((b.x - a.x) * (p.y - b.y) - (b.y - a.y) * (p.x - b.x)) < 0.01 && (b.x - a.x) * (p.x - b.x) + (b.y - a.y) * (p.y - b.y) > 0) pts.pop();
    pts.push(p);
  }
  if (pts.length === 3) {
    const [p, c, q] = pts, first = Math.hypot(c.x - p.x, c.y - p.y), last = Math.hypot(q.x - c.x, q.y - c.y);
    if (!last || first < 4 * radius + 16 || last >= HEAD_RUN + radius) return [];
    const ux = (c.x - q.x) / last, uy = (c.y - q.y) / last, dx = (c.x - p.x) / first, dy = (c.y - p.y) / first;
    const out: Point[][] = [];
    // An L's single corner is fixed by the ports. Move its long leg sideways, joining it to the same source
    // with a short cross-leg; the new corners still have room for the router's existing radius.
    const shift = Math.max(HEAD_RUN + radius - last, 2 * radius + 16);
    for (const lead of [radius + 2, 2 * radius + 16, first / 2]) {
      const a = { x: p.x + dx * lead, y: p.y + dy * lead };
      out.push([p, a, { x: a.x + ux * shift, y: a.y + uy * shift }, { x: c.x + ux * shift, y: c.y + uy * shift }, q]);
    }
    return out;
  }
  if (pts.length < 4) return [];
  const n = pts.length, a = pts[n - 4], b = pts[n - 3], q = pts[n - 1];
  // pass 21 (still architecture orders -> events): a free-space way ends on its grid's nearest line, up to 2 px off the
  // port's own line, so the last leg ran slanted into the head. Square it: the last corner moves along its upright leg
  // onto the port's line (the leg before it only gets longer or shorter, and stays upright).
  let c = pts[n - 2];
  const sx = Math.abs(q.x - c.x), sy = Math.abs(q.y - c.y);
  if (Math.min(sx, sy) > 0.01 && Math.min(sx, sy) <= 2) {
    if (sx > sy && Math.abs(b.x - c.x) < 0.01) c = { x: c.x, y: q.y };
    else if (sy > sx && Math.abs(b.y - c.y) < 0.01) c = { x: q.x, y: c.y };
    pts[n - 2] = c;
  }
  const last = Math.hypot(q.x - c.x, q.y - c.y), prior = Math.hypot(b.x - a.x, b.y - a.y);
  if (!last || !prior || last >= HEAD_RUN + radius) return [];
  const ux = (c.x - q.x) / last, uy = (c.y - q.y) / last;
  // Sliding two neighbouring corners keeps all the legs orthogonal. A one-corner L has no movable cross-leg.
  if (Math.abs((b.x - a.x) * uy - (b.y - a.y) * ux) > 0.01) return [];
  const shrinking = (b.x - a.x) * ux + (b.y - a.y) * uy < 0;
  const reserve = Math.min(prior, n === 4 ? radius + 2 : 2 * radius + 16);
  const shift = Math.min(HEAD_RUN + radius - last, shrinking ? prior - reserve : Infinity);
  if (shift <= 0.05) return [];
  const out: Point[][] = [];
  // If an obstacle blocks the full extension, retain as much of the available straight stretch as fits.
  for (let d = shift; d > 0.05; d -= 1) {
    const p = pts.map(p => ({ ...p }));
    for (const i of [n - 3, n - 2]) { p[i].x += ux * d; p[i].y += uy * d; }
    out.push(p);
  }
  return out;
}
