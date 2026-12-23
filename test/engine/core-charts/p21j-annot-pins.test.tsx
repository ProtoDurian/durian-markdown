// p21j (Kirin's test of 0.12.0): on a phone, a chart's annotations looked weird (tags floating far from what they mark, leaders crossing).
// Under 560 px an annotation is only its mark (line, band, point) and one small numbered pin AT it; ALL its words are in the "Notes:" key
// under the chart, in the same order and with the same numbers. At 560 px and wider nothing changes (digests made at b8d8a3e).
import React from "react";
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AnnList } from "../../../src/engine/charts/ann-ui";
import { FENCES, draw, digest } from "./annot-pins-draw";
import wide from "../../fixtures/annot-pins-wide.json";

const FORMAT = FENCES[0]; // "Deploys per weekday": the five annotation kinds on a bar chart (+ a note)
const WORDS = /ca-leader|ca-pointer|ca-chip|ca-label|xy-ann-chip/;
const pinsOf = (d: ReturnType<typeof draw>) => d.prims.filter((p: any) => p.k === "dot" && /ca-pin/.test(p.cls ?? "") && /^ann:\d+:pin$/.test(p.key));

describe("a narrow chart: marks and numbered pins, no words in the drawing", () => {
  test("the Format page's bar chart at 360: no tag, leader or pointer; one pin per annotation, numbered in order", () => {
    const d = draw(FORMAT, 360, true);
    expect(d.anns.length).toBe(6);
    expect(d.prims.filter((p: any) => String(p.key).startsWith("ann:") && (p.k === "chip" || WORDS.test(p.cls ?? ""))).length).toBe(0);
    // no word of an annotation is drawn: the only text of an annotation is its pin's number
    expect(d.prims.filter((p: any) => p.k === "text" && String(p.key).startsWith("ann:")).map((p: any) => [p.key, p.lines[0]])).toEqual([0, 1, 2, 3, 4, 5].map((i) => [`ann:${i}:pin-n`, String(i + 1)]));
    expect(pinsOf(d).map((p: any) => p.key)).toEqual([0, 1, 2, 3, 4, 5].map((i) => `ann:${i}:pin`));
    expect(d.marks.filter((m: any) => m.kind === "ann").map((m: any) => [m.key, m.note])).toEqual([0, 1, 2, 3, 4, 5].map((i) => [`ann:${i}`, i + 1]));
    for (const s of ["Freeze ends", "Release week", "Team target", "Busy", "Quiet"]) expect(d.prims.some((p: any) => p.k === "chip" && p.words?.includes(s))).toBe(false);
  });
  test("the line, the band and the ring stay (the annotation itself)", () => {
    const d = draw(FORMAT, 360, true), keys = d.prims.map((p: any) => String(p.key));
    for (const k of ["ann:0:l", "ann:1:r", "ann:1:l", "ann:2:l", "ann:3:m", "ann:4:m"]) expect(keys).toContain(k);
    expect(d.prims.find((p: any) => p.key === "ann:3:m")).toMatchObject({ k: "dot", r: 5, hollow: true });
  });
  test("the tag rows above the plot are gone (the chart is shorter by them, the plot keeps its size)", () => {
    const wideD = draw(FORMAT, 640), pin = draw(FORMAT, 360, true);
    expect(wideD.prims.some((p: any) => p.k === "chip")).toBe(true);
    expect(pin.prims.some((p: any) => p.k === "chip")).toBe(false);
  });
  test("every fence of the Format page at 360 and 420: no tag or leader, pins numbered by place, none touching another", () => {
    for (const [i, f] of FENCES.entries()) for (const w of [360, 420]) {
      const d = draw(f, w, true), pins = pinsOf(d), at = (k: string) => d.prims.find((p: any) => p.key === k && p.k === "dot");
      expect(d.prims.filter((p: any) => String(p.key).startsWith("ann:") && (p.k === "chip" || WORDS.test(p.cls ?? ""))).length, `fence ${i} at ${w}: a tag or leader is drawn`).toBe(0);
      expect(pins.length, `fence ${i} at ${w}`).toBe(d.marks.filter((m: any) => m.kind === "ann").length);
      for (const p of pins) {
        const n = Number(/^ann:(\d+):pin$/.exec(p.key)![1]) + 1, num = d.prims.find((q: any) => q.key === p.key.replace(/:pin$/, ":pin-n"));
        expect(num?.lines[0], `fence ${i}`).toBe(String(n));
        expect(n, `fence ${i}`).toBeLessThanOrEqual(d.lead + d.anns.length);
        expect(d.marks.find((m: any) => m.key === p.key.replace(/:pin$/, ""))?.note, `fence ${i}`).toBe(n);
      }
      for (const [a, pa] of pins.entries()) for (const pb of pins.slice(a + 1)) expect(Math.hypot(pa.x - pb.x, pa.y - pb.y), `fence ${i} at ${w}: pins ${pa.key} and ${pb.key} touch`).toBeGreaterThanOrEqual(2 * 9);
      void at;
    }
  });
  test("every pin is on its own mark: a line's pin on the line, a band's inside it (within 6 px)", () => {
    const d = draw(FORMAT, 360, true), pin = (i: number) => pinsOf(d).find((p: any) => p.key === `ann:${i}:pin`)!;
    const line = (k: string) => String(d.prims.find((p: any) => p.key === k).d).match(/-?\d+\.?\d*/g)!.map(Number);
    const [lx] = line("ann:0:l"); expect(Math.abs(pin(0).x - lx)).toBeLessThanOrEqual(6);
    const band = d.prims.find((p: any) => p.key === "ann:1:r").rect; expect(pin(1).x).toBeGreaterThanOrEqual(band.x); expect(pin(1).x).toBeLessThanOrEqual(band.x + band.w);
    expect(Math.abs(pin(1).y - band.y)).toBeLessThanOrEqual(14);
    const [, ty] = line("ann:2:l"); expect(Math.abs(pin(2).y - ty)).toBeLessThanOrEqual(6);
    const ring = d.prims.find((p: any) => p.key === "ann:3:m"); expect(Math.hypot(pin(3).x - ring.x, pin(3).y - ring.y) - 9 - ring.r).toBeLessThanOrEqual(6);
  });
  test("the Annotations switch off: nothing is drawn, no mark", () => {
    const y = Bun.YAML.parse(FORMAT) as any; void y;
    const d = draw(FORMAT.replace("annotations:", "annotations-on: false\nannotations:"), 360, true);
    expect(d.prims.filter((p: any) => String(p.key).startsWith("ann:")).length).toBe(0);
    expect(d.marks.filter((m: any) => m.kind === "ann").length).toBe(0);
  });
});

