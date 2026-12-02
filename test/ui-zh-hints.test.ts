import { expect, test } from "bun:test";
import { UI } from "../src/ui/ui";

// zh-Hans gave its own stage hints, but a later `...en` overwrote them with the English ones (0.8.0).
test("zh-Hans keeps its own stage hints and labels", () => {
  const zh = UI["zh-Hans"] as unknown as Record<string, string>;
  const en = UI.en as unknown as Record<string, string>;
  for (const k of ["hintOff", "hintOn", "hintOff3d", "hintOn3d", "resetView", "stageLabel"]) {
    expect(zh[k]).toBeDefined();
    expect(zh[k]).not.toBe(en[k]);
  }
  expect(zh.hintOff).toContain("拖动");
});
