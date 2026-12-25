// B2 (pass 19): the writer sets each step's time. `pace 2s` on a step line is that step's motion length, `pace=1.2s` on the fence
// is the default of every step with no pace of its own; the words slow, normal and fast still work; a time out of range is an error.
import { describe, expect, test } from "bun:test";
import { compile } from "../../src/engine/pipeline";
import { stepMs } from "../../src/engine/render/svg";
import { paceOk, paceTime, paceText } from "../../src/core/pace";
import { print12 } from "../../src/engine/parse/print12";
import type { EngineSrc } from "../../src/engine/types";

const body = (extra = "") => `title: Pace
layout: graph
plain a [box]: A
plain b [box]: B
@step One: a shows.
show a
${extra}
@step Two: b shows.
show b
pace 2s
@step Three: a sends.
a -> b: hello
pace fast
@step Four: b is lit.
light b
`;
const src = (b: string, fence: Record<string, string> = {}): EngineSrc => ({ body: b, line0: 1, fence, roles: {}, format12: true });

describe("pace takes a time", () => {
  test("the time helpers", () => {
    expect([paceTime("1.5s"), paceTime("800ms"), paceTime("2 s"), paceTime("slow"), paceTime("")]).toEqual([1500, 800, 2000, null, null]);
    expect([paceOk("slow"), paceOk("0.1s"), paceOk("30s"), paceOk("1.2s"), paceOk("quick")]).toEqual([true, false, false, true, false]);
    expect([paceText(1500), paceText(800), paceText(2000)]).toEqual(["1.5s", "800ms", "2s"]);
  });
  test("a step's own time is its motion length, the words still scale the usual one", () => {
    const c = compile(src(body()));
    expect(c.problems.filter((p) => !p.warn)).toEqual([]);
    expect(c.motions[2].ms).toBe(2000);
    expect(stepMs(c, 2)).toBe(2000);
    expect(c.motions[3].ms).toBeUndefined();
    expect(stepMs(c, 3)).toBe(1500 * 0.55); // fast: the word scales the usual length of a step with a send
    expect(stepMs(c, 1)).toBe(850);
  });
  test("the fence's time is the default of the steps that have none; a step's own pace wins", () => {
    const c = compile(src(body(), { pace: "1.2s" }));
    expect(c.problems.filter((p) => !p.warn)).toEqual([]);
    expect(stepMs(c, 1)).toBe(1200);
    expect(stepMs(c, 2)).toBe(2000);
    expect(stepMs(c, 3)).toBe(1500 * 0.55); // `pace fast` on the step replaces the fence's time
    expect(stepMs(c, 4)).toBe(1200);
  });
  test("a time out of range or not a time is an error that names the way to write it", () => {
    const c = compile(src(body("pace 50ms")));
    const msgs = c.problems.filter((p) => !p.warn).map((p) => p.msg);
    expect(msgs.some((m) => /0\.2s to 20s/.test(m))).toBe(true);
    const d = compile(src(body("pace quick")));
    expect(d.problems.some((p) => !p.warn && /slow, normal or fast, or a time/.test(p.msg))).toBe(true);
  });
  test("a time round-trips through the printed form", () => {
    const c = compile(src(body()));
    const printed = print12(c.model);
    expect(printed).toContain("pace 2s");
  });
});
