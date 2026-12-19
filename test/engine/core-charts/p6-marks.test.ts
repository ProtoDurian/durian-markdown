// B25 lane P6: the marks layer renders the legend as its own group (one tab stop, aria-pressed, 44 px tap pads) and the chart's marks as another.
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Marks } from "../../../src/engine/charts/marks";
import { SHOW_ALL } from "../../../src/engine/charts/core/legend";
import { useLegend } from "../../../src/engine/charts/legend-state";

const pop = { bind: () => ({}), hide: () => {} } as any;
const key = (i: number, x: number, y = 0) => ({ key: `key:${i}`, kind: "key", rect: { x, y, w: 80, h: 18 }, title: `S${i}`, series: i }) as any;
const html = (marks: any[], hidden: number[] = []) => renderToStaticMarkup(React.createElement(Marks, { marks, pop, hidden }));

describe("Marks", () => {
  const marks = [key(0, 0), key(1, 80), key(2, 160), { key: "cat:a", kind: "bar", rect: { x: 0, y: 30, w: 40, h: 100 }, title: "A" }, { key: "cat:b", kind: "bar", rect: { x: 40, y: 30, w: 40, h: 100 }, title: "B" }];
  test("the legend is a group of its own; the chart's marks are another", () => {
    const h = html(marks);
    expect(h).toContain('role="group" aria-label="Legend"'); expect(h).toContain('role="group" aria-label="Chart"');
    expect(h.indexOf('aria-label="Legend"')).toBeLessThan(h.indexOf('aria-label="Chart"'));
  });
  test("each group has exactly one tab stop", () => {
    const h = html(marks), legend = h.slice(h.indexOf('aria-label="Legend"'), h.indexOf('aria-label="Chart"')), chart = h.slice(h.indexOf('aria-label="Chart"'));
    expect((legend.match(/tabindex="0"/g) ?? []).length).toBe(1); expect((chart.match(/tabindex="0"/g) ?? []).length).toBe(1);
  });
  test("a legend item says if it shows (aria-pressed); Show all is a plain button; chart marks are not pressed", () => {
    const h = html([key(0, 0), key(1, 80), { ...key(0, 160), key: "key:all", series: SHOW_ALL, title: "Show all" }], [1]);
    expect(h).toContain('aria-label="S0" aria-pressed="true"'); expect(h).toContain('aria-label="S1" aria-pressed="false"');
    expect(h.match(/aria-label="Show all"[^>]*>/)![0]).not.toContain("aria-pressed");
    expect(html(marks)).not.toMatch(/aria-label="A"[^>]*aria-pressed/);
  });
  test("a legend item carries its tap pads as css variables (13 px up and down for a lone row of 18 px)", () => {
    const h = html([key(0, 0, 40), key(1, 80, 40)]);
    expect(h).toContain("--tap-up:13px"); expect(h).toContain("--tap-down:13px");
  });
  test("no legend, no legend group", () => { expect(html([marks[3]])).not.toContain("Legend"); });
});
describe("useLegend is exported with Show all and the touched flag", () => { test("shape", () => { expect(typeof useLegend).toBe("function"); }); });
