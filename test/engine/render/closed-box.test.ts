import { expect, test } from "bun:test";
import { compile } from "../../../src/engine/pipeline";

test("a closed box conceals its descendants' words until opened, and closes again", () => {
  const c = compile({ body: `layout: graph
plain router [box closed]: router
  plain a: route A
  plain b [array]: first second
@step Overview
light router
@step Inside
zoom into router
@step Outside
zoom out`, line0: 1, fence: {}, roles: {}, format12: true });
  expect(c.problems).toEqual([]);
  for (const width of [356, 1178]) {
    const p = c.plan(width);
    const words = (step: number) => p.frame(step).flatMap((x) => x.k === "text" ? x.lines : x.k === "chip" ? [x.words] : []).join(" ");
    expect(words(1)).toBe("router");
    expect(words(2)).toContain("route A");
    expect(words(2)).toContain("first");
    expect(words(3)).toBe("router");
    expect(p.frame(1).some((x) => x.k === "box" && x.id === "a" && x.dim)).toBe(true);
  }
});

test("hidden-inside conceals descendants' shapes as well as their words", () => {
  const c = compile({ body: "layout: graph\nplain router [box hidden-inside]: router\n  plain a: route A\n@step Overview\nlight router", line0: 1, fence: {}, roles: {}, format12: true });
  expect(c.plan(356).frame(1).some((x) => "id" in x && x.id === "a")).toBe(false);
});
