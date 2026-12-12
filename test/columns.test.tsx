// :::columns (0.9.0): free content side by side. A line --- starts the next column; widths=2:1 gives the shares; the
// LLM reads the columns in order with a --- between them; check() names every wrong shape. The phone stacking is CSS
// (base.css, a size container), proved in a real browser in columns-browser.test.ts.
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { check, llmView, parse } from "../src/index";
import { highlight } from "../src/server";
import { DhDocument } from "../src/react";
import { buildCss } from "../scripts/build-css";
import type { ColumnsBlock } from "../src/types";

const page = (body: string) => `# Page\n\nIntro.\n\n${body}\n\nAfter.\n`;
const cols = (doc: ReturnType<typeof parse>) => doc.blocks.filter((b): b is ColumnsBlock => b.type === "columns");
const errors = (doc: ReturnType<typeof parse>) => check(doc).filter((p) => p.level === "error").map((p) => p.message);
const TWO = ":::columns\n### Before\nA deploy waits for a person to press a button.\n---\n### After\nA deploy starts when the checks pass.\n:::";

describe(":::columns parses", () => {
  test("a line --- starts the next column; each column holds its own blocks", () => {
    const doc = parse(page(TWO), { path: "p.dh.md" });
    const [c] = cols(doc);
    expect(c.items.length).toBe(2);
    expect(c.widths).toEqual([1, 1]);
    expect(c.items.map((it) => it.body.map((b) => b.type))).toEqual([["markdown"], ["markdown"]]);
    expect(doc.problems).toEqual([]);
    expect(errors(doc)).toEqual([]);
    // the headings inside are page headings (ids, contents)
    expect(doc.headings.map((h) => h.text)).toEqual(["Page", "Before", "After"]);
  });

  test("text right above --- stays text: the line is a column break, never a setext heading", () => {
    const doc = parse(page(":::columns\nFirst column, one line\n---\nSecond column\n:::"), { path: "p.dh.md" });
    expect(doc.headings.map((h) => h.text)).toEqual(["Page"]);
    expect(cols(doc)[0].items.length).toBe(2);
  });

  test("a --- inside a code fence or a fenced part stays in it", () => {
    const doc = parse(page(":::columns\n```yaml\na: 1\n---\nb: 2\n```\n---\n```terminal\n$ echo hi\n---\n```\n:::"), { path: "p.dh.md" });
    const [c] = cols(doc);
    expect(c.items.length).toBe(2);
    expect(c.items[1].body.map((b) => b.type)).toEqual(["terminal"]);
    expect(errors(doc)).toEqual([]);
  });

  test("widths=2:1 gives the shares; a wrong value falls back to equal columns and check() names it", () => {
    expect(cols(parse(page(TWO.replace(":::columns", ":::columns widths=2:1"))))[0].widths).toEqual([2, 1]);
    for (const [w, msg] of [["2:1:1", "gives 3 widths for 2 columns"], ["2:0", "one whole number from 1 to 9"], ["2.5:1", "one whole number"], ["wide", "one whole number"], ["10:1", "one whole number"]] as const) {
      const doc = parse(page(TWO.replace(":::columns", `:::columns widths=${w}`)), { path: "p.dh.md" });
      expect(cols(doc)[0].widths).toEqual([1, 1]);
      expect(errors(doc).some((m) => m.includes(msg))).toBe(true);
    }
  });

  test("three and four columns; #id is kept", () => {
    const doc = parse(page(":::columns #plans\nFree\n---\nTeam\n---\nBusiness\n---\nEnterprise\n:::"), { path: "p.dh.md" });
    const [c] = cols(doc);
    expect(c.items.length).toBe(4);
    expect(c.id).toBe("dh-plans");
    expect(errors(doc)).toEqual([]);
  });

  test("a container inside columns, or columns inside a container, is refused (containers do not nest)", () => {
    for (const src of [":::columns\nA\n---\n:::tabs\n#### x\ny\n:::\n:::", ":::tabs\n#### x\n:::columns\nA\n---\nB\n:::\n:::"]) {
      const doc = parse(page(src), { path: "p.dh.md" });
      expect(doc.problems.some((p) => /containers do not nest/.test(p.message))).toBe(true);
    }
  });
});

