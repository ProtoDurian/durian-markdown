// pass 20 round 2 (review): an arrow's tip was moved on to its box's outline at draw time, tested against the destination
// step's boxes while the line was still gliding; at the moment the gliding tip came within reach it snapped by up to 4 px
// (replicas and failover, 700, step 3 to 4, d1->d2 between t = .214 and .215, and again near .891). The ends are now moved on
// each step's own frame before the glide, so every in-between frame is continuous.
import { expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { compile } from "../../../src/engine/pipeline";
import { Draw, cameraOf } from "../../../src/engine/render/svg";
import { allFixtureFences } from "../parse/fixtures";

const NUM = /-?\d*\.?\d+(?:e[-+]?\d+)?/g;
/** every arrow's end points (first and last pair of its line) at time t of the glide from step k-1 to k */
function ends(c: ReturnType<typeof compile>, plan: ReturnType<ReturnType<typeof compile>["plan"]>, k: number, t: number) {
  const html = renderToStaticMarkup(<Draw c={c} plan={plan} from={k - 1} to={k} t={t} cam={cameraOf(c, plan, k)} still={false} />);
  const out = new Map<string, number[]>();
  for (const m of html.matchAll(/data-key="(rel:[^"~]*)"[^>]*><path d="([^"]*)" class="stg-line/g)) { const n = m[2].match(NUM)!.map(Number); out.set(m[1], [n[0], n[1], n[n.length - 2], n[n.length - 1]]); }
  return out;
}

test("an arrow's ends move smoothly through a glide: no in-between frame jumps (replicas and failover, every step, 700 and 390)", () => {
  const c = compile(allFixtureFences().find((f) => f.id === "format/51-animation-replicas-and-failover#1")!.src);
  const rows: string[] = []; let pairs = 0;
  for (const w of [700, 390]) { const plan = c.plan(w);
    for (let k = 2; k < c.states.length; k++) {
      let prev = ends(c, plan, k, 0.001);
      for (let i = 1; i <= 200; i++) { const t = i / 200, now = ends(c, plan, k, Math.min(t, 0.999));
        for (const [key, e] of now) { const p = prev.get(key); if (!p) continue; pairs++;
          // the glide's own motion between two frames 1/200 apart is well under 2 px here; a snap was 4 px
          const jump = Math.max(Math.hypot(e[0] - p[0], e[1] - p[1]), Math.hypot(e[2] - p[2], e[3] - p[3]));
          if (jump > 2.5) rows.push(`w${w} step ${k - 1}->${k} t=${t.toFixed(3)} ${key}: ${jump.toFixed(1)} px`); }
        prev = now; }
    } }
  expect(pairs).toBeGreaterThan(100);
  expect(rows).toEqual([]);
}, 120000);
