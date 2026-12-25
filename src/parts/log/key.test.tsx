// The log's key: it names the level words, author highlights, search marks and folded repeats that occur in that log, and nothing else.
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parse } from "../../index";
import LogView, { LogKey } from "./view";

const fence = (attrs: string, body: string) => `# Page\n\n\`\`\`log ${attrs}\n${body}\n\`\`\`\n`;
// the key and the highlight options sit in the options menu on a live log (pass 19); a static log draws them on the page, so the key tests read a static one
const html = (body: string, attrs = "", st: string | false | undefined = "") => {
  const b = parse(fence(attrs, body), { path: "p.dh.md" }).blocks.find((x) => x.type === "log")!;
  if (b.type !== "log") throw Error("no log");
  return renderToStaticMarkup(React.createElement(LogView as any, { data: b.data, block: { id: "x", line: 1, attrs: {}, llm: "" }, ui: {}, static: st }));
};
const key = (h: string) => h.match(/<div class="lg-key"[\s\S]*?<\/ul><\/div>/)?.[0] ?? "";
const items = (k: string) => [...k.matchAll(/<li class="lg-key-i">([\s\S]*?)<\/li>/g)].map((m) => m[1].replace(/<[^>]+>/g, "|").replace(/\|+/g, "|").replace(/^\||\|$/g, ""));

const LOG = `2026-11-20T10:00:00Z info start version=1.4
2026-11-20T10:00:01Z warn cache miss rate high
2026-11-20T10:00:02Z error timeout status=504
@highlight |= "timeout" [bad] "the request timed out"
@highlight line 2 [warn] "the first sign"`;

describe("log: where the settings live", () => {
  test("a live log shows the search and the lines, with one Options button; no key, highlight row, level chips or wrap button on the page", () => {
    const h = html(LOG, "", false);
    expect(h).toContain('class="dh-menu-btn"'); expect(h).toContain('aria-haspopup="dialog"'); expect(h).toContain("lg-input"); expect(h).toContain("lg-lines");
    for (const gone of ["lg-key", "lg-hl-list", "lg-lvbtn", "lg-wrap", "lg-bar2"]) expect(h, gone).not.toContain(gone);
  });
  test("a static log has no Options button and no search, and draws the key and highlights inline", () => {
    const h = html(LOG, "static", "");
    expect(h).not.toContain("dh-menu-btn"); expect(h).toContain("lg-key"); expect(h).toContain("lg-hl-list");
  });
});
describe("log: the key", () => {
  test("names each level that occurs, with its meaning, and no other level", () => {
    const k = key(html(LOG));
    expect(k).toContain('aria-label="Key"');
    const it = items(k);
    expect(it.filter((x) => !/^(H\d|words)/.test(x))).toEqual(["info|normal progress", "warn|worth a look", "error|something failed"]);
    expect(k).not.toContain("lv-debug"); expect(k).not.toContain("detail for developers");
  });
  test("names each author highlight with its colour and its reason", () => {
    const k = key(html(LOG));
    expect(k).toContain("lg-key-edge tone-bad"); expect(k).toContain("lg-key-edge tone-warn");
    // numbered in line order: "line 2" comes before the timeout on line 3
    expect(items(k)).toContain("H1| the first sign");
    expect(items(k)).toContain("H2| the request timed out");
  });
  test("the highlight entries come first in the key, each with its reason", () => {
    const it = items(key(html(LOG)));
    expect(it.slice(0, 2)).toEqual(["H1| the first sign", "H2| the request timed out"]);
  });
  test("tags are numbered in line order, in the options, the key and on the lines", () => {
    const h = html(LOG);
    expect(h).toContain("<b>H1</b> · line 2");
    expect(h.indexOf("<b>H1</b> · line 2")).toBeLessThan(h.indexOf("<b>H2</b> · line 3"));
    expect(h).toContain('aria-label="Highlight H1: the first sign"');
    expect(h).toContain('aria-label="Highlight H2: the request timed out"');
  });
  test("every sideways row is marked to fade at its cut edge", () => {
    const h = html(LOG);
    for (const c of ["lg-hl-list dh-rowfade", "lg-key-list dh-rowfade"]) expect(h).toContain(c);
  });
  test("a log with no highlights and one level names only that level, and the search mark", () => {
    expect(items(key(html("info a\ninfo b")))).toEqual(["info|normal progress"]);
    const k = renderToStaticMarkup(React.createElement(LogKey, { counts: { info: 2 }, highlights: [], folded: false, search: true }));
    expect(items(k)).toEqual(["info|normal progress", "words|the words your search matched"]);
  });
  test("a folded repeat adds the ×N entry; no repeat, no entry", () => {
    expect(items(key(html("info same\ninfo same\ninfo same\ninfo other"))).some((x) => x.includes("repeated that many times"))).toBe(true);
    expect(key(html("info a\ninfo b"))).not.toContain("repeated");
  });
  test("a static log has a key without the search mark (it has no search)", () => {
    const k = key(html(LOG, "static", ""));
    expect(k).not.toContain("your search matched"); expect(k).toContain("worth a look"); expect(k).toContain("the request timed out");
  });
  test("a debug-only log names debug alone", () => expect(items(key(html("debug one\ndebug two"))).slice(0, 1)).toEqual(["debug|detail for developers"]));
});
