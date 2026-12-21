// A 10 px arrowhead has another 10 px of straight line behind it, measured on the drawn curve.
// The baseline stores collision pairs from 455a57f and ports and attainable short ends re-pinned in pass 21g (square connectors:
// grown outlines route afresh, near-straight ports snap; 0 new hits or crossings; the eight colours s1->q1 phone end 17 -> 16 px), deduplicated across steps/widths. It stores no picture.
// Pass 21g second routing pass (wires2), ports re-pinned on purpose, 0 new hits, crossings or short ends: the router scene's
// ha->q (its head clear of the word "router") and p2->hb (from the middle of port 2's facing side); sharding's router->s3
// (down and into shard 3's side, out of shard 2) and router->s1 (from the middle of the router's side); and, by the same
// "leave the middle of the side" rule, colour families' c1->v1 and c2->v2 (four turns -> one) and the hash table's
// apple->grape (straight from apple's side, 3 px off it).
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { compile } from "../../../src/engine/pipeline";
import { allFixtureFences, gtFences } from "../parse/fixtures";
import { headsOf } from "../heads-scan";
import { pathPts } from "../lines-chips";
import { auditRoutes, type RouteAudit } from "./straight-heads-audit";

const WIDTHS = [300, 313, 327, 330, 347, 363, 663, 674, 700, 1178];
const baseline = JSON.parse(readFileSync(new URL("./straight-heads-baseline.json", import.meta.url), "utf8")) as {
  frames: Record<string, number>; audits: RouteAudit[]; exceptions: Record<string, Record<string, number>>;
};
// The exact affected widths and steps, and the minimum attained run, are pinned in baseline.exceptions.
// All other short ends must be entire straight gaps shorter than 20 px (for example the intro's 11 px pointer).
const CONSTRAINED: Record<string, string> = {
  "50-animation-sharding-then-rebalancing rel:router->s3": "the shard heading bounds the last cross-leg; 15 px is the longest clear run in these four frames",
  "55-animation-colour-families-the-way-a-diagram-uses-them rel:c2->v2": "the fixed side port has a 10.5 px last leg; the adjacent volume and its line block a sideways dogleg",
  "55a-animation-eight-colours-told-apart-by-everyone rel:s1->q1": "the 38 px port gap also holds both rounded turns and the source lead, leaving 17 px at the head",
  "95-animation-sent-items rel:app->buf": "ci-fix: on a phone its 20 px end went round buf's left side, outside the span of its two ends (a swing, test/animation-v10.test.ts); it keeps the 10 px end it had before",
  "55a-animation-eight-colours-told-apart-by-everyone rel:s1->c1": "ci-fix: back to its 10 px end; the 16.5 px one turned back on itself (test/animation-v10.test.ts, doubles back). Before that: moving the last cross-leg farther would shorten its neighbouring rounded turn or cross the queue route",
  "53-animation-a-service-mesh rel:cfg->pxa": "mesh (pass 21): it ran down through the proxy to a port on its far side; it now goes round into the proxy's near side, and the pod's edge beside the proxy leaves 12 px for the last leg at 1178",
  "55a-animation-eight-colours-told-apart-by-everyone rel:k1->db": "the return corridor above the database has only 19 px for its last turn and straight approach",
  "64-3d-the-stateless-replay-system-in-layers rel:img->coord": "the middle layer's heading bounds the return corridor; extending the run from 7 to 18 px uses its free room",
  "66-animation-a-packet-through-kube-proxy rel:e2->vr": "the last cross-leg is trapped between its fixed side port, neighbouring shape and route",
};

test("every graph/layers fixture frame keeps its head straight, its ports fixed and its lines clear", () => {
  const totals: Record<string, number> = {}, shorts: Record<string, number> = {};
  for (const f of [...allFixtureFences(), ...gtFences()]) {
    const c = compile(f.src), layout = c.model.layout;
    if (!["graph", "layers", "track", "timeline"].includes(layout) || c.problems.some(p => !p.warn)) continue;
    for (const width of WIDTHS) {
      const plan = c.plan(width);
      for (let step = 1; step < c.states.length; step++) {
        const frame = plan.frame(step), heads = headsOf(frame); if (!heads.length) continue;
        const key = `${f.id}|${width}|${step}`, ix = baseline.frames[key];
        expect(ix, key).toBeDefined();
        const old = baseline.audits[ix], now = auditRoutes(frame, plan.rects(step), width);
        expect(now.hits.filter(h => !old.hits.includes(h)), key + " new word/shape hits").toEqual([]);
        expect(now.crossings.filter(h => !old.crossings.includes(h)), key + " new line crossings").toEqual([]);
        expect(Object.keys(now.ports), key + " route keys").toEqual(Object.keys(old.ports));
        for (const [line, ports] of Object.entries(now.ports)) for (let i = 0; i < ports.length; i++) expect(Math.abs(ports[i] - old.ports[line][i]), `${key} ${line} port ${i}`).toBeLessThan(0.12);
        for (const h of heads) {
          totals[layout] = (totals[layout] ?? 0) + 1;
          expect(h.tilt, key + " " + h.key).toBeLessThanOrEqual(5);
          if (h.run >= 19.5) continue;
          shorts[layout] = (shorts[layout] ?? 0) + 1;
          const p = frame.find(p => p.k === "path" && p.key === h.key.replace(/<$/, ""));
          if (!p || p.k !== "path") throw new Error(key + " missing path " + h.key);
          const pts = pathPts(p.d), length = pts.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);
          if (length - h.run > 0.2) {
            const name = f.id.replace(/^format\//, "").replace(/#\d+$/, "") + " " + h.key;
            expect(CONSTRAINED[name], `${key} ${h.key}: short curved end needs a named room constraint`).toBeDefined();
          }
          const attainable = baseline.exceptions[key]?.[h.key];
          expect(attainable, `${key} ${h.key}: unexpected short end`).toBeDefined();
          expect(h.run, `${key} ${h.key}: use all attainable room`).toBeGreaterThanOrEqual(attainable - 0.11);
        }
      }
    }
  }
  expect(totals).toEqual({ graph: 4490, layers: 3850, track: 46, timeline: 30 });
  // ci-fix: graph 218 -> 232: sent items app->buf (12 phone frames) and the eight colours s1->c1 at 1178 (2) keep shorter ends
  // rather than swing or turn back (test/animation-v10.test.ts "no odd bends")
  for (const [layout, limit] of Object.entries({ graph: 232, layers: 96, track: 0, timeline: 0 })) expect(shorts[layout] ?? 0, layout).toBeLessThanOrEqual(limit);
}, 180000);
