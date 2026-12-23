// Pass 21h: neighbouring lines of one chart are easy to tell apart. A line has no fill to help, so a series that took a close family by name
// (`tone: 5` teal after `tone: 1` blue, "Library loans per month") is given the first Chart.js family that is clear of every earlier line.
import { describe, expect, test } from "bun:test";
import { apartLines, LINE_CLASH, type Ser } from "../../src/engine/charts/xy/model";
const HUE: Record<string, number | null> = { c1: 204, c2: 348, c3: 31, c4: 43, c5: 180, c6: 258, c7: null, c8: 140 };
const gap = (a: string, b: string) => { const x = HUE[a], y = HUE[b]; if (x == null || y == null) return 180; const d = Math.abs(x - y) % 360; return Math.min(d, 360 - d); };
const ser = (i: number, role: string, kind = "line") => ({ i, role, kind }) as unknown as Ser;
const run = (roles: string[], named = true) => { const s = roles.map((r, i) => ser(i, r)); apartLines(s, () => named); return s.map((x) => x.role); };
const lit = (r: string) => r.split(">").pop()!; // the family light paints
describe("lines of one chart take colours that are clearly apart", () => {
  test("Library loans: blue, teal (tone 5), purple becomes blue, red, purple", () => { expect(run(["c1", "c5", "c6"])).toEqual(["c1", "c5>c2", "c6"]); });
  test("no two lines of any named set are closer than the limit, whatever the tones", () => {
    for (let a = 1; a <= 8; a++) for (let b = 1; b <= 8; b++) for (let c = 1; c <= 8; c++) {
      const raw = run([`c${a}`, `c${b}`, `c${c}`]), out = raw.map(lit);
      for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) if (out[i] === out[j]) expect(JSON.stringify([a, b, c, out])).toBe("a repeated colour only when the author repeated it");
      // an earlier line is never moved; a later one that was moved is clear of all before it
      expect(out[0]).toBe(`c${a}`);
      for (let j = 1; j < 3; j++) if (raw[j].includes(">")) expect(raw[j].split(">")[0]).toBe([`c${a}`, `c${b}`, `c${c}`][j]);
      for (let j = 1; j < 3; j++) if (out[j] !== [`c${a}`, `c${b}`, `c${c}`][j]) for (let i = 0; i < j; i++) expect(gap(out[i], out[j])).toBeGreaterThanOrEqual(LINE_CLASH);
    }
  });
  test("series with no tone keep the palette order; bars are never moved", () => {
    expect(run(["c1", "c2", "c3", "c4"], false)).toEqual(["c1", "c2", "c3", "c4"]);
    const bars = [ser(0, "c1", "bar"), ser(1, "c5", "bar")]; apartLines(bars, () => true); expect(bars.map((s) => s.role)).toEqual(["c1", "c5"]);
  });
});

import { rowsOfLines } from "../../src/engine/charts/xy/shared";
describe("a card's dot matches the drawn mark", () => {
  test("a line, area or point series' dot is its edge colour; a bar's is the fill (its family)", () => {
    const sers = [{ i: 0, name: "A", role: "c1", kind: "line" }, { i: 1, name: "B", role: "c2", kind: "bar" }, { i: 2, name: "C", role: "c3", kind: "area" }];
    const rows = rowsOfLines([{ s: 0, v: "A: 1" }, { s: 1, v: "B: 2" }, { s: 2, v: "C: 3" }], sers)!;
    expect(rows.map((r) => r.role)).toEqual(["var(--c1-mark-edge)", "c2", "var(--c3-mark-edge)"]);
    expect(rowsOfLines([{ s: 0, v: "A: 1" }], [{ i: 0, name: "A", role: "c5>c2", kind: "line" }])![0].role).toBe("var(--c2-mark-edge-x, var(--c5-mark-edge))");
  });
});

import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Prims } from "../../src/engine/charts/paint";
describe("a line light moves to another family keeps its own colour in dark (c08)", () => {
  const html = renderToStaticMarkup(React.createElement("svg", null, React.createElement(Prims, { phone: false, drawn: [
    { key: "l", o: 1, p: { k: "path", key: "l", d: "M0 0L10 10", role: "c5>c2", width: "line", fill: "none", cls: "xy-line" } },
    { key: "d", o: 1, p: { k: "dot", key: "d", x: 1, y: 1, r: 4, role: "c5>c2", cls: "xy-marker" } },
    { key: "k", o: 1, p: { k: "path", key: "k", d: "M0 0L16 0", role: "c5>c2", width: "line", cls: "xy-key" } },
  ] as any })));
  test("the line, its marker and its legend key read the light-only token, then the family's own edge (dark: unset, so c5 as before)", () => {
    expect(html.split("var(--c2-mark-edge-x, var(--c5-mark-edge, var(--c5-mark, var(--c5))))").length - 1).toBe(3);
    expect(html).not.toContain(">c2");
  });
});

describe("a band or range annotation is the fill colour at a low opacity, no darker edge (pass 21h)", () => {
  const h = renderToStaticMarkup(React.createElement("svg", null, React.createElement(Prims, { phone: false, drawn: [
    { key: "r", o: 1, p: { k: "rect", key: "r", rect: { x: 0, y: 0, w: 10, h: 10 }, fill: "soft", role: "c4", edge: "none", cls: "xy-ann-fill" } },
    { key: "l", o: 1, p: { k: "path", key: "l", d: "M0 0L10 0", role: "c4", dashed: true, width: "line", cls: "xy-ann" } },
  ] as any })));
  test("the band reads --cN-band (light: the mark; dark: soft) and its dashed line the mark, not the edge", () => {
    expect(h).toContain('fill="var(--c4-band, var(--c4-soft))"');
    expect(h).toMatch(/class="xy-ann"[^>]*stroke="var\(--c4-mark, var\(--c4\)\)"|stroke="var\(--c4-mark, var\(--c4\)\)"[^>]*class="xy-ann"/);
    expect(h).not.toContain("--c4-mark-edge");
  });
  test("the opacity is a token: .2 in light, .45 in dark", async () => {
    const { XY_CSS } = await import("../../src/engine/charts/xy/css");
    expect(XY_CSS).toContain(".xy-ann-fill{fill-opacity:var(--ann-fill-o,.45)}");
  });
});

describe("every colour a chart paints is a well-formed var() (balanced parentheses)", () => {
  test("a plain line, an apart line and a band", () => {
    const h = renderToStaticMarkup(React.createElement("svg", null, React.createElement(Prims, { phone: false, drawn: ["c1", "c5>c2"].map((role, i) => ({ key: "l" + i, o: 1, p: { k: "path", key: "l" + i, d: "M0 0L10 10", role, width: "line", fill: "none", cls: "xy-line" } })) as any })));
    for (const v of h.match(/(?:stroke|fill)="(var\([^"]*)"/g) ?? []) { const s = v.slice(v.indexOf('"') + 1, -1); expect([s.split("(").length, s.split(")").length]).toEqual([s.split("(").length, s.split("(").length]); }
    expect(h).toContain('stroke="var(--c1-mark-edge, var(--c1-mark, var(--c1)))"');
    expect(h).toContain('stroke="var(--c2-mark-edge-x, var(--c5-mark-edge, var(--c5-mark, var(--c5))))"');
  });
});
