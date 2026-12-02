import { expect, test } from "bun:test";
import { storyCamera } from "../../../src/engine/render/camera";
import type { Rect } from "../../../src/engine/types";
import { compile } from "../../../src/engine/pipeline";
import { cameraOf, minWordPx } from "../../../src/engine/render/svg";

const inside = (a: Rect, b: Rect) => a.x <= b.x && a.x + a.w >= b.x + b.w && a.y <= b.y && a.y + a.h >= b.y + b.h;

test("an oversized touched box starts at its heading edge without shrinking its words", () => {
  const whole = { x: 0, y: 0, w: 1200, h: 800 }, view = { w: 356, h: 800 };
  const subject = { x: 600, y: 100, w: 440, h: 300 };
  const cam = storyCamera(2, whole, view, [subject], [subject]);
  expect(cam.w).toBe(view.w);
  expect(cam.x).toBeLessThanOrEqual(subject.x);
  expect(cam.x + cam.w).toBeGreaterThan(subject.x + 100);
  expect(storyCamera(2, whole, view, [subject], [subject])).toEqual(cam);
});

test("separate subjects wider than a phone pan to a whole subject rather than their empty midpoint", () => {
  const whole = { x: 0, y: 0, w: 1200, h: 800 }, view = { w: 356, h: 800 };
  const a = { x: 50, y: 100, w: 300, h: 200 }, b = { x: 850, y: 100, w: 300, h: 200 };
  const cam = storyCamera(2, whole, view, [a, b], [b, a]);
  expect(inside(cam, b)).toBe(true);
});

test("the compiled phone camera keeps wide templates readable on direct and repeated jumps at 390px", () => {
  const c = compile({ body: `layout: free
plain template [free]: template
  plain a pos=0,0: first
  plain b pos=12,0: last
plain cache pos=30,0: cache
@step Cache
light cache
@step Template
light template`, line0: 1, fence: {}, roles: {}, format12: true });
  expect(c.problems).toEqual([]);
  const plan = c.plan(356), r = plan.rects(2).template;
  expect(r.w).toBeGreaterThan(356);
  const cam = cameraOf(c, plan, 2);
  expect(inside(cam, plan.rects(2).a)).toBe(true);
  expect(minWordPx(c, plan, 2) * 356 / cam.w).toBeGreaterThanOrEqual(11);
  cameraOf(c, plan, 1);
  expect(cameraOf(c, plan, 2)).toEqual(cam);
});

test("a changed descendant takes priority over a touched oversized container", () => {
  const whole = { x: 0, y: 0, w: 1200, h: 800 }, view = { w: 356, h: 800 };
  const container = { x: 100, y: 100, w: 1000, h: 500 }, child = { x: 850, y: 200, w: 120, h: 80 };
  const cam = storyCamera(2, whole, view, [container, child], [container, child]);
  expect(inside(cam, child)).toBe(true);
  expect(cam.w).toBe(view.w);
});
