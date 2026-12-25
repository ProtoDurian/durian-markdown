// pass 21, lane router (Kirin: "arrow heads are bent too early").
// The Format page's still architecture scene: orders --> order events drops between the database and the queue, and its
// free-space way ended on the search grid's nearest line, 1.5 px off the port's own line. The last 10 px ran slanted into
// the head (0 px straight on every view), and the straight-head step could not slide the last turn of a slanted leg.
// The last turn is now squared onto the port's line first, then moved back as far as the gap allows.
import { expect, test } from "bun:test";
import { compile } from "../../../src/engine/pipeline";
import { frameOf } from "../../../src/engine/render/svg";
import { pathPts } from "../lines-chips";
import { headOf } from "../heads-scan";
import { allFixtureFences } from "../parse/fixtures";

const STILL = ["layout: graph", "role edge c1: edge", "role app c2: our services", "role data c3: data",
  "plain user [person]: Customer",
  'edge cdn [box] note="Serves the static files and passes API calls on.": CDN',
  'edge gw [box] note="Checks the token, then picks the service.": API gateway',
  'plain svc [graph box group] legacy-layout="column": services',
  '  app orders [box] note="Owns an order from cart to delivery.": Orders',
  "  app stock [box]: Stock", "  app pay [box]: Payments",
  "data db [cylinder]: orders database", 'plain events [queue] title="order events"',
  "user -> cdn: HTTPS", "cdn -> gw", "gw -> orders", "gw -> stock", "gw -> pay", "orders -> db", "orders --> events: publishes"].join("\n");

test("the still scene's orders --> order events runs straight into its head at every width (it ran a slanted 10 px stub)", () => {
  const c = compile({ body: STILL, line0: 0, fence: { layout: "graph", look: "classic" }, roles: {}, format12: true } as never);
  const rows: string[] = []; let seen = 0;
  for (const w of [300, 313, 327, 330, 347, 360, 363, 380, 390, 430, 663, 674, 700, 768, 1178]) {
    const plan = c.plan(w);
    for (const p of frameOf(plan, 0)) {
      if (p.k !== "path" || !p.arrow || p.key !== "rel:orders->events") continue; seen++;
      const h = headOf(p.d)!, pts = pathPts(p.d), [x0, y0] = pts.at(-2)!, [x1, y1] = pts.at(-1)!;
      const square = Math.min(Math.abs(x1 - x0), Math.abs(y1 - y0)) < 0.05;
      if (h.run < 12 || h.tilt > 2 || !square) rows.push(`w${w}: run ${h.run.toFixed(1)} tilt ${h.tilt.toFixed(1)} square ${square}`);
    }
  }
  expect(seen).toBe(15);
  expect(rows).toEqual([]);
});

// The colour families' c2 -> van 2 on a phone: it drops beside the vans 4.6 px out and turns into van 2's side with a
// 10.5 px last leg (the line to the post office runs 7.5 px further out, so the drop cannot move). The render router's last
// corner took all but 7 px of that leg: 7 + 3 px to the outline = 10 px, only the head. The last corner now leaves 10 px
// straight, as core/route.ts roundPts does: a tighter corner instead of a bent head.
test("the colour families' c2 -> van 2 keeps 12 px or more straight into its head on a phone", () => {
  const f = allFixtureFences().find(f => f.id.startsWith("format/55-animation-colour-families"))!;
  const c = compile(f.src), rows: string[] = []; let seen = 0;
  for (const w of [300, 313, 327, 330]) {
    const plan = c.plan(w);
    for (let k = 1; k < c.states.length; k++) for (const p of frameOf(plan, k)) {
      if (p.k !== "path" || p.key !== "rel:c2->v2") continue; seen++;
      const h = headOf(p.d)!; if (h.run < 12.5 || h.tilt > 2) rows.push(`w${w} k${k}: run ${h.run.toFixed(1)} tilt ${h.tilt.toFixed(1)}`);
    }
  }
  expect(seen).toBeGreaterThan(10);
  expect(rows).toEqual([]);
});
