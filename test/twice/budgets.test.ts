import { expect, test } from "bun:test";
import { parse } from "../../src/index";
import { currentBudget } from "../../src/core/budget";
import { corpus } from "./corpus";

for (const [kind, limits] of [
  ["chart", { maxPageEvalSteps: 1 }],
  ["stage", { maxPageAnimWork: 1 }],
] as const) test(`${kind}: exhaustion in the old document leaves the new document a fresh budget`, () => {
  const source = corpus().find(c => c.name === kind)!.source;
  const before = parse(source, { idPrefix: "dh-n-", engine: "old" });
  const spent = parse(source, { idPrefix: "dh-o-", engine: "old", limits });
  expect(spent.problems.some(p => p.level === "error")).toBe(true);
  expect(currentBudget()).toBe(null);
  expect(parse(source, { idPrefix: "dh-n-", engine: "old" })).toEqual(before);
});
