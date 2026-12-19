// The diff part's wrap: the author's default (wrap=on|off), the reader's Wrap button, static and print. The button is
// drawn like the log view's (log/phone.test.tsx); its touch run is test/diff-http-browser.test.ts.
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse, check, LIMITS } from "../../index";
import { DIFF_KEYS, parseDiff, type DiffData } from "./part";
import DiffView, { DIFF_WRAP_WIDE } from "./view";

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
  test("wrap=on and wrap=off are read; with no wrap= the part decides by its own width", () => {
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
  test("no wrap=: a narrow part starts with the lines unwrapped and the button says so; a wide one starts wrapped", () => {
    const narrow = html();
    expect(root(narrow)).toBe("auto");
    expect(toggle(narrow)).toEqual(["false", "Wrap: off"]);
    const wide = html({}, undefined, DIFF_WRAP_WIDE);
    expect(root(wide)).toBe("auto");
    expect(toggle(wide)).toEqual(["true", "Wrap: on"]);
  });
  test("before the first measure a narrow part is assumed, as for the layout", () => {
    expect(toggle(html({}, undefined, 0))).toEqual(["false", "Wrap: off"]);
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
    expect(at).toBeGreaterThan(h.indexOf('class="seg diff-seg"'));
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
    expect(css).toMatch(/@media \(pointer: coarse\) \{ \.diff-wrap, \.diff-seg button \{ min-height: 46px; \} \}/);   // 44 px and the 1 px border
    expect(css).toMatch(/@container \(max-width: 640px\) \{[^]*?\.diff-bar \{ padding: 5px 12px; gap: 4px 10px; \}/);
  });
});

describe("diff: the styles of wrap, on and off", () => {
  test("a line wraps by default; wrap=off at any width, and no wrap= on a narrow part, do not wrap", () => {
    expect(css).toMatch(/\.diff \{ --diff-t-space: pre-wrap; --diff-t-ow: anywhere; --diff-t-w: 100%; --diff-table-w: 100%;/);
    expect(css).toMatch(/\.diff\[data-wrap="off"\] \{ --diff-t-space: pre; --diff-t-ow: normal; --diff-t-w: auto; --diff-table-w: max-content;/);
    const narrow = css.slice(css.indexOf("@container (max-width: 640px)"));
    expect(narrow).toMatch(/\.diff\[data-wrap="auto"\] \{ --diff-t-space: pre; --diff-t-ow: normal; --diff-t-w: auto; --diff-table-w: max-content;/);
    // wrap=on has no rule of its own: it keeps the defaults on a narrow part too
    expect(css).not.toContain('[data-wrap="on"]');
  });
  test("the text cell and the table read those values", () => {
    expect(css).toMatch(/\.diff \.diff-t \{ white-space: var\(--diff-t-space\); overflow-wrap: var\(--diff-t-ow\);[^}]*width: var\(--diff-t-w\); \}/);
    expect(css).toMatch(/\.diff table \{[^}]*width: var\(--diff-table-w\); min-width: 100%;/);
  });
  test("a diff that does not wrap keeps its signs and numbers in view (sticky columns); a wrapped line keeps them at its top", () => {
    for (const m of [
      /\.diff-u \.diff-n:nth-child\(1\) \{[^}]*position: sticky/, /\.diff-u \.diff-n:nth-child\(2\) \{[^}]*position: sticky/, /\.diff-u \.diff-s \{[^}]*position: sticky/,
      /\.diff-sp \.diff-n:nth-child\(1\) \{[^}]*position: sticky/, /\.diff-sp \.diff-s:nth-child\(2\) \{[^}]*position: sticky/,
      /\.diff-stick, \.diff-fold, \.diff-gapt \{[^}]*position: sticky[^}]*width: 100cqw/,
    ]) expect(css).toMatch(m);
    // the cells of a line sit at the top of their row, so a wrapped line keeps its number and sign at its top; the hunk head is one box wide with the table (no sideways scroll when the lines wrap)
    expect(css).toMatch(/\.diff td \{ padding: 0 8px; vertical-align: top; \}/);
    expect(css).toMatch(/\.diff-hunk td \{[^}]*padding: 0;/);
    expect(css).toMatch(/\.diff-stick \{ padding: 4px 14px; \}/);
  });
});
