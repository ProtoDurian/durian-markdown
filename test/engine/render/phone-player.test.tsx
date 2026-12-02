import { expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { compile } from "../../../src/engine/pipeline";
import { EngineStage } from "../../../src/engine/render/svg";
import { UI } from "../../../src/ui/ui";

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
