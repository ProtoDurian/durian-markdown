// p21e check: a chart whose `marks:` (p50, p95 ...) are drawn as annotations before its notes gave the note pin the
// id ann:<marks + i> while its Notes key said ann:<i>, so tapping pin 1 never lit its key line (box plot, Format).
import { expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parse } from "../../src/index";
import { DhDocument } from "../../src/react";

const page = (fence: string) => `---\ntitle: T\nformat: 13\n---\n\n# T\n\n${fence}\n`;
const chart = (kind: string, marks: string) => "```chart\n" + [
  `kind: ${kind}`, "title: Checkout time", "x: { label: day, values: [Mon, Tue, Wed] }", "y: { label: seconds }", marks,
  "annotations:", "  - { on: Wed, kind: note, label: Slow outliers, text: Two checkouts took over five minutes. }",
  "data:", "  - [10, 12, 14, 16, 18, 20, 22]", "  - [11, 13, 15, 17, 19, 21, 23]", "  - [12, 14, 16, 18, 20, 22, 90]",
].filter(Boolean).join("\n") + "\n```";
const ids = (h: string, cls: RegExp) => [...h.matchAll(/<button[^>]*>/g)].map((m) => m[0]).filter((b) => cls.test(b)).map((b) => /data-note-id="([^"]+)"/.exec(b)?.[1]);

for (const [kind, marks] of [["boxplot", "marks: [p95]"], ["boxplot", "marks: [p50, p95]"], ["violin", "marks: [p95]"], ["boxplot", ""]] as const) {
  test(`${kind} ${marks || "(no marks)"}: the note pin and its Notes key line share one id`, () => {
    const h = renderToStaticMarkup(<DhDocument doc={parse(page(chart(kind, marks)), { path: "p.dh.md" })} />);
    // (p21k: the server HTML holds both notes keys until the part knows its width, and CSS shows one: the wide one goes with the
    // drawing's tags; the narrow one numbers every annotation, the marks too, as pins: ann-ui.tsx AnnList `both`)
    const wide = h.includes("dh-ann-wide") ? h.slice(h.indexOf("dh-ann-wide"), h.indexOf("dh-ann-narrow")) : h;
    const pins = ids(h, /data-note-mark/), keys = ids(wide.slice(wide.indexOf("chart-note-key")), /ca-key-line/);
    expect(pins.length).toBe(1);
    expect(keys.length).toBeGreaterThan(0);
    for (const k of keys) expect(k).toBe(pins[0]);
  });
}
