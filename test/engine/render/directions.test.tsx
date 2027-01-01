// 0.14.0: columns that stay columns on a phone (`phone: columns`), a line lit with a word (`light a.1: changed`), a quiet arrow
// (`a -> b (quiet): same`). SPEC.md section 6.16, "Two directions, and what changed".
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { compile, compilePlayer } from "../../../src/engine/pipeline";
import { cameraOf, Draw, frameOf, marksWhen, stepTiming, textBox, tweenFrames } from "../../../src/engine/render/svg";
import { llm } from "../../../src/engine/core/llm";
import { print12 } from "../../../src/engine/parse/print12";
import { layoutFindings } from "../../../src/engine/core/check-layout";
import { wiresOffTags } from "../../../src/engine/layouts/lanes/off-tags";
import { pathPts } from "../../../src/engine/layouts/lanes/wire-pts";
import { litLines } from "../../../src/engine/render/line-light";
import type { Compiled, EngineSrc, Prim, Rect, StepState } from "../../../src/engine/types";

const src = (body: string): EngineSrc => ({ body, line0: 1, fence: {}, roles: { p: 2, s: 1, d: 4, n: 0 }, format12: true });
/** the story as its player shows it: step 1 is the start, the writer's steps come after it */
const ok = (body: string): Compiled => { const c = compile(src(body)); expect(c.problems.filter((p) => !p.warn)).toEqual([]); return compilePlayer(c, src(body)); };
const HEAD = (flag = "phone: columns\n") => `title: Two directions\nalign: top\n${flag}## This year\nn base: Plan | Mon: maths | Tue: art\np mine: My copy | Mon: maths | Tue: chess\n## Next year\ns next: New plan | Mon: music | Tue: art\nd both: Together | ? | ?\n`;
const STORY = "base -> mine: my notes\nbase -> next: new year\n@step Monday: Only the new plan differs.\nclear\nlight base.1,mine.1,next.1\nlight next.1: changed\nbase -> next: changed\nbase -> mine (quiet): same\nthen\nnext -> both: music\n@step Tuesday: Only my copy differs.\nclear\nlight mine.2: changed\nlight base.2,mine.2,next.2\nbase -> mine: changed\nbase -> next (quiet): same";
const meets = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const mid = (r: Rect) => [r.x + r.w / 2, r.y + r.h / 2];
const rect = (f: Prim[], key: string) => (f.find((p) => p.key === key) as Extract<Prim, { k: "rect" }> | undefined)?.rect;

