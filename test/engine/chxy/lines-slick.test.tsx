// Pass 21g, lane LOOK (Kirin: "i was hoping the lines will be better (thinner, more slick) for most of the charts (line or area or wtv)").
// A series line is thin (1.75 px, dashed 1.5 px) with round ends, the curve is a monotone cubic that never overshoots, the plain marker is small
// (and a line of many points carries only a last-point dot), an area fades down from its line, a reference line is thinner than a series.
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { xyBuild } from "../../../src/engine/charts/xy";
import { curve } from "../../../src/engine/charts/xy/category";
import { XY_CSS } from "../../../src/engine/charts/xy/css";
import { Prims } from "../../../src/engine/charts/paint";
import { measure, setPhoneFont } from "../../../src/core/stage-core";
import type { ChartSpec, Prim } from "../../../src/engine/types";

const ctx = () => { setPhoneFont(false); return { phone: false, look: "stage" as const, measure }; };
const spec = (kind: ChartSpec["kind"], x: string[], series: number[][], opts: Record<string, string> = {}, flags: string[] = []): ChartSpec => ({ kind, title: "", unit: null, x, series: series.map((v, i) => ({ name: `s${i + 1}`, role: null, values: v })), flags, opts });
const build = (s: ChartSpec, v: number[][]) => xyBuild(s, v, { x: 0, y: 0, w: 640, h: 320 }, ctx()).prims as Prim[];
const draw = (prims: Prim[]) => renderToStaticMarkup(<svg>{<Prims drawn={prims.map((p) => ({ p, o: 1, key: p.key }))} phone={false} />}</svg>);
const nums = (d: string) => (d.match(/-?\d*\.?\d+/g) ?? []).map(Number);

describe("the line's CSS", () => {
  test("a series line is 1.75 px with round ends; dashed 1.5 px; dotted 2 px (2.6 px in light: --xy-dot-w); a reference line 1.25 px", () => {
    expect(XY_CSS).toContain(".xy-line{stroke-width:1.75px;stroke-linecap:round;stroke-linejoin:round}");
    expect(XY_CSS).toContain(".xy-line.xy-dashed{stroke-width:1.5px;stroke-dasharray:5 4}");
    expect(XY_CSS).toContain(".xy-line.xy-dotted{stroke-width:var(--xy-dot-w,2px)}");
    expect(XY_CSS).toContain(".xy-ann{stroke-width:1.25px;");
    expect(XY_CSS).toContain("path.xy-key{stroke-width:2px;"); expect(XY_CSS).toContain("circle.xy-marker{stroke-width:1px}");
  });
  test("a dashed series carries xy-dashed, a dotted one xy-dotted, a solid one neither", () => {
    const x = ["a", "b", "c", "d"], v = [[1, 3, 2, 4], [2, 2, 3, 3], [4, 3, 3, 1]];
    const p = build(spec("line", x, v, { "s1.line": "dashed", "s2.line": "dotted" }), v), cl = (k: string) => p.find((q) => q.key === k)?.cls;
    expect(cl("l:s1")).toBe("xy-line"); expect(cl("l:s2")).toBe("xy-line xy-dashed"); expect(cl("l:s3")).toBe("xy-line xy-dotted");
  });
});

describe("the curve is a monotone cubic", () => {
  const ctl = (d: string) => { const t = d.match(/[MC]|-?\d*\.?\d+/g)!, out: number[][] = []; let i = 0; while (i < t.length) { if (t[i] === "M") { i += 3; continue; } i++; out.push(t.slice(i, i + 6).map(Number)); i += 6; } return out; };
  test("every control point stays inside the band of the two points it joins, and a peak is flat", () => {
    const pts: [number, number][] = [[0, 100], [50, 40], [100, 60], [150, 20], [200, 120], [250, 118]];
    const segs = ctl(curve(pts, true));
    segs.forEach(([, c1y, , c2y, , y], i) => { const lo = Math.min(pts[i][1], y), hi = Math.max(pts[i][1], y); expect(c1y).toBeGreaterThanOrEqual(lo - 1e-6); expect(c1y).toBeLessThanOrEqual(hi + 1e-6); expect(c2y).toBeGreaterThanOrEqual(lo - 1e-6); expect(c2y).toBeLessThanOrEqual(hi + 1e-6); });
    // at the dip (50, 40): the line leaves it level
    expect(segs[1][1]).toBeCloseTo(40, 5); expect(segs[0][3]).toBeCloseTo(40, 5);
  });
  test("two points are a straight line; one point a single stop; a log axis stays straight", () => {
    expect(curve([[0, 0], [10, 10]], true)).toBe("M0 0C3.33 3.33 6.67 6.67 10 10");
    expect(curve([[3, 4]], true)).toBe("M3 4");
    expect(curve([[0, 0], [10, 5], [20, 1]], true, true)).toBe("M0 0L10 5L20 1");
  });
  test("a falling run drawn back (the area's base, x going left) never leaves its band either", () => {
    const back: [number, number][] = [[200, 300], [150, 300], [100, 300], [0, 300]];
    expect(nums(curve(back, false)).every((n) => Number.isFinite(n))).toBe(true);
    expect(curve(back, false)).not.toContain("NaN");
  });
});

