// pass 20 (C3, "the chips are still on lines"): a line's words (in their pill) were scored against things, words and the view's
// edge, never against the lines; a spot snapped beside a box could lie on the line itself (the service mesh's "retry: 2" on
// a phone, once its line's last leg moved for a straight head). A line through the pill now costs more than a word it touches.
import { expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { compile } from "../../../src/engine/pipeline";
import { Draw, cameraOf } from "../../../src/engine/render/svg";
import { curvePoints } from "../../../src/engine/render/route";
import { allFixtureFences } from "../parse/fixtures";

test("no line runs through a line's word pill (service mesh, kube-proxy, sharding, colour families, streams; phones and desktop)", () => {
  const rows: string[] = []; let pills = 0;
  for (const id of ["format/53-animation-a-service-mesh#1", "format/66-animation-a-packet-through-kube-proxy#1", "format/50-animation-sharding-then-rebalancing#1", "format/55-animation-colour-families-the-way-a-diagram-uses-them#1", "format/56-animation-streams-meters-and-colours#1"]) {
    const f = allFixtureFences().find((x) => x.id === id); if (!f) { rows.push(`missing ${id}`); continue; }
    const c = compile(f.src);
    for (const w of [300, 313, 327, 347, 363, 700]) { const plan = c.plan(w);
      for (let k = 1; k < c.states.length; k++) {
        const html = renderToStaticMarkup(<Draw c={c} plan={plan} from={k - 1} to={k} t={1} cam={cameraOf(c, plan, k)} still={true} />);
        const lines = [...html.matchAll(/<path d="([^"]*)" class="stg-line/g)].map((m) => curvePoints(m[1]));
        for (const m of html.matchAll(/data-key="pill:([^"]*)"[^>]*><rect x="([-\d.]+)" y="([-\d.]+)" width="([-\d.]+)" height="([-\d.]+)"/g)) {
          pills++; const b = { x: +m[2] + 1, y: +m[3] + 1, w: +m[4] - 2, h: +m[5] - 2 };
          const hit = lines.some((ln) => ln.slice(1).some((q, j) => { const a = ln[j]; for (let u = 0; u <= 40; u++) { const x = a.x + ((q.x - a.x) * u) / 40, y = a.y + ((q.y - a.y) * u) / 40; if (x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h) return true; } return false; }));
          if (hit) rows.push(`${id} w${w} k${k} ${m[1]}`);
        }
      }
    }
  }
  expect(pills).toBeGreaterThan(50);
  // 13 before (and the streams' bold "storm: every second" ran out of a pill sized for regular weight)
  expect(rows).toEqual([]);
}, 120000);

// round 2 (review): pods-nodes' "GET /cart" on a phone found no clear spot among the spots by its line's legs and crossed two
// container borders (node 2, the cluster); a wider, capped search round the line finds the clean spot beside the lower turn
test("a line's word pill finds a clear spot further round its line when the near ones are taken (pods-nodes, phones)", () => {
  const c = compile(allFixtureFences().find((f) => f.id === "format/52-animation-pods-nodes-a-service#1")!.src);
  const rows: string[] = []; let pills = 0;
  for (const w of [300, 313, 327, 330, 347, 363, 380, 700]) { const plan = c.plan(w);
    for (let k = 1; k < c.states.length; k++) {
      const html = renderToStaticMarkup(<Draw c={c} plan={plan} from={k - 1} to={k} t={1} cam={cameraOf(c, plan, k)} still={true} />), rects = Object.entries(plan.rects(k));
      const lines = [...html.matchAll(/<path d="([^"]*)" class="stg-line/g)].map((m) => curvePoints(m[1]));
      for (const m of html.matchAll(/data-key="pill:([^"]*)"[^>]*><rect x="([-\d.]+)" y="([-\d.]+)" width="([-\d.]+)" height="([-\d.]+)"/g)) { pills++;
        const b = { x: +m[2] + 1, y: +m[3] + 1, w: +m[4] - 2, h: +m[5] - 2 };
        if (lines.some((ln) => ln.slice(1).some((q, j) => { const a = ln[j]; for (let u = 0; u <= 40; u++) { const x = a.x + ((q.x - a.x) * u) / 40, y = a.y + ((q.y - a.y) * u) / 40; if (x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h) return true; } return false; }))) rows.push(`w${w} k${k} ${m[1]} on a line`);
        for (const [id, r] of rects) if (b.x < r.x + r.w && r.x < b.x + b.w && b.y < r.y + r.h && r.y < b.y + b.h && !(b.x >= r.x && b.y >= r.y && b.x + b.w <= r.x + r.w && b.y + b.h <= r.y + r.h)) rows.push(`w${w} k${k} ${m[1]} across ${id}`);
      }
    } }
  expect(pills).toBeGreaterThan(10);
  expect(rows).toEqual([]);
}, 120000);
