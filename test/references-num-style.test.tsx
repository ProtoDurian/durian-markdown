// p21e check: the reference number became a button (it lights its citations), and its "font: inherit" undid the bold and the space inside
// the button collapsed: the list read "[1]J. Smith" in plain weight. The number keeps weight 600 and its space (white-space: pre).
import { expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parse } from "../src/index";
import { DhDocument } from "../src/react";

const src = "# T\n\nCaching helps [@smith2020].\n\n```references\n- id: smith2020\n  type: article\n  title: Caches\n  author: [J. Smith]\n  year: 2020\n```\n";

test("a reference's number is followed by a space that its button keeps (white-space: pre)", async () => {
  const h = renderToStaticMarkup(<DhDocument doc={parse(src, { path: "p.dh.md" })} />);
  expect(h).toMatch(/class="refs-num"[^>]*>\[1\] <\/button>/);
  const css = await Bun.file(new URL("../src/parts/references/style.css", import.meta.url)).text();
  expect(/\.refs-num\s*\{[^}]*white-space:\s*pre[;\s}]/.test(css)).toBe(true);
});
test("the number's button keeps weight 600 after font: inherit", async () => {
  const css = await Bun.file(new URL("../src/parts/references/style.css", import.meta.url)).text();
  const rules: string[] = [...css.matchAll(/\.refs-num\s*\{([^}]*)\}/g)].map((m) => m[1]);
  const last = [...rules].reverse().find((r: string) => /font\s*:/.test(r) || /font-weight/.test(r))!;
  expect(/font-weight:\s*600/.test(last)).toBe(true);
});
