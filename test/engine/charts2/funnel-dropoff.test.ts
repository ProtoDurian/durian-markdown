// p21g (Kirin): the Bars look shows each stage's drop-off as an outline (ghost) bar the length of the stage before, with the drop-off percent in the number
// column; the Funnel look is a true funnel (bands centred on one axis, a symmetric drop-off shape, the horizontal guide to each number kept).
import { describe, expect, test } from "bun:test";
import { measure, setPhoneFont } from "../../../src/core/stage-core";
import { kindBuild, kindHeight, specOfView } from "../../../src/engine/charts/kinds";
import { decimalsOf, dropText, fixedPct, ghostWidth, isDrop, GHOST_TAIL, MIN_LEADER } from "../../../src/engine/charts/kinds/funnel";
import { measureAt } from "../../../src/engine/render/font";
import type { Prim } from "../../../src/engine/types";

type T = Extract<Prim, { k: "text" }>;
const nums = (d: string): number[] => (d.match(/-?\d+\.?\d*/g) ?? []).map(Number);
const view = (rows: [string, number][], style: string, extra: object = {}): any => ({ kind: "funnel", title: "T", yLabel: "", fmt: { format: "number" }, tone: "c1", style,
  stages: rows.map(([name, value], i) => ({ name, value, ofFirst: value / rows[0][1], ofPrev: i ? value / rows[i - 1][1] : null })), ...extra });
const draw = (v: any, w: number) => {
  const { spec } = specOfView(v), h = kindHeight(spec, w), phone = w < 480;
  setPhoneFont(phone);
  const b = kindBuild(spec, { x: 0, y: 0, w, h }, { phone, look: "stage", measure, step: 0, prev: null, max: [], lit: [] } as any);
  return { h, ...b };
};
const path = (ps: Prim[], key: string): any => ps.find((p) => p.key === key);
const text = (ps: Prim[], key: string): T => ps.find((p): p is T => p.k === "text" && p.key === key)!;
const words = (ps: Prim[]) => ps.filter((p): p is T => p.k === "text");
const ROWS: [string, number][] = [["Visited the site", 48200], ["Opened a product page", 19600], ["Created an account", 8700], ["Started a trial", 4100], ["Paid", 1350]];
const LONG: [string, number][] = [["Visited the site", 48200], ["Opened the sign-up page", 19600], ["Created an account", 8700], ["Started a free trial of the paid plan", 4100], ["Paid", 1350],
  ["A stage with a really quite long name that goes on and on to a third line", 900], ["Averyveryveryveryverylongwordwithnospacesatalltotestabreak", 300]];
const WIDTHS = [296, 330, 360, 375, 390, 412, 430, 480, 640, 768, 1024, 1280, 1378, 1920];
const box = (p: T) => { const w = Math.max(...p.lines.map((l) => measureAt(l, p.font, false))) * (/kd-st-val/.test(p.cls ?? "") ? 17 : 15) / 13.5, x0 = p.anchor === "end" ? p.x - w : p.anchor === "middle" ? p.x - w / 2 : p.x; return { x0, x1: x0 + w, y0: p.y - 16, y1: p.y + 5 + (p.lines.length - 1) * 22 }; };

describe("the drop-off words", () => {
  test("a drop is a minus and the rounded percent lost; a rise a plus; the same is 0%; the first stage has none", () => {
    expect(dropText(null)).toBeNull();
    expect(dropText(0.26)).toBe("\u221274%");
    expect(dropText(0.407)).toBe("\u221259.3%");
    expect(dropText(1.25)).toBe("+25%");
    expect(dropText(1)).toBe("0%");
    expect(dropText(0.9999)).toBe("0%"); // never "-0%"
    expect(dropText(0.742, 1)).toBe("\u221225.8%");
    expect(dropText(0.31, 1)).toBe("\u221269.0%"); // one rule per chart: every percent has its decimal when any has
    expect(dropText(1, 1)).toBe("0.0%");
  });
  test("one rule per chart for the share and the drop-off: whole numbers only when every one is whole, else one decimal each", () => {
    const st = (rows: number[]) => rows.map((v, i) => ({ ofFirst: v / rows[0], ofPrev: i ? v / rows[i - 1] : null }));
    expect(decimalsOf(st([100, 50, 25]))).toBe(0);
    expect(decimalsOf(st([1200, 310, 96]))).toBe(1);
    expect(fixedPct(0.08, 1)).toBe("8.0%"); expect(fixedPct(0.258, 1)).toBe("25.8%"); expect(fixedPct(1, 1)).toBe("100.0%"); expect(fixedPct(0.5, 0)).toBe("50%");
  });
  test("a real drop always has a ghost tail of at least 6 px past its filled bar; a rise or the same count has none", () => {
    expect(isDrop(0.26)).toBe(true); expect(isDrop(0.9999)).toBe(false); expect(isDrop(1)).toBe(false); expect(isDrop(1.2)).toBe(false); expect(isDrop(null)).toBe(false);
    expect(ghostWidth(300, 100, true)).toBe(300);
    expect(ghostWidth(12, 12, true)).toBe(12 + GHOST_TAIL); // both at the minimum width
    expect(ghostWidth(100, 99, true)).toBe(99 + GHOST_TAIL);
    expect(ghostWidth(100, 100, false)).toBe(100); expect(ghostWidth(100, 101, false)).toBe(101);
  });
});

