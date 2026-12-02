import { expect, test } from "bun:test";
import { threeOf } from "../../../src/engine/render/three-host";
import type { Compiled } from "../../../src/engine/types";

const scene = (view: string, layout = "graph", inner: string[] = [], scenes: Record<string, unknown> = {}) =>
  ({ model: { view, layout, things: Object.fromEntries(inner.map((l, i) => [`t${i}`, { layout: l }])), scenes } }) as unknown as Compiled;

test("a host can offer 3D on a flat scene without opening it", () => {
  expect(threeOf(scene("2d"), "available")).toEqual({ want: true, only: false, auto: false });
  expect(threeOf(scene("2d", "layers"), "available").want).toBe(true);
  expect(threeOf(scene("2d", "free", ["array", "list"]), "available").want).toBe(true);
});
test("the host's available option opens authored 3D scenes flat too, except 3D-only", () => {
  expect(threeOf(scene("3d"), "available")).toEqual({ want: true, only: false, auto: false });
  expect(threeOf(scene("3d-only"), "available")).toEqual({ want: true, only: true, auto: true });
});
test("without a host option, authored views keep their defaults", () => {
  expect(threeOf(scene("2d"))).toEqual({ want: false, only: false, auto: false });
  expect(threeOf(scene("3d"))).toEqual({ want: true, only: false, auto: true });
});
// the 3D view draws things, relations and layer bands, not a layout's decor: a timeline's items, a sheet, lane chips,
// a grid's cells are decor, so the host option offers no 3D button there (an authored 3D fence keeps its own choice)
test("the available option offers 3D only on a scene the 3D view can draw", () => {
  for (const l of ["timeline", "sheet", "lanes", "grid", "tree", "map", "track"]) {
    expect(threeOf(scene("2d", l), "available").want).toBe(false);
    expect(threeOf(scene("2d", "graph", [l]), "available").want).toBe(false);
  }
  expect(threeOf(scene("2d", "graph", [], { s1: { layout: "timeline", things: {}, scenes: {} } }), "available").want).toBe(false);
  expect(threeOf(scene("3d", "timeline"), "available").want).toBe(true);
});
