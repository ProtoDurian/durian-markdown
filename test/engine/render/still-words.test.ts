// Words that do not change stay still while a step moves (the rule and how it is read: still-words.ts), on every animation fixture,
// every step forward and back and from one end to the other, on a phone and on a computer.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { compile, compilePlayer } from "../../../src/engine/pipeline";
import { tweenFrames } from "../../../src/engine/render/svg";
import { useAtomTable } from "../../../src/engine/render/atoms";
import type { Compiled, Prim } from "../../../src/engine/types";
import { beginDocument } from "../../../src/core/stage-budget";
import { allFixtureFences, fencesOf } from "../parse/fixtures";
import { fading } from "./still-words";

beforeAll(() => useAtomTable([])); // opacities in the style attribute, so they can be read
afterAll(() => { useAtomTable(null); beginDocument(); });

const own = fencesOf(join(import.meta.dir, "../../fixtures/still-words/lines.dh.md")), camera = fencesOf(join(import.meta.dir, "../../fixtures/flat-camera/one-picture-many-looks.dh.md"));
function sweep(fences: ReturnType<typeof fencesOf>, widths = [356, 730]) {
  const bad: string[] = []; let steps = 0;
  for (const f of fences) {
    beginDocument(); const raw = compile(f.src); if (raw.problems.some((p) => !p.warn)) continue;
    const c: Compiled = compilePlayer(raw, f.src), n = c.states.length;
    const moves = [...Array.from({ length: n - 1 }, (_, i) => [[i, i + 1], [i + 1, i]]).flat(), ...(n > 2 ? [[0, n - 1], [n - 1, 0]] : [])];
    for (const w of widths) { const plan = c.plan(w); for (const [from, to] of moves) { steps++; for (const x of fading(c, plan, from, to)) bad.push(`${f.id} w${w} ${from}>${to}: "${x.s}" ${x.rest.toFixed(2)} at rest, ${x.least.toFixed(2)} at t=${x.t}`); } }
  }
  return { bad, steps };
}
describe("words that do not change stay still", () => {
  test("a lit line, a changed line, a bubble that says the same, a camera", () => { const r = sweep([...own, ...camera]); expect(r.steps).toBeGreaterThan(60); expect(r.bad).toEqual([]); }, 60000);
  const all = allFixtureFences(), parts = 4;
  for (let i = 0; i < parts; i++) test(`every animation fixture, part ${i + 1} of ${parts}`, () => { const r = sweep(all.filter((_, j) => j % parts === i)); expect(r.steps).toBeGreaterThan(200); expect(r.bad).toEqual([]); }, 180000);

  const words = (lines: string[], more: Partial<Extract<Prim, { k: "text" }>> = {}): Prim => ({ k: "text", key: "t:a:lines", id: "a", x: 10, y: 20, lines, font: "sub", ink: "muted", anchor: "start", ...more } as Prim);
  test("a line that changes fades over alone; the one that stays is one piece in full", () => {
    const out = tweenFrames([words(["one", "two", "three"])], [words(["one", "TWO", "three"])], 0.4), text = (d: { p: Prim }) => (d.p.k === "text" ? d.p.lines.join("|") : "");
    expect(out.filter((d) => d.o === 1).map(text)).toEqual(["one", "three"]);
    expect(out.filter((d) => d.o < 1).map(text).sort()).toEqual(["TWO", "two"]);
  });
  test("a line that moves up because one before it went glides there", () => {
    const at = (t: number) => tweenFrames([words(["one", "two"])], [words(["two"])], t).find((d) => d.p.k === "text" && d.p.lines[0] === "two")!;
    const ys = [0.1, 0.4, 0.6, 0.9].map((t) => (at(t).p as any).y); expect(at(0.5).o).toBe(1); expect([...ys].sort((a, b) => b - a)).toEqual(ys); expect(ys[0]).toBeGreaterThan(30); expect(ys[3]).toBeLessThan(22);
  });
});
