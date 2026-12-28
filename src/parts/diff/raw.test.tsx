// Part B's two additions for part A's raw view (pass 22): rawDiffData (a DiffData built from two texts by lineHunks) and the
// diff part's own view drawing it, with an `anchors` prop: every line row then carries data-src-old / data-src-new, the
// line of the old and of the new text. Also the matrix of the diff part's views (view=, buttons, width, static), drawn
// on the server; the same in a browser, hydrated, is test/diff-views-browser.test.ts.
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LIMITS } from "./limits";
import { parseDiff, type DiffData } from "./part";
import DiffPartView, { DiffView } from "./view";
import { rawDiffData } from "./raw";

const OLD = ["# Title", "", "one", "two three four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"].join("\n");
const NEW = ["# Title", "", "one", "two 3 four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen"].join("\n");
const stage = (width: number) => ({ width, theme: "light" as const, motion: "on" as const, report() {} });
const props = (data: DiffData, extra: Record<string, unknown> = {}, width = 900, st?: string | false) => ({ data, block: { id: "x", line: 1, attrs: {}, llm: "" } as any, ui: {} as any, static: st, stage: stage(width), ...extra });
const html = (data: DiffData, extra: Record<string, unknown> = {}, width = 900, st?: string | false) => renderToStaticMarkup(React.createElement(DiffPartView, props(data, extra, width, st)));
const attrs = (h: string, name: string) => [...h.matchAll(new RegExp(`<tr class="diff-l[^"]*"((?: data-src-[a-z]+="\\d+")*)>`, "g"))].map((m) => ([...m[1].matchAll(new RegExp(`${name}="(\\d+)"`, "g"))][0]?.[1] ?? null));

describe("rawDiffData: two texts as a DiffData the diff part draws", () => {
  test("one file, the hunks of lineHunks, the counts, no problems; JSON-safe", () => {
    const d = rawDiffData(OLD, NEW, { name: "notes.md" });
    expect(d.plain).toBe(false);
    expect(d.files.length).toBe(1);
    expect([d.files[0].oldName, d.files[0].newName]).toEqual(["notes.md", "notes.md"]);
    expect([d.adds, d.dels]).toEqual([2, 1]);
    expect(d.errors).toEqual([]);
    expect(d.files[0].hunks.length).toBeGreaterThan(0);
    expect(JSON.parse(JSON.stringify(d))).toEqual(d);
  });
  test("the same lines the diff part reads from the unified text", () => {
    const d = rawDiffData(OLD, NEW, { name: "n.md", context: 2 });
    const text = d.files[0].hunks.map((h) => `@@ -${h.oldStart},${h.oldLen} +${h.newStart},${h.newLen} @@\n` + h.lines.map((l) => l.k + l.text).join("\n")).join("\n");
    expect(parseDiff(text, 1, {}, LIMITS).files[0].hunks.map((h) => h.lines)).toEqual(d.files[0].hunks.map((h) => h.lines));
  });
  test("the fence keys: title, view and wrap are carried (the diff part's own meaning)", () => {
    const d = rawDiffData(OLD, NEW, { name: "n.md", title: "Raw", view: "split", wrap: "on" });
    expect([d.title, d.view, d.wrap]).toEqual(["Raw", "split", "on"]);
    expect(rawDiffData(OLD, NEW, { name: "n.md" })).toMatchObject({ title: "", view: "", wrap: "" });
  });
  test("two equal texts: a file with no hunks and no counts", () => {
    const d = rawDiffData(OLD, OLD, { name: "n.md" });
    expect(d.files.map((f) => f.hunks.length)).toEqual([0]);
    expect([d.adds, d.dels, d.plain]).toEqual([0, 0, false]);
  });
  test("over a cap: drawn as the diff part draws a refused diff (plain, the reason in plain words, no text)", () => {
    const a = Array.from({ length: 2000 }, (_, i) => `a${i}`).join("\n"), b = Array.from({ length: 2000 }, (_, i) => `b${i}`).join("\n");
    const d = rawDiffData(a, b, { name: "n.md" });
    expect(d.plain).toBe(true);
    expect(d.errors[0].msg).toBe("more than 1000 changed lines; too many to compare");
    expect(d.files).toEqual([]);
    expect(html(d)).toContain("This diff cannot be drawn: more than 1000 changed lines; too many to compare");
  });
  test("the caps are the host's: a stricter lim caps sooner", () => {
    const d = rawDiffData("a\nb\nc", "a\nb\nc\nd", { name: "n.md", lim: { ...LIMITS, diffLines: 3 } });
    expect(d.plain).toBe(true);
    expect(d.errors[0].msg).toBe("a text of more than 3 lines; the most is 3");
  });
});