describe("check() names a wrong :::columns", () => {
  const cases: [string, string][] = [
    [":::columns\nOnly one column.\n:::", "columns needs at least 2 columns"],
    [":::columns\nA\n---\nB\n---\nC\n---\nD\n---\nE\n:::", "columns has 5 columns; at most 4"],
    [":::columns\nA\n---\n\n:::", "column 2 of 2 is empty"],
    [":::columns colour=red\nA\n---\nB\n:::", `columns takes #id, widths=, gap=, align=, justify=, wrap=, min= and max= only, not "colour"`],
    [":::columns 2\nA\n---\nB\n:::", `not "2"`],
  ];
  for (const [src, msg] of cases) test(msg, () => expect(errors(parse(page(src), { path: "p.dh.md" })).some((m) => m.includes(msg))).toBe(true));
});

describe("what an LLM reads", () => {
  test("the wrapper goes; the columns' content stays, in order, with a line --- between columns", () => {
    const llm = llmView(parse(page(TWO), { path: "p.dh.md" }));
    expect(llm).toContain("### Before\nA deploy waits for a person to press a button.\n\n---\n\n### After\nA deploy starts when the checks pass.");
    expect(llm).not.toContain(":::");
  });
  test("a :::llm after columns replaces them", () => {
    const llm = llmView(parse(page(`${TWO}\n\n:::llm\nDeploys used to wait for a person; now passing checks start them.\n:::`), { path: "p.dh.md" }));
    expect(llm).toContain("Deploys used to wait for a person");
    expect(llm).not.toContain("press a button");
  });
});

describe("the renderer", () => {
  const html = (src: string) => renderToStaticMarkup(<DhDocument doc={parse(page(src), { path: "p.dh.md" })} />);
  test("a .columns box (the size container) holds a .cols grid of .column boxes; equal widths need no style", () => {
    const h = html(TWO);
    expect(h).toContain(`<div class="columns" data-n="2"><div class="cols"><div class="column">`);
    expect((h.match(/class="column"/g) ?? []).length).toBe(2);
    expect(h).not.toMatch(/class="cols" style=/);
  });
  test("widths=2:1 is the only inline style: a grid template of whole fr shares", () => {
    expect(html(TWO.replace(":::columns", ":::columns widths=2:1"))).toContain(`<div class="cols" style="grid-template-columns:minmax(0, 2fr) minmax(0, 1fr)">`);
  });
  test("the stylesheet stacks the columns in a narrow box and outranks an author's widths there", () => {
    const css = buildCss().replace(/\s+/g, " ");
    expect(css).toContain(".dh-doc .columns { container-type: inline-size; }");
    expect(css).toContain(".dh-doc .column { min-width: 0; }");
    expect(css).toMatch(/@container \(max-width: 559px\) \{ \.dh-doc \.columns\[data-n\]:not\(\[data-flow\]\):not\(\[data-wrap="no"\]\) > \.cols \{ grid-template-columns: minmax\(0, 1fr\) !important; \} \}/);
    expect(css).toMatch(/@container \(max-width: 759px\) \{ \.dh-doc \.columns\[data-n="3"\]:not\(\[data-flow\]\):not\(\[data-wrap="no"\]\) > \.cols, \.dh-doc \.columns\[data-n="4"\]:not\(\[data-flow\]\):not\(\[data-wrap="no"\]\) > \.cols \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\) !important; \} \}/);
  });
  test("a part inside a column is drawn, and highlight() colours its code", async () => {
    const doc = await highlight(parse(page(":::columns\n```ts\nconst a = 1;\n```\n---\n```terminal\n$ echo hi\n```\n:::"), { path: "p.dh.md" }));
    const [c] = cols(doc);
    expect(c.items[1].body[0].type).toBe("terminal");
    const h = renderToStaticMarkup(<DhDocument doc={doc} />);
    expect(h).toContain("part-terminal");
    expect(h).toMatch(/<div class="column">[\s\S]*const/);
  });
});

