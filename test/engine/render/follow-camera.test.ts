import { expect, test } from "bun:test";
import { storyCamera } from "../../../src/engine/render/camera";
import type { Rect } from "../../../src/engine/types";

const inside = (a: Rect, b: Rect) => a.x <= b.x && a.x + a.w >= b.x + b.w && a.y <= b.y && a.y + a.h >= b.y + b.h;

test("an oversized touched box is fitted whole instead of clipping both of its edges", () => {
  const whole = { x: 0, y: 0, w: 1200, h: 800 }, view = { w: 356, h: 800 };
  const subject = { x: 600, y: 100, w: 440, h: 300 };
  const cam = storyCamera(2, whole, view, [subject], [subject]);
  expect(inside(cam, subject)).toBe(true);
  expect(storyCamera(2, whole, view, [subject], [subject])).toEqual(cam);
});

test("separate subjects wider than a phone pan to a whole subject rather than their empty midpoint", () => {
  const whole = { x: 0, y: 0, w: 1200, h: 800 }, view = { w: 356, h: 800 };
  const a = { x: 50, y: 100, w: 300, h: 200 }, b = { x: 850, y: 100, w: 300, h: 200 };
  const cam = storyCamera(2, whole, view, [a, b], [b, a]);
  expect(inside(cam, b)).toBe(true);
});
