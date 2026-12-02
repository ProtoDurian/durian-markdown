// 0.8.1 lane A item 5: a chart value of -0.00 is 0 once, before the server render and before documentJson (JSON has no -0).
import React from "react";
import { describe, expect, test } from "bun:test";
import { renderToString } from "react-dom/server";
import { parse } from "../src/document";
import { DhDocument } from "../src/react";
import { documentJson } from "../src/react/hydrate";

const chart = (data: string, kind = "bar") => `\`\`\`chart\nkind: ${kind}\ntitle: Net change\nx: { label: month, values: [Jan, Feb, Mar] }\ny: { label: delta }\nseries:\n  - name: delta\n    data: ${data}\n\`\`\`\n`;
const negZeros = (doc: unknown) => { const found: string[] = []; const walk = (v: any, p: string) => { if (Object.is(v, -0)) found.push(p); else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, p + "." + k); }; walk(doc, "doc"); return found; };

describe("item 5: no negative zero reaches the server render", () => {
  for (const [name, page] of [["bar", chart("[-0.00, 2, -1]")], ["line", chart("[1, -0.0, 3]", "line")], ["area", chart("[-0.00, 2, -1]", "area")]] as const) {
    test(`${name}: the document holds no -0`, () => { expect(negZeros(parse(page))).toEqual([]); });
    test(`${name}: the server HTML equals the HTML drawn from the JSON the client reads`, () => {
      const doc = parse(page);
      const server = renderToString(<DhDocument doc={doc} />);
      const client = renderToString(<DhDocument doc={JSON.parse(documentJson(doc))} />);
      expect(client).toBe(server);
      expect(server).not.toMatch(/>-0</);
    });
  }
  test("a real negative number is kept", () => {
    const doc = parse(chart("[-0.00, 2, -1]"));
    const html = renderToString(<DhDocument doc={doc} />);
    expect(html).toMatch(/-1/);
  });
});
