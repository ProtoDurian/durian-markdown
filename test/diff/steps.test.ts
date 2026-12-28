import { describe, expect, test } from "bun:test";
import { alignSteps, heldOf, stepTitlesOf, titleSim } from "../../src/diff/steps";

const ops = (a: string[], b: string[]) => alignSteps(a, b).map((r) => `${r.old ?? "-"}${r.new ?? "-"}${r.op[0]}`);

describe("alignSteps: the shared timeline of a split diff", () => {
  test("the same steps pair one to one", () => expect(ops(["A", "B", "C"], ["A", "B", "C"])).toEqual(["00s", "11s", "22s"]));
  test("one added in the middle: the old side has no step on that row", () => expect(ops(["Ask", "Hit"], ["Ask", "Miss", "Hit"])).toEqual(["00s", "-1a", "12s"]));
  test("one removed", () => expect(ops(["Ask", "Miss", "Hit"], ["Ask", "Hit"])).toEqual(["00s", "1-r", "21s"]));
  test("one renamed (words overlap 0.5 or more) pairs as changed", () => {
    expect(titleSim("The edge has no copy: a miss.", "The edge has no copy: a cache miss.")).toBeGreaterThanOrEqual(0.5);
    expect(ops(["Ask", "The edge has no copy: a miss.", "Hit"], ["Ask", "The edge has no copy: a cache miss.", "Hit"])).toEqual(["00s", "11c", "22s"]);
  });
  test("a renamed step and an added one together", () => expect(ops(["Ask the edge", "Edge miss"], ["Ask the edge now", "Warm the edge", "Edge miss"])).toEqual(["00c", "-1a", "12s"]));
  test("a step with a changed title that matches nothing is removed + added, not paired", () => expect(ops(["Ask", "Alpha beta"], ["Ask", "Gamma delta"])).toEqual(["00s", "1-r", "-1a"]));
  test("reordered steps: the longest common run pairs, the moved one is removed + added", () => expect(ops(["A", "B", "C"], ["B", "C", "A"])).toEqual(["0-r", "10s", "21s", "-2a"]));
  test("every title rewritten: pair by position, the longer side's extras stand alone", () => expect(ops(["Aa", "Bb"], ["Xx", "Yy", "Zz"])).toEqual(["00c", "11c", "-2a"]));
  test("every title rewritten, old longer", () => expect(ops(["Aa", "Bb", "Cc"], ["Xx"])).toEqual(["00c", "1-r", "2-r"]));
  test("one side has no steps", () => { expect(ops([], ["A", "B"])).toEqual(["-0a", "-1a"]); expect(ops(["A"], [])).toEqual(["0-r"]); });
  test("both have none", () => expect(alignSteps([], [])).toEqual([]));
  test("equal titles repeated pair in order", () => expect(ops(["A", "A", "B"], ["A", "B"])).toEqual(["00s", "1-r", "21s"]));
  test("every old and new step appears exactly once", () => {
    const o = ["a b", "c d", "e f g", "h"], n = ["a b x", "z", "e f g", "q r", "h"];
    const rows = alignSteps(o, n);
    expect(rows.flatMap((r) => (r.old == null ? [] : [r.old]))).toEqual([0, 1, 2, 3]);
    expect(rows.flatMap((r) => (r.new == null ? [] : [r.new]))).toEqual([0, 1, 2, 3, 4]);
  });
});

describe("heldOf: what each side shows on a row", () => {
  const rows = alignSteps(["Ask", "Hit"], ["Ask", "Miss", "Hit"]);   // 00 | -1 | 12
  test("own step when it has one", () => { expect(heldOf(rows, "old", 0)).toEqual({ step: 0, held: false }); expect(heldOf(rows, "new", 1)).toEqual({ step: 1, held: false }); });
  test("the side with no step holds its last one", () => { expect(heldOf(rows, "old", 1)).toEqual({ step: 0, held: true }); expect(heldOf(rows, "old", 2)).toEqual({ step: 1, held: false }); });
  test("a side whose first step comes later holds that first step", () => {
    const r = alignSteps(["B"], ["A", "B"]);
    expect(heldOf(r, "old", 0)).toEqual({ step: 0, held: true });
  });
  test("a side with no steps shows nothing; a row past the end is clamped", () => {
    expect(heldOf(alignSteps([], ["A"]), "old", 0)).toBeNull();
    expect(heldOf(rows, "new", 99)).toEqual({ step: 2, held: false });
    expect(heldOf([], "new", 0)).toBeNull();
  });
});

describe("stepTitlesOf", () => {
  test("animation and diagram blocks", () => expect(stepTitlesOf({ type: "animation", anim: { head: "box a", base: 1, steps: [{ title: "A", raw: "hide a", line: 2 }, { title: "B", raw: "", line: 4 }] } } as any)).toEqual(["The starting point.", "A", "B"]));
  test("a first step that changes nothing is the start itself", () => expect(stepTitlesOf({ type: "animation", anim: { head: "box a", base: 1, steps: [{ title: "A", raw: "", line: 2 }, { title: "B", raw: "hide a", line: 4 }] } } as any)).toEqual(["A", "B"]));
  test("a kit part with a steps list; a part with none is null", () => {
    expect(stepTitlesOf({ type: "x", steps: [{ title: "One" }, {}] } as any)).toEqual(["One", "Step 2"]);
    expect(stepTitlesOf({ type: "chart" } as any)).toBeNull();
    expect(stepTitlesOf({ type: "x", steps: [] } as any)).toBeNull();
    expect(stepTitlesOf(null)).toBeNull();
  });
});