describe(":::columns layout words (0.11.0): gap, align, justify, wrap, min, max", () => {
  const WITH = (attrs: string) => TWO.replace(":::columns", `:::columns ${attrs}`);
  const html = (attrs: string) => renderToStaticMarkup(React.createElement(DhDocument, { doc: parse(page(WITH(attrs)), { path: "p.dh.md" }) }));
  test("a page that writes none keeps the block and the markup it had", () => {
    const doc = parse(page(TWO), { path: "p.dh.md" });
    expect("layout" in cols(doc)[0]).toBe(false);
    expect(html("")).not.toContain("data-flow");
    expect(html("")).not.toContain("data-wrap");
    expect(html("")).toContain('<div class="cols"><div class="column">');
  });
  test("the words are read, kept in the block and drawn as CSS grid words", () => {
    const doc = parse(page(WITH("gap=small align=center justify=between")), { path: "p.dh.md" });
    expect(cols(doc)[0].layout).toEqual({ gap: "small", align: "center", justify: "between" });
    expect(errors(doc)).toEqual([]);
    const h = html("gap=small align=center justify=between");
    expect(h).toContain("--cols-gap:12px");
    expect(h).toContain("--cols-stack-gap:12px");
    expect(h).toContain("align-items:center");
    expect(h).toContain("justify-content:space-between");
    expect(html("gap=24")).toContain("--cols-gap:24px");
    expect(html("gap=none")).toContain("--cols-gap:0px");
    expect(html("align=start")).toContain("align-items:flex-start");
  });
  test("min= wraps by itself; max= caps a column; wrap=no never stacks", () => {
    expect(html("min=14rem")).toContain("grid-template-columns:repeat(auto-fit, minmax(min(100%, 14rem), 1fr))");
    expect(html("min=14rem")).toContain('data-flow="wrap"');
    expect(html("min=12rem max=20rem justify=center")).toContain("minmax(min(100%, 12rem), 20rem)");
    expect(html("max=18rem")).toContain("repeat(2, minmax(0, 18rem))");
    expect(html("wrap=no")).toContain('data-wrap="no"');
    expect(html("wrap=yes")).not.toContain("data-wrap");
  });
  test("a wrong word is named by check() and dropped; clashing words are named", () => {
    const bad: [string, string][] = [["gap=wide", "gap=\"wide\""], ["gap=100", "gap=\"100\""], ["align=middle", "align=\"middle\""], ["justify=around", "justify=\"around\""], ["wrap=maybe", "wrap=\"maybe\""], ["min=14", "min=\"14\""], ["max=2em", "max=\"2em\""], ["widths=2:1 min=10rem", "use one of them"], ["wrap=no min=10rem", "use one of them"], ["colour=red", "columns takes"]];
    for (const [a, msg] of bad) {
      const doc = parse(page(WITH(a)), { path: "p.dh.md" });
      expect(errors(doc).some((m) => m.includes(msg))).toBe(true);
    }
    expect("layout" in cols(parse(page(WITH("gap=wide")), { path: "p.dh.md" }))[0]).toBe(false);
    expect(cols(parse(page(WITH("widths=2:1 min=10rem gap=small")), { path: "p.dh.md" }))[0].layout).toEqual({ gap: "small" });
  });
  test("the LLM view does not change", () => {
    expect(llmView(parse(page(WITH("gap=small min=10rem")), { path: "p.dh.md" }))).toBe(llmView(parse(page(TWO), { path: "p.dh.md" })));
  });
});
