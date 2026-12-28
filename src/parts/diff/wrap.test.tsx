// The diff part's wrap: the author's default (wrap=on|off), the reader's Wrap button, static and print. The button is
// drawn like the log view's (log/phone.test.tsx); its touch run is test/diff-http-browser.test.ts.
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse, check, LIMITS } from "../../index";
import { DIFF_KEYS, parseDiff, type DiffData } from "./part";
import DiffView, { DIFF_WIDE } from "./view";

const D = `@@ -10,4 +10,4 @@ export function start() {
-  const host = "localhost";
+  const host = config.host ?? "0.0.0.0";
   listen(host, port);
 }`;
const fence = (body: string, info = "") => `# Page\n\n\`\`\`diff${info ? " " + info : ""}\n${body}\n\`\`\`\n`;
const P = (attrs: Record<string, string> = {}) => parseDiff(D, 1, attrs, LIMITS);
const props = (data: DiffData, st?: string | false, width = 390) => ({ data, block: { id: "x", line: 1, attrs: {}, llm: "" } as any, ui: {} as any, static: st, stage: { width, theme: "light" as const, motion: "on" as const, report() {} } });
/** the drawn part: before the first measure (width 0), a measured narrow one (390) or a wide one */
const html = (attrs: Record<string, string> = {}, st?: string | false, width = 390) => renderToStaticMarkup(React.createElement(DiffView, props(P(attrs), st, width)));
const root = (h: string) => h.match(/^<div class="diff" data-view="[^"]*" data-wrap="([^"]*)"/)?.[1];
/** [pressed, words] of the Wrap button, or null when it is not drawn */
const toggle = (h: string) => h.match(/<button type="button" class="diff-wrap" aria-pressed="(true|false)">([^<]*)<\/button>/)?.slice(1) ?? null;
const css = readFileSync(join(import.meta.dir, "style.css"), "utf8");

describe("diff: wrap= (the author's default)", () => {
  test("wrap=on and wrap=off are read; with no wrap= it is not set", () => {
    expect(P().wrap).toBe("");
    expect(P({ wrap: "on" }).wrap).toBe("on");
    expect(P({ wrap: "off" }).wrap).toBe("off");
    expect(DIFF_KEYS).toContain("wrap");
  });
  test("any other value is refused in plain words, naming the line; it does not stop the diff being read", () => {
    const problems = check(parse(fence(D, "wrap=maybe")));
    const p = problems.find((x) => x.level === "error")!;
    expect(p.message).toMatch(/diff: wrap= is on or off$/);
    expect(p.line).toBe(3);   // the fence line
    expect(check(parse(fence(D, "wrap=on")))).toEqual([]);
    expect(check(parse(fence(D, "wrap=off")))).toEqual([]);
    expect(P({ wrap: "maybe" }).wrap).toBe("");
  });
  test("an unknown key is told the keys, wrap among them", () => {
    expect(check(parse(fence(D, "colour=red"))).map((p) => p.message).join()).toContain("(keys: title, view, wrap, static)");
  });
  test("the LLM view is the fence as written, so an explicit wrap stays in it", () => {
    expect(parse(fence(D, "wrap=on")).llm).toContain("```diff wrap=on\n@@ -10,4 +10,4 @@");
    expect(parse(fence(D)).llm).toContain("```diff\n@@ -10,4 +10,4 @@");
  });
});

describe("diff: the Wrap button", () => {
  test("no wrap=: a long line runs on at every width, before the first measure too, and the button says so", () => {
    for (const width of [0, 390, DIFF_WIDE, 1000]) {
      expect(root(html({}, undefined, width))).toBe("off");
      expect(toggle(html({}, undefined, width))).toEqual(["false", "Wrap: off"]);
    }
  });
  test("static wraps, for its reader may not be able to scroll; wrap=off is obeyed", () => {
    expect(root(html({}, ""))).toBe("on");
    expect(root(html({ wrap: "off" }, ""))).toBe("off");
  });
  test("wrap=on and wrap=off fix it on any width", () => {
    expect(root(html({ wrap: "on" }))).toBe("on");
    expect(toggle(html({ wrap: "on" }))).toEqual(["true", "Wrap: on"]);
    expect(root(html({ wrap: "off" }, undefined, 1000))).toBe("off");
    expect(toggle(html({ wrap: "off" }, undefined, 1000))).toEqual(["false", "Wrap: off"]);
  });
  test("the button is drawn beside the layout buttons, and alone when view= fixes the layout", () => {
    const h = html();
    const at = h.indexOf('class="diff-wrap"');
    expect(at).toBeGreaterThan(h.indexOf('class="seg diff-seg dh-pill"'));
    expect(at).toBeLessThan(h.indexOf("diff-file"));
    const fixed = html({ view: "split" });
    expect(fixed).not.toContain("diff-seg");
    expect(toggle(fixed)).toEqual(["false", "Wrap: off"]);
  });
  test("the host's words replace the button's words", () => {
    const h = renderToStaticMarkup(React.createElement(DiffView, { ...props(P()), ui: { diffWrap: "Lines", diffOff: "long" } } as any));
    expect(toggle(h)).toEqual(["false", "Lines: long"]);
  });
  test("static draws no button, and the style hides it in static and in print", () => {
    expect(html({}, "").includes("diff-wrap")).toBe(false);
    expect(css).toMatch(/\.diff\[data-dh-static\] \.diff-wrap \{ display: none; \}/);
    expect(css).toMatch(/@media print \{ \.diff-wrap \{ display: none !important; \} \}/);
  });
  test("on touch the buttons of the bar are 44 px targets; a narrow bar keeps one box for them", () => {
    expect(css).toMatch(/@media \(pointer: coarse\) \{ \.diff-wrap \{ min-height: 46px; \} \}/);   // 44 px and the 1 px border
    expect(css).toMatch(/@container \(max-width: 640px\) \{[^]*?\.diff-bar \{ padding: 5px 12px; gap: 4px 10px; \}/);
  });
});

describe("diff: long lines run on inside the box", () => {
  const off = css.slice(css.indexOf("@media screen and (scripting: enabled) {"), css.indexOf(".diff-stick, .diff-fold"));
  test("the box's width is known to the server: the longest line in columns, and the digits of the last number", () => {
    const style = (body: string) => renderToStaticMarkup(React.createElement(DiffView, props(parseDiff(body, 1, {}, LIMITS)))).match(/--diff-cols:(\d+);--diff-digits:(\d+)/)!.slice(1).map(Number);
    expect(style("@@ -9,2 +9,2 @@\n-ab\n+abcd\n c")).toEqual([4, 2]);
    expect(style("@@ -1,1 +1,1 @@\n-\ta\n+ab\tc")).toEqual([9, 1]);        // a tab goes to the next stop of 8
    expect(style("@@ -1,1 +1,1 @@\n-日本\n+a😀")).toEqual([4, 1]);          // a wide character takes two
    // a line in a folded run counts too: opening it does not change the box
    expect(style("@@ -1,13 +1,13 @@\n" + Array.from({ length: 13 }, (_, i) => " " + "x".repeat(i === 6 ? 40 : 3)).join("\n") + "\n-a\n+b")[0]).toBe(40);
  });
  test("only a screen with a script runs lines on; print and a page with no script wrap", () => {
    expect(off).toContain('.diff[data-wrap="off"] .diff-wide');
    expect(css.replace(off, "")).not.toContain("data-wrap");
    expect(css).toMatch(/\.diff \.diff-t \{ white-space: pre-wrap; overflow-wrap: anywhere;/);
  });
  test("the table stands still, so numbers, signs, hunk heads and fold buttons do; the texts follow and their ends fade", () => {
    expect(off).toMatch(/table \{ position: sticky; left: 0; width: 100cqw; \}/);
    expect(off).toMatch(/\.diff-x \{[^}]*transform: translateX\(var\(--diff-x, 0\)\)/);
    for (const m of ["r", "l", "lr"]) expect(off).toMatch(new RegExp(`\\[data-more="${m}"\\] \\.diff-clip \\{[^}]*mask-image: linear-gradient`));
  });
  test("a wrapped line keeps its number and its sign at its top, and its next rows stand 2 characters in", () => {
    expect(css).toMatch(/\.diff td \{ padding: 0 8px; vertical-align: top; \}/);
    expect(css).toMatch(/\.diff \.diff-t \{[^}]*text-indent: -2ch; \}/);
  });
});
