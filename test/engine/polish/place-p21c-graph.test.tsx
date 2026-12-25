// pass 21c (Kirin, ask 2: "line still overlays"): the Format page's "Static: the same scene live and still" (graph layout, look=classic)
// drew its "GET /" and "SELECT" pills with their own arrow along the bottom edge on desktop: the first spot above a level line put
// the pill's bottom edge on the line's middle (-1.6 px of clear ink), and pass 21b's rule left a pill's own line out. Every renderer
// pill of the classic look (graph and layers layouts) keeps 2 px of clear ink from every card's border, every other line and its
// own line, and its own line is its nearest (but the 0.11.1 list); at every phone width 280..440 and on desktop, every step.
// (The stage look over the same graph scenes: place-p21c-graph-stage.test.tsx.)
import { afterAll, expect, test } from "bun:test";
import { beginDocument } from "../../../src/core/stage-budget";
import { compile } from "../../../src/engine/pipeline";
import { allFixtureFences } from "../parse/fixtures";
import { ownHits, P21C_NEAREST_KNOWN, pillSweep } from "./clear-gap";
afterAll(() => beginDocument());
const scenes = allFixtureFences().flatMap((f) => { try { const c = compile(f.src); return c.model.look === "classic" || (c.model as { layout?: string }).layout === "graph" ? [{ f, c }] : []; } catch { return []; } });

test("the scope: every classic-look scene (graph and layers layouts) of the fixtures", () => {
  expect(scenes.length).toBeGreaterThanOrEqual(38);
  expect(new Set(scenes.map((x) => (x.c.model as { layout?: string }).layout))).toEqual(new Set(["graph", "layers"]));
});

test("Kirin's case: \"GET /\" and \"SELECT\" keep 2 px of clear ink off their own arrow at 1378 px", () => {
  const c = compile(allFixtureFences().find((x) => x.id === "format/81-static-live-and-still#1")!.src);
  beginDocument(); const plan = c.plan(1378);
  expect([2, 3].flatMap((k) => ownHits(c, plan, k, 1378))).toEqual([]);
});

for (const { f, c } of scenes) test(`${f.id} (classic, ${(c.model as { layout?: string }).layout}): every pill 2 px clear of every card, other line and its own line, nearest its own`, () => {
  const { rows } = pillSweep(c, (w) => { beginDocument(); return c.plan(w); }, P21C_NEAREST_KNOWN[f.id]);
  expect(rows).toEqual([]);
}, 300000);