describe("the Bars look: an outline bar for the drop-off, behind the filled bar", () => {
  for (const w of WIDTHS) test(`at ${w}: each stage after the first has a ghost the length of the stage before, level with its bar; the first has none`, () => {
    const { prims } = draw(view(ROWS, "bars"), w);
    expect(path(prims, "stage:0:lost")).toBeUndefined();
    expect(text(prims, "stage:0:drop")).toBeUndefined();
    for (let i = 1; i < ROWS.length; i++) {
      const bar = nums(path(prims, `stage:${i}`).d), prev = nums(path(prims, `stage:${i - 1}`).d), ghost = path(prims, `stage:${i}:lost`);
      const g = nums(ghost.d);
      expect(ghost.cls).toContain("kd-ghost"); expect(ghost.cls).not.toContain("kd-ghost-off"); // every stage here really dropped
      expect(g[0]).toBe(bar[0]); expect(g[2]).toBeCloseTo(Math.max(prev[2], bar[2] + GHOST_TAIL), 1); // from the bars' one origin to the end of the bar before, at least 6 px past the filled bar (two bars at the minimum width still show their loss)
      expect(g[2] - bar[2]).toBeGreaterThanOrEqual(GHOST_TAIL - 0.01);
      expect(g[1]).toBe(bar[1]); expect(g[4]).toBe(bar[4]); // the bar's own height
      expect(prims.indexOf(ghost)).toBeLessThan(prims.indexOf(path(prims, `stage:${i}`))); // behind the filled bar
    }
  });
  for (const w of WIDTHS) test(`at ${w}: the drop-off percent is the stage's own, in one column, on its row`, () => {
    for (const rows of [ROWS, LONG]) {
      const { prims, h } = draw(view(rows, "bars"), w);
      const drops = rows.map((_, i) => text(prims, `stage:${i}:drop`)).slice(1);
      expect(drops.length).toBe(rows.length - 1);
      const dec = decimalsOf(rows.map(([, v], i) => ({ ofFirst: v / rows[0][1], ofPrev: i ? v / rows[i - 1][1] : null })));
      for (let i = 0; i < rows.length; i++) expect(text(prims, `stage:${i}:share`).lines.join("")).toBe(fixedPct(rows[i][1] / rows[0][1], dec)); // the share column follows the same rule
      drops.forEach((d, k) => { const i = k + 1, want = `\u2212${fixedPct(1 - rows[i][1] / rows[i - 1][1], dec)}`; expect(d.lines).toEqual([want]); expect(d.cls).toContain("kd-st-drop"); expect(d.ink).toBe("muted"); });
      expect(new Set(drops.map((d) => d.x)).size).toBe(1); // one aligned column (right-aligned beside the share, left-aligned under it)
      const xs = rows.map((_, i) => text(prims, `stage:${i}:val`).x); expect(new Set(xs).size).toBe(1);
      for (const [k, d] of drops.entries()) {
        const i = k + 1, share = text(prims, `stage:${i}:share`), val = text(prims, `stage:${i}:val`), bar = nums(path(prims, `stage:${i}`).d);
        if (d.anchor === "end") { expect(d.y).toBe(share.y); expect(d.x).toBeGreaterThan(share.x); } // beside the share, on its line
        else { expect(d.anchor).toBe("start"); expect(d.x).toBe(val.x); expect(d.y).toBeGreaterThanOrEqual(share.y + 22 * share.lines.length - 1); } // under the share
        const b = box(d); expect(b.x1).toBeLessThanOrEqual(w + 0.5); expect(b.x0).toBeGreaterThan(bar[2]); expect(b.y1).toBeLessThanOrEqual(h + 0.5);
      }
    }
  });
  for (const w of WIDTHS) test(`at ${w}: every word keeps clear of every other word and of every shape, ghosts too`, () => {
    for (const rows of [ROWS, LONG]) {
      const { prims } = draw(view(rows, "bars"), w), t = words(prims);
      const shapes = prims.filter((p: any) => p.k === "path" && /^stage:\d+(:lost)?$/.test(p.key)).map((p: any) => { const n = nums(p.d); return [Math.min(n[0], n[2], n[3], n[5]), Math.min(n[1], n[4]), Math.max(n[0], n[2], n[3], n[5]), Math.max(n[1], n[4])]; });
      for (const p of t) { const b = box(p); expect(b.x0).toBeGreaterThanOrEqual(-0.5); expect(b.x1).toBeLessThanOrEqual(w + 0.5); for (const s of shapes) expect(b.x1 > s[0] + 0.5 && b.x0 < s[2] - 0.5 && b.y1 > s[1] + 0.5 && b.y0 < s[3] - 0.5).toBe(false); }
      for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) { const a = box(t[i]), b = box(t[j]); expect(a.x1 > b.x0 + 0.5 && a.x0 < b.x1 - 0.5 && a.y1 > b.y0 + 0.5 && a.y0 < b.y1 - 0.5).toBe(false); }
    }
  });
  test("a wide page puts the percent beside the share; a narrow phone puts it under the share, with the bars keeping their room", () => {
    const wide = draw(view(ROWS, "bars"), 1378).prims, narrow = draw(view(ROWS, "bars"), 360).prims;
    expect(text(wide, "stage:1:drop").anchor).toBe("end");
    expect(text(narrow, "stage:1:drop").anchor).toBe("start");
    const barW = (ps: Prim[]) => { const n = nums(path(ps, "stage:0").d); return n[2] - n[0]; };
    expect(barW(narrow)).toBeGreaterThanOrEqual(100);
  });
  for (const w of WIDTHS) test(`at ${w}: no leader is drawn shorter than 12 px (it would read as a minus sign); a drawn one never starts inside the ghost`, () => {
    for (const style of ["bars", "funnel"]) for (const rows of [ROWS, LONG]) {
      const { prims } = draw(view(rows, style), w);
      rows.forEach((_, i) => {
        const l = nums(path(prims, `stage:${i}:lead`).d), len = l[2] - l[0], g = path(prims, `stage:${i}:lost`);
        expect(len === 0 || len >= MIN_LEADER, `${style} ${w} stage ${i} leader ${len}`).toBe(true);
        if (style === "bars" && g && !/kd-ghost-off/.test(g.cls)) expect(l[0]).toBeGreaterThanOrEqual(nums(g.d)[2]);
      });
    }
  });
  test("a stage that grows has no visible ghost (its key stays, drawn as nothing) and a plain +percent; the same count says 0%, also with no visible ghost", () => {
    const { prims } = draw(view([["A", 100], ["B", 125], ["C", 125], ["D", 40]], "bars"), 1280);
    expect(path(prims, "stage:1:lost").cls).toContain("kd-ghost-off"); expect(text(prims, "stage:1:drop").lines).toEqual(["+25%"]); expect(text(prims, "stage:1:drop").cls).toContain("kd-st-rise");
    expect(path(prims, "stage:2:lost").cls).toContain("kd-ghost-off"); expect(text(prims, "stage:2:drop").lines).toEqual(["0%"]);
    expect(path(prims, "stage:3:lost").cls).not.toContain("kd-ghost-off"); expect(text(prims, "stage:3:drop").lines).toEqual(["\u221268%"]); expect(text(prims, "stage:3:drop").cls).not.toContain("kd-st-rise");
  });
  test("a huge rise is drawn short (>+999%), and after hiding stages the column is measured from the percents drawn, so nothing runs past the picture", () => {
    expect(dropText(100000)).toBe(">+999%"); expect(dropText(10.99)).toBe("+999%"); expect(dropText(11)).toBe(">+999%"); expect(dropText(11, 1)).toBe(">+999%"); expect(dropText(10.9)).toBe("+990%"); // 999% itself is as drawn, anything past it is short
    const rows: [string, number][] = [["A", 100], ["B", 0.001], ["C", 0.1], ["D", 10], ["E", 100]], all = view(rows, "bars").stages;
    const ids = [0, 1, 2, 4], stages = ids.map((id, k) => ({ ...all[id], ofPrev: k ? all[id].value / all[ids[k - 1]].value : null }));
    for (const w of [296, 320, 360, 390, 1280]) {
      const { prims } = draw(view(rows, "bars", { stages, shown: { ids, n: 5, first: 100, all } }), w);
      for (const p of words(prims)) { const b = box(p); expect(b.x1, `${p.key} at ${w}`).toBeLessThanOrEqual(w + 0.5); }
      expect(text(prims, "stage:4:drop").lines).toEqual([">+999%"]);
    }
  });
  test("hiding a stage (the legend): the ghost and the percent are against the stage shown before, and keep their keys", () => {
    const all = view(ROWS, "bars").stages;
    // Created an account (2) is hidden: Started a trial (3) now follows Opened a product page (1)
    const ids = [0, 1, 3, 4], stages = ids.map((id, k) => ({ ...all[id], ofPrev: k ? all[id].value / all[ids[k - 1]].value : null }));
    const { prims } = draw(view(ROWS, "bars", { stages, shown: { ids, n: 5, first: ROWS[0][1], all } }), 1280);
    expect(text(prims, "stage:3:drop").lines).toEqual([dropText(4100 / 19600)!]);
    const bar = nums(path(prims, "stage:3").d), prev = nums(path(prims, "stage:1").d), g = nums(path(prims, "stage:3:lost").d);
    expect(g[2]).toBe(prev[2]); expect(g[0]).toBe(bar[0]);
    expect(text(prims, "stage:2:drop")).toBeUndefined();
  });
  test("a step that turns a drop into a rise (or back) keeps every key, so the ghost glides instead of being added or removed", () => {
    const a = draw(view([["A", 100], ["B", 60], ["C", 30]], "bars"), 1280).prims, b = draw(view([["A", 100], ["B", 60], ["C", 80]], "bars"), 1280).prims;
    expect(b.map((p) => p.key).sort()).toEqual(a.map((p) => p.key).sort());
    expect(path(a, "stage:2:lost").cls).not.toContain("kd-ghost-off"); expect(path(b, "stage:2:lost").cls).toContain("kd-ghost-off");
  });
  test("the height still equals the built height with the percent under the share", () => {
    for (const w of [296, 330, 360, 375, 390]) for (const rows of [ROWS, LONG]) {
      const { prims, h } = draw(view(rows, "bars"), w);
      const bottom = Math.max(...prims.filter((p: any) => p.k === "path" && /^stage:\d+$/.test(p.key)).map((p: any) => nums(p.d)[4]), ...words(prims).map((p) => box(p).y1));
      expect(bottom).toBeLessThanOrEqual(h + 0.5);
      expect(h - bottom).toBeLessThan(40); // no spare room either
    }
  });
});