describe("phone: columns", () => {
  for (const w of [300, 328, 356, 414, 730, 1178]) test(`${w} px: right stays right, down stays down, in every step`, () => {
    const c = ok(HEAD() + STORY), plan = c.plan(w);
    for (let k = 0; k < c.states.length; k++) {
      const { base, mine, next, both } = plan.rects(k);
      expect(next.x).toBeGreaterThan(base.x + base.w); expect(Math.abs(next.y - base.y)).toBeLessThan(1);
      expect(mine.y).toBeGreaterThan(base.y + base.h); expect(Math.abs(mid(mine)[0] - mid(base)[0])).toBeLessThan(1);
      expect(mid(both)[0]).toBeGreaterThan(mid(mine)[0]); expect(mid(both)[1]).toBeGreaterThan(mid(next)[1]);
      for (const r of [base, mine, next, both]) { expect(r.x).toBeGreaterThanOrEqual(0); expect(r.x + r.w).toBeLessThanOrEqual(w); }
      // the words of an arrow stand whole beside it: on no box, and never as a number under the picture
      expect(plan.key?.(k) ?? []).toEqual([]);
      const chips = plan.frame(k).filter((p) => p.k === "rect" && /stg-chip/.test(p.cls ?? "")) as Extract<Prim, { k: "rect" }>[];
      for (const q of chips) for (const r of [base, mine, next, both]) expect(meets(q.rect, r)).toBe(false);
    }
    expect(plan.problems).toEqual([]);
  });
  test("without the word a phone keeps its old form: a column becomes a row", () => {
    const { base, mine, next } = ok(HEAD("") + STORY).plan(356).rects(0);
    expect(mine.x).toBeGreaterThan(base.x + base.w); expect(next.y).toBeGreaterThan(base.y + base.h);
  });
  test("on a wide page it changes nothing", () => { expect(ok(HEAD() + STORY).plan(1000).frame(1)).toEqual(ok(HEAD("") + STORY).plan(1000).frame(1)); });
  test("an arrow whose words have no room beside it: the columns stay, the words are a number with a key, and a warning says so", () => {
    const body = (words: string) => `phone: columns\nalign: top\n## One\np a: A\ns b: B\n## Two\np c: C\ns d: D\n@step Go: x\na -> b: ${words}`;
    for (const w of [300, 356]) {
      const far = ok(body("the vertical direction means the copy with several extra words")).plan(w); expect(far.problems.map((p) => [p.warn, /phone: columns: at \d+ px the words of an arrow \("the vertical/.test(p.msg)])).toEqual([[true, true]]);
      expect(far.rects(1).c.y).toBe(far.rects(1).a.y); expect(far.key?.(2)).toEqual([{ n: 1, s: "the vertical direction means the copy with several extra words" }]);
      const near = ok(body("my notes")).plan(w); expect(near.problems).toEqual([]); expect(near.rects(1).c.y).toBe(near.rects(1).a.y); expect(near.key?.(2) ?? []).toEqual([]);
    }
  });
  test("two arrows of a step with the same words: the columns stand further apart, and both keep their words", () => {
    const c = ok("align: top\nphone: columns\n## Kept\nn a: Shelf | red books: 4\np b: List | red books: 3\n## People\ns c: Reader | asks for more\nd d: Helper | brings them\n@step All: x\na -> c: 5 now\nthen\nc -> b: 5 now");
    for (const w of [340, 356, 414]) { const p = c.plan(w); expect(p.problems).toEqual([]); expect(p.key?.(2) ?? []).toEqual([]); expect(p.rects(1).c.y).toBe(p.rects(1).a.y); }
  });
  test("words too long for a phone's column: the old form, and a warning that says so", () => {
    const c = ok(HEAD().replace("Tue: chess", "internationalizationandmuchmoreinoneword") + STORY), plan = c.plan(356), { base, next } = plan.rects(0);
    expect(next.y).toBeGreaterThan(base.y + base.h);
    expect(plan.problems.map((p) => [p.warn, /phone: columns: at 356 px/.test(p.msg)])).toEqual([[true, true]]);
    expect(c.plan(1000).problems).toEqual([]);
  });
  test("any other value is refused", () => { const c = compile(src(HEAD("phone: rows\n") + STORY)); c.plan(356); expect(c.problems.some((p) => !p.warn && /"phone: columns" keeps the columns/.test(p.msg))).toBe(true); });
});

describe("a line lit with a word", () => {
  for (const w of [300, 356, 1000]) test(`${w} px: one strong row with its word, the others weak, in either order of the lines`, () => {
    const c = ok(HEAD() + STORY), plan = c.plan(w);
    for (const [k, strong] of [[2, "next.1"], [3, "mine.2"]] as const) {
      const f = plan.frame(k), n = strong.split(".")[1], cls = (id: string) => f.find((p) => p.key === `t:${id}:lit${n}`)?.cls ?? "";
      for (const id of ["base", "mine", "next"]) { expect(cls(id)).toContain("eng-line-lit"); expect(cls(id).includes("eng-line-strong")).toBe(strong === `${id}.${n}`); }
      const [id] = strong.split("."), tag = rect(f, `t:${id}:tag${n}`)!, word = f.find((p) => p.key === `t:${id}:tag${n}:w`);
      expect(word?.k === "text" && word.lines).toEqual(["changed"]);
      expect(f.filter((p) => /:tag\d+$/.test(p.key)).length).toBe(1);
      expect(tag.x).toBeGreaterThanOrEqual(0); expect(tag.x + tag.w).toBeLessThanOrEqual(w);
      // the tag covers no words, and no other box
      for (const p of f) if (p.k === "text" && p !== word) for (const b of p.lines.map((l, i) => textBox({ ...p, lines: [l], runs: undefined, y: p.y + i * 16 }, plan.phone))) expect(meets(tag, b)).toBe(false);
      for (const [o, r] of Object.entries(plan.rects(k))) if (o !== id) expect(meets(tag, r)).toBe(false);
    }
  });
  test("nothing moves in a step, and a wide page's boxes stand as without the word", () => {
    const with_ = ok(HEAD() + STORY), none = ok(HEAD() + STORY.replaceAll(/^light \w+\.\d: changed\n/gm, ""));
    for (const k of [1, 2, 3]) { expect(with_.plan(356).rects(k)).toEqual(with_.plan(356).rects(0)); expect(with_.plan(1000).rects(k)).toEqual(none.plan(1000).rects(k)); }
  });
  test("the word stands right of its line in every step, never over a name and never at the left", () => {
    for (const w of [356, 1000]) for (const [k, id, n] of [[2, "next", 1], [3, "mine", 2]] as const) {
      const f = ok(HEAD() + STORY).plan(w).frame(k), row = rect(f, `t:${id}:lit${n}`)!, tag = rect(f, `t:${id}:tag${n}`)!;
      expect(tag.x).toBeCloseTo(row.x + row.w + 1, 1); expect(Math.abs(mid(tag)[1] - mid(row)[1])).toBeLessThan(1);
    }
  });
  test("a box too narrow for the word: it stands at the foot, once for several lines", () => {
    const f = ok("layout: graph\np a: Kettle | full of water\ns b: Cup of tea | empty and clean | cold\na -> b\n@step Pour: x\nlight b.1,b.2: changed since yesterday").plan(300).frame(2), tags = f.filter((p) => /^t:b:tag\d$/.test(p.key)) as Extract<Prim, { k: "rect" }>[], box = (f.find((p) => p.key === "t:b") as Extract<Prim, { k: "box" }>).rect;
    if (tags.length === 1) expect(tags[0].rect.y).toBeGreaterThan(box.y + box.h - 10); else expect(tags.length).toBe(2);
  });
  test("long words of two lines: each whole in a row of its own at the foot, on nothing, and the picture is high enough in every step", () => {
    const body = "layout: graph\np a: Kettle | full of water\ns b: Cup of tea | empty and clean | cold\na -> b\n@step Pour: x\nlight b.1: the initial unexpected state\nlight b.2: the final unexpected state\n@step Wait: y";
    for (const w of [300, 356, 1000]) {
      const plan = ok(body).plan(w), f = plan.frame(2), a = rect(f, "t:b:tag1")!, b = rect(f, "t:b:tag2")!, side = Math.max(0, w - plan.w) / 2;
      expect(meets(a, b)).toBe(false); expect(plan.problems).toEqual([]);
      for (const t of [a, b]) { expect(t.x).toBeGreaterThanOrEqual(-side); expect(t.x + t.w).toBeLessThanOrEqual(plan.w + side); expect(t.y + t.h).toBeLessThanOrEqual(plan.h); expect(meets(t, plan.rects(2).a)).toBe(false); }
      expect(f.filter((p) => p.k === "text" && /^t:b:tag\d:w$/.test(p.key)).map((p) => (p as Extract<Prim, { k: "text" }>).lines[0])).toEqual(["the initial unexpected state", "the final unexpected state"]);
    }
  });
  test("the view that goes close to a small graph holds the words outside the boxes too", () => {
    const c = ok("layout: graph\np a: Kettle | full of water\ns b: Cup of tea | empty and clean | cold\na -> b\n@step Pour: x\nlight b.1: the initial unexpected state");
    for (const w of [356, 800, 1178]) { const plan = c.plan(w), t = rect(plan.frame(2), "t:b:tag1")!, cam = cameraOf(c, plan, 2); expect(t.x).toBeGreaterThanOrEqual(cam.x); expect(t.x + t.w).toBeLessThanOrEqual(cam.x + cam.w); expect(t.y + t.h).toBeLessThanOrEqual(cam.y + cam.h); }
  });
  test("long words in two boxes side by side: each stays under its own box, on nothing, with a warning", () => {
    const body = (x: string, y: string) => `phone: columns\nalign: top\n## One\np a: A | one\n## Two\ns c: C | one\n@step Go: x\nlight a.1: ${x}\nlight c.1: ${y}`;
    for (const w of [300, 356, 1000]) for (const n of [1, 2, 4, 8]) {
      const plan = ok(body("long words ".repeat(n).trim(), "other words ".repeat(n).trim())).plan(w), f = plan.frame(2), r = plan.rects(2), a = rect(f, "t:a:tag1"), c = rect(f, "t:c:tag1");
      if (a && c) expect(meets(a, c)).toBe(false); if (a) expect(meets(a, r.c)).toBe(false); if (c) expect(meets(c, r.a)).toBe(false);
      const whole = (id: string, words: string) => f.some((p) => p.k === "text" && p.key === `t:${id}:tag1:w` && p.lines[0] === words);
      for (const [id, words] of [["a", "long words ".repeat(n).trim()], ["c", "other words ".repeat(n).trim()]]) expect(plan.problems.some((p) => p.msg.startsWith(`light ${id}.1:`))).toBe(!whole(id, words));
    }
  });
  test("a box inside another box: its word stands beside the line, the outer box is no obstacle", () => {
    const c = ok("phone: columns\n## A\nn out [group]: Outside\n  p in1: Check | chip | scratch\n## B\ns b: Copy | chip\n@step One: x\nlight in1.2: new");
    for (const w of [356, 1000]) { const plan = c.plan(w), f = plan.frame(2); expect(plan.problems).toEqual([]); const row = rect(f, "t:in1:lit2")!, tag = rect(f, "t:in1:tag2")!; expect(tag.x).toBeCloseTo(row.x + row.w + 1, 1); expect(Math.abs(mid(tag)[1] - mid(row)[1])).toBeLessThan(1); }
  });
  test("no free place at all: the word is left out and the check says so, the line keeps its dark ground", () => {
    const boxes: Prim[] = ["x", "y"].map((id, i) => ({ k: "box", key: `t:${id}`, id, rect: { x: 0, y: i * 44, w: 80, h: 40 }, shape: "box", role: null }) as unknown as Prim), words = { k: "text", key: "t:x:lines", x: 8, y: 30, lines: ["one"], font: "sub", anchor: "start" } as unknown as Prim, said: string[] = [];
    const m = compile(src("## A\np x: X | one\ns y: Y")).model, out = litLines([...boxes, words], m, { things: { x: {}, y: {} } } as unknown as StepState, [{ k: "light", ids: ["x.1"], note: "a long word for it", beat: 0 }], { w: 80 }, (id, line) => said.push(`${id}.${line}`));
    expect(out.some((p) => p.key === "t:x:lit1")).toBe(true); expect(out.some((p) => /:tag1/.test(p.key))).toBe(false); expect(said).toEqual(["x.1"]);
  });
  test("a word beside a short line is not over the longer line next to it: the check stays quiet", () => {
    const c = ok("layout: graph\np a: Kettle | full of water\ns b: Cup of tea | empty and clean | cold\na -> b\n@step Pour: x\nlight b.2: changed"), said = layoutFindings(c); expect(said.filter((f) => /overlap/.test(f.msg))).toEqual([]);
  });
  test("words that fit nowhere are cut, on nothing, and the check says so", () => {
    const plan = ok(`layout: graph\np a: Kettle | full\ns b: Cup | cold\na -> b\n@step Pour: x\nlight b.1: ${"very long words ".repeat(5).trim()}`).plan(300), t = rect(plan.frame(2), "t:b:tag1")!, side = (300 - plan.w) / 2;
    expect(t.x).toBeGreaterThanOrEqual(-side); expect(t.x + t.w).toBeLessThanOrEqual(plan.w + side); expect(plan.problems.map((p) => [p.warn, /do not fit beside the line or under the box/.test(p.msg)])).toEqual([[true, true]]);
  });
  test("an LLM reads which line, what it says and the word", () => { expect(ok(HEAD() + STORY).llm()).toMatch(/Lit: next\.1 \(Mon: music\) \(changed\)/); });
  test("a line in a tone (`(warn) words`) can be lit with a word in the step that writes it, in either order", () => {
    for (const st of ["light both.2: conflict\ntext both: maths | (warn) art or chess?", "text both: maths | (warn) art or chess?\nlight both.2: conflict", "base -> next: new\nthen\ntext both: maths | (warn) art or chess?\nlight both.2: conflict"]) for (const w of [356, 1000]) {
      const f = ok(`${HEAD()}@step Both: Two answers.\n${st}`).plan(w).frame(2); expect(rect(f, "t:both:lit2")).toBeDefined(); expect(rect(f, "t:both:tag2")).toBeDefined();
    }
  });
  test("two strong lines under each other keep a word each", () => { const f = ok(`${HEAD()}@step Two: Both lines.\nlight next.1,next.2: changed`).plan(356).frame(2), a = rect(f, "t:next:tag1")!, b = rect(f, "t:next:tag2")!; expect(meets(a, b)).toBe(false); });
  test("it works in a graph too", () => { const f = ok("layout: graph\np a: Kettle | full | cold\ns b: Cup | empty\na -> b\n@step Pour: Into the cup.\ntext b: full\nlight b.1: changed").plan(356).frame(2); expect(rect(f, "t:b:tag1")).toBeDefined(); expect(meets(rect(f, "t:b:tag1")!, rect(f, "t:b:lit1")!)).toBe(false); });
});

describe("a quiet arrow", () => {
  const path = (c: Compiled, k: number, id: string) => c.plan(1000).frame(k).find((p) => p.key === `rel:${id}`) as Extract<Prim, { k: "path" }>;
  test("thin and pale, its words not lit; the loud one beside it as ever", () => {
    const c = ok(HEAD() + STORY);
    expect(path(c, 2, "base->mine").cls).toContain("eng-quiet"); expect(path(c, 2, "base->mine").width).toBeUndefined();
    expect(path(c, 2, "base->next").cls ?? "").not.toContain("eng-quiet"); expect(path(c, 2, "base->next").width).toBe("hot");
    const chips = c.plan(1000).frame(2).filter((p) => p.k === "rect" && /stg-chip/.test(p.cls ?? "")); expect(chips.map((p) => /stg-hot/.test(p.cls ?? "")).sort()).toEqual([false, true, true]);
  });
  test("written again without the word it is loud again", () => { const c = ok(HEAD() + STORY); expect(path(c, 3, "base->mine").cls ?? "").not.toContain("eng-quiet"); expect(path(c, 3, "base->next").cls).toContain("eng-quiet"); });
  test("it carries no dot", () => {
    const at = (body: string) => { const c = ok(body); return renderToStaticMarkup(<Draw c={c} plan={c.plan(1000)} from={1} to={2} t={0.5} still={false} cam={{ x: 0, y: 0, w: 1000, h: 300 }} />); };
    const b = "## A\nn a: A\n## B\ns b: B\n@step One: x\na -> b: word"; expect(at(b)).toContain("dot:a->b".replace(">", "&gt;")); expect(at(b.replace("b: word", "b (quiet): word"))).not.toContain("dot:a-&gt;b");
  });
  test("refused in the setup, and a page's own role of that name wins", () => {
    expect(compile(src("## A\nn a: A\n## B\ns b: B\na -> b (quiet): x")).problems.some((p) => !p.warn && /\(quiet\) is for an arrow in a step/.test(p.msg))).toBe(true);
    const c = compile({ ...src("## A\nn a: A\n## B\ns b: B\n@step One: x\na -> b (quiet): x"), roles: { n: 0, s: 1, quiet: 5 } }); expect(c.model.steps[0].facts[0]).toMatchObject({ role: "quiet" });
  });
  test("the page is written back with the new words", () => { const out = print12(compile(src(HEAD() + STORY)).model); for (const s of ["phone: columns", "base -> mine (quiet): same", "light next.1: changed"]) expect(out).toContain(s); });
});

describe("words: stay", () => {
  const body = (flag: string) => `${flag}phone: columns\nalign: top\n## A\np a: One\np b: Two\n## B\nn c: Three\ns d: Four\n@step First: x\na -> b: hour 1\n@step Second: x\nb -> d: hour 2\n@step Third: x\na -> b: again\n@step Last: x\nclear\nc -> d: end`;
  const graph = (flag: string) => `layout: graph\n${flag}p a: One\np b: Two\ns d: Four\n@step First: x\na -> b: hour 1\n@step Second: x\nb -> d: hour 2\n@step Third: x\na -> b: again\n@step Last: x\nclear\nb -> d: end`;
  const seen = (c: Compiled, w: number, k: number) => { const html = renderToStaticMarkup(<Draw c={c} plan={c.plan(w)} from={k} to={k} t={1} still={false} cam={cameraOf(c, c.plan(w), k)} />); return ["hour 1", "hour 2", "again", "end"].filter((x) => html.includes(">" + x + "<")); };
  for (const [name, make] of [["columns", body], ["a graph", graph]] as const) for (const w of [356, 1000]) {
    test(`${name}, ${w} px: an arrow's words stay until clear or until it says something else`, () => { const c = ok(make("words: stay\n")); expect([2, 3, 4, 5].map((k) => seen(c, w, k))).toEqual([["hour 1"], ["hour 1", "hour 2"], ["hour 2", "again"], ["end"]]); });
    test(`${name}, ${w} px: without the word, in their own step only, as ever`, () => { const c = ok(make("")); expect([2, 3, 4, 5].map((k) => seen(c, w, k))).toEqual([["hour 1"], ["hour 2"], ["again"], ["end"]]); });
  }
  test("the words of an earlier step are not lit", () => { const chips = ok(body("words: stay\n")).plan(356).frame(3).filter((p) => p.k === "rect" && /stg-chip/.test(p.cls ?? "")); expect(chips.map((p) => /stg-hot/.test(p.cls ?? ""))).toEqual([false, true]); });
  // what a reader sees of the arrow at each step: its words, its line
  const both = (steps: string, graph: boolean, setup = "") => { const c = ok((graph ? "layout: graph\nwords: stay\np a: A\ns b: B\n" : "words: stay\nphone: columns\n## X\np a: A\n## Y\ns b: B\n") + setup + steps), plan = c.plan(1000); return c.states.slice(2).map((_, i) => { const k = i + 2; return (/>w1</.test(renderToStaticMarkup(<Draw c={c} plan={plan} from={k} to={k} t={1} still={false} cam={cameraOf(c, plan, k)} />)) ? "words" : "") + (plan.frame(k).some((p) => p.key === "rel:a->b") ? "+line" : ""); }); };
  for (const [name, steps, want] of [
    ["the arrow is hidden in the step that says it", "@step 1: x\na -> b: w1\nhide a->b\n@step 2: x\nshow a->b\n@step 3: x\nlight b", ["", "+line", "+line"]],
    ["the arrow is hidden later", "@step 1: x\na -> b: w1\n@step 2: x\nhide a->b\n@step 3: x\nshow a->b", ["words+line", "", "+line"]],
    ["its box is hidden in the same step", "@step 1: x\na -> b: w1\nhide a\n@step 2: x\nshow a", ["", "+line"]],
    ["its box is hidden later", "@step 1: x\na -> b: w1\n@step 2: x\nhide a\n@step 3: x\nshow a", ["words+line", "", "+line"]],
    ["clear after it", "@step 1: x\na -> b: w1\nclear\n@step 2: x\na -> b\n@step 3: x\nlight b", ["", "+line", "+line"]],
    ["clear, and drawn again without words", "@step 1: x\na -> b: w1\n@step 2: x\nclear\na -> b\n@step 3: x\nlight b", ["words+line", "+line", "+line"]],
    ["written again without words", "@step 1: x\na -> b: w1\n@step 2: x\na -> b\n@step 3: x\nlight b", ["words+line", "words+line", "words+line"]],
  ] as const) for (const graph of [false, true]) test(`${graph ? "a graph" : "columns"}: ${name}`, () => { expect(both(steps, graph)).toEqual([...want]); });
  for (const [name, setup, steps, want] of [
    ["said, hidden and shown again in one step", "", "@step 1: x\na -> b: w1\nhide a->b\nshow a->b\n@step 2: x\nlight b", ["+line", "+line"]],
    ["hidden, and then said, in one step", "", "@step 1: x\na -> b: w0\n@step 2: x\nhide a->b\na -> b: w1\n@step 3: x\nlight b", ["+line", "words+line", "words+line"]],
    ["the setup's words, hidden and shown in two steps", "a -> b: w1\n", "@step 1: x\nlight b\n@step 2: x\nhide a->b\n@step 3: x\nshow a->b\n@step 4: x\nlight b", ["words+line", "", "+line", "+line"]],
    ["the setup's words, hidden and shown in one step", "a -> b: w1\n", "@step 1: x\nhide a->b\nshow a->b\n@step 2: x\nlight b", ["+line", "+line"]],
    ["a lost message's words are its own step's", "a -> b\n", "@step 1: x\na -x b: w1\n@step 2: x\nlight b", ["words+line", "+line"]],
  ] as const) for (const graph of [false, true]) test(`${graph ? "a graph" : "columns"}: ${name}`, () => { expect(both(steps, graph, setup)).toEqual([...want]); });
  test("a graph: said, and its box hidden and shown again in one step", () => { expect(both("@step 1: x\na -> b: w1\nhide b\nshow b\nshow a->b\n@step 2: x\nlight a", true)).toEqual(["+line", "+line"]); });
  test("the same where a phone takes its usual form: only the last words of an arrow written twice stay", () => {
    const c = ok("words: stay\nphone: columns\nalign: top\n## X\nn a1: A | maths\ns a2: Cup | cold | empty and clean\nn a3: A | x | maths | one\n## Y\ns b1: Base | one\nd b2: Cup | theconfigurationofeverythingaltogether | port = 3000 | port = 3000\np b3: Cup | port = 3000 | maths | x\n@step 1: x\nb3 -> a2: w0\nb2 -> a2: w1 many more words\n@step 2: x\nb2 -> b1: w2\nb2 -> b1: w3\n@step 3: x\nb1 -> a2: w4"), plan = c.plan(356), f = plan.frame(4), said = [...f.flatMap((p) => (p.k === "text" && /^w\d/.test(p.lines[0]) ? [p.lines[0]] : [])), ...(plan.key?.(4) ?? []).map((q) => q.s)].sort();
    expect(plan.problems.some((p) => /phone: columns/.test(p.msg))).toBe(true); expect(said).toEqual(["w0", "w1 many more words", "w3", "w4"]);
  });
  test("one line for two arrows has its words once, beside the first of them, and they go with it", () => { const c = ok("words: stay\nphone: columns\n## X\np a: A\n## Y\ns b: B\ns d: D\n@step 1: x\na -> b, d: w1\n@step 2: x\nlight a\n@step 3: x\nhide d\n@step 4: x\nhide b"), plan = c.plan(1000); expect([2, 3, 4, 5].map((k) => plan.frame(k).some((p) => p.k === "text" && p.lines[0] === "w1"))).toEqual([true, true, true, false]); });
  test("written back, and only one value", () => { expect(print12(compile(src(body("words: stay\n"))).model)).toContain("words: stay"); for (const b of [body("words: go\n"), graph("words: go\n")]) expect(compile(src(b)).problems.some((p) => !p.warn && /words: stay/.test(p.msg))).toBe(true); for (const v of [" column", " rows", ""]) expect(compile(src(`phone:${v}\n## X\np a: A\n## Y\ns b: B\n@step 1: x\na -> b`)).problems.some((p) => !p.warn && /"phone: columns" keeps/.test(p.msg))).toBe(true); });
});

describe("a strong mark comes and goes", () => {
  const T = [0.02, 0.1, 0.2, 0.3, 0.4, 0.45, 0.5, 0.55, 0.6, 0.7, 0.85, 0.98];
  const HEADS = "phone: columns\n## A\np a: Bowl | chip | scratch | crack\n## B\ns b: Copy | chip | scratch\n@step One: x\nlight a.2: new\n";
  for (const [name, next] of [["it ends", "light b"], ["a weak one follows", "light a.2"], ["the next line", "light a.3: new"], ["its line changes", "text a: chip | mended | crack"], ["another line changes", "text a: chip | scratch | mended\nlight a.2: new"], ["it comes on a new line", "text a: chip | mended | crack\nlight a.2: new"]] as const) test(`${name}: light words only ever stand on the dark ground, dark ones never do`, () => {
    for (const w of [356, 1000]) for (const scene of [1, 0.5]) { const plan = ok(`${HEADS}@step Two: x\n${next}`).plan(w); for (const [from, to] of [[1, 2], [2, 3], [3, 2]]) for (const t of T) {
      const drawn = tweenFrames(plan.frame(from), plan.frame(to), t, scene, undefined, plan.phone), grounds = drawn.filter((d) => d.p.k === "rect" && /eng-line-strong/.test(d.p.cls ?? "") && d.o > 0.01);
      for (const g of grounds) { // it is to be seen: over its box, under the box's words
        expect(g.o).toBe(1); const id = g.p.key.split(":lit")[0], n = drawn.indexOf(g); expect(drawn.findIndex((d) => d.p.key === id)).toBeLessThan(n); expect(drawn.findIndex((d) => d.o > 0.02 && d.p.k === "text" && d.p.key.startsWith(id + ":lines"))).toBeGreaterThan(n);
      }
      for (const d of drawn) if (d.p.k === "text" && d.o > 0.02 && /^t:[ab]:lines/.test(d.p.key)) { const p = d.p; p.lines.forEach((l, i) => {
        const runs = p.runs?.[i], shown = (runs ?? [{ text: l }]).filter((x) => !("hide" in x && x.hide) && x.text.trim()); if (!shown.length) return;
        const y = p.y + i * 16 - 5, on = grounds.some((g) => { const q = (g.p as Extract<Prim, { k: "rect" }>).rect; return p.x >= q.x && p.x <= q.x + q.w && y > q.y && y < q.y + q.h; }), light = shown.some((x) => "strong" in x && x.strong);
        expect([name, w, scene, from, to, t, l, light]).toEqual([name, w, scene, from, to, t, l, on]);
      }); }
    } }
  });
});

describe("a strong mark, its word and the new words of its line come together", () => {
  const TOP = "phone: columns\n## A\np a: Bowl | on the shelf | empty\n## B\ns b: Cook | waiting\n@step One: x\n";
  /** what of a step is seen, every 25 ms: for how long a line's ground stands without the words it has after the step, and its tag without them */
  const alone = (c: Compiled, w: number, k: number) => { const plan = c.plan(w), { ms, scene } = stepTiming(c, plan, k - 1, k), end = frameOf(plan, k); let empty = 0, early = 0, late = 0;
    for (let at = 0; at < ms; at += 25) { const t = at / ms, d = tweenFrames(frameOf(plan, k - 1), end, t, scene, undefined, plan.phone, (id) => marksWhen(c, k, id, scene)), seen = (key: string) => d.find((x) => x.p.key === key && x.o >= 0.5);
      for (const g of end) if (g.k === "rect" && /eng-line-strong/.test(g.cls ?? "")) { const id = /^t:(.+?):lit(\d+)/.exec(g.key)!, lines = end.find((p) => p.key === `t:${id[1]}:lines`) as Extract<Prim, { k: "text" }>, is = d.filter((x) => x.p.k === "text" && x.p.key === lines.key && x.o >= 0.9).some((x) => (x.p as typeof lines).lines.join() === lines.lines.join() && !(x.p as typeof lines).runs?.some((l) => l?.some((r) => r.hide))), ground = seen(g.key), tag = seen(`t:${id[1]}:tag${id[2]}:w`); if (ground && !is) empty += 25; if (tag && !is) early += 25; if (is && !(ground && tag)) late += 25; } }
    return { empty, early, late }; };
  const STEPS = { "after then": "a -> b: free?\nthen\nb -> a: one\ntext a: on the table | empty\nlight a.1: moved", "with the arrow": "a -> b: free?\ntext a: on the table | empty\nlight a.1: moved", "no arrow": "text a: on the table | empty\nlight a.1: moved", "third beat": "a -> b: free?\nthen\nb -> a: one\nthen\ntext a: on the shelf | full\nlight a.2: taken" };
  for (const [name, step] of Object.entries(STEPS)) test(`${name}: no ground and no tag stands without its words`, () => { for (const w of [356, 1000]) for (const flag of ["", "words: stay\n"]) { const c = ok(flag + TOP + step); expect([w, alone(c, w, c.motions.length - 1)]).toEqual([w, { empty: 0, early: 0, late: 0 }]); } });
  test("a soft mark too: its ground does not stand without the new words", () => { const c = ok(TOP + STEPS["after then"].replace("light a.1: moved", "light a.1")), k = c.motions.length - 1, plan = c.plan(356), { ms, scene } = stepTiming(c, plan, k - 1, k); for (let at = 0; at < ms; at += 25) { const d = tweenFrames(frameOf(plan, k - 1), frameOf(plan, k), at / ms, scene, undefined, true, (id) => marksWhen(c, k, id, scene)), on = d.some((x) => x.p.key === "t:a:lit1" && x.o >= 0.5), is = d.some((x) => x.p.k === "text" && x.p.key === "t:a:lines" && x.o >= 0.9 && x.p.lines[0] === "on the table"); expect([at, on]).toEqual([at, is]); } });
  test("they come at the then they are written after, not before the arrow of the first beat has come", () => { const c = ok(TOP + STEPS["after then"]), k = c.motions.length - 1, { scene } = stepTiming(c, c.plan(356), k - 1, k); expect(marksWhen(c, k, "a", scene)).toBeCloseTo(scene + (1 - scene) / 2, 5); });
  test("a title with a strong mark: its light ink, its ground and its tag come at one moment", () => { for (const w of [356, 370]) { const c = ok("phone: columns\n## A\np a: Bowl | old\n## B\ns b: Cook | wait\n@step Go: x\na -> b: ask\nthen\nlight a.0: chosen\n"), k = c.motions.length - 1, plan = c.plan(w), { ms, scene } = stepTiming(c, plan, k - 1, k); let apart = 0, seen = 0;
    for (let at = 0; at < ms; at += 25) { const d = tweenFrames(frameOf(plan, k - 1), frameOf(plan, k), at / ms, scene, undefined, plan.phone, (id) => marksWhen(c, k, id, scene)), has = (key: string, lit?: RegExp) => d.some((x) => x.p.key === key && x.o >= 0.5 && (!lit || lit.test((x.p as { cls?: string }).cls ?? ""))), ink = has("t:a:title", /eng-lit-words/), ground = has("t:a:lit0"), tag = has("t:a:tag0:w"); if (ink) seen++; if (ink !== ground || ink !== tag) apart += 25; }
    expect([w, seen > 0, apart]).toEqual([w, true, 0]); } });
  /** a step at every 25 ms, as the stage draws it */
  const film = (body: string, w: number) => { const c = ok(body), k = c.motions.length - 1, plan = c.plan(w), { ms, scene } = stepTiming(c, plan, k - 1, k), A = frameOf(plan, k - 1), B = frameOf(plan, k); return { c, k, scene, shots: Array.from({ length: Math.ceil(ms / 25) }, (_, i) => ({ t: (i * 25) / ms, d: tweenFrames(A, B, (i * 25) / ms, scene, (p) => p.k !== "path" && "id" in p && !!p.id && !!c.model.things[p.id as string], plan.phone, (id) => marksWhen(c, k, id, scene)) })) }; };
  const BOWL = "phone: columns\n## A\np a: Bowl | old\n## B\ns b: Cook | wait\n@step Go: x\n";
  const TITLES = { "a strong mark goes": ["light a.0: one", "a -> b: ask\nthen\ntitle a: Dish", 1, 2], "a soft mark goes": ["light a.0", "a -> b: ask\nthen\ntitle a: Dish", 1, 2], "a strong mark before, the title at the second then": ["show a", "a -> b: ask\nlight a.1: one\nthen\nb -> a: yes\nthen\ntitle a: Dish", 2, 3], "no then": ["light a.0: one", "a -> b: ask\ntitle a: Dish", 0, 1] } as const;
  for (const [name, [one, two, beat, beats]] of Object.entries(TITLES)) test(`a new title comes at the then it is written after: ${name}`, () => { for (const w of [356, 1000]) { const { scene, shots } = film(`${BOWL}${one}\n@step B: x\n${two}`, w), at = beat ? scene + ((1 - scene) * beat) / beats : scene / 2; for (const { t, d } of shots) if (Math.abs(t - at) > 0.001) expect([w, t, d.some((x) => x.o >= 0.5 && x.p.k === "text" && x.p.key === "t:a:title" && x.p.lines[0] === "Dish")]).toEqual([w, t, t > at]); } });
  test("a new label too, where the layout has no title", () => { for (const layout of ["graph", "layers", "grid"]) { const { c, k, scene } = film(`layout: ${layout}\np a: Bowl | old\ns b: Cook | wait\na -> b\n@step Go: x\nlight a.0: one\n@step B: x\na -> b: ask\nthen\nset a label=Dish`, 356); expect([layout, marksWhen(c, k, "a", scene)]).toEqual([layout, scene + (1 - scene) / 2]); } });
  for (const [name, more, hide] of [["with an arrow", "a -> b: ask\n", "hide a"], ["alone", "", "hide a"], ["with an arrow, the other end", "b -> a: ask\n", "hide a"], ["both ends", "a -> b: ask\n", "hide a,b"]] as const) test(`a marked box that goes takes its title, its mark and its words with it: ${name}`, () => { for (const w of [356, 1000]) for (const light of ["light a.0: one", "light a.1: one", "light a.0", "light a.1"]) { const { shots } = film(`${BOWL}${more}${light}\n@step B: x\n${hide}`, w); let half = 0;
    for (const { t, d } of shots) { const box = d.find((x) => x.p.k === "box" && x.p.key === "t:a")?.o ?? 0; if (box > 0.05 && box < 0.95) half++; for (const x of d) if (/^t:a:/.test(x.p.key)) expect([w, light, t, x.p.key, Math.abs(x.o - box) < 0.001]).toEqual([w, light, t, x.p.key, true]); } expect(half).toBeGreaterThan(0); } });
});

describe("an arrow and the word of a strong mark", () => {
  const body = "align: top\nphone: columns\n## Now\nn a: Base | port = 3000 | timeout = 30 | log = info\np b: Mine | port = 8080 | timeout = 30 | log = debug\n## Next\ns c: Theirs | port = 3000 | timeout = 60 | log = warn\nd d: Result | port = ? | timeout = ? | log = ?\n@step Port: x\nlight b.1: changed\na -> b\nthen\nb -> d: 8080\n@step Log: x\nclear\nlight b.3,c.3: changed\nb -> d: debug\nc -> d: warn\nlight d.3: conflict\n@step Both: x\nclear\nlight b.1,b.2: changed\nb -> d: go";
  test("on a phone no word of a mark lies on an arrow, its head or its words, and each arrow still joins its boxes", () => {
    for (const w of [340, 356, 390, 414]) { const c = ok(body), plan = c.plan(w); expect(plan.problems).toEqual([]);
      for (const k of [2, 3, 4]) { const f = plan.frame(k), r = plan.rects(k), tags = f.filter((p): p is Extract<Prim, { k: "rect" }> => /:tag\d$/.test(p.key)), path = f.find((p) => p.key === "rel:b->d") as Extract<Prim, { k: "path" }>, n = path.d.match(/-?\d+(\.\d+)?/g)!.map(Number), [x0, y0] = n, [x1, y1] = n.slice(-2);
        expect(tags.length).toBeGreaterThan(0); expect(Math.abs(x0 - r.b.x - r.b.w)).toBeLessThan(4); expect(Math.abs(x1 - r.d.x)).toBeLessThan(8); for (const [y, q] of [[y0, r.b], [y1, r.d]] as const) { expect(y).toBeGreaterThan(q.y + 4); expect(y).toBeLessThan(q.y + q.h - 4); }
        for (const t of tags) { const line = pathPts(path.d); for (let i = 1; i < line.length; i++) for (let u = 0; u <= 1; u += 0.1) expect(meets(t.rect, { x: line[i - 1][0] + (line[i][0] - line[i - 1][0]) * u, y: line[i - 1][1] + (line[i][1] - line[i - 1][1]) * u - 5, w: 0.1, h: 10 })).toBe(false); /* the arrow and its head */ for (const q of f) if (q.k === "rect" && /stg-chip/.test(q.cls ?? "")) expect(meets(t.rect, q.rect)).toBe(false); }
        if (k !== 4) for (const t of tags) if (/^t:b/.test(t.key)) { const row = rect(f, t.key.replace("tag", "lit"))!; expect(Math.abs(mid(t.rect)[1] - mid(row)[1])).toBeLessThan(1); } // right of its line, not at the foot
        expect(plan.key?.(k) ?? []).toEqual([]); } }
  });
  test("it is never moved onto another box or other words", () => {
    const box = (id: string, x: number, y: number, w: number, h: number) => ({ k: "box", id, x, y, w, h, fill: "surface", stroke: "line" }), said = "abcdefghijk";
    const model = { things: { a: { lines: [said] }, b: { lines: [] }, c: { lines: [] }, d: { lines: [] } }, relations: {}, steps: [{ facts: [{ k: "light", ids: ["a.1"], note: "changed" }] }] }, states = [0, 1].map(() => ({ things: { a: { text: [said] } } }));
    const at = (more: object[]) => { const wire = { k: "path", id: "a>b", pts: [[80, 35], [240, 35]], ink: "line", curve: "line", arrow: true }, out = wiresOffTags([box("a", 20, 4, 60, 90), box("b", 240, 4, 65, 90), ...more, { k: "text", x: 29, y: 37, s: said, f: "sub", ink: "ink" }, wire] as never, model as never, states as never, false, 340); return (out.at(-1) as unknown as { pts: [number, number][] }).pts.map((p) => p[1]); };
    const [free] = at([]); expect(free).toBeGreaterThan(35);
    for (const more of [[box("c", 145, 44, 31, 27)], [{ k: "text", x: 145, y: free + 4, s: "words", f: "sub", ink: "ink" }]]) { const [y0, y1] = at(more); expect(y0).toBe(y1); const top = more[0].k === "box" ? 44 : free - 7, foot = more[0].k === "box" ? 71 : free + 7; expect(y0 < top - 1 || y0 > foot + 1).toBe(true); expect(y0).not.toBe(35); }
    expect(at([box("c", 145, 0, 31, 28), box("d", 185, 40, 31, 60)])).toEqual([35, 35]); // no free height: as it was
  });
  test("without a word that sticks out nothing is moved", () => { const plain = body.replace(/^light .*\n/gm, ""), weak = body.replace(/: (changed|conflict)$/gm, ""); for (const w of [356, 1000]) for (const k of [2, 3, 4]) { const at = (b: string) => (ok(b).plan(w).frame(k).find((p) => p.key === "rel:b->d") as Extract<Prim, { k: "path" }>).d; expect(at(weak)).toBe(at(plain)); } });
});

describe("an arrow that avoids a word stays at its own boxes", () => {
  test("from a box in a group, on a phone and on a wide page", () => {
    const body = "phone: columns\n## _\nn site: Site | the pages\np desk: Desk | Mia: waiting | paid: no\ns list: List | Monday: 1 | open: 0\nd find: Finder | looking\n## _\ns crew [group]: Crew\n  s c1: opens | keeps list\n  s c2: looks | starts early\n  s c3: holds | two seats\n  s c4: pays | no answer\n  s c5: asks | later\n@step One: x\nc4 -> desk: doubt\nthen\ntext desk: Mia: checking it | paid: no\nlight desk.1: new";
    for (const w of [330, 356, 390, 1000]) { const plan = ok(body).plan(w), at = plan.rects(2), d = (plan.frame(2).find((q) => q.key === "rel:c4->desk") as Extract<Prim, { k: "path" }>).d.match(/-?[\d.]+/g)!.map(Number), start = d.slice(0, 2), end = d.slice(-2);
      expect(start[1]).toBeGreaterThanOrEqual(at.c4.y); expect(start[1]).toBeLessThanOrEqual(at.c4.y + at.c4.h); expect(end[1]).toBeGreaterThanOrEqual(at.desk.y); expect(end[1]).toBeLessThanOrEqual(at.desk.y + at.desk.h); }
  });
});

describe("phone: columns: an arrow goes by the boxes it names", () => {
  const HOUSE = "phone: columns\nframe: House\n## _\nn door: Door | open\np desk: Desk | Mia: waiting | paid: no\ns rack: Rack | Monday: 1\nd find: Finder | looking\n## _\ns crew [group]: Crew\n  s c1: opens | keeps list\n  s c2: looks | starts early\n  s c3: holds | two seats\n  s c4: pays | no answer\n## _ under First..Last\nn bank: Bank | Friday: 1 seat held\n";
  const at = (p: { rects: (k: number) => Record<string, Rect> }, k: number, id: string) => p.rects(k)[id]!, way = (f: readonly Prim[], id: string) => pathPts((f.find((q) => q.key === `rel:${id}`) as Extract<Prim, { k: "path" }>).d) as [number, number][];
  const on = ([x, y]: [number, number], r: Rect) => x >= r.x - 1 && x <= r.x + r.w + 1 && y >= r.y - 1 && y <= r.y + r.h + 1, chip = (f: readonly Prim[], s: string) => { const i = f.findIndex((q) => q.k === "text" && q.lines[0] === s); return (f.slice(0, i).filter((q) => q.k === "rect" && /stg-chip/.test(q.cls ?? "")).at(-1) as Extract<Prim, { k: "rect" }>).rect; };
  const gapTo = (pts: [number, number][], r: Rect) => Math.min(...pts.map(([x, y]) => Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w), Math.max(r.y - y, 0, y - r.y - r.h)))), fine = (pts: [number, number][]) => pts.slice(1).flatMap((b, i) => Array.from({ length: 21 }, (_, u): [number, number] => [pts[i]![0] + ((b[0] - pts[i]![0]) * u) / 20, pts[i]![1] + ((b[1] - pts[i]![1]) * u) / 20]));
  for (const w of [356, 1000]) {
    test(`${w}: to a band it starts at the box in the group, and runs behind no other box`, () => { const p = ok(HOUSE + "@step One: x\nc2 -> bank: pay\n@step Two: x\nclear\nbank -> c4: note").plan(w);
      const one = way(p.frame(2), "c2->bank"), two = way(p.frame(3), "bank->c4"); expect(on(one[0]!, at(p, 2, "c2"))).toBe(true); expect(on(one.at(-1)!, at(p, 2, "bank"))).toBe(true); expect(on(two.at(-1)!, at(p, 3, "c4"))).toBe(true);
      for (const id of ["door", "desk", "rack", "find", "c1", "c3", "c4"]) expect(fine(one).some((q) => on(q, at(p, 2, id)))).toBe(false); });
    test(`${w}: two arrows between the same two boxes stay apart, and each has its own words`, () => { const p = ok(HOUSE + "@step One: x\nc4 -> bank: ticket?\nthen\nbank -> c4: ticket\n@step Two: x\nclear\nc4 -> desk: Mia?\nthen\ndesk -> c4: doubt").plan(w);
      for (const [k, a, b, wa, wb] of [[2, "c4->bank", "bank->c4", "ticket?", "ticket"], [3, "c4->desk", "desk->c4", "Mia?", "doubt"]] as const) { const f = p.frame(k), A = fine(way(f, a)), B = fine(way(f, b)); expect(p.key?.(k) ?? []).toEqual([]);
        expect(Math.min(...A.flatMap((q) => B.map((z) => Math.hypot(q[0] - z[0], q[1] - z[1]))))).toBeGreaterThanOrEqual(10); const ra = chip(f, wa), rb = chip(f, wb); expect(gapTo(A, ra)).toBeLessThan(gapTo(B, ra)); expect(gapTo(B, rb)).toBeLessThan(gapTo(A, rb)); expect(Math.max(gapTo(A, ra), gapTo(B, rb))).toBeLessThanOrEqual(11); } });
    test(`${w}: the words of one arrow stand at its middle, on no box`, () => { const p = ok(HOUSE + "@step One: x\nrack --> c4: check").plan(w), f = p.frame(2), pts = fine(way(f, "rack->c4")), r = chip(f, "check"), m = pts[Math.floor(pts.length / 2)]!; expect(Math.hypot(r.x + r.w / 2 - m[0], r.y + r.h / 2 - m[1])).toBeLessThan(r.w); for (const id of ["door", "desk", "rack", "find", "crew"]) expect(meets(r, at(p, 2, id))).toBe(false); });
  }
  for (const w of [330, 336, 356]) test(`${w}: a pair to a band at the edge of the picture keeps both words`, () => { const p = ok("phone: columns\nframe: House\n## _\nn door: Door | the front\np desk: Desk | Mia: waiting | paid: reserved\ns rack: Rack | list Monday: 1 | shelf: empty\n## _\ns kitchen [group]: Kitchen\n  s c1: baker | keeps list\n  s c3: cook | starts\n  s c4: waiter | walks\n  s c5: buyer | buys\n  s c2: cleaner | clears table\n## _ under First..Last\nn bank: Bank | Friday\n@step One: x\nc2 -> bank: ticket?\nthen\nbank -> c2: ticket\n@step Two: x\nclear\nrack -> c1: the numbers\n").plan(w); expect(p.key?.(2) ?? []).toEqual([]); expect(p.key?.(3) ?? []).toEqual([]); });
  for (const w of [356, 1000]) test(`${w}: with no lane left in the gap an arrow still stays in the picture`, () => { const p = ok("phone: columns\n## _\np a0: Desk | one\n## _\ns g [group]: Crew\n  p b0: Ann | two\n  p b1: Ben | three\n  p b2: Cy | four\n  p b3: Dee | five\n## _ under First..Last\np o0: Bank | x\n@step One: x\nb0 -> o0: ticket\nthen\no0 -> b0: yes\n@step Two: x\nb3 -> b0: ok\nthen\nb0 -> b3: yes\n").plan(w), k = 3, f = p.frame(k);
    for (const q of f) if (q.k === "path" && q.key.startsWith("rel:")) { const [from, to] = q.key.slice(4).split("->") as [string, string], pts = pathPts(q.d); for (const [x, y] of pts) { expect(x).toBeGreaterThan(2); expect(x).toBeLessThan(p.w - 2); expect(y).toBeLessThan(p.h); } expect(on(pts[0]!, at(p, k, from))).toBe(true); expect(on(pts.at(-1)!, at(p, k, to))).toBe(true); } });
  for (const w of [356, 1000]) test(`${w}: a band under another column: each arrow joins the boxes it names and the two run apart`, () => { const p = ok("phone: columns\n## Left\np a: A\n## Right\np c: C\n## Out under Left..Left\np o: O\n@step Go: x\nc -> o: yes\nthen\no -> c: no\n").plan(w);
    const ends = (k: number, from: string, to: string) => { const pts = way(p.frame(k), `${from}->${to}`), [f, t] = [at(p, k, from), at(p, k, to)]; expect(on(pts[0]!, f)).toBe(true); expect(on(pts.at(-1)!, t)).toBe(true); for (const id of ["a", "c", "o"]) if (id !== from && id !== to) for (let j = 1; j < pts.length; j++) { const [x0, y0] = pts[j - 1]!, [x1, y1] = pts[j]!; expect(meets({ x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) }, at(p, k, id))).toBe(false); } return pts; };
    const one = ends(2, "c", "o"), two = ends(3, "o", "c"); expect(Math.abs(one[0]![0] - two[0]![0]) + Math.abs(one.at(-1)![0] - two.at(-1)![0])).toBeGreaterThan(4); });
  const CREW = "phone: columns\n## Left\ns g [group]: Crew\n  p ann: Ann | one\n  p ben: Ben | two\n  p cy: Cy | three\n## Right\np d: Desk | four\n";
  /** every arrow of the last step: its two ends on the border of the boxes it names, and it runs behind no other */
  const joined = (body: string, w: number) => { const c = ok(body), p = c.plan(w), k = c.motions.length - 1, seen: [number, number][] = [];
    for (const q of p.frame(k)) if (q.k === "path" && q.key.startsWith("rel:")) { const [from, to] = q.key.slice(4).split("->") as [string, string], pts = way(p.frame(k), `${from}->${to}`), rim = ([x, y]: [number, number], r: Rect) => on([x, y], r) && Math.min(Math.abs(x - r.x), Math.abs(x - r.x - r.w), Math.abs(y - r.y), Math.abs(y - r.y - r.h)) <= 1;
      expect([q.key, rim(pts[0]!, at(p, k, from)), rim(pts.at(-1)!, at(p, k, to))]).toEqual([q.key, true, true]); seen.push(pts[0]!, pts.at(-1)!);
      for (const [id, r] of Object.entries(p.rects(k))) if (![from, to, c.model.things[from]!.parent, c.model.things[to]!.parent].includes(id)) for (let j = 1; j < pts.length; j++) { const [x0, y0] = pts[j - 1]!, [x1, y1] = pts[j]!; expect([q.key, id, meets({ x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) }, r)]).toEqual([q.key, id, false]); } }
    return seen; };
  const OWN = { "two of them": "## Out under Left..Left\nn o: Bank\n@step Go: x\nann -> o: ask\nben -> o: tell", "one": "## Out under Left..Left\nn o: Bank\n@step Go: x\nann -> o: ask", "there and back": "## Out under Left..Left\nn o: Bank\n@step Go: x\nann -> o: ask\nthen\no -> ann: yes", "a band above": "## Top above Left..Left\nn o: Bank\n@step Go: x\ncy -> o: ask\nben -> o: tell", "the second box of a band": "## Out under First..Last\nn o: Bank\nn q: Shop\n@step Go: x\nann -> q: ask\nben -> o: tell", "a box in a group of the band": "## Out under First..Last\nn h [group]: Hold\n  n o: Bank\n  n q: Shop\n@step Go: x\nd -> q: ask" };
  for (const [name, more] of Object.entries(OWN)) for (const w of [356, 1000]) test(`${w}: members of a group and a band under their own column, ${name}: each arrow joins the boxes it names`, () => { const seen = joined(CREW + more, w); expect(seen.length).toBeGreaterThan(0); for (let i = 0; i < seen.length; i++) for (let j = 0; j < i; j++) expect(Math.hypot(seen[i]![0] - seen[j]![0], seen[i]![1] - seen[j]![1])).toBeGreaterThan(4); });
  test("356: an arrow up to the next box keeps its head outside it, also where another arrow leaves the same box", () => { joined("phone: columns\nframe: House\n## Left\np b0: Bank\np b1: Desk\n## Mid\ns b3: Reserve\np b4: Bank\ns g5 [group]: Crew\n  s b5: Desk | on the shelf\n  p b6: Kitchen\n## Out under Mid..Mid\ns b7: Kitchen\n@step One: x\nb7 -> b3\nthen\nb3 -> b7: yes\n@step Two: x\nb4 -> b3: ask\nb4 -> b7: tell", 356); });
  const PAIR = "## Out under Right..Right\nn o: Bank\n@step Go: x\nann -> o: ask\n", TWO = "phone: columns\n## Left\np ann: Ann | one\np ben: Ben | two\n## Right\n", CY = "p cy: Cy | three\np dee: Dee | four\n";
  /** two arrows, `back` steps before the last: on one line for no more than where they cross, and no end of one at the head of the other */
  const apart = (body: string, w: number, back: number, one: string, two: string) => { const c = ok(body), f = c.plan(w).frame(c.motions.length - 1 - back), [a, b] = [way(f, one), way(f, two)];
    const dots = (pts: [number, number][]) => pts.slice(1).flatMap((q, i) => { const p = pts[i]!, n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]))); return Array.from({ length: n }, (_, j) => [p[0] + ((q[0] - p[0]) * j) / n, p[1] + ((q[1] - p[1]) * j) / n] as const); }), A = dots(a);
    expect(dots(b).filter(([x, y]) => A.some(([u, v]) => Math.hypot(u - x, v - y) < 5)).length).toBeLessThan(13); const e = a.at(-1)!; for (const z of [b[0]!, b.at(-1)!]) expect(Math.hypot(z[0] - e[0], z[1] - e[1])).toBeGreaterThan(4); };
  const EACH = { "the second in a group": TWO + "s g [group]: Crew\n  " + CY.replace("\n", "\n  ").trim() + "\n" + PAIR + "cy -> o: tell", "the second behind a box": TWO + CY + PAIR + "cy -> o: tell", "the second comes back, in a group": TWO + "s g [group]: Crew\n  " + CY.replace("\n", "\n  ").trim() + "\n" + PAIR + "then\no -> cy: yes", "the second comes back, behind a box": TWO + CY + PAIR + "then\no -> cy: yes" };
  for (const [name, body] of Object.entries(EACH)) for (const w of [330, 356, 390, 1000]) test(`${w}: one arrow from each column to a band, ${name}: the two run apart and end apart`, () => { joined(body, w); apart(body, w, 0, "ann->o", body.includes("o -> cy") ? "o->cy" : "cy->o"); });
  const LR = "phone: columns\n## Left\n", SHOP = "phone: columns\n## Shop\ns g [group]: Crew\n  p ann: Ann | one\n  p ben: Ben | two\n## Store\np cy: Cy | three\n## Out ";
  const MORE = LR + "s g [group]: Crew\n  p a: Ann | one | two\n  p b: Ben | one | two\n  p c: Cy | one | two\n  p d: Dee | one | two\n## Right\ns h [group]: Store\n  p e: Eve | one\np low: Bank | one | two\n## Top above Right..Right\nn top: Desk\n@step One: x\ntop -> low: ticket?\nthen\nlow -> top: ok\nb -> top: the numbers\nthen\ntop -> b (quiet): yes\n@step Two: x\nclear\ntop -> low: ok\nthen\ntop -> b: ticket?";
  const KEPT: Record<string, [string, number, string, string]> = { // picture, steps before the last, the two arrows
    "there and back, a third arrow in the next step": [LR + "p desk: Desk\n## Right\ns reserve: Reserve | one\n## Out under Left..Right\np first: Ann | two\nn bank: Bank | one\n@step One: x\nreserve -> bank: ok\nthen\nbank -> reserve: yes\n@step Two: x\nbank -> desk: ask", 1, "reserve->bank", "bank->reserve"],
    "one inside the column, one to the band under it": [SHOP + "under Shop..Store\nn o: Bank\n@step Go: x\nben -> ann: ask\nthen\nann -> o: pay", 0, "ben->ann", "ann->o"],
    "one inside the column, one to the band above it": [SHOP + "above Shop..Store\nn o: Bank\n@step Go: x\nann -> ben: ask\nthen\nben -> o: pay", 0, "ann->ben", "ben->o"],
    "one up and one down in the same gap": [LR + "p a: Ann | one\np b: Ben\n## Mid\np c: Cy | two\np d: Dee\n## Out under Mid..Mid\nn e: Bank\n## Top above Left..Left\nn f: Desk | three\n@step Go: x\nb -> f: ok\nc -> e: ask", 0, "b->f", "c->e"] };
  for (const [name, [body, back, one, two]] of Object.entries(KEPT)) for (const w of [330, 356, 390, 1000]) test(`${w}: two arrows, ${name}: they run apart and end apart`, () => { joined(body, w); apart(body, w, back, one, two); });
  test("1000: two arrows from one box, more arrows in the step before: they run apart", () => { const body = MORE; joined(body, 1000); apart(body, 1000, 0, "top->low", "top->b"); });
  // crossing one arrow is no reason to walk round the picture
  const WALK = "phone: columns\n## Left\np a: Ann | one\np b: Ben | two\np c: Cy | three\n## Right\np d: Desk | four\n## Out under Right..Right\nn o: Bank\n@step A: x\n", long = (pts: [number, number][]) => pts.slice(1).reduce((s, [x, y], i) => s + Math.hypot(x - pts[i]![0], y - pts[i]![1]), 0);
  for (const [name, steps, one] of [["another arrow in its step", "a -> o: pay\nb -> d: ask\n@step B: x\na -> c: tell", "a->o"], ["another arrow in the next step", "o -> a: pay\n@step B: x\na -> c: tell\nb -> d: ask", "o->a"]] as const) for (const w of [356, 1000]) test(`${w}: an arrow to a band takes the gap, not the way round the picture, with ${name}`, () => {
    joined(WALK + steps, w); const p = ok(WALK + steps).plan(w), a = way(p.frame(2), one), { a: from, o: to } = p.rects(2); expect(Math.min(...a.map(([x]) => x))).toBeGreaterThan(from!.x + from!.w - 2); expect(long(a)).toBeLessThan(1.3 * (Math.abs(to!.x + to!.w / 2 - from!.x - from!.w) + Math.abs(to!.y - from!.y)));
  });
  // two curves through one gap that cross: they must not look like one on the way
  const MERGE = "phone: columns\n## Left\np b0: Reserve | on the shelf\nn b1: Kitchen\n## Mid\ns b2: Ann\n## Out under Mid..Mid\nn b3: Desk | one | one\nn b4: Desk | waiting\n@step S0: x\nb3 -> b1: tell\nb4 -> b0: tell\n@step S2: x\nb3 -> b2: ok\nthen\nb2 -> b3: yes";
  for (const w of [330, 356, 390, 1000]) test(`${w}: two arrows from two boxes of a band through one gap: they run apart`, () => { joined(MERGE, w); apart(MERGE, w, 1, "b3->b1", "b4->b0"); });
  test("1000: words as wide as the gap stay at their arrow", () => { const p = ok("phone: columns\n## _\np a0: Reserve | x\np a1: Desk | searching | searching\np a2: Reserve | one | cold\np a3: Rack | cold\n## _\ns g [group]: Crew\n  p b0: Ann | x | cold\n  p b1: Reserve | one\n  p b2: Reserve | x\n  p b3: Dee | one\n@step One: x\nb3 -> b2: check it\n").plan(1000), f = p.frame(2), q = f.find((x) => x.key === "rel:b3->b2") as { d: string }, c = f.find((x) => x.k === "rect" && /stg-chip/.test(x.cls ?? "") && !/ground/.test(x.cls ?? "")) as { rect: Rect };
    expect(Math.min(...pathPts(q.d).map(([x, y]) => Math.hypot(Math.max(c.rect.x - x, 0, x - c.rect.x - c.rect.w), Math.max(c.rect.y - y, 0, y - c.rect.y - c.rect.h))))).toBeLessThan(14); });
  test("356: the straight run of a head does not push its arrow out of the picture", () => { const p = ok("phone: columns\n## _\np a0: Desk | searching\np a1: Shelf | one\np a2: Rack | money: held\n## _\ns g [group]: Crew\n  p b0: Ann | x\n  p b1: Reserve | money: held\n  p b2: Cy | x\n  p b3: Reserve | cold\n@step One: x\nb3 -> b1: ok\nthen\nb1 -> b3: no\n@step Two: x\nb3 -> b0: doubt\nthen\nb0 -> b3: reply\n").plan(356);
    const lines = p.frame(3).filter((q) => q.k === "path" && q.key.startsWith("rel:")); expect(lines.length).toBe(4); for (const q of lines) for (const [x] of pathPts((q as { d: string }).d)) { expect(x).toBeGreaterThan(2); expect(x).toBeLessThan(354); } });
  test("two arrows of one step that meet at one box from different boxes have an end each", () => { const f = ok(HOUSE + "@step One: x\nc1 -> rack: one\nc3 -> rack: two").plan(356).frame(2), a = way(f, "c1->rack").at(-1)!, b = way(f, "c3->rack").at(-1)!; expect(Math.abs(a[1] - b[1])).toBeGreaterThanOrEqual(8); expect(a[1]).toBeLessThan(b[1]); });
});