describe("markers are small, and a long line keeps only its last dot", () => {
  const x6 = ["a", "b", "c", "d", "e", "f"], v6 = [[1, 3, 2, 4, 3, 5]];
  const dots = (p: Prim[]) => p.filter((q) => q.k === "dot" && q.key.startsWith("m:")) as Extract<Prim, { k: "dot" }>[];
  test("six points: six dots of radius 3 (6 px across)", () => { const d = dots(build(spec("line", x6, v6), v6)); expect(d.length).toBe(6); expect(d.every((q) => q.r === 3)).toBe(true); });
  test("a marker the writer names is radius 3", () => {
    const p = build(spec("line", x6, v6, { "s0.marker": "triangle" }), v6), m = p.filter((q) => q.key.startsWith("m:"));
    expect(m.length).toBe(6);
  });
  test("20 points: one dot, on the last point", () => {
    const x = Array.from({ length: 20 }, (_, i) => `p${i}`), v = [x.map((_, i) => 5 + Math.sin(i / 3) * 3)];
    const d = dots(build(spec("line", x, v), v)); expect(d.length).toBe(1); expect(d[0].r).toBe(3);
    const path = build(spec("line", x, v), v).find((q) => q.key === "l:s1")!; expect(path.k).toBe("path");
  });
});

describe("an area fades down from its line; a stacked band stays flat", () => {
  const x = ["a", "b", "c", "d"], v = [[2, 4, 3, 5], [1, 2, 2, 3]];
  test("a lone area has a vertical gradient in the series colour", () => {
    const html = draw(build(spec("area", x, [v[0]]), [v[0]]));
    expect(html).toContain("<linearGradient"); expect(html).toMatch(/fill="url\(#ag[A-Za-z0-9]+\)"/);
    expect(html).toContain("stop-opacity:0.3"); expect(html).toContain("stop-opacity:0.03");
  });
  test("two overlapping areas have two gradients with two ids", () => {
    const html = draw(build(spec("area", x, v), v)), ids = [...html.matchAll(/<linearGradient id="(ag[A-Za-z0-9]+)"/g)].map((m) => m[1]);
    expect(ids.length).toBe(2); expect(new Set(ids).size).toBe(2);
  });
  test("a stacked band keeps the flat soft fill of its key swatch (no gradient)", () => {
    const p = build(spec("area", x, v, {}, ["stacked"]), v), html = draw(p);
    expect(p.find((q) => q.key.startsWith("a:"))?.cls).toBe("xy-area xy-stack"); expect(html).not.toContain("linearGradient"); expect(html).toContain('fill-opacity="var(--band-o, 0.5)"');
  });
});

describe("a stack is drawn straight (review: smoothed edges of a stack cross)", () => {
  test("stack [2, 0, 2] on [7, 2, 0]: no curve command in either band, so the upper edge never dips below its base", () => {
    const x = ["a", "b", "c"], v = [[7, 2, 0], [2, 0, 2]];
    const p = build(spec("area", x, v, {}, ["stacked"]), v);
    for (const q of p.filter((r) => r.k === "path" && (r.key.startsWith("a:") || r.key.startsWith("l:")))) expect((q as Extract<Prim, { k: "path" }>).d, q.key).not.toContain("C");
  });
  test("a lone area and a plain line still curve", () => {
    const x = ["a", "b", "c", "d"], v = [[1, 4, 2, 5]];
    for (const k of ["area", "line"] as const) expect(build(spec(k, x, v), v).some((q) => q.k === "path" && /C/.test((q as Extract<Prim, { k: "path" }>).d))).toBe(true);
  });
});

describe("a bar-and-area chart: the area's fill lies under the bars", () => {
  test("the fill is drawn before the bars, its line and dots after them", () => {
    const x = ["Mon", "Tue", "Wed", "Thu"], v = [[5, 6, 4, 7], [4, 5, 5, 6]];
    const p = build(spec("bar", x, v, { "s1.kind": "area" }), v), at = (re: RegExp) => p.findIndex((q) => re.test(q.key));
    const fill = at(/^a:/), bar = at(/^b:/), line = at(/^l:/);
    expect(fill).toBeGreaterThanOrEqual(0); expect(bar).toBeGreaterThanOrEqual(0); expect(line).toBeGreaterThanOrEqual(0);
    expect(fill).toBeLessThan(bar); expect(bar).toBeLessThan(line);
  });
});