describe("the Funnel look: a true funnel, centred, with the horizontal guide kept", () => {
  for (const w of WIDTHS) test(`at ${w}: every band is centred on one axis, the shape between bands is symmetric, each band has its guide to its number, and there are no drop-off words`, () => {
    for (const rows of [ROWS, LONG]) {
      const { prims } = draw(view(rows, "funnel"), w);
      const bands = rows.map((_, i) => nums(path(prims, `stage:${i}`).d)), axis = (bands[0][0] + bands[0][2]) / 2;
      bands.forEach((b, i) => {
        expect((b[0] + b[2]) / 2).toBeCloseTo(axis, 1);
        expect(b[2] - b[0]).toBeGreaterThanOrEqual(12 - 0.01);
        const lead = nums(path(prims, `stage:${i}:lead`).d), v = text(prims, `stage:${i}:val`);
        expect(lead[0]).toBeGreaterThanOrEqual(b[2]); expect(lead[0]).toBeLessThan(b[2] + 3); expect(lead[2]).toBeLessThan(v.x); expect(lead[1]).toBeCloseTo((b[1] + b[4]) / 2, 1);
        if (i) { const n = nums(path(prims, `stage:${i}:lost`).d); expect((n[0] + n[2]) / 2).toBeCloseTo(axis, 1); expect((n[5] + n[3]) / 2).toBeCloseTo(axis, 1); expect(n[0]).toBeCloseTo(bands[i - 1][0], 1); expect(n[5]).toBeCloseTo(b[0], 1); }
      });
      // the widest band's left edge is clear of the names, and nothing reaches past the number column
      for (const p of words(prims).filter((q) => /:name$/.test(q.key))) expect(p.x).toBeLessThan(Math.min(...bands.map((b) => b[0])) + 0.5);
      expect(words(prims).filter((p) => /:drop$/.test(p.key))).toEqual([]);
    }
  });
  for (const w of WIDTHS) test(`at ${w}: the number column is at the same x in both looks (a switch moves no number)`, () => {
    const a = draw(view(ROWS, "bars"), w).prims, b = draw(view(ROWS, "funnel"), w).prims;
    for (let i = 0; i < ROWS.length; i++) for (const k of ["name", "val", "share"]) { expect(text(a, `stage:${i}:${k}`).x).toBe(text(b, `stage:${i}:${k}`).x); }
  });
});