describe("frame: Name", () => {
  const body = (more = "") => `phone: columns\nframe: The kitchen\n## _\nn a: Table | bread\np b: Oven | hot\n## _\ns c: Shelf | cups\nd d: Sink | water\n## Outside under First..Last\np o: Shop | flour\n@step One: x\nb -> o: flour?${more}`;
  const old: EngineSrc = { body: "## One\np a: A | x\nnest: On the way\n  p out: Outer | 64 bytes | to b; from a\n  s in: Inner | _ | kind 1; length 6\n@step The packet: x\nshow out, in\n@step Its core: x\nlight in", line0: 1, fence: {}, roles: { p: 2, s: 1 }, format12: false }; // (a story of an older page)
  const frameOf = (f: Prim[]) => (f.find((p) => p.k === "rect" && /(^|\s)eng-frame(\s|$)/.test(p.cls ?? "")) as Extract<Prim, { k: "rect" }>).rect;
  const holds = (a: Rect, b: Rect) => b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h;
  for (const [name, text] of [["columns", body()], ["rows on a phone", body().replace("phone: columns\n", "")]] as const) for (const w of [356, 1000]) test(`${name}, ${w} px: it holds every column, the band stays outside, and its name stands in it`, () => {
    const p = ok(text).plan(w), f = frameOf(p.frame(1)), R = p.rects(1); for (const id of ["a", "b", "c", "d"]) expect([id, holds(f, R[id])]).toEqual([id, true]);
    expect(R.o.y).toBeGreaterThan(f.y + f.h); expect(f.x).toBeGreaterThanOrEqual(0); expect(f.x + f.w).toBeLessThanOrEqual(p.w); expect(p.problems).toEqual([]);
    const title = p.frame(1).find((q) => q.k === "text" && q.lines[0] === "The kitchen") as Extract<Prim, { k: "text" }>; expect(holds(f, textBox(title, p.phone))).toBe(true); for (const id of ["a", "c"]) expect(meets(textBox(title, p.phone), R[id])).toBe(false);
  });
  test("it takes no width from the columns", () => { const a = ok(body()).plan(356).rects(1), b = ok(body().replace("frame: The kitchen\n", "")).plan(356).rects(1); expect([a.a.w, a.c.x]).toEqual([b.a.w, b.c.x]); });
  test("the first heading of a row form stands inside it, a band above outside", () => { const p = ok("frame: K\n## Up above First..Last\np o: Shop | flour\n## Left\nn a: Table | bread\nn a2: Chair | x\n## Right\ns c: Shelf | cups\ns c2: Lamp | x").plan(356), f = frameOf(p.frame(1)), at = (s: string) => textBox(p.frame(1).find((q) => q.k === "text" && q.lines[0] === s) as Extract<Prim, { k: "text" }>, true); expect(holds(f, at("Left"))).toBe(true); expect(holds(f, at("Right"))).toBe(true); expect(p.rects(1).o.y + p.rects(1).o.h).toBeLessThan(f.y); });
  test("the boxes of a nest block are no such frame: they keep their colours and stay inside their own look", () => { const c = compilePlayer(compile(old), old); let boxes = 0; for (const w of [356, 1000]) for (let k = 0; k < c.states.length; k++) for (const p of c.plan(w).frame(k)) { expect(/(^|\s)eng-frame(\s|$)/.test(("cls" in p && p.cls) || "")).toBe(false); if ((p.k === "rect" || p.k === "box") && "role" in p && p.role === "s") boxes++; } expect(boxes).toBeGreaterThan(0); });
  test("written back, in the LLM view, and never without a name", () => { expect(print12(compile(src(body())).model)).toContain("frame: The kitchen"); const c = compile(src(body())); expect(llm(c.model, c.states)).toContain('A frame named "The kitchen" goes round all the columns'); for (const [b, why] of [[body().replace("frame: The kitchen", "frame:"), /needs its name/], ["frame: X\nn a: A\np b: B", /goes round columns/], ["frame: X\nlayout: lanes\nn a: A\np b: B", /goes round columns/], ["frame: X\n## Out under First..Last\nn a: A", /goes round columns/], ["frame: X\nlayout: graph\nn a: A\np b: B\na -> b", /goes round columns/]] as const) expect(compile(src(b)).problems.some((p) => !p.warn && why.test(p.msg))).toBe(true); });
  test("a band's heading keeps off the arrows into the band, in one place for the whole story", () => { for (const w of [356, 1000]) { const c = ok(body("\n@step Two: x\nclear\nd -> o: water")), p = c.plan(w), at = [1, 2, 3].map((k) => textBox(p.frame(k).find((q) => q.k === "text" && q.lines[0] === "Outside") as Extract<Prim, { k: "text" }>, p.phone)); expect(at[1]).toEqual(at[0]); expect(at[2]).toEqual(at[0]);
    for (const k of [2, 3]) for (const q of p.frame(k)) if (q.k === "path" && q.key.startsWith("rel:")) expect(pathPts(q.d).some(([x, y]) => x > at[0].x && x < at[0].x + at[0].w && y > at[0].y && y < at[0].y + at[0].h)).toBe(false); } });
});

