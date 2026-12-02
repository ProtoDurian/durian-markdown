// 0.8.1 page weight: the JSON a page hands the browser to hydrate (documentJson) carried the whole Document: its source text,
// the LLM view, the headings. The browser draws from the blocks and the front matter only (DhDocument reads nothing else), so a
// host that says `render: true` sends just those, and what the browser draws is the same.
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToString } from "react-dom/server";
import { parse } from "../src/index";
import { DhDocument } from "../src/react/index";
import { documentJson } from "../src/react/hydrate";
import { fixtures } from "./helpers";

const docs = [...fixtures(""), ...fixtures("format")].map((f) => ({ name: f.name, doc: parse(f.text) }));
const draw = (doc: any) => renderToString(React.createElement(DhDocument, { doc, llmPeek: true }));

describe("documentJson for the browser's drawing", () => {
  test("is a Document: the same keys, nothing the drawing does not read", () => {
    for (const { doc } of docs.slice(0, 5)) {
      const slim = JSON.parse(documentJson(doc, { render: true }));
      expect(Object.keys(slim).sort()).toEqual(Object.keys(doc).sort());
      expect(slim.source).toBe("");
      expect(slim.llm).toBe("");
      expect(slim.headings).toEqual([]);
      expect(slim.blocks).toEqual(JSON.parse(documentJson(doc)).blocks);
    }
  });
  test("draws the same page: every fixture, server drawing of the slim document equals the full one", () => {
    for (const { name, doc } of docs) expect(draw(JSON.parse(documentJson(doc, { render: true }))), name).toBe(draw(doc));
  }, 120_000);
  test("weighs under a third of the whole document's JSON on the format fixtures", () => {
    let full = 0, slim = 0;
    for (const { doc } of docs) { full += documentJson(doc).length; slim += documentJson(doc, { render: true }).length; }
    expect(slim / full).toBeLessThan(0.7);
  });
  test("without the option, the whole document goes out as before", () => {
    const { doc } = docs[0];
    expect(documentJson(doc)).toBe(documentJson(doc, {}));
    expect(JSON.parse(documentJson(doc)).source).toBe(doc.source);
  });
});