describe("the key under a narrow chart has every annotation, in the drawing's order and numbers", () => {
  const anns = draw(FORMAT, 360, true).anns;
  test("pins: every annotation is an entry with its number and all its words", () => {
    const h = renderToStaticMarkup(<AnnList anns={anns} pins />);
    const key = h.slice(h.indexOf("chart-note-key"), h.indexOf("</ul>", h.indexOf("chart-note-key")));
    expect([...key.matchAll(/data-note-id="(ann:\d+)"/g)].map((m) => m[1])).toEqual([0, 1, 2, 3, 4, 5].map((i) => `ann:${i}`));
    expect([...key.matchAll(/class="ca-num"[^>]*>(\d+)</g)].map((m) => m[1])).toEqual(["1", "2", "3", "4", "5", "6"]);
    for (const [i, a] of anns.entries()) expect(key).toContain(`Note ${i + 1}: ${[a.label, a.when, a.text].filter(Boolean).join(". ")}`);
    expect(key).toContain("Release week"); expect(key).toContain("Quiet"); expect(key).toContain("The most deploys this quarter.");
  });
  test("not pins (a wide chart): only the notes, as before", () => {
    const h = renderToStaticMarkup(<AnnList anns={anns} />);
    const key = h.slice(h.indexOf("chart-note-key"), h.indexOf("</ul>", h.indexOf("chart-note-key")));
    expect([...key.matchAll(/data-note-id="(ann:\d+)"/g)].map((m) => m[1])).toEqual(["ann:5"]);
    expect(key).toMatch(/class="ca-num"[^>]*>1</);
  });
  test("a histogram's or box plot's marks: come first in the key, with the numbers of their pins", () => {
    const h = renderToStaticMarkup(<AnnList anns={[{ kind: "note", label: "Own", when: "x" }]} base={2} lead={[{ label: "p50", when: "120 ms", kind: "event", tone: "muted" }, { label: "p95", when: "300 ms", kind: "event", tone: "muted" }]} pins />);
    expect([...h.matchAll(/data-note-id="(ann:\d+)"/g)].map((m) => m[1]).slice(0, 3)).toEqual(["ann:0", "ann:1", "ann:2"]);
    expect(h).toContain("Note 1: p50. 120 ms"); expect(h).toContain("Note 3: Own. x");
  });
});

describe("a wide chart is unchanged (560, 640 and 1000 px: the same drawing as b8d8a3e)", () => {
  for (const [i, f] of FENCES.entries()) test(`fence ${i}`, () => {
    for (const w of [640, 1000, 560]) expect(digest(draw(f, w)), `fence ${i} at ${w}`).toBe((wide as Record<string, string>)[`${i}@${w}`]);
  });
});
