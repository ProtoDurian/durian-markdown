// pass 21g TYPE (Kirin: "text and numbers look very ugly"): data text is one face (Inter by default, token --font-data, one @font-face) on one scale
// (12 / 13 / 14 / 16 px), at the weights the face has, with tabular figures; the chart measures its words with a table made from that face.
import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { DATA_EM, dataW } from "../src/core/data-face";
import { DATA_MORE, DATA_WEIGHTS } from "../src/core/data-face-chars";
import { DATA_PX, DATA_WEIGHT, dataMeasure } from "../src/engine/charts/data-type";
import { Prims } from "../src/engine/charts/paint";
import { funnelMeasure, funnelTextMetrics } from "../src/engine/render/font";
import { buildCss } from "../scripts/build-css";

const ROOT = join(import.meta.dir, "..");
const theme = readFileSync(join(ROOT, "src/ui/theme.css"), "utf8"), site = readFileSync(join(ROOT, "example/site.css"), "utf8"), layer = readFileSync(join(ROOT, "src/styles/data-type.css"), "utf8");

test("one token and one @font-face name the data face; the file and its OFL notice are shipped", () => {
  expect(theme).toMatch(/--font-data: "DMD Data", "DMD Data Fallback Arial".*system-ui/);
  for (const css of [theme, site]) {
    const faces = [...css.matchAll(/@font-face \{ font-family: "DMD Data"; font-style: normal; font-weight: 100 900; font-display: optional; src: url\("fonts\/([^"]+)"\)/g)];
    expect(faces.length).toBe(1); // ONE face: swapping it is one line
    expect(existsSync(join(ROOT, "example/fonts", faces[0][1]))).toBe(true);
  }
  expect(existsSync(join(ROOT, "example/fonts/OFL-Inter.txt"))).toBe(true);
  expect(readFileSync(join(ROOT, "example/fonts/OFL-Inter.txt"), "utf8")).toContain("SIL OPEN FONT LICENSE Version 1.1");
  expect(theme).toContain("SIL OFL 1.1, fonts/OFL-Inter.txt");
});

test("the width table is the face's, with tabular figures: every digit is as wide as every other, at every weight", () => {
  for (const w of DATA_WEIGHTS) {
    expect(DATA_EM[w].length).toBe(95 + [...DATA_MORE].length);
    const digits = DATA_EM[w].slice(16, 26); // '0'..'9'
    expect(new Set(digits).size).toBe(1);
  }
  expect(dataW("1111", 14, 600)).toBeCloseTo(dataW("0000", 14, 600), 5);
  expect(dataW("iiii", 14, 500)).toBeLessThan(dataW("MMMM", 14, 500));
  expect(dataW("Total", 14, 400)).toBeLessThan(dataW("Total", 14, 600)); // heavier is wider
  expect(dataW("Total", 28, 500)).toBeCloseTo(2 * dataW("Total", 14, 500), 5);
  expect(dataW("", 14)).toBe(0);
  expect(dataW("a\u{1F600}b", 14) > dataW("ab", 14)).toBe(true); // a character the table lacks still takes room
});

test("the data scale is 12 / 13 / 14 / 16 px and the weights are 400, 500, 600 (no faux bold), the same on a phone", () => {
  for (const px of Object.values(DATA_PX)) expect([12, 13, 14, 16]).toContain(px);
  for (const w of Object.values(DATA_WEIGHT)) expect([400, 500, 600]).toContain(w);
  expect(DATA_PX.big).toBe(16); expect(DATA_PX.title).toBe(14); expect(DATA_PX.sub).toBe(12);
  expect(funnelTextMetrics("kd-st-val")).toMatchObject({ size: 16, weight: 600 });
  expect(funnelTextMetrics("kd-st-name")).toMatchObject({ size: 14, weight: 500 });
  expect(funnelTextMetrics("kd-st-share")).toMatchObject({ size: 13, weight: 500 });
  // the data face is narrower than the geometric one it replaces for numbers: a count at 16 px
  expect(funnelMeasure("48,200", "kd-st-val")).toBeLessThan(70);
});

test("a chart's words are drawn in the data face at the size and weight they were measured at", () => {
  const text = { k: "text", key: "x:tick", x: 0, y: 0, lines: ["12,345"], font: "sub", anchor: "start", ink: "muted", cls: "kd-tick" } as any;
  const chip = { k: "chip", key: "x:chip", x: 50, y: 20, words: "Peak 12%", role: "c1" } as any;
  const html = renderToStaticMarkup(React.createElement("svg", null, React.createElement(Prims, { drawn: [{ p: text, o: 1, key: text.key }, { p: chip, o: 1, key: chip.key }], phone: true })));
  expect(html).toContain('font-family="var(--font-data, var(--font-sans))"');
  expect(html).not.toContain("var(--font-sans)\"");
  expect(html).toContain('font-size="12"'); // a phone draws the same 12 px as a desktop: no 11 px
  expect(html).toContain('font-weight="400"');
  expect(dataMeasure("12,345", "sub")).toBeGreaterThan(dataW("12,345", 12, 400)); // a little slack: the face may load late
});

test("the data layer: only the four sizes, only the face's weights, tokens for colour; it is the last sheet of the build", () => {
  const body = layer.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const m of body.matchAll(/font-size:\s*([^;}]+)/g)) expect(m[1].trim()).toMatch(/^(var\(--fs-(d[1-4]|xs|s|m)\)|.9375rem)$/); // .9375rem: a chart title, a heading
  expect(body).not.toMatch(/font-weight:\s*(100|200|300|700|800|900)\b/);
  expect(body).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  const css = buildCss();
  expect(css.lastIndexOf("styles/data-type.css")).toBeGreaterThan(css.lastIndexOf("dh.css (the package"));
  expect(css).toContain(".dh-doc .chart");
  expect(css).toMatch(/--fs-s: var\(--fs-d3\)/);
  expect(css).not.toMatch(/@font-face[^}]*url\(/); // the package still loads no font (its local()-only fallback faces fetch nothing, pass 21k)
});
