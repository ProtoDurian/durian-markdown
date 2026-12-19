// From 768 px up a part stays inside its column, and so inside the card that holds the section (pass 21c, round 2: the tank
// calculator crossed both borders of its section card at 1378 px). Only a phone (under 768 px) keeps the old full-width
// calculator. The stylesheet has no desktop breakout for a calculator or a stage, no script places one from 768 px up,
// and the example host turns the table's breakout off from 768 px.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildCss } from "../scripts/build-css";

const src = (f: string) => readFileSync(join(import.meta.dir, "..", f), "utf8");

describe("no part leaves its column on a desktop", () => {
  const css = buildCss();
  test("the stage has no width or margin rule of its own, at any width", () => {
    expect(css).not.toMatch(/--stg-fig-w|--stg-fig-ml|--stg-want/);
    expect(css).not.toMatch(/figure\.part-animation:has\(\.stg\)[^{]*\{[^}]*(\bwidth|margin-left)\s*:/);
  });
  test("a calculator's width and margin rule is for a phone only", () => {
    const lines = src("src/ui/pagecharts.css").split("\n").filter((l) => /--pc-fig-w/.test(l));
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) expect(l).toMatch(/^@media \(max-width: 767px\) \{/);
  });
  test("the script that places a calculator does nothing from 768 px up", () => {
    const t = src("src/ui/pagecharts.tsx");
    expect(t).toMatch(/PHONE_MAX = 767/);
    expect(t).toMatch(/if \(page > PHONE_MAX\) return;/);
    expect(src("src/ui/stage.tsx")).not.toMatch(/--stg-fig-/);
  });
  test("the example host keeps a wide table in its column from 768 px", () => {
    expect(src("src/ui/base.css")).toMatch(/@media \(min-width: 768px\) \{ \.page \{ --dh-table-max: 100%; \} \}/);
  });
});
