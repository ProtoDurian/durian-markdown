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
const WORDS = /ca-leader|ca-pointer(?!-cell)|ca-chip|ca-label|xy-ann-chip/; // (the outline round a marked cell, ca-pointer-cell, is a mark, not a pointer)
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
      for (const [a, pa] of pins.entries()) for (const pb of pins.slice(a + 1)) expect(Math.hypot(pa.x - pb.x, pa.y - pb.y), `fence ${i} at ${w}: pins ${pa.key} and ${pb.key} touch`).toBeGreaterThanOrEqual(22);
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

describe("review of the phone pins: whole inside the chart, 4 px apart, off the marks, the laptop tags' own words in the key", () => {
  const annMarks = (d: ReturnType<typeof draw>) => d.marks.filter((m: any) => m.kind === "ann");
  test("every fence at 344, 360 and 420: each pin is whole inside the chart box and 22 px (a 4 px gap) or more from every other", () => {
    for (const [i, f] of FENCES.entries()) for (const w of [344, 360, 420]) {
      const d = draw(f, w, true), pins = pinsOf(d), H = Math.max(d.rectH, d.h ?? 0);
      for (const p of pins) {
        expect(p.x - 9, `fence ${i} at ${w}: ${p.key} left`).toBeGreaterThanOrEqual(0); expect(p.x + 9, `fence ${i} at ${w}: ${p.key} right`).toBeLessThanOrEqual(w);
        expect(p.y - 9, `fence ${i} at ${w}: ${p.key} top`).toBeGreaterThanOrEqual(0); expect(p.y + 9, `fence ${i} at ${w}: ${p.key} bottom`).toBeLessThanOrEqual(H);
      }
      for (const [a, pa] of pins.entries()) for (const pb of pins.slice(a + 1)) expect(Math.hypot(pa.x - pb.x, pa.y - pb.y), `fence ${i} at ${w}: ${pa.key} and ${pb.key}`).toBeGreaterThanOrEqual(22);
    }
  });
  test("a pin never covers the ring or dot of its own annotation or another's", () => {
    for (const [i, f] of FENCES.entries()) for (const w of [360, 420]) {
      const d = draw(f, w, true);
      for (const p of pinsOf(d)) for (const q of d.prims.filter((q: any) => q.k === "dot" && /^ann:\d+:m$/.test(q.key))) expect(Math.hypot(p.x - q.x, p.y - q.y), `fence ${i} at ${w}: ${p.key} on ${q.key}`).toBeGreaterThanOrEqual(9 + q.r - 0.6);
    }
  });
  test("the Format page's bar chart: no pin covers a bar (the note on the Thu bar sits on its top edge, the pins of lines and the band are in the row over the plot)", () => {
    const d = draw(FORMAT, 360, true), bars = d.prims.filter((p: any) => p.k === "rect" && /^b:/.test(String(p.key))), box = (q: any) => q.rect;
    expect(bars.length, "bars found").toBeGreaterThanOrEqual(5);
    for (const p of pinsOf(d)) for (const q of bars) { const b = box(q), dx = Math.max(b.x - p.x, 0, p.x - b.x - b.w), dy = Math.max(b.y - p.y, 0, p.y - b.y - b.h); expect(dx * dx + dy * dy, `${p.key} covers ${q.key}`).toBeGreaterThanOrEqual(8.5 * 8.5); }
  });
  test("a hollow dot's pin is beside it, touching its edge", () => {
    for (const f of FENCES) { const d = draw(f, 360, true); for (const q of d.prims.filter((q: any) => q.k === "dot" && q.hollow && /^ann:\d+:m$/.test(q.key))) {
      const p = pinsOf(d).find((p: any) => p.key === q.key.replace(/:m$/, ":pin"))!;
      expect(Math.hypot(p.x - q.x, p.y - q.y) - 9 - q.r, q.key).toBeLessThanOrEqual(2); } }
  });
  test("the key's words are the laptop tags' own: 'Busy · Tue: 22' whole, no 'y = ...', units kept", () => {
    const d = draw(FORMAT, 360, true);
    expect(annMarks(d).map((m: any) => m.said)).toEqual(["Freeze ends · Mon", "Release week · Wed–Thu", "Team target · 20", "Busy · Tue: 22", "Quiet · Fri: 11", undefined]);
    const said = Object.fromEntries(annMarks(d).flatMap((m: any) => (m.said ? [[Number(m.key.slice(4)), m.said]] : [])));
    const h = renderToStaticMarkup(<AnnList anns={d.anns} pins said={said} />), key = h.slice(h.indexOf("chart-note-key"), h.indexOf("</ul>", h.indexOf("chart-note-key")));
    expect(key).toContain("Busy · Tue: 22"); expect(key).toContain("Team target · 20"); expect(key).toContain("Record · Thu · The most deploys this quarter."); expect(key).not.toContain("y = ");
    for (const [i, f] of FENCES.entries()) for (const m of annMarks(draw(f, 360, true))) if ((m as any).said) expect((m as any).said, `fence ${i} ${m.key}`).not.toMatch(/\by = |^y\b/);
  });
  test("the Format page's other charts: 'Target · 45', 'Good enough · 4', 'Our limit · 10', '250 ms' and a price as the laptop writes them", () => {
    const all = FENCES.flatMap((f) => annMarks(draw(f, 360, true)).map((m: any) => m.said as string | undefined)).filter(Boolean) as string[];
    expect(all).toContain("Target · 45"); expect(all).toContain("Good enough · 4"); expect(all).toContain("Our limit · 10");
    expect(all.some((s) => /250 ms/.test(s))).toBe(true);
  });
});

