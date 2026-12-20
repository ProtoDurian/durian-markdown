// Showcase feedback, charts: compact numbers, the funnel's look and the new fixtures. Pure checks (a number function, a layout
// function, server markup); the compact axes, the glide and the popovers of the drawn chart are in test/engine/chwire/page.test.ts.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import React from "react";
import { renderToString } from "react-dom/server";
import { parse, check } from "../src/index";
import { compactNum } from "../src/core/compact-num";
import { evalChart11 } from "../src/core/chart11";
import { fmtValue } from "../src/parts/chart-kinds/fmt";
import { DhDocument } from "../src/react/index";

const ROOT = join(import.meta.dir, "..");

describe("compact numbers", () => {
  test("1000 is 1k, 1500 is 1.5k, 2000000 is 2M; below 1000 the number is as it is", () => {
    expect(compactNum(1000)).toBe("1k");
    expect(compactNum(1500)).toBe("1.5k");
    expect(compactNum(2_000_000)).toBe("2M");
    expect(compactNum(1_250_000)).toBe("1.25M");
    expect(compactNum(12_000)).toBe("12k");
    expect(compactNum(120_000)).toBe("120k");
    expect(compactNum(3_000_000_000)).toBe("3B");
    expect(compactNum(999)).toBe("999");
    expect(compactNum(0)).toBe("0");
    expect(compactNum(2.5)).toBe("2.5");
    expect(compactNum(-1500)).toBe("-1.5k");
  });
  test("a number that rounds up to the next unit says so: 999950 is 1M, not 1000k", () => {
    expect(compactNum(999_950)).toBe("1M");
    expect(compactNum(999_400)).toBe("999k");
  });
  test("not a number: left as the JS word, never thrown", () => {
    expect(compactNum(Number.NaN)).toBe("NaN");
    expect(() => compactNum(Infinity)).not.toThrow();
  });
});

describe("compact axes on a narrow chart (the value formats)", () => {
  test("a plain tick is compact only when narrow and compact are both asked; the card and the table keep the whole number", () => {
    expect(fmtValue(1500, "number", "USD", true, true)).toBe("1.5k");
    expect(fmtValue(1500, "number", "USD", true, false)).toBe("1,500");
    expect(fmtValue(1500, "number", "USD", false, true)).toBe("1,500");
    expect(fmtValue(1500, undefined, undefined, true, true)).toBe("1.5k");
  });
  test("the unit formats keep their words when narrow", () => {
    expect(fmtValue(2_000_000, "money", "USD", true, true)).toBe("$2M");
    expect(fmtValue(40, "percent", "USD", true, true)).toBe("40%");
    expect(fmtValue(2048, "bytes", "USD", true, true)).toBe("2 KiB");
    expect(fmtValue(90, "duration", "USD", true, true)).toBe("1m 30s");
    expect(fmtValue(1500, "duration-ms", "USD", true, true)).toBe("1.5s");
  });
});

describe("the funnel", () => {
  const SRC = "# P\n\n```chart\nkind: funnel\ntitle: From visit to paid\ndata:\n  - [Visited the site, 48200]\n  - [Created an account, 8700]\n  - [Paid, 1350]\n```\n";
  const markup = () => renderToString(React.createElement(DhDocument, { doc: parse(SRC, { path: "f.dh.md" }) as any }));
  test("the drawing: one bar and leader per stage, one count and percent column, and the drop explained in the stage card", () => {
    const h = markup();
    expect((h.match(/class="kd-fun kd-b/g) ?? []).length).toBe(3);
    expect((h.match(/class="kd-st-lead"/g) ?? []).length).toBe(3);
    expect((h.match(/class="kd-st-val"/g) ?? []).length).toBe(3);
    expect((h.match(/class="kd-st-share"/g) ?? []).length).toBe(3);
    expect(h).not.toContain('class="kd-drop"');
    expect(h).toContain("82% dropped out."); // 8,700 of 48,200 fell 82%; the accessible stage card retains it
    for (const w of ["Visited the site", "48,200", "Created an account", "8,700", "Paid", "1,350"]) expect(h).toContain(w);
  });
  test("a percent never carries a stray decimal (82%, not 82.0%)", () => { expect(markup()).not.toMatch(/\.0%/); });
});

describe("the new fixtures", () => {
  for (const f of ["82-chart-pie-radar-controls", "83-chart-large-numbers-on-a-phone"]) {
    test(`${f} has no doccheck issue`, () => {
      const d = parse(readFileSync(join(ROOT, `fixtures/format/${f}.dh.md`), "utf8"), { path: `format/${f}.dh.md` });
      expect(check(d)).toEqual([]);
    });
  }
  test("the pie and the radar of fixture 82 have a control that changes their numbers", () => {
    const d = parse(readFileSync(join(ROOT, "fixtures/format/82-chart-pie-radar-controls.dh.md"), "utf8"), { path: "x.dh.md" });
    const charts = d.blocks.filter((b: any) => b.type === "chart") as any[];
    expect(charts.map((c) => c.chart.kind)).toEqual(["pie", "radar"]);
    for (const c of charts) {
      const lo = evalChart11(c.chart, { ...Object.fromEntries(c.controls.filter((x: any) => x.kind !== "button").map((x: any) => [x.name, x.value])) }, 0);
      const slider = c.controls.find((x: any) => x.kind === "slider");
      const hi = evalChart11(c.chart, { ...Object.fromEntries(c.controls.filter((x: any) => x.kind !== "button").map((x: any) => [x.name, x.value])), [slider.name]: slider.max }, 0);
      expect(lo.error).toBeUndefined(); expect(hi.error).toBeUndefined();
      expect(JSON.stringify(hi.series[0].data)).not.toBe(JSON.stringify(lo.series[0].data));
    }
  });
});
