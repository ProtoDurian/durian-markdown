// p21g TYPE (jaeda's hard requirement): on the Format funnel "From visit to paid" the label "Opened the sign-up page" never wraps into "Opened the sign / p".
// It is ONE line: whole when its column holds it (390 px and 1378 px, no note), else cut with an ellipsis; the full label stays in the stage card (mark title) and the table.
import { expect, test } from "bun:test";
import { funnel } from "../../../src/engine/charts/kinds/funnel";
import { funnelMeasure } from "../../../src/engine/render/font";
import type { Prim } from "../../../src/engine/types";
type Text = Extract<Prim, { k: "text" }>;
const ROWS: [string, number][] = [["Visited the site", 48200], ["Opened the sign-up page", 19600], ["Created an account", 8700], ["Started a trial", 4100], ["Paid", 1350]];
const LABEL = "Opened the sign-up page";
for (const style of ["bars", "funnel"] as const) for (const width of [296, 330, 360, 390, 430, 768, 1378]) for (const noted of [false, true]) {
  test(`${style} at ${width}, notes ${noted}: "${LABEL}" is one line that fits its label column, whole or cut, the card keeps it whole`, () => {
    const view = { kind: "funnel", title: "From visit to paid", fmt: { format: "number" }, tone: "c1", style, noted, stages: ROWS.map(([name, value], i) => ({ name, value, ofFirst: value / ROWS[0][1], ofPrev: i ? value / ROWS[i - 1][1] : null })) } as any;
    const b = funnel.build(view, { x: 0, y: 0, w: width, h: funnel.height(view, width) }, {} as any);
    const name = b.prims.find((p): p is Text => p.k === "text" && p.key === "stage:1:name")!;
    expect(name.lines.length).toBe(1); // never "Opened the sign" over "p"
    const line = name.lines[0];
    expect(line === LABEL || (line.endsWith("…") && LABEL.startsWith(line.slice(0, -1)))).toBe(true);
    // the label column: from the left edge to where the bars start (the label is right-aligned at its end)
    const bar = b.prims.find((p: any) => p.k === "path" && p.key === "stage:1") as any, barX = Number(bar.d.match(/-?\d+\.?\d*/)![0]); // "M x y ...": the bar's left edge
    expect(name.x).toBeLessThan(barX); // room between the label and the bar
    expect(name.x - funnelMeasure(line, "kd-st-name")).toBeGreaterThanOrEqual(-0.5); // it fits the column, left of which is the chart's edge
    if (!noted && (width === 390 || width >= 430)) expect(line).toBe(LABEL); // room first: whole at a phone's 390 and at 1378
    expect(b.marks.find((m) => m.key === "stage:1")!.title).toBe(LABEL); // the card keeps the full label
  });
}
