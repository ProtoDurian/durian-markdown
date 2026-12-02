import { expect, test } from "bun:test";
import { threeOf } from "../../../src/engine/render/three-host";
import type { Compiled } from "../../../src/engine/types";

const scene = (view: string) => ({ model: { view } }) as Compiled;

test("a host can offer 3D on a flat scene without opening it", () => {
  expect(threeOf(scene("2d"), "available")).toEqual({ want: true, only: false, auto: false });
});
test("the host's available option opens authored 3D scenes flat too, except 3D-only", () => {
  expect(threeOf(scene("3d"), "available")).toEqual({ want: true, only: false, auto: false });
  expect(threeOf(scene("3d-only"), "available")).toEqual({ want: true, only: true, auto: true });
});
test("without a host option, authored views keep their defaults", () => {
  expect(threeOf(scene("2d"))).toEqual({ want: false, only: false, auto: false });
  expect(threeOf(scene("3d"))).toEqual({ want: true, only: false, auto: true });
});
