// The diff view (durian-markdown/diff/view): what it draws for a model. The models are hand-built from the contract
// (view-fixtures.ts), so these tests do not depend on the engine's matching. The browser run is view-browser.test.ts.
import { describe, expect, test } from "bun:test";
import { renderToString } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildCss } from "../../scripts/build-css";
import { renderDiff, renderDiffHtmlSync, layout, blockForLine, linesForBlock, rowForBlock, type DiffViewOptions } from "../../src/diff/view-index";
import { buildModel, blocksOf, OLD_A, NEW_A, PLAN_A, type PlanRow } from "./view-fixtures";
import { parse } from "../../src/index";
import type { DiffModel, Row } from "../../src/diff/model";

const A = buildModel(OLD_A, NEW_A, PLAN_A);
const html = (m: DiffModel, o: DiffViewOptions = {}) => renderDiffHtmlSync(m, o);
const ids = (h: string) => [...h.matchAll(/\sid="([^"]*)"/g)].map((x) => x[1]);
/** the html of each grid row: from its opening tag to the next row (rows are siblings, never nested) */
const rowsOf = (h: string) => h.split('<div class="dh-row ').slice(1).map((s) => '<div class="dh-row ' + s);
const cellsIn = (row: string) => (row.match(/<div class="dh-cell/g) ?? []).length;

describe("diff view: both modes, React and static HTML", () => {
  test("every sample row is drawn in unified and split, and the static HTML is the same markup React writes", () => {
    for (const mode of ["unified", "split"] as const) {
      const o: DiffViewOptions = { mode, modeToggle: false };
      const h = html(A, o);
      expect(h).toBe(renderToString(renderDiff(A, o)));
      for (const r of A.rows) expect(h).toContain(`data-row="${r.id}"`);
      expect(h).toContain(`data-mode="${mode}"`);
    }
  });
  test("the root is one class and every id carries the view's prefix (two diffs on a page do not share ids)", () => {
    const h = html(A, { idPrefix: "x1-" });
    expect(h.startsWith('<div class="dh-doc dh-diff"')).toBe(true);
    expect(ids(h).filter((i) => i.startsWith("x1-")).length).toBeGreaterThan(5);
  });
  test("marks are real <ins>/<del> inside the rendered text, with hidden words for a screen reader", () => {
    const h = html(A, { mode: "split" });
    expect(h).toMatch(/<del class="dh-del"><span class="dh-sr">removed: <\/span>8080<\/del>/);
    expect(h).toMatch(/<ins class="dh-ins"><span class="dh-sr">added: <\/span>9090<\/ins>/);
    // the marked text is the package's own paragraph, not a copy of its source
    expect(h).toContain("<p>The server starts on port <del");
  });
  test("unified: a changed text block is the old block above the new one, both marked", () => {
    const h = html(A, { mode: "unified" });
    const row = rowsOf(h).find((r) => r.includes('data-row="r2"'))!;
    expect(row.indexOf("<del")).toBeLessThan(row.indexOf("<ins"));
    expect(cellsIn(row)).toBe(2);
  });
});

describe("diff view: anchors", () => {
  test("every block of every row sits in a cell with data-block and its source lines, and they round-trip", () => {
    for (const mode of ["unified", "split"] as const) {
      const h = html(A, { mode });
      for (const r of A.rows) {
        const sides = r.op === "moved" ? [r[r.at]] : [("old" in r ? r.old : null), ("new" in r ? r.new : null)];
        // split draws a cell per block; unified draws a changed block's pair, and a same row's new block only
        for (const id of sides) {
          if (!id) continue;
          if (mode === "unified" && r.op === "same" && id[0] === "o") continue;
          const m = h.match(new RegExp(`<div class="dh-cell[^"]*"[^>]*data-block="${id}"[^>]*>`)) ?? h.match(new RegExp(`<div class="dh-cell[^"]*"[^>]*data-block-pair="${id}"[^>]*>`));
          expect(m, `${mode} ${id}`).not.toBeNull();
          const lines = linesForBlock(A, id);
          const tag = m![0];
          if (lines.old) expect(tag).toContain(`data-src-old="${lines.old[0]}-${lines.old[1]}"`);
          if (lines.new) expect(tag).toContain(`data-src-new="${lines.new[0]}-${lines.new[1]}"`);
          // a line inside the range gives the block back
          const b = A.blocks[id[0] === "o" ? "old" : "new"][Number(id.slice(1))];
          expect(blockForLine(A, b.side, b.lines[0])).toBe(id);
          expect(blockForLine(A, b.side, b.lines[1])).toBe(id);
          expect(rowForBlock(A, id)).not.toBeNull();
        }
      }
    }
  });
  test("a changed code block carries the source line of every code line", () => {
    const h = html(A, { mode: "unified" });
    const o = A.blocks.old[7], n = A.blocks.new[8];
    expect(h).toContain(`data-src-old="${o.lines[0] + 1}"`);
    expect(h).toContain(`data-src-new="${n.lines[0] + 1}"`);
  });
  test("the raw view's rows carry data-src-old / data-src-new", () => {
    const h = html(A);
    expect(h).toMatch(/class="diff-l[^"]*"[^>]*data-src-new="\d+"/);
  });
});

describe("diff view: split grid", () => {
  const h = html(A, { mode: "split", collapse: false });
  test("each matched pair is ONE grid row with two cells; one-sided blocks get a spacer", () => {
    const rows = rowsOf(h);
    expect(rows.length).toBe(A.rows.length);
    for (const row of rows) {
      const op = row.match(/dh-op-(\w+)/)![1];
      if (row.includes("dh-detail")) { expect(cellsIn(row)).toBe(1); continue; }   // a changed code block or table: one row across both columns
      expect(cellsIn(row), op).toBe(2);
      if (op === "added" || op === "removed" || op === "moved") expect(row).toContain("dh-spacer");
      else expect(row).not.toContain("dh-spacer");
    }
  });
  test("the grid is two columns by CSS and one column under 768 px of the view's own width", () => {
    const css = buildCss();
    expect(css).toMatch(/\.dh-doc\.dh-diff\[data-mode="split"\] \.dh-row \{ grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\)/);
    expect(css).toMatch(/@container dhdiff \(max-width: 767px\)/);
    expect(css).toContain("container: dhdiff / inline-size");
  });
  test("a note says why a narrow split is one column", () => { expect(h).toContain("dh-narrow-note"); });
  test("a changed part is old above new across both columns, with a red and a green accent", () => {
    const row = rowsOf(h).find((r) => r.includes("dh-op-stacked"))!;
    expect(row).toContain("dh-stacked");
    expect(row).toContain("dh-tint-del");
    expect(row).toContain("dh-tint-ins");
    expect(row.indexOf("dh-tint-del")).toBeLessThan(row.indexOf("dh-tint-ins"));
  });
  test("a moved block: two rows, each with a badge that links to the other", () => {
    const m = A.rows.filter((r) => r.op === "moved");
    expect(m.length).toBe(2);
    expect(h).toContain(`href="#dh-diff-${m[0].id}"`.replace(m[0].id, (m[0] as any).to));
    expect(h).toMatch(/Moved to [↓↑]/);
    expect(h).toMatch(/Moved from [↓↑]/);
    for (const r of m) expect(h).toContain(`id="dh-diff-${r.id}"`);
  });
});

describe("diff view: unchanged runs fold", () => {
  const many = (n: number): { src: string; plan: PlanRow[] } => {
    const src = Array.from({ length: n }, (_, i) => `Paragraph number ${i}.`).join("\n\n") + "\n";
    return { src, plan: Array.from({ length: n }, (_, i) => ({ op: "same" as const, o: i, n: i })) };
  };
  test("layout keeps context next to a change and folds the middle", () => {
    const rows = Array.from({ length: 12 }, (_, i): Row => (i === 0 || i === 11 ? { id: `r${i}`, op: "added", new: `n${i}`, sourceLines: { old: null, new: null } } : { id: `r${i}`, op: "same", old: `o${i}`, new: `n${i}`, sourceLines: { old: null, new: null } }));
    const items = layout(rows, true, 2);
    expect(items.map((i) => i.t)).toEqual(["row", "row", "row", "gap", "row", "row", "row"]);
    const gap = items.find((i) => i.t === "gap") as Extract<typeof items[number], { t: "gap" }>;
    expect(gap.rows.length).toBe(6);
    expect(layout(rows, false, 2).every((i) => i.t === "row")).toBe(true);
    // one hidden row is not worth a fold
    expect(layout(rows.slice(0, 4), true, 2).some((i) => i.t === "gap")).toBe(false);
  });
  test("a run of unchanged blocks is a keyboard button 'N unchanged blocks' that controls its rows", () => {
    const o = many(10), n = { src: o.src.replace("number 9", "number nine"), plan: [...o.plan.slice(0, 9), { op: "changed" as const, o: 9, n: 9 }] };
    const m = buildModel(o.src, n.src, n.plan);
    const h = html(m);
    const btn = h.match(/<button type="button" class="dh-gap-btn" aria-expanded="false" aria-controls="([^"]+)" data-dh-act="gap">[^<]*<span class="dh-chev"[^>]*><\/span>(\d+) unchanged blocks<\/button>/);
    expect(btn).not.toBeNull();
    expect(btn![2]).toBe("7");
    expect(h).toContain(`id="${btn![1]}"`);
    expect(h).toContain('data-open="0"');
    expect(html(m, { collapse: false })).not.toContain("dh-gap");
    expect(html(m, { collapse: true, context: 4 })).toContain("5 unchanged blocks");
  });
});

describe("diff view: white space", () => {
  const o = "# T\n\nOne  paragraph here.\n\nSecond.\n", n = "# T\n\nOne paragraph here.\n\nSecond.\n";
  const m = buildModel(o, n, [{ op: "same", o: 0, n: 0 }, { op: "changed", o: 1, n: 1, ws: true }, { op: "same", o: 2, n: 2 }]);
  test("hidden by default (a toggle with the count), shown when asked", () => {
    const off = html(m, { collapse: false, mode: "unified" });
    expect(off).toContain('data-ws="off"');
    expect(off).toMatch(/<button type="button" class="dh-ws-btn[^"]*" data-dh-act="ws" aria-pressed="false">White space \(1\)<\/button>/);
    expect(off).toContain("dh-ws-only");
    expect(html(m, { whitespace: true, collapse: false })).toContain('data-ws="on"');
  });
  test("no toggle when nothing differs only in white space", () => { expect(html(A)).not.toContain("dh-ws-btn"); });
  test("the style sheet hides a white space row's old side until the toggle is on", () => {
    const css = buildCss();
    expect(css).toContain('.dh-doc.dh-diff[data-ws="off"] .dh-ws-on');
    expect(css).toContain('.dh-doc.dh-diff[data-ws="on"] .dh-ws-off');
  });
});

describe("diff view: raw and rendered", () => {
  test("both are in the page; the switch is two buttons and one is hidden", () => {
    const h = html(A);
    expect(h).toMatch(/data-dh-act="view:rendered" aria-pressed="true"/);
    expect(h).toContain('<div class="dh-rawview" hidden="">');
    const r = html(A, { view: "raw" });
    expect(r).toContain('data-view="raw"');
    expect(r).toContain('<div class="dh-rendered" hidden="">');
  });
  test("a capped model shows the raw view and says why", () => {
    const m: DiffModel = { ...A, rows: [], capped: "too many blocks" };
    const h = html(m);
    expect(h).toContain("too many blocks");
    expect(h).toContain('data-view="raw"');
  });
  test("a host draws the raw view itself", () => {
    expect(html(A, { renderRaw: () => <b id="mine">raw!</b> } as any)).toContain('<b id="mine">raw!</b>');
  });
});

describe("diff view: two copies of a part", () => {
  const SHOW = readFileSync(join(import.meta.dir, "../../fixtures/showcase.dh.md"), "utf8");
  const edited = SHOW.replace("setup", "build").replace("S: terminal", "S: shell");
  const od = parse(SHOW), nd = parse(edited);
  const count = (d: typeof od) => blocksOf(d, "old").length;
  test("a same page on both sides: every part is drawn twice and no id repeats", () => {
    const n = count(od);
    const m = buildModel(SHOW, SHOW, Array.from({ length: n }, (_, i) => ({ op: "same" as const, o: i, n: i })));
    const h = html(m, { mode: "split", collapse: false });
    const all = ids(h);
    const dup = all.filter((x, i) => all.indexOf(x) !== i);
    expect(dup).toEqual([]);
    expect((h.match(/data-dh-part="terminal"|class="part part-terminal/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });
  test("a changed part is old above new (stacked), each its own instance, drawn at step 1 with nothing starting by itself", () => {
    const o = blocksOf(od, "old"), nn = blocksOf(nd, "new");
    const parts = o.map((b, i) => (b.kind === "part" ? i : -1)).filter((i) => i >= 0);
    const plan: PlanRow[] = o.map((b, i) => (b.kind === "part" ? { op: "stacked" as const, o: i, n: i } : { op: "same" as const, o: i, n: i }));
    const m = buildModel(SHOW, edited, plan);
    const h = html(m, { collapse: false });
    const all = ids(h);
    expect(all.filter((x, i) => all.indexOf(x) !== i)).toEqual([]);
    expect(rowsOf(h).filter((r) => r.includes("dh-op-stacked")).length).toBe(parts.length);
    expect(nn.length).toBe(o.length);
  });
});