describe("a note on a day or a heatmap cell: the cell is outlined and the pin does not hide it", () => {
  test("the calendar: the marked day keeps an outline, its pin touches the cell's top edge and covers none of it", () => {
    const f = FENCES.find((x) => /kind: calendar/.test(x))!, d = draw(f, 360, true);
    const cell = d.prims.find((p: any) => p.key === "ann:0:cell"), pin = pinsOf(d)[0], day = d.prims.find((p: any) => p.key === "day:2026-10-13")!.rect;
    expect(cell, "the day's outline").toBeTruthy();
    const dx = Math.max(day.x - pin.x, 0, pin.x - day.x - day.w), dy = Math.max(day.y - pin.y, 0, pin.y - day.y - day.h);
    expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(9); expect(Math.hypot(dx, dy)).toBeLessThanOrEqual(11);
  });
  test("the heatmap: the marked cell keeps its outline, the pin is at the cell (middle of its top edge), not at a corner", () => {
    const f = FENCES.find((x) => /kind: heatmap/.test(x))!, d = draw(f, 360, true);
    const cell = d.prims.find((p: any) => p.key === "ann:0:cell").rect, pin = pinsOf(d)[0];
    expect(Math.abs(pin.x - (cell.x + cell.w / 2))).toBeLessThanOrEqual(1); expect(Math.abs(pin.y - (cell.y + 1))).toBeLessThanOrEqual(2);
  });
});

