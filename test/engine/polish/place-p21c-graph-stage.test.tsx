// pass 21c (Kirin, ask 2, with ask 3: the Format page leaves look=classic for the stage look): every graph-layout scene of the fixtures
// drawn in the stage look keeps each renderer pill 2 px of clear ink from every card's border, every other line and its own line, its
// own line nearest (but the 0.11.1 list), at every phone width 280..440 and on desktop, every step (the classic look:
// place-p21c-graph.test.tsx)
import { afterAll, expect, test } from "bun:test";
import { beginDocument } from "../../../src/core/stage-budget";
import { compile } from "../../../src/engine/pipeline";
import { allFixtureFences } from "../parse/fixtures";
import { P21C_NEAREST_KNOWN, pillSweep } from "./clear-gap";
afterAll(() => beginDocument());
const scenes = allFixtureFences().flatMap((f) => { try { const c0 = compile(f.src); if ((c0.model as { layout?: string }).layout !== "graph") return [];
  return [{ f, c: compile({ ...f.src, fence: { ...f.src.fence, look: "stage" } }) }]; } catch { return []; } });

test("the scope: every graph-layout scene of the fixtures, in the stage look", () => {
  expect(scenes.length).toBeGreaterThanOrEqual(31);
  expect(scenes.every((x) => x.c.model.look === "stage" && (x.c.model as { layout?: string }).layout === "graph")).toBe(true);
});

for (const { f, c } of scenes) test(`${f.id} (stage, graph): every pill 2 px clear of every card, other line and its own line, nearest its own`, () => {
  const { rows } = pillSweep(c, (w) => { beginDocument(); return c.plan(w); }, P21C_NEAREST_KNOWN[f.id]);
  expect(rows).toEqual([]);
}, 300000);
