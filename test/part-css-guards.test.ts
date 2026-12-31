// A part's conditional styles must be rejected by a part class before the browser evaluates its query.
// In particular, a bare heading selector in a named @container is still considered for ordinary documents.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { rules, splitSel } from "../scripts/build-css";
import { PART_CSS } from "../src/parts/generated/css";

/** A positive class, including every branch of :is/:where/:has. .dh-doc alone is the shared document scope. */
function guarded(selector: string): boolean {
  selector = selector.replace(/\[(?:[^\]"']|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')*\]/g, "");
  let flat = "", alternativeGuard = false;
  for (let i = 0; i < selector.length; i++) {
    const fn = selector.slice(i).match(/^:([\w-]+)\(/);
    if (!fn) { flat += selector[i]; continue; }
    const start = i + fn[0].length;
    let depth = 1, end = start;
    for (; end < selector.length && depth; end++) {
      if (selector[end] === "(") depth++;
      if (selector[end] === ")") depth--;
    }
    if (!depth && (fn[1] === "is" || fn[1] === "where" || fn[1] === "has"))
      alternativeGuard ||= splitSel(selector.slice(start, end - 1)).every(guarded);
    i = end - 1;
  }
  return alternativeGuard || [...flat.matchAll(/\.([\w-]+)/g)].some((m) => m[1] !== "dh-doc" && !m[1].startsWith("is-"));
}

function unguarded(css: string): string[] {
  const found: string[] = [];
  const visit = (text: string, conditional: boolean) => {
    for (const rule of rules(text)) {
      if (/^@(media|container|supports|layer)\b/.test(rule.prelude)) { visit(rule.body, true); continue; }
      if (!conditional || rule.prelude.startsWith("@")) continue;
      for (const selector of splitSel(rule.prelude)) {
        // Part token defaults deliberately live on the document root so a host can override them there.
        if (/^:root(?:\[[^\]]*\]|:not\([^)]*\))*$/.test(selector) && !rule.body.replace(/--[\w-]+\s*:[^;]*;/g, "").trim()) continue;
        if (!guarded(selector)) found.push(selector);
      }
    }
  };
  visit(css.replace(/\/\*[\s\S]*?\*\//g, ""), false);
  return found;
}

describe("part conditional CSS guards", () => {
  test("bare elements, alternatives and negative classes do not count as a part guard", () => {
    expect(unguarded("@container cell (width < 340px) { h1 {color:red} :is(h2,h3) {color:red} :not(.chart) h4 {color:red} :is(.chart,h5) {color:red} }")).toEqual(["h1", ":is(h2,h3)", ":not(.chart) h4", ":is(.chart,h5)"]);
    expect(unguarded("@media print { .dh-doc h1 {color:red} h2[data-name='.chart'] {color:red} }")).toEqual([".dh-doc h1", "h2[data-name='.chart']"]);
  });
  test("zero-specificity part guards and inherited token defaults are allowed", () => {
    expect(unguarded("@media print { :root {--part-size:2px;} .chart h1 {color:red} figure:has(> .chart) {color:red} .dh-doc:where(.dh-diff) :where(.dh-cell) :is(h2,h3) {color:red} }")).toEqual([]);
  });
  test("every part sheet's conditional rules have a positive part class", () => {
    const root = join(import.meta.dir, ".."), ui = join(root, "src/ui");
    // theme/base and styles/dh.css own the intentional document-wide theme, typography, print and motion rules.
    const files = [
      ...readdirSync(ui).filter((f) => f.endsWith(".css") && f !== "theme.css" && f !== "base.css").map((f) => `src/ui/${f}`),
      ...PART_CSS.map((f) => `src/parts/${f}`),
      ...Array.from(new Bun.Glob("**/*.css").scanSync({ cwd: join(root, "src/engine/render") })).map((f) => `src/engine/render/${f}`),
      "src/diff/style.css",
    ];
    const failures = files.flatMap((file) => unguarded(readFileSync(join(root, file), "utf8")).map((selector) => `${file}: ${selector}`));
    expect(failures).toEqual([]);
  });
});
