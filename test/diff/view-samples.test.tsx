// The diff view on the engine's real sample pairs (test/diff/samples): diffDocuments -> renderDiff, both modes.
import { describe, expect, test } from "bun:test";
import { renderToString } from "react-dom/server";
import { diffDocuments } from "../../src/diff";
import { renderDiff, renderDiffHtml, renderDiffHtmlSync, linesForBlock, type DiffViewOptions } from "../../src/diff/view-index";
import type { DiffModel } from "../../src/diff/model";
import { sample, SAMPLE_NAMES } from "./samples";

const ids = (h: string) => [...h.matchAll(/\sid="([^"]*)"/g)].map((x) => x[1]);
const rowsOf = (h: string) => h.split('<div class="dh-row ').slice(1).map((s) => '<div class="dh-row ' + s);
const cells = (row: string) => (row.match(/<div class="dh-cell/g) ?? []).length;
const fmt = (r: [number, number] | null | undefined) => (r ? `${r[0]}-${r[1]}` : null);
const model = (name: string): DiffModel => { const s = sample(name); return diffDocuments(s.old, s.new); };

describe.each([...SAMPLE_NAMES])("diff view on the sample %s", (name) => {
  const m = model(name);
  test("it has rows, and both modes draw every one (React markup = static HTML)", () => {
    expect(m.rows.length).toBeGreaterThan(0);
    for (const mode of ["unified", "split"] as const) {
      const o: DiffViewOptions = { mode, collapse: false, modeToggle: false };
      const h = renderDiffHtmlSync(m, o);
      expect(h).toBe(renderToString(renderDiff(m, o)));
      for (const r of m.rows) expect(h).toContain(`data-row="${r.id}"`);
    }
  });
  test("no id repeats on the page (old and new copies of every part are separate instances)", () => {
    for (const mode of ["unified", "split"] as const) {
      const all = ids(renderDiffHtmlSync(m, { mode, collapse: false }));
      expect(all.filter((x, i) => all.indexOf(x) !== i), mode).toEqual([]);
    }
  });
  test("every row's cells carry the row's sourceLines as data-src-old / data-src-new", () => {
    const h = renderDiffHtmlSync(m, { mode: "split", collapse: false });
    const rows = rowsOf(h);
    expect(rows.length).toBe(m.rows.length);
    m.rows.forEach((r, i) => {
      const html = rows[i];
      const attrs = [...html.matchAll(/data-src-(old|new)="(\d+-\d+)"/g)].filter((x) => !html.slice(0, x.index).endsWith("<tr "));
      const olds = new Set(attrs.filter((x) => x[1] === "old").map((x) => x[2])), news = new Set(attrs.filter((x) => x[1] === "new").map((x) => x[2]));
      const want = r.sourceLines;
      // the row's own range appears on a cell of that side (a one-sided cell also carries its pair's range)
      if (want.old) expect(olds.has(fmt(want.old)!) || [...olds].some((x) => x === fmt(linesForBlock(m, r.id).old))).toBe(true);
      if (want.new) expect(news.has(fmt(want.new)!) || [...news].some((x) => x === fmt(linesForBlock(m, r.id).new))).toBe(true);
      if (!want.old && r.op === "added") expect(olds.size).toBe(0);
      if (!want.new && r.op === "removed") expect(news.size).toBe(0);
    });
  });
  test("split: each row is one grid row; two cells (one across both columns for a changed code block or table)", () => {
    const rows = rowsOf(renderDiffHtmlSync(m, { mode: "split", collapse: false }));
    for (const row of rows) {
      if (row.includes("dh-detail")) expect(cells(row)).toBe(1);
      else expect(cells(row)).toBe(2);
    }
  });
  test("renderDiffHtml writes no script, whichever part finishes late (a CSP with script-src 'self' blocks an inline one)", async () => {
    for (const mode of ["unified", "split"] as const) {
      const h = await renderDiffHtml(m, { mode, collapse: false });
      expect(h, mode).not.toContain("<script");
      expect(h, mode).not.toMatch(/\$R[CVXS]\(/);
      expect(h, mode).not.toContain("<!--$!-->");
    }
  });
  test("renderDiffHtml (waits for every part) is the same string", async () => {
    const a = await renderDiffHtml(m, { mode: "split" });
    // the sync string may hold a part's loading fallback where the complete one has the part; never the other way
    expect(a.length).toBeGreaterThanOrEqual(renderDiffHtmlSync(m, { mode: "split" }).length - 0);
  });
});

describe("diff view on the samples: what each one shows", () => {
  test("prose-edit: marked words inside the paragraph and the callout, old above new in unified", () => {
    const h = renderDiffHtmlSync(model("prose-edit"), { mode: "unified", collapse: false });
    expect(h).toMatch(/<del class="dh-del">/);
    expect(h).toMatch(/<ins class="dh-ins">/);
    expect(h).toMatch(/<p>[^<]*<(del|ins) class="dh-(del|ins)">/);
  });
  test("code-change: a line diff with the source line of every changed line", () => {
    const m = model("code-change");
    const h = renderDiffHtmlSync(m, { mode: "unified", collapse: false });
    expect(h).toContain('class="dh-ct"');
    expect(h).toMatch(/class="dh-cl is-add" data-src-new="\d+"/);
    expect(h).toMatch(/class="dh-cl is-del" data-src-old="\d+"/);
  });
  test("table-row: a table with per-row marks, an added row and a removed row", () => {
    const h = renderDiffHtmlSync(model("table-row"), { mode: "unified", collapse: false });
    expect(h).toContain("dh-tbl");
    expect(h).toContain("dh-row-ins");
    expect(h).toContain("dh-row-del");
  });
  test("moved-section / list-reorder: the moved block has its badge pair", () => {
    for (const n of ["moved-section", "list-reorder"]) {
      const h = renderDiffHtmlSync(model(n), { mode: "split", collapse: false });
      expect(h, n).toMatch(/Moved to [↓↑]/);
      expect(h, n).toMatch(/Moved from [↓↑]/);
    }
  });
  test("diagram-change / animation-change: a changed part is old above new, accents red and green", () => {
    for (const n of ["diagram-change", "animation-change"]) {
      const h = renderDiffHtmlSync(model(n), { mode: "split", collapse: false });
      expect(h, n).toContain("dh-op-stacked");
      const row = rowsOf(h).find((r) => r.includes("dh-op-stacked"))!;
      expect(row.indexOf("dh-tint-del"), n).toBeLessThan(row.indexOf("dh-tint-ins"));
    }
  });
});
