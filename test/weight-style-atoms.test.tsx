// 0.8.1 page weight: the stage's drawing says its paints and fonts with classes, not with a style attribute on every
// shape. A page of animations repeated the same long declarations (--ef/--es paints, font sizes) tens of thousands
// of times; each declaration is now a class of the package stylesheet, and the drawing is the same.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "../src/index";
import { buildCss } from "../scripts/build-css";
import { fixtures, html } from "./helpers";

const FORMAT = fixtures("format").filter((f) => /```animation/.test(f.text));
const stageSvgs = (h: string) => [...h.matchAll(/<svg class="stg-svg[^"]*"[^>]*>([\s\S]*?)<\/svg>/g)].map((m) => m[1]);
const rendered = FORMAT.map((f) => html(parse(f.text)));

describe("the stage's svg says its paints with classes", () => {
  test("fixtures draw stage svgs to measure", () => {
    expect(rendered.flatMap(stageSvgs).length).toBeGreaterThan(100);
  });
  test("no shape inside a stage svg repeats a paint or a font as a style attribute", () => {
    const left: Record<string, number> = {};
    for (const body of rendered.flatMap(stageSvgs)) for (const m of body.matchAll(/ style="([^"]*)"/g)) for (const d of m[1].split(/;(?![^()]*\))/)) {
      const prop = d.slice(0, d.indexOf(":"));
      if (["--ef", "--es", "--ed", "--efo", "--eso", "font-size", "font-family", "font-weight", "stroke-width"].includes(prop)) left[d] = (left[d] ?? 0) + 1;
    }
    // a value no class names (a one-off) may stay inline; the repeated ones must not
    const repeated = Object.entries(left).filter(([, n]) => n >= 3);
    expect(repeated.slice(0, 5)).toEqual([]);
  });
  test("the style attributes of the stage's shapes weigh little", () => {
    let bytes = 0, total = 0;
    for (const h of rendered) { total += h.length; for (const body of stageSvgs(h)) for (const m of body.matchAll(/ style="[^"]*"/g)) bytes += m[0].length; }
    expect(bytes / total).toBeLessThan(0.03);
  });
  test("every class a shape carries for a paint is defined in the package stylesheet", () => {
    const css = buildCss();
    const used = new Set<string>();
    for (const h of rendered) for (const m of h.matchAll(/class="[^"]*"/g)) for (const c of m[0].slice(7, -1).split(" ")) if (/^ea\d+$/.test(c)) used.add(c);
    expect(used.size).toBeGreaterThan(20);
    for (const c of used) expect(css).toContain(`.${c}`);
  });
});

describe("the atom table", () => {
  test("a declaration is written as React writes it, so a table entry is exactly what a style attribute held", async () => {
    const React = (await import("react")).default, { renderToStaticMarkup } = await import("react-dom/server"), { declOf } = await import("../src/engine/render/atoms");
    const style = { "--ef": "var(--c1)", "--efo": 0.5, fontSize: 12, fontWeight: 600, strokeWidth: 1.2, opacity: 0.9, strokeLinecap: "round", fill: "none", pointerEvents: "none", stopOpacity: 0, color: "var(--ink)" } as const;
    const attr = /style="([^"]*)"/.exec(renderToStaticMarkup(React.createElement("g", { style: style as any })))![1];
    expect(Object.entries(style).map(([k, v]) => declOf(k, v)).join(";")).toBe(attr);
  });
  test("a declaration the table does not know stays in the style attribute", async () => {
    const { atomize } = await import("../src/engine/render/atoms");
    const out = atomize({ opacity: 0.4321, fill: "none" } as any, "eng-p");
    expect(out.style).toEqual({ opacity: 0.4321 });
    expect(out.className).toMatch(/^eng-p ea\d+$/);
  });
  test("a shape with nothing to say keeps no style attribute and no empty class", async () => {
    const { atomize } = await import("../src/engine/render/atoms");
    expect(atomize(undefined)).toEqual({});
    expect(atomize({ opacity: undefined } as any)).toEqual({});
    expect(atomize(undefined, "stg-line")).toEqual({ className: "stg-line" });
  });
});
