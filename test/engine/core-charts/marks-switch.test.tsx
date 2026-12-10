// A histogram, box plot or violin whose only annotations are its `marks:` (p50, p95, mean) still gets the Annotations switch,
// because marks draw as annotations in 0.11.0 (found while building the Format page, pass 19).
import { expect, test } from "bun:test";
import React from "react";
import { renderToString } from "react-dom/server";
import { parse } from "../../../src/index";
import { DhDocument } from "../../../src/react/index";

const html = (fence: string) => renderToString(<DhDocument doc={parse("```chart\n" + fence + "\n```\n")} />);
const HIST = "kind: histogram\nx: { label: latency, format: duration-ms }\nbins: 5\ndata: [10, 20, 20, 30, 30, 30, 40, 50, 80, 120]";

test("a histogram with marks: has the switch; without marks it has none", () => {
  expect(html(HIST + "\nmarks: [p50, p95]")).toContain('role="switch"');
  expect(html(HIST)).not.toContain('role="switch"');
});
