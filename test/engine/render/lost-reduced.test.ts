import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// 0.8.1 item 9: the lost-message cross stays at rest, so a reader with reduced motion (who sees only rest states) sees it too;
// in 0.8.0 the reduced-motion rule hid .eng-lost with the travelling dot
test("reduced motion hides the travelling dot, not the lost cross", () => {
  const css = readFileSync(join(import.meta.dir, "../../../src/engine/render/engine.css"), "utf8");
  const rules = [...css.matchAll(/@media \(prefers-reduced-motion: reduce\) \{([^@]*?)\}\s*\}/g)].map((m) => m[1]).join("\n");
  expect(rules).toContain(".eng-dot");
  const hidden = [...rules.matchAll(/([^{}]+)\{\s*display:\s*none/g)].map((m) => m[1]).join(",");
  expect(hidden).toContain(".eng-dot");
  expect(hidden).not.toContain(".eng-lost");
});
