// B1 (pass 19, router lane): a line series whose values leave the axis range the writer set is cut at the plot's edge, so it never
// runs over the axis words. The Format page's greenhouse (y min 10, "Outside" down to 7) crossed "08:00" and "Dec 2 00:00" in 0.10.0.
import { describe, expect, test } from "bun:test";
import { chartFrom } from "../../../src/engine/charts/legacy";
import { buildChart } from "../../../src/engine/charts/build";
import { measure, setPhoneFont } from "../../../src/core/stage-core";
import type { Prim } from "../../../src/engine/types";
import { pathPts, through } from "../lines-chips";

const greenhouse = Bun.YAML.parse(`kind: line
title: Greenhouse temperature
tz: America/Los_Angeles
x: { scale: time, min: "2026-12-01T00:00", max: "2026-12-02T00:00", unit: hour, every: 4 }
y: { label: "°C", min: 10, max: 30 }
series:
  - name: Inside
    marker: circle
    data: [["2026-12-01T02:00", 13], ["2026-12-01T07:30", 15], ["2026-12-01T11:00", 23], ["2026-12-01T14:15", 28], ["2026-12-01T19:00", 20], ["2026-12-01T23:00", 15]]
  - name: Outside
    line: dashed
    marker: none
    data: [["2026-12-01T02:00", 7], ["2026-12-01T07:30", 9], ["2026-12-01T11:00", 14], ["2026-12-01T14:15", 17], ["2026-12-01T19:00", 11], ["2026-12-01T23:00", 9]]
  - name: Spikes
    marker: circle
    data: [["2026-12-01T04:00", 33], ["2026-12-01T12:00", 25], ["2026-12-01T20:00", 5]]
annotations:
  - goal: [18, 26]
    label: Growing range
`);
const draw = (w: number) => { const lg = chartFrom(greenhouse, {}, 0)!; setPhoneFont(w < 480); try { return buildChart(lg.spec, lg.values, { x: 0, y: 0, w, h: 340 }, { phone: w < 480, look: "stage", measure }).prims; } finally { setPhoneFont(false); } };
const box = (p: Extract<Prim, { k: "text" }>) => { const w = Math.max(...p.lines.map((l) => measure(l, p.font))), x = p.anchor === "start" ? p.x : p.anchor === "end" ? p.x - w : p.x - w / 2; return { x, y: p.y - 11, w, h: 14 * p.lines.length }; };

describe("a line past the axis range stops at the plot's edge", () => {
  for (const w of [1280, 700, 390]) test(`no series line runs over an axis word, at ${w}`, () => {
    const prims = draw(w);
    const lines = prims.filter((p): p is Extract<Prim, { k: "path" }> => p.k === "path" && p.key.startsWith("l:"));
    const words = prims.filter((p): p is Extract<Prim, { k: "text" }> => p.k === "text" && /\d/.test(p.lines.join("")));
    expect(lines.length).toBe(3);
    expect(words.some((t) => t.lines.join(" ").includes("08:00"))).toBe(true);
    const hits = lines.flatMap((l) => words.filter((t) => through(pathPts(l.d), box(t), 0)).map((t) => `${l.key} x "${t.lines.join(" ")}"`));
    expect(hits).toEqual([]);
    // and inside the plot: no point of a line below the lowest gridline's value or above the highest
    const ys = lines.flatMap((l) => pathPts(l.d).map((p) => p[1])), xAxisTop = Math.min(...words.filter((t) => /:\d\d/.test(t.lines.join(""))).map((t) => box(t).y));
    expect(Math.max(...ys)).toBeLessThan(xAxisTop);
    // a point past the range has no marker; the ones in range keep theirs
    const marks = prims.filter((p) => /^m:spikes:/i.test(p.key));
    expect(marks.length).toBe(1);
  });
});

// B1 (pass 19, router lane): a goal's name tag never sits on the data. At 390 the greenhouse's "Growing range" sat on the Inside line
// (0.10.0 too). The tag slides along its band to the nearest spot clear of every line, marker and value word.
const plain: any = Bun.YAML.parse(Bun.YAML.stringify(greenhouse)); plain.series = plain.series.slice(0, 2);
const drawP = (w: number) => { const lg = chartFrom(plain, {}, 0)!; setPhoneFont(w < 480); try { return buildChart(lg.spec, lg.values, { x: 0, y: 0, w, h: 340 }, { phone: w < 480, look: "stage", measure }).prims; } finally { setPhoneFont(false); } };
describe("a goal's tag keeps off the data", () => {
  for (const w of [1280, 700, 390, 341]) test(`"Growing range" touches no line or marker, at ${w}`, () => {
    const prims = drawP(w);
    const chip = prims.find((p): p is Extract<Prim, { k: "chip" }> => p.k === "chip" && p.words === "Growing range · 18–26")!; // (pass 20: the band's value in its words)
    expect(chip).toBeDefined();
    setPhoneFont(w < 480); const cw = measure(chip.words, "chip") * 1.15 + 24; setPhoneFont(false);
    const r = { x: chip.x - cw / 2, y: chip.y - 14, w: cw, h: 18 };
    const lines = prims.filter((p): p is Extract<Prim, { k: "path" }> => p.k === "path" && p.key.startsWith("l:"));
    expect(lines.filter((l) => through(pathPts(l.d), r, -1)).map((l) => l.key)).toEqual([]);
    const dots = prims.filter((p): p is Extract<Prim, { k: "dot" }> => p.k === "dot" && !p.key.startsWith("ann:")); // (its own pointer's dot is not data)
    expect(dots.filter((d) => d.x + d.r > r.x && d.x - d.r < r.x + r.w && d.y + d.r > r.y && d.y - d.r < r.y + r.h).map((d) => d.key)).toEqual([]);
  });
});
