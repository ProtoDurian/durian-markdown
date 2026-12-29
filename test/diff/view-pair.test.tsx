// A changed part in a split diff: old left, new right, ONE shared control row (view.tsx PartPair, steps.ts).
import { describe, expect, test } from "bun:test";
import { renderToString } from "react-dom/server";
import { diffDocuments } from "../../src/diff";
import { renderDiff, renderDiffHtmlSync } from "../../src/diff/view-index";
import { pairCaption, WORDS } from "../../src/diff/view";
import { stepTitlesOf } from "../../src/diff/steps";

const anim = (steps: string[]) => "# Cache\n\n```animation\nperson u1 \"user 1\"\ncylinder origin \"origin\"\nu1 <-> origin\n" + steps.map((t) => `@step ${t}\nsend "GET" u1 -> origin`).join("\n") + "\n```\n\nAfter.\n";
const OLD = anim(["User asks the edge.", "The edge has no copy: a miss.", "Origin answers."]);
const NEW = anim(["User asks the edge.", "The edge has no copy: a cache miss.", "The edge stores it.", "Origin answers."]);
const m = diffDocuments(OLD, NEW);
const count = (h: string, re: RegExp) => (h.match(re) ?? []).length;

describe("diff pair view", () => {
  test("the model has the stacked part row and both sides' step titles", () => {
    expect(m.rows.some((r) => r.op === "stacked")).toBe(true);
    const part = (side: "old" | "new") => m.docs[side].blocks.find((b) => b.type === "animation");
    expect(stepTitlesOf(part("old") as any)).toHaveLength(4); // the start and 3 steps
    expect(stepTitlesOf(part("new") as any)).toHaveLength(5);
  });
  test("split: one .dh-pair row with 2 cells and ONE shared control row; the server draws it (React = static HTML)", () => {
    const o = { mode: "split" as const, collapse: false, modeToggle: false };
    const h = renderDiffHtmlSync(m, o);
    expect(h).toBe(renderToString(renderDiff(m, o)));
    expect(count(h, /dh-op-stacked dh-stacked dh-pair|dh-pair/g)).toBeGreaterThan(0);
    expect(count(h, /class="dh-pair-ctl"/g)).toBe(1);
    expect(h).toContain('aria-label="Old and new, step by step"');
    expect(count(h, /dh-pair-cell/g)).toBe(2);
  });
  test("the shared row counts the timeline: 4 rows for 3 old + 4 new steps with one renamed (the added step is its own row)", () => {
    const h = renderDiffHtmlSync(m, { mode: "split", collapse: false, modeToggle: false });
    const ctl = h.slice(h.indexOf('class="dh-pair-ctl"'));
    expect(ctl).toContain(">Start<"); expect(ctl).toContain("4 / 4");
  });
  test("unified stays stacked: no pair, no shared row", () => {
    const h = renderDiffHtmlSync(m, { mode: "unified", collapse: false, modeToggle: false });
    expect(h).not.toContain("dh-pair-ctl"); expect(h).not.toMatch(/dh-stacked dh-pair"/); expect(h).toContain("dh-pair-side");
  });
  test("partStatic gives two stills with no shared row", () => {
    const h = renderDiffHtmlSync(m, { mode: "split", collapse: false, modeToggle: false, partStatic: "1" });
    expect(h).not.toContain("dh-pair-ctl");
  });
  test("the caption shows one title when they match and both with marks when they differ", () => {
    expect(renderToString(<>{pairCaption("A b", "A b", WORDS)}</>)).toBe("A b");
    const h = renderToString(<>{pairCaption("a miss", "a cache miss", WORDS)}</>);
    expect(h).toContain("<del"); expect(h).toContain("<ins"); expect(h).toContain("<mark");
  });
});

import { flipsInHalf } from "../../src/diff/view";
describe("pair words and the flip guard", () => {
  const h = renderDiffHtmlSync(m, { mode: "split", collapse: false, modeToggle: false });
  test("each side says Old or New in words", () => {
    expect(h).toContain('<span class="dh-pair-side">Old</span>');
    expect(h).toContain('<span class="dh-pair-side">New</span>');
  });
  test("the step caption is drawn once for sight: the shared one is screen-reader only", () => {
    expect(h).toMatch(/class="dh-pair-cap dh-sr"/);
  });
  test("a diagram that flips to top-to-bottom below 1024 px stays stacked when the half is narrower than that but the whole is not", () => {
    const style = "--wh:clamp(64px, 85px, 800px);--wh992:var(--wh-a);--wh1008:var(--wh-a)";
    expect(flipsInHalf(style, 540, 1100)).toBe(true);
    expect(flipsInHalf(style, 1100, 1100)).toBe(false);   // the half is wide enough
    expect(flipsInHalf(style, 540, 900)).toBe(false);     // flips stacked too: the pair is no worse
    expect(flipsInHalf("--wh:1px", 540, 1100)).toBe(false);
    expect(flipsInHalf(null, 540, 1100)).toBe(false);
  });
});
