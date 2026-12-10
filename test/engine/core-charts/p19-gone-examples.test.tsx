// The two Format page examples that looked "gone" in pass 19 (histogram before/after with marks: [p95]; a time axis window
// with a goal band) were changed in the site example, not dropped by the package. These tests keep the package side honest:
// the same words still draw the p95 line and the band, with the Annotations switch and the annotation list.
import { expect, test } from "bun:test";
import React from "react";
import { renderToString } from "react-dom/server";
import { parse } from "../../../src/index";
import { DhDocument } from "../../../src/react/index";

const html = (fence: string) => renderToString(<DhDocument doc={parse("```chart\n" + fence + "\n```\n")} />);

test("a histogram with two series and marks: [p95] draws the p95 line and has the switch", () => {
  const out = html(
    [
      "kind: histogram",
      "title: Latency before and after the cache",
      "x: { label: latency, format: duration-ms }",
      "bin: 25",
      "marks: [p95]",
      "series:",
      "  - { name: Before, tone: c6, data: [117, 73, 264, 208, 106, 146, 43, 121, 131, 396, 69, 59, 48, 112] }",
      "  - { name: After, tone: c2, data: [73, 70, 87, 86, 80, 190, 65, 30, 79, 99, 155, 72, 76, 135] }",
    ].join("\n"),
  );
  expect(out).toContain("p95");
  expect(out).toContain('role="switch"');
});

test("a time axis window with a goal band draws the band, its label and the annotation list", () => {
  const out = html(
    [
      "kind: line",
      "title: Greenhouse temperature",
      "tz: America/Los_Angeles",
      'x: { scale: time, min: "2026-12-01T00:00", max: "2026-12-02T00:00", unit: hour, every: 4 }',
      'y: { label: "°C", min: 10, max: 30 }',
      "series:",
      "  - name: Inside",
      '    data: [["2026-12-01T02:00", 13], ["2026-12-01T11:00", 23], ["2026-12-01T19:00", 20]]',
      "annotations:",
      "  - goal: [18, 26]",
      "    label: Growing range",
    ].join("\n"),
  );
  expect(out).toContain("Growing range");
  expect(out).toContain('role="switch"');
  expect(out).toContain("annotations as a list");
});
