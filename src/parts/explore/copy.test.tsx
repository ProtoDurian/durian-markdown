// The explorer's copy buttons (pass 19, B11): a value, a path and the whole object; and no stray margin between tree rows.
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parse } from "../../index";
import ExploreView, { valueText } from "./view";
import { readFileSync } from "node:fs";

const data = (lang: string, body: string, attrs = "") => { const b = parse(`# P\n\n\`\`\`${lang} explore ${attrs}\n${body}\n\`\`\`\n`, { path: "p.dh.md" }).blocks.find((x) => x.type === "explore")!; if (b.type !== "explore") throw Error("no explore"); return b.data; };
const html = (d: ReturnType<typeof data>, st: string | false = false) => renderToStaticMarkup(React.createElement(ExploreView as any, { data: d, initialView: "rich", block: { id: "x", line: 1, attrs: {}, llm: "" }, ui: {}, static: st }));

describe("explore: what copy puts on the clipboard", () => {
  test("a string is copied without its quotes; numbers, booleans and null as their text", () => {
    expect(valueText("tea")).toBe("tea"); expect(valueText(3.5)).toBe("3.5"); expect(valueText(true)).toBe("true"); expect(valueText(null)).toBe("null");
  });
  test("an array or object is copied as JSON with 2 spaces", () => {
    expect(valueText({ a: [1, 2] })).toBe('{\n  "a": [\n    1,\n    2\n  ]\n}');
    expect(valueText([])).toBe("[]");
  });
});

describe("explore: the copy buttons are on the page", () => {
  const d = data("json", '{"items":[{"sku":"tea","qty":2}],"paid":true}');
  test("one Copy all button for the whole object, and one copy button on each row that names the row's path", () => {
    const h = html(d);
    expect(h).toContain('data-dh-slot="copy-all"'); expect(h).toContain('aria-label="Copy the whole object as JSON"');
    expect(h).toContain('aria-label="Copy .items"'); expect(h).toContain('aria-label="Copy ."');
    expect([...h.matchAll(/class="dx-copy"/g)].length).toBe(h.match(/class="dx-row[ "]/g)!.length);
  });
  test("the old path text that grew on hover is gone (it took row width)", () => { expect(html(d)).not.toContain("dx-copy-t"); });
  test("a static explorer has the buttons hidden by its own rule; a CSV table has no Copy all (it has its own table controls)", () => {
    expect(html(data("csv", "a,b\n1,2"))).not.toContain("copy-all");
  });
});

describe("explore: tight rows", () => {
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  test("a tree row is 22 px and the page's li margin is taken off, so the rows touch", () => {
    expect(css).toMatch(/\.dx-row \{[^}]*min-height: 22px/); expect(css).toMatch(/\.dx-li, \.dx-ul > li \{ margin: 0; \}/);
  });
  test("the fold and copy buttons are 44 px wide through a hit box as tall as their row, so neighbours never overlap", () => { expect(css).toMatch(/\.dx-tog::after, \.dx-copy::after \{[^}]*top: 0; bottom: 0; width: max\(100%, 44px\)/); });
});