describe("round 3: off the curve, outside the arc, a step is words", () => {
  const polys = (d: ReturnType<typeof draw>) => d.prims.filter((p: any) => p.k === "path" && !String(p.key).startsWith("ann:") && /^l:/.test(String(p.key)));
  test("visitors per day: no pin sits on the curve (at least 12 px from its line, the Weekend target pin at least 18) and none touches the plot's right edge, at 312 to 360", async () => {
    const { polysOf } = await import("../../../src/engine/charts/xy/shared");
    const f = FENCES.find((x) => /title: Visitors per day/.test(x))!;
    for (const w of [312, 328, 344, 360]) {
      const d = draw(f, w, true), right = Math.max(...d.prims.filter((q: any) => q.k === "path" && /xy-grid/.test(q.cls ?? "")).flatMap((q: any) => polysOf(q.d).flat().map((pt: number[]) => pt[0])));
      for (const p of pinsOf(d)) expect(p.x + 9, `pin ${p.key} clear of the plot's right edge at ${w}`).toBeLessThanOrEqual(right - 2);
      for (const p of pinsOf(d)) for (const q of polys(d)) for (const pts of polysOf((q as any).d)) for (let j = 1; j < pts.length; j++) {
        const [ax, ay] = pts[j - 1], [bx, by] = pts[j], dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy || 1, u = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.y - ay) * dy) / l));
        expect(Math.hypot(p.x - ax - u * dx, p.y - ay - u * dy), `pin ${p.key} at ${w}`).toBeGreaterThanOrEqual(p.key === "ann:2:pin" ? 18 : 12);
      }
    }
  });
  test("calls by hour: the Afternoon note's pin is just outside the wedge's outer arc (touching it), not on it", async () => {
    const { polysOf, inPoly } = await import("../../../src/engine/charts/xy/shared");
    const f = FENCES.find((x) => /title: Calls by hour of the day/.test(x))!;
    for (const w of [312, 328, 360]) {
      const d = draw(f, w, true), pin = pinsOf(d).find((p: any) => p.key === "ann:1:pin")!;
      const wedge = d.prims.find((p: any) => p.k === "path" && /^slice:0:2/.test(String(p.key))) as any, polysW = polysOf(wedge.d);
      let near = Infinity, inside = false;
      for (const pts of polysW) {
        if (inPoly(pin.x, pin.y, pts)) inside = true;
        for (let j = 1; j < pts.length; j++) {
          const [ax, ay] = pts[j - 1], [bx, by] = pts[j], dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy || 1, u = Math.max(0, Math.min(1, ((pin.x - ax) * dx + (pin.y - ay) * dy) / l));
          near = Math.min(near, Math.hypot(pin.x - ax - u * dx, pin.y - ay - u * dy));
        }
      }
      expect(inside, `pin inside the wedge at ${w}`).toBe(false);
      expect(near, `pin clear of the arc at ${w}`).toBeGreaterThanOrEqual(9); expect(near).toBeLessThanOrEqual(14);
    }
  });
  test("a chart's step caption: a plain 'Step 2 of 2: ...' on a phone, the numbered badge on a laptop", async () => {
    const { StaticSteps } = await import("../../../src/parts/kit/static");
    const titles = ["Before the change", "After the shorter sign-up form."];
    const phone = renderToStaticMarkup(React.createElement(StaticSteps, { titles, i: 1, plain: true })), laptop = renderToStaticMarkup(React.createElement(StaticSteps, { titles, i: 1 }));
    expect(phone).toContain("Step 2 of 2: After the shorter sign-up form.");
    expect(phone).not.toContain("cw-num");
    expect(laptop).toContain('<span class="cw-num">2</span>');
    expect(laptop).not.toContain("Step 2 of 2");
    expect(laptop).toContain('<p class="dh-static-cap"><span class="cw-num">2</span> After the shorter sign-up form.</p>');
  });
});

describe("the Stepper (every stepping part, the chart kinds too) passes the plain step words on", () => {
  test("static + plain: 'Step 2 of 2: ...' without the numbered badge; not plain: the badge", async () => {
    const { Stepper } = await import("../../../src/parts/kit/view");
    const st = { sx: { on: true, print: false }, i: 1 } as any, titles = ["Before", "After the shorter sign-up form."];
    const phone = renderToStaticMarkup(React.createElement(Stepper, { n: 2, titles, st, ui: {} as any, plain: true })), laptop = renderToStaticMarkup(React.createElement(Stepper, { n: 2, titles, st, ui: {} as any }));
    expect(phone).toContain("Step 2 of 2: After the shorter sign-up form."); expect(phone).not.toContain("cw-num");
    expect(laptop).toContain('<span class="cw-num">2</span>'); expect(laptop).not.toContain("Step 2 of 2");
  });
});
