// Pass 21k: an animation stage has its final height from the first paint (svg.tsx stageBands, ui/hold.ts). The server writes the
// box's height for every width; the live box is width * view.h / view.w of the plan it lays out at that width (boxAspect).
// The browser half (the server HTML against the woken stage, every width) is test/first-paint-final-browser.test.ts.
import { expect, test } from "bun:test";
import React from "react";
import { renderToString } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "../src/index";
import { DhDocument } from "../src/react/index";
import { TurnContext } from "../src/react/hydrate";
import { tryEngine } from "../src/engine/bridge";
import { boxAspect, stageBands } from "../src/engine/render/svg";
import { THREE_H } from "../src/engine/render/three-host";
import { SSR_W, screenPlanWidth } from "../src/ui/stage";
import { LADDER, holdAt } from "../src/ui/hold";

const fixture = (name: string) => readFileSync(join(import.meta.dir, "../fixtures/format", name + ".dh.md"), "utf8");
const FILES = ["47-animation-the-engine", "53-animation-a-service-mesh", "62-animation-one-thing-splits-travels-and-merges", "65-3d-kubernetes-cluster-to-container", "72-3d-a-2d-scene-unchanged"];
function stages(md: string) {
  const out: NonNullable<ReturnType<typeof tryEngine>["c"]>[] = [];
  const walk = (x: unknown) => { if (!x || typeof x !== "object") return; const o = x as Record<string, unknown>; if (o.type === "animation") { const t = tryEngine(o as never); if (t.c) out.push(t.c); } for (const v of Object.values(o)) walk(v); };
  walk(parse(md)); return out;
}

test("the plan the client picks changes only at ladder widths (a band's plan is the same all through it)", () => {
  let last = screenPlanWidth(1);
  for (let w = 2; w <= 2400; w++) { const p = screenPlanWidth(w); if (p !== last) expect([...LADDER] as number[]).toContain(w); last = p; }
  // and the box is never more than 4 px narrower than its drawing: those two widths of each plan are on it too
  for (const W of SSR_W) {
    let from = 0; while (screenPlanWidth(from) !== W) from++; if (W === SSR_W[0]) from = 0; // the narrowest plan serves every box below
    if (from < W) expect([...LADDER] as number[]).toContain(W);
    if (from < W - 4) expect([...LADDER] as number[]).toContain(W - 4);
  }
});

for (const name of FILES) {
  test(`${name}: the held height is the live box's height at every width`, () => {
    const list = stages(fixture(name)); expect(list.length).toBeGreaterThan(0);
    for (const c of list) {
      const bands = stageBands(c, { animation3d: undefined, static: true }); // 2D whatever the fence says: the live 2D box
      // the live box is as tall as its drawing: max(cw, min(W, cw + 4)) wide (svg.tsx Draw's style) times the plan's height over its width
      for (let cw = 200; cw <= 1500; cw += 0.5) { const W = screenPlanWidth(cw); expect(holdAt(bands, cw)).toBeCloseTo(Math.max(cw, Math.min(W, cw + 4)) * boxAspect(c, c.plan(W)), 1); } // b is written to 5 decimals: under 0.01 px at 1500
    }
  });
}

test("a scene that opens in 3D holds the 3D box's height; a still one holds its 2D plan's", () => {
  const [c] = stages(fixture("65-3d-kubernetes-cluster-to-container"));
  const b3 = stageBands(c);
  expect(b3).toEqual([{ from: 0, a: THREE_H, b: 0 }]);
  expect(holdAt(b3, 360, { vh: 800 })).toBe(560);
  expect(holdAt(b3, 1280, { vh: 1200 })).toBe(620);
  const b2 = stageBands(c, { static: true });
  expect(b2.length).toBeGreaterThan(1);
});

test("the server HTML carries the bands on the box and marks the screen plans (not the print plan) as held", () => {
  const html = renderToString(React.createElement(TurnContext.Provider, { value: null }, React.createElement(DhDocument, { doc: parse(fixture("47-animation-the-engine")) })));
  expect(html).toMatch(/<div class="stg-box-wrap"[^>]*style="[^"]*--dh-b0:/);
  expect(html.match(/eng-plan-ssr dh-var/g)?.length).toBe(6);
  expect(html).toMatch(/eng-plan-ssr" data-ew="620" data-print/);
});

test("a 3D scene's server HTML draws the 3D hint and the 3D button (they are in the client's final layout)", () => {
  const html = renderToString(React.createElement(TurnContext.Provider, { value: null }, React.createElement(DhDocument, { doc: parse(fixture("68-3d-a-message-through-a-router-in-segments")) })));
  expect(html).toContain("scn-mode");
  expect(html).not.toContain("eng-hint-wide");
});
