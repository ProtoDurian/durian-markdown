// Pass 21g, lane LOOK: a percentage inside a pie or doughnut slice is 4.5:1 on its slice, in light and dark. The light slices got livelier
// (Kirin: "i dont like the bright-mode colors (for like pie chart and all that) now, it feels v gloomy"), so a label is white on the deep
// slices and the page ink on the lighter ones: each family names its own (`--cN-on`), and the pie paints it from the slice's role.
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { CHART } from "../../src/engine/charts";
import { Prims } from "../../src/engine/charts/paint";
import { measure, setPhoneFont } from "../../src/core/stage-core";
import { contrast } from "./helpers/colour-maths";
import { DARK, TOK, tok } from "./helpers/light-tokens";
import type { ChartSpec, Prim } from "../../src/engine/types";

describe("the label on a slice", () => {
  test("light: every family's label colour is 4.5:1 on the family's slice colour", () => {
    const bad: string[] = [];
    for (let k = 1; k <= 8; k++) { const r = contrast(tok(`--c${k}-on`), tok(`--c${k}-mark`)); if (r < 4.5) bad.push(`--c${k}-on on --c${k}-mark: ${r.toFixed(2)}`); }
    expect(bad).toEqual([]);
  });
  test("dark: every family's label colour is 4.5:1 on the family's slice colour", () => {
    const bad: string[] = [];
    for (let k = 1; k <= 8; k++) { const r = contrast(tok(`--c${k}-on`, DARK), tok(`--c${k}-mark`, DARK)); if (r < 4.5) bad.push(`--c${k}-on on --c${k}-mark: ${r.toFixed(2)}`); }
    expect(bad).toEqual([]);
  });
  test("the label tokens exist in the light sheet", () => { for (let k = 1; k <= 8; k++) expect(TOK[`--c${k}-on`]).toBeDefined(); });
  test("a pie paints each percentage with its slice's label token", () => {
    setPhoneFont(false);
    const spec: ChartSpec = { kind: "pie", title: "", unit: null, x: ["a", "b", "c", "d"], series: [{ name: "s", role: null, values: [40, 30, 20, 10] }], flags: [], opts: {} };
    const prims = CHART.pie.draw(spec, [[40, 30, 20, 10]], { x: 0, y: 0, w: 640, h: 320 }, { phone: false, look: "stage" as const, measure } as never) as Prim[];
    const html = renderToStaticMarkup(<svg><Prims drawn={prims.map((p) => ({ p, o: 1, key: p.key }))} phone={false} /></svg>);
    for (let k = 1; k <= 4; k++) expect(html).toContain(`var(--c${k}-on, var(--surface))`);
    for (let k = 1; k <= 4; k++) expect(html).toContain(`fill="var(--c${k}-mark, var(--c${k}))"`); // the slices read the chart mark colour
  });
});
