// Every 0.11.0 chart framework fixture (fixtures/charts13) passes check(): the checker allows what the core draws
// (scatter over bars, a trend line on a scatter chart, volume and bands on candles, layers, legend and annotation words).
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { check } from "../../../src/index";

const dir = join(import.meta.dir, "../../../fixtures/charts13");
describe("charts13 fixtures pass check()", () => {
  for (const f of readdirSync(dir).filter((n) => n.endsWith(".md")).sort())
    test(f, () => expect(check(readFileSync(join(dir, f), "utf8")).filter((p) => (p as { level?: string }).level !== "warning" && (p as { severity?: string }).severity !== "warning").map((p) => (p as { message?: string }).message ?? String(p))).toEqual([]));
});