describe("phone: columns with align: top is read across", () => {
  const two = "phone: columns\nalign: top\nwords: stay\n## X\nn a: One | 1\nn b: Two | 1 | 2\nn c: Three | 1\n## Y\ns d: One | 1 | 2 | 3\ns e: Two | 1\ns f: Three | 1 | 2\na -> b: made";
  for (const w of [356, 1000]) test(`${w} px: each row starts at one height in every column, and no box is stretched`, () => { const R = ok(two).plan(w).rects(1); expect([R.a.y - R.d.y, R.b.y - R.e.y, R.c.y - R.f.y]).toEqual([0, 0, 0]); expect(R.a.h).toBe(R.e.h); expect(R.c.h).toBe(R.a.h); expect(R.b.h).toBe(R.f.h); });
  test("one tall box beside a stack pushes nothing down", () => { const R = ok("phone: columns\nalign: top\n## X\nn a: One | 1\nn b: Two | 1\n## Y\ns g [group]: G\n  s g1: A | 1\n  s g2: B | 1\n  s g3: C | 1").plan(1000).rects(1); expect(R.b.y).toBeLessThan(R.g.y + R.g.h); expect(R.a.y).toBe(R.g.y); });
});

describe("an arrow over a story", () => {
  const H = "words: stay\nphone: columns\nalign: top\n## X\nn a: Base | port = 3000\np b: Current | port = 80\n## Y\ns c: New | z\ns e: Result | ?\n";
  const words = (c: Compiled, w: number, k: number) => c.plan(w).frame(k).flatMap((p) => (p.k === "rect" && /stg-chip/.test(p.cls ?? "") ? [[p.rect.x, p.rect.y]] : []));
  for (const w of [356, 1000]) test(`${w} px: its words stay where they are when a step turns it quiet, says them again, or says others as long`, () => {
    const c = ok(H + "a -> b: made\n@step 1: x\nlight b\n@step 2: x\na -> b (quiet): made\n@step 3: x\na -> b: kept\n@step 4: x\na -> b: made"); expect([2, 3, 5].map((k) => words(c, w, k))).toEqual(Array(3).fill(words(c, w, 1))); expect(Math.abs(words(c, w, 4)[0][0] - words(c, w, 1)[0][0])).toBeLessThan(6);
  });
  test("an arrow of the setup keeps its words over a clear, in columns as in a graph", () => { for (const h of [H, "layout: graph\nwords: stay\nn a: A\np b: B\ns c: C\n"]) { const c = ok(h + "a -> b: made\n@step 1: x\nclear\na -> c: w2\n@step 2: x\nlight c"), p = c.plan(1000); for (const k of [1, 2, 3]) expect(renderToStaticMarkup(<Draw c={c} plan={p} from={k} to={k} t={1} still={false} cam={cameraOf(c, p, k)} />)).toContain(">made<"); } });
  test("drawn anew after clear, it has the form it is written in; a send along an arrow that is there keeps its form", () => {
    const c = ok(H + "a --> c\n@step 1: x\na -> b: w1\na -> c: go\n@step 2: x\nclear\na --> b: w2\n@step 3: x\nclear\na -> b: w3"), dash = (k: number, id: string) => { const p = c.plan(1000).frame(k).find((q) => q.key === `rel:${id}`); return p?.k === "path" ? !!p.dashed : null; };
    expect([2, 3, 4].map((k) => dash(k, "a->b"))).toEqual([false, true, false]); expect([1, 2, 4].map((k) => dash(k, "a->c"))).toEqual([true, true, true]);
  });
  test("two arrows between the same boxes: both words whole, each beside its own, none out of the picture", () => {
    const c = ok("phone: columns\n## _\nn a: One | 1\np b: Two | searching\n## _\ns g [group]: G\n  s g1: A | 1\n  s g2: B | 1\n  s g3: C | 1\n## Outside under First..Last\nn o: Shop | Friday\n@step 1: x\nb -> o: free?\nthen\no -> b: 0"), p = c.plan(356); expect(p.problems).toEqual([]);
    const chips = p.frame(2).flatMap((q) => (q.k === "rect" && /stg-chip/.test(q.cls ?? "") ? [q.rect] : [])); expect(chips.length).toBe(2); for (const q of chips) { expect(q.y + q.h).toBeLessThan(p.h); for (const r of Object.values(p.rects(2))) expect(meets(q, r)).toBe(false); }
  });
});
