// 0.8.1 page weight: a map's land is drawn in 200+ region paths; each point was written in full ("L8269.4 6051.3"). A point is now
// the step from the one before ("l-11.4 3.1"), the same point to the tenth, so the land is drawn as before and weighs about half.
import { describe, expect, test } from "bun:test";
import { regionD } from "../src/parts/map/map-geo";
import { U } from "../src/parts/map/map-geo";
import { decodeRegions, WORLD } from "../src/parts/map/geo";
import { merc } from "../src/parts/map/model";
import { WORLD_DATA, WORLD_Q } from "../src/parts/map/geo-world";

const world = decodeRegions(WORLD_DATA, WORLD, WORLD_Q, 1e9)!;
/** the path as 0.8.0 wrote it: every point absolute, to the tenth */
const oldD = (poly: any): string => { const out: string[] = []; for (const p of poly) for (const ring of p) { ring.forEach(([lng, lat]: [number, number], i: number) => { const m = merc({ lat, lng }); out.push(`${i ? "L" : "M"}${(m.x * U).toFixed(1)} ${(m.y * U).toFixed(1)}`); }); out.push("Z"); } return out.join(""); };
/** the points a path draws: absolute M and L, or relative l after an M (what a browser does), one array per ring */
function points(d: string): number[][][] {
  const rings: number[][][] = []; let ring: number[][] = [], x = 0, y = 0;
  for (const m of d.matchAll(/([MLlZ])([^MLlZ]*)/g)) {
    const nums = (m[2].match(/-?\d*\.?\d+/g) ?? []).map(Number);
    if (m[1] === "Z") { rings.push(ring); ring = []; continue; }
    for (let i = 0; i < nums.length; i += 2) {
      if (m[1] === "l") { x += nums[i]; y += nums[i + 1]; } else { x = nums[i]; y = nums[i + 1]; }
      ring.push([x, y]);
    }
  }
  return rings;
}
describe("a map region's path", () => {
  const regions = [...world.entries()];
  test("the world has regions to measure", () => { expect(regions.length).toBeGreaterThan(150); });
  test("draws the same points as 0.8.0 wrote, to a ten-thousandth of a unit", () => {
    for (const [code, poly] of regions) {
      const a = points(oldD(poly)), b = points(regionD(poly));
      expect(b.length, code).toBe(a.length);
      a.forEach((ring, r) => { expect(b[r].length, code).toBe(ring.length); ring.forEach(([x, y], i) => { expect(Math.abs(b[r][i][0] - x), `${code} ${r}:${i}`).toBeLessThan(1e-4); expect(Math.abs(b[r][i][1] - y), `${code} ${r}:${i}`).toBeLessThan(1e-4); }); });
    }
  });
  test("weighs well under what 0.8.0 wrote", () => {
    let before = 0, after = 0;
    for (const [, poly] of regions) { before += oldD(poly).length; after += regionD(poly).length; }
    expect(after / before).toBeLessThan(0.62);
  });
});
