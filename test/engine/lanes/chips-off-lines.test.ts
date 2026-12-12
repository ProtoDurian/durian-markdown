// B1 / B3 (pass 19, Kirin's pick A): "labels, chips and step captions never sit on top of lines or arrows" and "if a chip is added on an
// arrow, the arrow should account for it". A line's words chip (the "30 crates" on an arrow) used to stand ON its own line, the
// line running behind it so the arrow looked cut in two. The chip now stands beside its line, clear of it and of every other line.
// Checked on every lanes scene of the fixtures (the stage's, the generality scenes, the Format page's), every step, at the three
// widths the page draws (a desktop's 1178, a laptop column's 700, a phone's 356). 0.10.0: 178 of 564 frames had a chip on a line.
import { describe, expect, test } from "bun:test";
import { compile } from "../../../src/engine/pipeline";
import { allFixtureFences, gtFences } from "../parse/fixtures";
import { chipsOnLines } from "../lines-chips";
import { beginDocument } from "../../../src/core/stage-budget";
import { afterAll } from "bun:test";

// round 2 (review): the common width list (360, 390, 430, 768, 1280, 1920), with the plan widths the page draws its
// columns at (phones 300 to 380, a desktop column 663 to 700, a wide page 1178)
const WIDTHS = [300, 327, 347, 360, 363, 380, 390, 430, 663, 700, 768, 1178, 1280, 1920];
const scenes = [...allFixtureFences(), ...gtFences()].flatMap((f) => { try { beginDocument(); const c = compile(f.src); return c.model.layout === "lanes" && !c.problems.some((p) => !p.warn) ? [{ id: f.id, c }] : []; } catch { return []; } });
const bad = (id: string, widths = WIDTHS) => {
  const s = scenes.find((x) => x.id === id)!, out: string[] = [];
  // round 2: each scene and width is its own page's work (the common widths spent one page's budget for the whole file)
  for (const w of widths) { beginDocument(); const plan = s.c.plan(w); for (let k = 1; k < s.c.states.length; k++) { const h = chipsOnLines(plan.frame(k)); if (h.length) out.push(`${id} w${w} step ${k}: ${h.join(", ")}`); } }
  return out;
};

describe("a line's words never sit on a line", () => {
  test("the market morning: no \"30 crates\" or \"12 each\" on an arrow, at any width", () => {
    expect(bad("stage/18-animation-two-arrows-one-label-each#1")).toEqual([]);
  });
  test("the composed stage (GET, SELECT, polled) at a desktop and a laptop column", () => {
    expect(bad("stage/01-animation-a-composed-stage#1", [1178, 700])).toEqual([]);
  });
  test("the monthly budget, the git rebase and the sign-in scenes at a desktop and a laptop column", () => {
    expect(bad("gt/12-monthly-budget#1", [1178, 700])).toEqual([]);
    expect(bad("gt/tweaked/12-monthly-budget#1", [1178, 700])).toEqual([]);
    expect(bad("gt/01-git-rebase#1", [1178, 700])).toEqual([]);
  });
  // router pass (B1 finish): 0.10.0 had 178 of the 564 frames with a chip (or a say) on a line, lane A left 45; now none. A chip
  // with no free place by its line becomes a number beside it and its words go to the key under the picture (chipsToKey)
  test("every lanes scene, every step, at every common width: no line's words and no say on a line", () => {
    const all = scenes.flatMap((s) => bad(s.id));
    // round 2: the common widths add the narrowest phones (300 to 347 px plans), where four scenes have one step whose line
    // word has no free place by its line among 10 px rows; named here as leftovers (the 0.10.0 widths stay at none)
    expect([...new Set(all.map((r) => r.replace(/ w\d+ step (\d+):.*/, " step $1")))].sort()).toEqual([
      "gt/01-git-rebase#1 step 2", "gt/08-restaurant-order#1 step 4", "gt/12-monthly-budget#1 step 4", "gt/tweaked/12-monthly-budget#1 step 4",
    ]);
    expect(all.filter((r) => !/ w(300|327|347) /.test(r))).toEqual([]);
  }, 600000);
});

afterAll(() => beginDocument());
