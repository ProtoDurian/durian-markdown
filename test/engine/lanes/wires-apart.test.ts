// B3 (pass 19): two different arrows never lie on top of each other. The stage's router gives two lines the same channel a pixel
// or two apart; on a phone they read as one thick line. `wiresApart` (lanes/wires-apart.ts) moves a middle leg of one of them.
// Here: every frame of every lanes fixture at 1178, 700 and 356; two lines that are not each other's reverse and share no card
// may not run within 2.5 px of each other for 14 px or more (two lines that cross meet for about 10).
import { expect, test } from "bun:test";
import { compile } from "../../../src/engine/pipeline";
import { allFixtureFences, gtFences } from "../parse/fixtures";
import { pathPts } from "../lines-chips";

type Pt = [number, number];
const dens = (a: Pt[]) => { const o: Pt[] = []; for (let i = 1; i < a.length; i++) { const [x0, y0] = a[i - 1], [x1, y1] = a[i], n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 2)); for (let s = 0; s < n; s++) o.push([x0 + ((x1 - x0) * s) / n, y0 + ((y1 - y0) * s) / n]); } return o; };
const dist = (x: number, y: number, b: Pt[]) => { let m = 1e9; for (let j = 1; j < b.length; j++) { const [x0, y0] = b[j - 1], [x1, y1] = b[j], dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy, u = l2 ? Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / l2)) : 0; m = Math.min(m, Math.hypot(x - x0 - u * dx, y - y0 - u * dy)); } return m; };

/** "a line on a line" rows: frame, the two keys, px */
export function overlaps(ids?: string[]): string[] {
  const rows: string[] = [];
  for (const f of [...allFixtureFences(), ...gtFences()]) {
    if (ids && !ids.includes(f.id)) continue;
    let c; try { c = compile(f.src); } catch { continue; }
    if (c.problems.some((p) => !p.warn) || c.model.layout !== "lanes") continue;
    for (const w of [1178, 700, 356]) {
      const plan = c.plan(w);
      for (let k = 1; k < c.states.length; k++) {
        let fr; try { fr = plan.frame(k); } catch { continue; }
        const wires = fr.filter((p): p is any => p.k === "path" && p.key.startsWith("rel:") && !/eng-shared/.test(p.cls ?? ""));
        const pts = wires.map((p) => pathPts(p.d)), dn = pts.map(dens);
        for (let a = 0; a < wires.length; a++) for (let b = a + 1; b < wires.length; b++) {
          const [x, y] = wires[a].key.slice(4).split("->"), [p, q] = wires[b].key.slice(4).split("->");
          if ((x === q && y === p) || x === p || y === q || x === q || y === p) continue; // a pair and its reverse, or two lines that meet at one card
          const n = dn[a].filter(([px, py]) => dist(px, py, pts[b]) < 2.5).length;
          if (n * 2 >= 14) rows.push(`${f.id} w${w} k${k}: ${wires[a].key} on ${wires[b].key} (${n * 2}px)`);
        }
      }
    }
  }
  return rows;
}

test("the merge sort and the cache scene at phone width: no arrow lies on another", () => {
  const rows = overlaps(["gt/06-merge-sort#1", "gt/tweaked/06-merge-sort#1", "gt/11-cache-stampede#1", "gt/tweaked/11-cache-stampede#1"]);
  expect(rows).toEqual([]);
}, 60000);

test("no lanes fixture has an arrow on another arrow", () => {
  const rows = overlaps();
  expect(rows).toEqual([]);
}, 120000);