describe("anchors: every line row carries the source line of each side", () => {
  const d = rawDiffData(OLD, NEW, { name: "n.md", context: 1 });
  test("unified: a removed line has data-src-old only, an added one data-src-new only, an unchanged one both", () => {
    const h = html(d, { anchors: true }, 400);
    expect(h).toContain('<tr class="diff-l is-del" data-src-old="4">');
    expect(h).toContain('<tr class="diff-l is-add" data-src-new="4">');
    expect(h).toContain('<tr class="diff-l" data-src-old="3" data-src-new="3">');
    expect(h).toContain('<tr class="diff-l is-add" data-src-new="13">');
    expect(h).not.toMatch(/<tr class="diff-l is-add" data-src-old/);
    expect(h).not.toMatch(/<tr class="diff-l is-del"[^>]*data-src-new/);
  });
  test("split: one row holds both sides, so a changed pair has both numbers and a lone change has one", () => {
    const h = html(d, { anchors: true }, 900);
    expect(h).toContain('<tr class="diff-l" data-src-old="4" data-src-new="4">');   // the pair "two three four" / "two 3 four"
    expect(h).toContain('<tr class="diff-l" data-src-new="13">');   // the added last line, nothing opposite
    expect(h).toContain('<tr class="diff-l" data-src-old="3" data-src-new="3">');
  });
  test("every line row has one, and the numbers are the texts' own line numbers", () => {
    const rows = [...html(d, { anchors: true }, 400).matchAll(/<tr class="diff-l[^"]*"([^>]*)>/g)];
    expect(rows.length).toBeGreaterThan(3);
    for (const m of rows) expect(m[1]).toMatch(/data-src-(old|new)="\d+"/);
    // read back the diff's own numbers: each anchor equals the number printed in the same row
    const printed = [...html(d, { anchors: true }, 400).matchAll(/<tr class="diff-l[^"]*"((?: data-src-(?:old|new)="\d+")*)><td class="diff-n">(\d*)<\/td><td class="diff-n">(\d*)<\/td>/g)];
    expect(printed.length).toBe(rows.length);
    for (const m of printed) {
      expect(m[1].match(/data-src-old="(\d+)"/)?.[1] ?? "").toBe(m[2]);
      expect(m[1].match(/data-src-new="(\d+)"/)?.[1] ?? "").toBe(m[3]);
    }
  });
  test("without anchors the HTML has no data-src-* at all, and is the same as before (also for a diff fence)", () => {
    expect(html(d, {}, 400)).not.toContain("data-src-");
    expect(html(d, { anchors: false }, 900)).not.toContain("data-src-");
    const fenceData = parseDiff("@@ -1,2 +1,2 @@\n-a\n+b\n c", 1, {}, LIMITS);
    expect(html(fenceData)).not.toContain("data-src-");
  });
  test("a folded run opened by a tap keeps anchors on the lines it shows (the lines are drawn from the same rows)", () => {
    const long = Array.from({ length: 40 }, (_, i) => `row ${i}`), changed = long.slice(); changed[20] = "CHANGED";
    const big = rawDiffData(long.join("\n"), changed.join("\n"), { name: "n.md", context: 30 });
    const h = html(big, { anchors: true }, 400);
    expect(h).toContain("diff-fold");   // a fold button: the middle of a long unchanged run
    expect(h).toContain('data-src-old="1" data-src-new="1"');
  });
});

describe("DiffView: the diff part's view for a DiffData that is not a fence", () => {
  const d = rawDiffData(OLD, NEW, { name: "n.md" });
  test("draws the part's own view in the part's own stage box, so the same CSS applies", () => {
    const h = renderToStaticMarkup(React.createElement(DiffView, { data: d, anchors: true }));
    expect(h).toContain('class="dh-part-stage dh-part-diff"');
    expect(h).toContain('<div class="diff" data-view="auto"');
    expect(h).toContain("data-src-old=");
    expect(h).toContain("diff-seg");   // the two buttons
  });
  test("static draws every file open with no button; a fixed view has none either", () => {
    expect(renderToStaticMarkup(React.createElement(DiffView, { data: d, static: "" }))).not.toContain("<button");
    expect(renderToStaticMarkup(React.createElement(DiffView, { data: { ...d, view: "split" } }))).not.toContain("diff-seg");
  });
});

describe("the diff part's views: view=, the two buttons, width, static (drawn on the server)", () => {
  const D = parseDiff("@@ -1,3 +1,3 @@\n a\n-b old\n+b new\n c", 1, {}, LIMITS);
  const tables = (h: string) => [h.includes('class="diff-u"'), h.includes('class="diff-sp"')];
  const buttons = (h: string) => [...h.matchAll(/<button type="button" aria-pressed="(true|false)">(Unified|Split)<\/button>/g)].map((m) => `${m[2]}:${m[1]}`);
  test("auto, before the first measure: both are drawn and CSS shows one by the part's width; both buttons", () => {
    const h = html(D, {}, 0);
    expect(tables(h)).toEqual([true, true]);
    expect(h).toContain('data-view="auto"');
    expect(buttons(h)).toEqual(["Unified:false", "Split:false"]);   // which one CSS shows is not known here
  });
  test("auto, measured: a phone (under 620) is unified, an article column and wider is split; the pressed button follows", () => {
    for (const w of [390, 619]) { const h = html(D, {}, w); expect(tables(h)).toEqual([true, false]); expect(buttons(h)).toEqual(["Unified:true", "Split:false"]); }
    for (const w of [620, 700, 736, 1200]) { const h = html(D, {}, w); expect(tables(h)).toEqual([false, true]); expect(buttons(h)).toEqual(["Unified:false", "Split:true"]); }
  });
  test("view=split and view=unified fix the layout at every width and draw no buttons", () => {
    for (const view of ["split", "unified"] as const) for (const w of [0, 390, 1200]) {
      const h = renderToStaticMarkup(React.createElement(DiffPartView, props(parseDiff("@@ -1,2 +1,2 @@\n-a\n+b\n c", 1, { view }, LIMITS), {}, w)));
      expect(tables(h)).toEqual(view === "split" ? [false, true] : [true, false]);
      expect(h).not.toContain("diff-seg");
    }
  });
  test("static: the layout the width gives (or the fixed one), no buttons, marked static", () => {
    for (const [w, want] of [[390, [true, false]], [1200, [false, true]]] as const) {
      const h = html(D, {}, w, "");
      expect(tables(h)).toEqual(want as any);
      expect(h).not.toContain("<button");
      expect(h).toContain("data-dh-static");
    }
  });
});
