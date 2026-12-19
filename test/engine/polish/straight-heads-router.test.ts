import { expect, test } from "bun:test";
import { headRoute } from "../../../src/core/route";
import { bezPath } from "../../../src/core/scene";
import { finishHeads, roundedPath } from "../../../src/engine/render/route";
import type { Prim } from "../../../src/engine/types";
import { headOf } from "../heads-scan";
import { pathPts, through } from "../lines-chips";

test("lengthening the graph's target approach keeps room for its reverse arrow too", () => {
  const a = { x: 0, y: 0, w: 40, h: 40, key: 1, kind: "box" }, b = { x: 100, y: 160, w: 40, h: 40, key: 2, kind: "box" };
  const g = headRoute({ id: "a<->b", a, b, words: [], shapes: [], back: true }, { sa: "b", sb: "t", oa: 0, ob: 0, m: 0.9 }, []);
  const d = bezPath(g);
  expect(headOf(d)!.run).toBeGreaterThanOrEqual(19.9);
  expect(headOf(d, true)!.run).toBeGreaterThanOrEqual(19.9);
  expect(g.P).toEqual({ x: 20, y: 43 }); expect(g.Q).toEqual({ x: 120, y: 157 });
});

test("finishing a two-headed render route preserves a straight approach at both fixed ports", () => {
  const a = { x: -5, y: -20, w: 10, h: 17 }, b = { x: 95, y: 113, w: 10, h: 20 };
  const p: Extract<Prim, { k: "path" }> = { k: "path", key: "rel:a<->b", role: null, arrow: "both", d: roundedPath([{ x: 0, y: 0 }, { x: 0, y: 90 }, { x: 100, y: 90 }, { x: 100, y: 110 }]) };
  const old = headOf(p.d)!, back = headOf(p.d, true)!;
  expect(old.run).toBeLessThan(20);
  finishHeads([p], [{ key: p.key, a, b }], false);
  expect(headOf(p.d)!.run).toBeGreaterThanOrEqual(19.9);
  expect(headOf(p.d, true)!.run).toBeGreaterThanOrEqual(19.9);
  expect(headOf(p.d)!.tip).toEqual(old.tip); expect(headOf(p.d, true)!.tip).toEqual(back.tip);
});

// pass 21: a short last leg now keeps 10 px straight by itself (its corner is tighter), so the barrier sits 5 px further
// out: room for more than 10 px but less than 20 (at 75 the only gain was a jog for 9 px; now no jog is worth it there)
test("a blocked approach uses the extra room that fits even when 20 px cannot fit", () => {
  const a = { x: 82, y: -23, w: 10, h: 20 }, b = { x: 103, y: 90, w: 10, h: 20 };
  const p: Extract<Prim, { k: "path" }> = { k: "path", key: "rel:a->b", role: null, arrow: "end", d: roundedPath([{ x: 87, y: 0 }, { x: 87, y: 100 }, { x: 100, y: 100 }]) };
  const barrier: Prim = { k: "path", key: "barrier", role: null, d: "M70 70L70 130" };
  const old = headOf(p.d)!;
  finishHeads([p, barrier], [{ key: p.key, a, b }], false);
  const head = headOf(p.d)!;
  expect(head.run).toBeGreaterThan(old.run + 0.5);
  expect(head.run).toBeLessThan(20);
  expect(head.tip).toEqual(old.tip);
  expect(through(pathPts(p.d), { x: 69, y: 70, w: 2, h: 60 }, 0)).toBe(false);
});
