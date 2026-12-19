// pass 20 (C3, Kirin: "arrow heads are bent too early"). An arrowhead sits on a straight end of its line: the last HEAD_RUN px
// (20: the 10 px head and 10 px of line) before the tip run straight, and the head points along them.
// 1. An S-curved stage arrow (two cards side by side at different heights) ended in the middle of its bend: its head was drawn
//    along the chord, 44 degrees off the line (the Format page's composed stage). The curve now ends 20 px early, the line goes on
//    straight, and the head points along it (lanes/items.ts pathD, render/svg.tsx curvePoints).
// 2. A routed arrow turned 7 px before its card (gt 08 restaurant order): the last turn moves back where the gap is clear
//    of cards, words and other lines (core/stage.ts pullHeadsBack, run on the finished drawing by lanes/heads.ts).
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { compile } from "../../../src/engine/pipeline";
import { Draw, cameraOf } from "../../../src/engine/render/svg";
import { allFixtureFences, gtFences } from "../parse/fixtures";
import { pathPts } from "../lines-chips";
import { headOf } from "../heads-scan";

const fence = (id: string) => [...allFixtureFences(), ...gtFences()].find((f) => f.id === id)!;
const ang = (dx: number, dy: number) => (Math.atan2(dy, dx) * 180) / Math.PI;
const dA = (a: number, b: number) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
/** per drawn arrow of a frame: the angle between its head (tip to the middle of the head's back) and the line's last 4 px */
function headTilts(id: string, w: number, k: number): { key: string; tilt: number }[] {
  const c = compile(fence(id).src), plan = c.plan(w);
  const html = renderToStaticMarkup(<Draw c={c} plan={plan} from={k - 1} to={k} t={1} cam={cameraOf(c, plan, k)} still={true} />);
  const out: { key: string; tilt: number }[] = [];
  for (const g of html.split('data-key="rel:').slice(1)) {
    const line = /<path d="([^"]*)" class="stg-line/.exec(g), head = /<path d="M([-\d.]+) ([-\d.]+)L([-\d.]+) ([-\d.]+)L([-\d.]+) ([-\d.]+)Z" class="[^"]*stg-head/.exec(g);
    if (!line || !head) continue;
    const pts = pathPts(line[1]), [tx, ty] = pts.at(-1)!; let j = pts.length - 2; while (j > 0 && Math.hypot(tx - pts[j][0], ty - pts[j][1]) < 4) j--;
    const [hx, hy, ax, ay, bx, by] = head.slice(1).map(Number), mx = (ax + bx) / 2, my = (ay + by) / 2;
    out.push({ key: g.slice(0, g.indexOf('"')), tilt: dA(ang(hx - mx, hy - my), ang(tx - pts[j][0], ty - pts[j][1])) });
  }
  return out;
}

describe("an arrowhead sits on a straight end of its line", () => {
  test("the composed stage at a desktop column: no head is tilted off its line (it was 44 degrees on the S-curves)", () => {
    for (const w of [700, 1178]) for (let k = 1; k <= 4; k++) {
      const t = headTilts("stage/01-animation-a-composed-stage#1", w, k);
      expect(t.length).toBeGreaterThan(0);
      expect(t.filter((x) => x.tilt > 5)).toEqual([]);
    }
  });
  test("every S-curved lanes arrow ends with a straight run of 20 px, or the whole span less 16 px where the cards are closer", () => {
    const rows: string[] = [];
    for (const id of ["stage/01-animation-a-composed-stage#1", "gt/11-cache-stampede#1", "gt/05-dns-lookup#1", "gt/12-monthly-budget#1"]) {
      const c = compile(fence(id).src);
      for (const w of [700, 1178, 356]) { const plan = c.plan(w); for (let k = 1; k < c.states.length; k++) for (const p of plan.frame(k)) {
        if (p.k !== "path" || !p.arrow || !/C/.test(p.d)) continue;
        const pts = pathPts(p.d), [a, b] = [pts[0], pts.at(-1)!], span = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
        const h = headOf(p.d)!; if (h.run + 0.5 < Math.min(20, span - 16)) rows.push(`${id} w${w} k${k} ${p.key}: ${h.run.toFixed(1)} of ${span.toFixed(0)}`);
      } }
    }
    expect(rows).toEqual([]);
  }, 60000);
  test("the restaurant order: the lines into the pass and the waiter turn back where the gap is clear (they ran 7 px straight)", () => {
    const c = compile(fence("gt/08-restaurant-order#1").src);
    const run = (w: number, k: number, key: string) => headOf((c.plan(w).frame(k).find((p) => p.k === "path" && p.key === key) as { d: string }).d)!.run;
    expect(run(700, 5, "rel:grill->ps")).toBeGreaterThanOrEqual(19.5);
    expect(run(300, 5, "rel:ps->w")).toBeGreaterThanOrEqual(19.5);
  });
});

// round 2 (review): the DNS lookup's bc->oc kept a 17 px last stretch at 700 and 1178 with room to move its turn 3 px back: the
// card group holding oc counted as in the way, though the line already crosses its border to reach oc
test("the DNS lookup: a line into a card inside a group gets its 20 px straight end (the group's border is not in its way)", () => {
  const c = compile(fence("gt/05-dns-lookup#1").src), rows: string[] = []; let seen = 0;
  for (const w of [700, 1178]) { const plan = c.plan(w); for (let k = 1; k < c.states.length; k++) for (const p of plan.frame(k)) {
    if (p.k !== "path" || !p.arrow || !/bc->oc/.test(p.key)) continue; seen++;
    const h = headOf(p.d)!; if (h.run < 19.5) rows.push(`w${w} k${k} ${p.key}: ${h.run.toFixed(1)}`);
  } }
  expect(seen).toBeGreaterThan(0);
  expect(rows).toEqual([]);
});
