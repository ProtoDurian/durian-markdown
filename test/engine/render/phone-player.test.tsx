import { expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { compile } from "../../../src/engine/pipeline";
import { EngineStage } from "../../../src/engine/render/svg";
import { UI } from "../../../src/ui/ui";
import { readFileSync } from "node:fs";
import { compileScene } from "../../../src/core/scene";
import { narrowWins, phoneScene } from "../../../src/core/readable";

test("the interactive engine offers an All steps list with every step", () => {
  const c = compile({ body: "layout: graph\nplain cache: cache\n@step Read: read the cache\nlight cache\n@step Write: write the cache\ntext cache: stored", line0: 1, fence: {}, roles: {}, format12: true });
  const html = renderToStaticMarkup(<EngineStage compiled={c} ui={UI.en} />);
  expect(html).toContain('<details class="scn-steps">');
  expect(html).toContain("All steps");
  expect(html).toContain("read the cache");
  expect(html).toContain("write the cache");
  expect(html.match(/aria-current="step"/g)?.length).toBe(1);
});

test("a phone preserves a container's explicit column even when a relation crosses its boundary", () => {
  const c = compile({ body: `layout: graph
plain router [box] layout=column: router
  plain read: read from cache
  plain write: write to cache
plain cache: cache
read -> cache
@step Read
light router`, line0: 1, fence: {}, roles: {}, format12: true });
  expect(c.problems).toEqual([]);
  const r = c.plan(356).rects(1);
  expect(r.write.y).toBeGreaterThanOrEqual(r.read.y + r.read.h);
  expect(Math.abs(r.read.x + r.read.w / 2 - r.write.x - r.write.w / 2)).toBeLessThan(1);
  expect(r.router.w).toBeLessThanOrEqual(356);
});

test("a legacy phone scene that already fits keeps its measured geometry", () => {
  const text = readFileSync(new URL("../../../fixtures/format/55-animation-colour-families-the-way-a-diagram-uses-them.dh.md", import.meta.url), "utf8");
  const body = /```animation\n([\s\S]*?)```/.exec(text)![1];
  const c = compile({ body, line0: 1, fence: {}, roles: {}, format12: false });
  const source = JSON.parse(c.model.fence["graph-src"]);
  const wide = compileScene(source.head, source.steps, source.base, source.info);
  const phone = phoneScene(wide, narrowWins(wide, 356)) ?? wide;
  expect(phone.frames.every((f) => f.bounds.w <= 356 + 12)).toBe(true);
  const before = phone.frames[0].boxes, after = c.plan(356).rects(1);
  const first = before.find((b) => after[b.id])!;
  for (const b of before) {
    if (!after[b.id]) continue;
    expect(after[b.id].w).toBeCloseTo(b.w, 4);
    expect(after[b.id].h).toBeCloseTo(b.h, 4);
    expect(after[b.id].x - after[first.id].x).toBeCloseTo(b.x - first.x, 4);
    expect(after[b.id].y - after[first.id].y).toBeCloseTo(b.y - first.y, 4);
  }
});

test("a legacy phone column that would be clipped uses the compact column layout", () => {
  const body = 'group router "router" layout=column\nbox a "routeAReadFromSharedCache" in router\nbox b "routeBReadFromSharedCache" in router\nbox c "routeCReadFromSharedCache" in router\nbox cache "cache"\na -> cache\nb -> cache\nc -> cache\n@step Read\nhighlight router';
  const c = compile({ body, line0: 1, fence: {}, roles: {}, format12: false });
  const r = c.plan(356).rects(1);
  expect(r.b.y).toBeGreaterThanOrEqual(r.a.y + r.a.h);
  expect(r.c.y).toBeGreaterThanOrEqual(r.b.y + r.b.h);
  expect(r.router.w).toBeLessThanOrEqual(356);
});

// 0.8.1 gate: the service mesh (format 53) on a phone. Its old phone layout's boxes fit (about 211 px); only a side note's
// words reach past the phone, and the camera shows them. That is not a clipped column: it keeps its measured geometry.
test("a legacy phone scene whose boxes fit keeps its geometry though a note's words reach past the phone", () => {
  const text = readFileSync(new URL("../../../fixtures/format/53-animation-a-service-mesh.dh.md", import.meta.url), "utf8");
  const body = /```animation[^\n]*\n([\s\S]*?)```/.exec(text)![1];
  const c = compile({ body, line0: 1, fence: { layout: "row" }, roles: {}, format12: false });
  const source = JSON.parse(c.model.fence["graph-src"]);
  const wide = compileScene(source.head, source.steps, source.base, source.info);
  const phone = phoneScene(wide, narrowWins(wide, 356)) ?? wide;
  const before = phone.frames[0].boxes, after = c.plan(356).rects(1);
  const first = before.find((b) => after[b.id])!;
  for (const b of before) {
    if (!after[b.id]) continue;
    expect(after[b.id].w).toBeCloseTo(b.w, 4);
    expect(after[b.id].x - after[first.id].x).toBeCloseTo(b.x - first.x, 4);
    expect(after[b.id].y - after[first.id].y).toBeCloseTo(b.y - first.y, 4);
  }
});
