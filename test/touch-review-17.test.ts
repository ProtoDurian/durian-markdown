// The touch review of the phone fixes (pass 17, before 0.9.0). The rules are CSS, so the shipped stylesheet is read here; the
// gestures themselves are in media-phone-browser, grids-browser and gallery-carousel-browser.
import { describe, expect, test } from "bun:test";
import { buildCss } from "../scripts/build-css";

const css = buildCss().replace(/\s+/g, " ");
describe("touch review 0.9.0", () => {
  test("M1: in the page the video seek band lets a vertical swipe scroll the page (28 px, pan-y); only full screen owns the finger (44 px, none)", () => {
    expect(css).toContain(".dh-doc .vm-seek { position: relative; height: 28px; display: flex; align-items: center; cursor: pointer; touch-action: pan-y;");
    expect(css).toMatch(/\.dh-doc \.vm:fullscreen \.vm-seek, \.dh-doc \.vm\.is-full \.vm-seek \{ height: 44px; touch-action: none; \}/);
  });
  test("S4: the full-screen control row may wrap, so the last button is never cut", () => {
    expect(css).toMatch(/\.dh-doc \.vm:fullscreen \.m-row, \.dh-doc \.vm\.is-full \.m-row \{ flex-wrap: wrap;/);
  });
  test("S1: the sunburst's bigger tap shapes are for touch only; a mouse reaches the big arc under them", () => {
    expect(css).toMatch(/@media \(hover: hover\) and \(pointer: fine\) \{ \.dh-doc \.chart-mark-help \{ display: none; \} \}/);
  });
  test("S5: a tapped day cell or chart mark keeps no hover tint on a phone", () => {
    expect(css).toMatch(/@media \(hover: hover\) \{ \.dh-doc \.cal-cell:has\(\.cal-cn:hover\)/);
    expect(css).toMatch(/@media \(hover: hover\) \{ \.dh-doc \.chart-mark:hover/);
    expect(css).not.toMatch(/\}\s*\.dh-doc \.chart-mark:hover \{/);
  });
});
test("the skip buttons' seconds are at least 11 px (the smallest text a phone reader gets), inside a 34 px ring", () => {
  const n = css.match(/\.dh-doc \.m-ctl-n \{[^}]*font-size: (\d+)px/);
  expect(Number(n?.[1])).toBeGreaterThanOrEqual(11);
  expect(css).toMatch(/\.dh-doc \.m-ctl:has\(\.m-ctl-n\) svg \{ width: 34px; height: 34px; \}/);
});
