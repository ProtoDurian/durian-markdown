// p21e pictures: on a phone the name column could shrink to one letter's width, so "Applications received" broke inside a word
// ("Applicatio / ns"). A name wraps at its spaces; the column is at least its longest word whenever the bars and numbers still fit.
import { expect, test } from "bun:test";
import { funnel } from "../../../src/engine/charts/kinds/funnel";
import { measure } from "../../../src/core/stage-core";
import type { Prim } from "../../../src/engine/types";
type Text = Extract<Prim, { k: "text" }>;
const rows: [string, number][] = [["Applications received", 1200], ["Phone screen", 310], ["Technical interview", 96], ["On-site", 40], ["Offer", 12], ["Hired", 9]];
for (const style of ["bars", "funnel"] as const) for (const width of [300, 320, 340, 360, 390, 430]) for (const noted of [false, true]) {
  test(`${style} at ${width}, notes ${noted}: every stage name wraps at its spaces, never inside a word`, () => {
    const view = { kind: "funnel", title: "T", fmt: { format: "number" }, tone: "c1", style, noted, stages: rows.map(([name, value], i) => ({ name, value, ofFirst: value / rows[0][1], ofPrev: i ? value / rows[i - 1][1] : null })) } as any;
    const b = funnel.build(view, { x: 0, y: 0, w: width, h: funnel.height(view, width) }, { measure } as any);
    for (let i = 0; i < rows.length; i++) {
      const name = b.prims.find((p): p is Text => p.k === "text" && p.key === `stage:${i}:name`)!;
      expect(name.lines.join(" ")).toBe(rows[i][0]);
    }
  });
}
