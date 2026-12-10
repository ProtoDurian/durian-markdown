// B1/B3 (pass 19): a say's bubble is opaque, so a line under it looks cut in two. The bubble's place is chosen by a cost that now
// counts the lines through it (2 each), so it takes a free place when there is one. Every say of every fixture, at 356 and 700.
import { expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { compile } from "../../../src/engine/pipeline";
import { Draw, cameraOf } from "../../../src/engine/render/svg";
import { allFixtureFences } from "../parse/fixtures";
import { pathPts } from "../lines-chips";

const through = (b: { x: number; y: number; w: number; h: number }, pts: [number, number][]) => {
  for (let j = 1; j < pts.length; j++) { const [x0, y0] = pts[j - 1], [x1, y1] = pts[j], L = Math.hypot(x1 - x0, y1 - y0), k = Math.max(1, Math.ceil(L / 3)); for (let u = 0; u <= k; u++) { const x = x0 + ((x1 - x0) * u) / k, y = y0 + ((y1 - y0) * u) / k; if (x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h) return true; } }
  return false;
};
export function saysOnLines(id: RegExp): { rows: string[]; says: number } {
  const rows: string[] = []; let says = 0;
  for (const f of allFixtureFences().filter((x) => id.test(x.id))) {
    const c = compile(f.src); if (c.problems.some((p) => !p.warn)) continue;
    for (const w of [356, 700]) {
      const plan = c.plan(w);
      for (let k = 1; k < c.states.length; k++) {
        const cam = cameraOf(c, plan, k), html = renderToStaticMarkup(<Draw c={c} plan={plan} from={k - 1} to={k} t={1} cam={cam} still={true} />);
        const wires = html.split('data-key="rel:').slice(1).flatMap((ch) => { const d = /<path d="([^"]*)" class="stg-line/.exec(ch); return d ? [{ key: ch.slice(0, ch.indexOf('"')), pts: pathPts(d[1]) }] : []; });
        for (const m of html.matchAll(/<g[^>]*data-key="say:([^"]*)"[^>]*class="eng-say"[^>]*><rect x="([-\d.]+)" y="([-\d.]+)" width="([-\d.]+)" height="([-\d.]+)"/g)) {
          const b = { x: +m[2], y: +m[3], w: +m[4], h: +m[5] }; says++;
          const hit = wires.filter((q) => through(b, q.pts));
          if (hit.length) rows.push(`${f.id} w${w} k${k} say ${m[1]}: ${hit.map((q) => q.key).join(", ")}`);
        }
      }
    }
  }
  return { rows, says };
}
test("a say's bubble keeps off the lines of its frame where a free place exists", () => {
  const { rows, says } = saysOnLines(/./);
  expect(says).toBeGreaterThan(40); // the finder sees the bubbles: 46 of them (23 says, two widths) in the fixtures
  // before: 10 bubbles with a line through them; two are left, where the line runs into the card the say stands by
  // (the service-mesh queue's w1 at 700, the database region's db1 at 356) and no free place is near
  expect(rows.length).toBeLessThanOrEqual(2);
}, 120000);
