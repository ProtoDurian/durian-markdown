// renderDiffHtml waits for every part to finish drawing (a part that suspends, the map's globe, is in the string).
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderDiffHtml, renderDiffHtmlSync } from "../../src/diff/view-index";
import { buildModel, OLD_A, NEW_A, PLAN_A } from "./view-fixtures";

const MAP = (v: string) => "```map title=\"Global flow\" view=globe spin=off unit=\"units per day\"\nfill DE " + v + "\nfill FR 68.4\narc DE -> FR 24 \"Daily flow\" [c2]\n```";
describe("diff view: renderDiffHtml waits for every part", () => {
  test("it is the same markup as the sync string when nothing suspends", async () => {
    const A = buildModel(OLD_A, NEW_A, PLAN_A);
    expect(await renderDiffHtml(A, { mode: "split" })).toBe(renderDiffHtmlSync(A, { mode: "split" }));
  });
  test("a part that suspends (the map's globe) is in the string, not its fallback, and no patch script is written", async () => {
    const o = "# Map\n\nBefore.\n\n" + MAP("83.2") + "\n", n = "# Map\n\nAfter.\n\n" + MAP("90.1") + "\n";
    const m = buildModel(o, n, [{ op: "same", o: 0, n: 0 }, { op: "changed", o: 1, n: 1 }, { op: "stacked", o: 2, n: 2 }]);
    const done = await renderDiffHtml(m, { collapse: false, partStatic: false });
    const quick = renderDiffHtmlSync(m, { collapse: false, partStatic: false });
    expect(done).not.toContain("<script");
    expect(done).not.toContain("$RC");
    expect(done).not.toMatch(/<template[^>]*id="B:/);
    // the quick string holds the globe's loading fallback, the complete one has the globe's stage
    expect(done).not.toContain("\u0000");
    expect(done).not.toContain("<!--$!-->");   // no boundary left for the client to draw
    expect(done).toContain("map-hint");
    expect(done).toBe(quick);   // here the quick string already holds the same
    expect(done.length).toBeGreaterThanOrEqual(quick.length);
  });
});

describe("diff view: a part that finishes late", () => {
  test("renderDiffHtml has the part, and no script (React's patch script after a late boundary is blocked by script-src 'self')", async () => {
    const React = await import("react");
    const Late = React.lazy(() => new Promise<{ default: React.ComponentType<{ block: any }> }>((r) => setTimeout(() => r({ default: () => <p className="late-part">drawn late</p> }), 40)));
    const o = "# T\n\nOld.\n\n```terminal\n$ a\n```\n", n = "# T\n\nNew.\n\n```terminal\n$ b\n```\n";
    const m = buildModel(o, n, [{ op: "same", o: 0, n: 0 }, { op: "changed", o: 1, n: 1 }, { op: "stacked", o: 2, n: 2 }]);
    const h = await renderDiffHtml(m, { collapse: false, components: { terminal: Late as any } });
    expect(h).toContain("drawn late");
    expect(h).not.toContain("<script");
    expect(h).not.toContain("<!--$!-->");
  });
});
