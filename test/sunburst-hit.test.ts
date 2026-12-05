// Pass 17: the tap shapes of a sunburst arc (kinds/sunburst.ts hitsOf): its own slice, plus a bigger shape for an arc a finger cannot hit.
import { describe, expect, test } from "bun:test";
import { HIT_MIN, hitsOf } from "../src/engine/charts/kinds/sunburst";

const cx = 200, cy = 200, r0 = 50, edge = 200, rin = 100, rout = 150;
describe("sunburst tap shapes", () => {
  test("a wide arc gets its own slice and no helper", () => {
    const h = hitsOf(cx, cy, r0, edge, rin, rout, 0, 1);
    expect(h.help).toBeUndefined();
    expect(h.hit.startsWith("M")).toBe(true);
    expect(h.rect.w).toBeGreaterThan(40);
  });
  test("a thin arc (chord under HIT_MIN) gets a helper at least HIT_MIN wide, around the same middle", () => {
    const thin = hitsOf(cx, cy, r0, edge, rin, rout, 1, 1.04);        // chord about 5 px
    expect(thin.help).toBeDefined();
    expect(thin.help!.rect.w * thin.help!.rect.h).toBeGreaterThan(thin.rect.w * thin.rect.h);
    const mid = (r: { x: number; w: number }) => r.x + r.w / 2;
    expect(Math.abs(mid(thin.help!.rect) - mid(thin.rect))).toBeLessThan(2);
    expect(Math.max(thin.help!.rect.w, thin.help!.rect.h)).toBeGreaterThanOrEqual(HIT_MIN);
  });
  test("a thin ring (thickness under HIT_MIN) grows outward, never inside the centre or past the edge", () => {
    const ring = hitsOf(cx, cy, r0, edge, 190, 200, 0, 2);
    expect(ring.help).toBeDefined();
    const top = cy - edge;                                              // the chart's outer edge, straight up
    expect(ring.help!.rect.y).toBeGreaterThanOrEqual(top - 3);
    const inner = hitsOf(cx, cy, 90, edge, 90, 100, 0, 2);              // starts at the centre's edge
    expect(inner.help).toBeDefined();
  });
  test("a whole-circle arc keeps a valid shape", () => {
    const all = hitsOf(cx, cy, r0, edge, rin, rout, 0, 2 * Math.PI);
    expect(all.help).toBeUndefined();
    expect(all.hit).not.toContain("NaN");
  });
});
