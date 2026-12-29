import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildCss, rules, splitSel } from "../scripts/build-css";

/** A broad ancestor negation can put a part's :has() into the host's descendant invalidation set,
 * even when the part never exists. Do not couple hold state to that shared :has() dependency. */
function unsafe(css: string): string[] {
  const found: string[] = [];
  for (const r of rules(css.replace(/\/\*[\s\S]*?\*\//g, ""))) {
    if (/^@(media|supports|container|layer)\b/.test(r.prelude)) { found.push(...unsafe(r.body)); continue; }
    if (r.prelude.startsWith("@")) continue;
    for (const s of splitSel(r.prelude)) {
      if (!s.includes(":has(")) continue;
      if (/:has\(\s*>\s*\.dh-turn\b/.test(s) || /:not\([^)]*\s\*\)/.test(s)) found.push(s);
      // The built sheet must require the renderer's document, rather than a host element alone.
      else if (!s.startsWith(".dh-doc ") && !s.startsWith(".dh-doc:")) found.push(s);
    }
  }
  return found;
}

test("hold state does not share a :has invalidation set with host selectors", () => {
  const old = '.dh-doc:not([data-dh-page-static]) figure.part:not([data-dh-page-static] *):has(> .dh-turn):not([data-dh-shown]) > :not(.dh-turn) {visibility:hidden}';
  expect(unsafe(old)).toEqual([old.slice(0, old.indexOf(" {")).trim()]);
  expect(unsafe('.dh-doc figure.part > .dh-turn ~ :not(.dh-turn) {visibility:hidden}')).toEqual([]);
  expect(unsafe('body:has(.chart) {color:red}')).toEqual(['body:has(.chart)']);
  expect(unsafe('.dh-doc .cal-cell:has(.cal-cn:focus-visible) {outline:1px solid}')).toEqual([]);
  expect(unsafe(buildCss())).toEqual([]);
});

test("both chart legend sources follow the pending marker without :has", () => {
  for (const file of ["src/ui/chartprims.css", "src/engine/charts/core/css/legend.css"]) {
    const css = readFileSync(join(import.meta.dir, "..", file), "utf8");
    expect(css).toContain('figure.part > .dh-turn[data-wait] ~ * .chart-mark-key::after');
    expect(css).not.toContain(':has(> .dh-turn');
  }
});
