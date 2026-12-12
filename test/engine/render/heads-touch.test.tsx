// pass 20 (C2, "heads not touching their target"): the graph and layer routers stop a line 3 px before a shape (their port gap),
// so a head hung in the air short of its box (the service mesh, the colour families). The drawn line now goes on to the outline:
// every arrow's tip that stopped within 4.5 px of a shape touches it.
import { expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { compile } from "../../../src/engine/pipeline";
import { Draw, cameraOf } from "../../../src/engine/render/svg";
import { allFixtureFences } from "../parse/fixtures";

// round 2: two-headed arrows too, at both ends (the CDN miss's u1/edge at 700 was 3 px short at each end)
test("every arrowhead of the service mesh, the colour families and the CDN miss touches its box (both heads of a two-headed arrow)", () => {
  const rows: string[] = []; let seen = 0;
  for (const id of ["format/53-animation-a-service-mesh#1", "format/55-animation-colour-families-the-way-a-diagram-uses-them#1", "format/61-animation-by-a-new-author-a-cdn-miss-then-a-hit#1"]) {
    const c = compile(allFixtureFences().find((x) => x.id === id)!.src);
    for (const w of [700, 356]) { const plan = c.plan(w); for (let k = 1; k < c.states.length; k++) {
      const html = renderToStaticMarkup(<Draw c={c} plan={plan} from={k - 1} to={k} t={1} cam={cameraOf(c, plan, k)} still={true} />), rs = Object.values(plan.rects(k));
      for (const g of html.split('data-key="rel:').slice(1)) for (const m of g.slice(0, g.indexOf("</g>")).matchAll(/<path d="M([-\d.]+) ([-\d.]+)L[^"]*" class="[^"]*stg-head/g)) {
        const key = "rel:" + g.slice(0, g.indexOf('"')), x = +m[1], y = +m[2]; seen++;
        const gap = Math.min(...rs.filter((r) => !(x > r.x + 0.5 && x < r.x + r.w - 0.5 && y > r.y + 0.5 && y < r.y + r.h - 0.5)).map((r) => Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h))));
        if (gap > 1 && gap < 4.5) rows.push(`${id} w${w} k${k} ${key}: ${gap.toFixed(1)} px short`);
      }
    } }
  }
  expect(seen).toBeGreaterThan(20);
  expect(rows).toEqual([]);
});
