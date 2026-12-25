// Pass 21k: the height hold (src/ui/hold.ts). The bands are a pure function of the width; the sheet is made from the ladder.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LADDER, bandsOf, checkBands, holdAt, holdCss, holdProps, holdStyle, type Band } from "../src/ui/hold";

test("hold.css is the sheet holdCss() makes from the ladder (run bun scripts/hold-css.ts)", () => {
  expect(readFileSync(join(import.meta.dir, "../src/ui/hold.css"), "utf8")).toBe(holdCss());
});
test("the ladder is sorted, starts at 0, and holds every width a part's layout switches at", () => {
  expect(LADDER[0]).toBe(0);
  expect([...LADDER]).toEqual([...LADDER].sort((a, b) => a - b));
  expect(new Set(LADDER).size).toBe(LADDER.length);
  for (const w of [312, 326, 341, 356, 380, 415, 500, 602, 730, 800, 880, 968, 1063, 400, 480, 560, 640, 720, 900, 1100, 282, 286, 454, 458, 547, 551, 660, 664, 1174, 1178]) expect([...LADDER] as number[]).toContain(w);
});
test("holdAt is a + b * w on the band the width is in (a band starts at its own width)", () => {
  const bands: Band[] = [{ from: 0, a: 40, b: 0.5 }, { from: 560, a: 10, b: 0.25 }];
  expect(holdAt(bands, 360)).toBe(40 + 180);
  expect(holdAt(bands, 559.9)).toBeCloseTo(40 + 279.95, 6);
  expect(holdAt(bands, 560)).toBe(10 + 140);
  expect(holdAt(bands, 1280)).toBe(10 + 320);
});
test("a viewport height band (a 3D scene) is a Calc with b 0", () => {
  const calc = { css: "max(320px, min(70vh, 620px))", at: ({ vh }: { vh: number }) => Math.max(320, Math.min(0.7 * vh, 620)) };
  expect(holdAt([{ from: 0, a: calc }], 400, { vh: 800 })).toBe(560);
  expect(holdAt([{ from: 0, a: calc }], 400, { vh: 300 })).toBe(320);
  expect({ ...holdStyle([{ from: 0, a: calc }]) }).toEqual({ "--dh-a0": calc.css, "--dh-b0": "0" } as object);
});
test("holdStyle writes a rung only where the pair changes, in the ladder's names", () => {
  const style = holdStyle([{ from: 0, a: 40, b: 0.5 }, { from: 400, a: 40, b: 0.5 }, { from: 560, a: 12.345, b: 0.123456789 }]);
  expect({ ...style }).toEqual({ "--dh-a0": "40px", "--dh-b0": "0.5", "--dh-a560": "12.35px", "--dh-b560": "0.12346" } as object);
  expect(holdProps([{ from: 0, a: 1 }]).className).toBe("dh-hold");
  expect(holdProps([{ from: 0, a: 1 }], true).className).toBe("dh-hold-min");
});
test("a band off the ladder, a first band that is not 0, a repeated start, no bands: refused", () => {
  expect(() => checkBands([{ from: 0, a: 1 }, { from: 401, a: 1 }])).toThrow(/ladder/);
  expect(() => checkBands([{ from: 400, a: 1 }])).toThrow(/starts at 0/);
  expect(() => checkBands([{ from: 0, a: 1 }, { from: 0, a: 2 }])).toThrow(/two bands/);
  expect(() => checkBands([])).toThrow();
  expect(() => checkBands([{ from: 0, a: NaN }])).toThrow();
});
test("bandsOf reads a function of the width at the ladder and keeps only the changes", () => {
  const bands = bandsOf((w) => (w < 560 ? { a: 40, b: 0.5 } : { a: 10, b: 0.25 }));
  expect(bands).toEqual([{ from: 0, a: 40, b: 0.5 }, { from: 560, a: 10, b: 0.25 }]);
  for (const w of [0, 100, 559, 560, 1500]) expect(holdAt(bands, w)).toBe(w < 560 ? 40 + 0.5 * w : 10 + 0.25 * w);
});
test("holdProps: height, min-height or only the variable", () => {
  expect(holdProps([{ from: 0, a: 1 }, ], "var").className).toBe("dh-var");
  expect(holdCss()).toContain(".dh-var, .dh-hold, .dh-hold-min {");
  expect(holdCss()).toContain("--dh-ea0: var(--dh-a0);"); // a block that wrote no bands has no height to hold: auto
});
test("holdStyle writes a and b apart: a rung that changes only b leaves a alone", () => {
  expect({ ...holdStyle([{ from: 0, a: 0, b: 1.5 }, { from: 400, a: 0, b: 1.2 }, { from: 560, a: 7, b: 1.2 }]) }).toEqual({ "--dh-a0": "0px", "--dh-b0": "1.5", "--dh-b400": "1.2", "--dh-a560": "7px" } as object);
});
test("the container class is dh-cbox: dh-box is the folder parts' own (kit.css) and must not become a container", () => {
  expect(holdCss()).toContain(".dh-cbox { container: dh / inline-size; }");
  expect(holdCss()).not.toContain("dh-box");
});
test("reduced-motion bands: --dh-ra and --dh-rb names, the class dh-rm, and a sheet that takes them under the media query", () => {
  const p = holdProps([{ from: 0, a: 560 }], "var", [{ from: 0, a: 0, b: 0.4 }, { from: 560, a: 0, b: 0.3 }]);
  expect(p.className).toBe("dh-var dh-rm");
  expect({ ...p.style }).toEqual({ "--dh-a0": "560px", "--dh-b0": "0", "--dh-ra0": "0px", "--dh-rb0": "0.4", "--dh-rb560": "0.3" } as object);
  expect(holdCss()).toContain("@media (prefers-reduced-motion: reduce) {\n.dh-var.dh-rm, .dh-hold.dh-rm, .dh-hold-min.dh-rm {");
  expect(holdProps([{ from: 0, a: 1 }]).className).not.toContain("dh-rm");
});
