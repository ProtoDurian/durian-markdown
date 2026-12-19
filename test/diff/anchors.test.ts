// Anchors (src/diff/anchors.ts): source line <-> block, both sides, round trip for every block.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { diffDocuments, blockForLine, linesForBlock, rowForBlock, type DiffModel } from "../../src/diff";
import { SAMPLE_NAMES, sample } from "./samples";

function roundTrip(m: DiffModel) {
  for (const side of ["old", "new"] as const) {
    const bs = m.blocks[side];
    for (const b of bs) {
      // every line of a block maps back to it, and the block maps to its own lines
      for (let l = b.lines[0]; l <= b.lines[1]; l++) expect(blockForLine(m, side, l)).toBe(b.id);
      expect(linesForBlock(m, b.id)[side]).toEqual(b.lines);
    }
    // blocks are in order and never share a line
    for (let k = 1; k < bs.length; k++) expect(bs[k].lines[0]).toBeGreaterThan(bs[k - 1].lines[1]);
    // a line no block holds is blank (or past the end)
    const src = m.docs[side].source.split("\n");
    src.forEach((t, i) => { if (blockForLine(m, side, i + 1) === null) expect(t.trim() === "" || isFenceTail(m, side, i + 1)).toBe(true); });
  }
}
// a line outside every block that is not blank: none expected, kept as a hook for a clear message
const isFenceTail = (_m: DiffModel, _s: string, _l: number) => false;

describe("anchors", () => {
  test("round trip on every sample, both sides", () => { for (const n of SAMPLE_NAMES) { const s = sample(n); roundTrip(diffDocuments(s.old, s.new)); } });
  test("round trip on every fixture page (as both sides)", () => {
    const dirs = ["fixtures/format", "fixtures/parts", "fixtures", "fixtures/hostile", "fixtures/stage", "fixtures/gt", "fixtures/charts13"];
    let n = 0;
    for (const d of dirs) for (const f of readdirSync(join(import.meta.dir, "../..", d))) {
      if (!f.endsWith(".md")) continue;
      const t = readFileSync(join(import.meta.dir, "../..", d, f), "utf8");
      const m = diffDocuments(t, t);
      // only a page nested past the cap stays one unsplit run (parse() shows it as plain text)
      if (f !== "08-deep-nesting.dh.md") expect(m.blocks.old.filter((b) => b.kind === "markdown").map((b) => f + ":" + b.lines)).toEqual([]);
      roundTrip(m);
      n++;
    }
    expect(n).toBeGreaterThan(50);
  });
  test("every row carries sourceLines: the lines of the blocks it draws, null for a side it does not draw", () => {
    for (const n of SAMPLE_NAMES) {
      const s = sample(n), m = diffDocuments(s.old, s.new);
      for (const r of m.rows) {
        const drawsOld = r.op === "moved" ? r.at === "old" : r.op !== "added", drawsNew = r.op === "moved" ? r.at === "new" : r.op !== "removed";
        expect(r.sourceLines.old).toEqual(drawsOld ? m.blocks.old[+(r as any).old.slice(1)].lines : null);
        expect(r.sourceLines.new).toEqual(drawsNew ? m.blocks.new[+(r as any).new.slice(1)].lines : null);
        expect(linesForBlock(m, r.id)).toEqual(r.sourceLines);
      }
    }
  });
  test("a paired block gives both sides; a row id gives its blocks", () => {
    const s = sample("prose-edit"), m = diffDocuments(s.old, s.new);
    const r = m.rows.find((x) => x.op === "changed")!;
    expect(linesForBlock(m, "o3")).toEqual({ old: m.blocks.old[3].lines, new: m.blocks.new[3].lines });
    expect(linesForBlock(m, "n3")).toEqual(linesForBlock(m, "o3"));
    expect(linesForBlock(m, r.id)).toEqual(linesForBlock(m, "o3"));
    expect(rowForBlock(m, "n3")).toBe(r.id);
  });
  test("moved: the block's lines on both sides; each side's row", () => {
    const s = sample("list-reorder"), m = diffDocuments(s.old, s.new);
    const atNew = m.rows.find((x) => x.op === "moved" && x.at === "new")!;
    if (atNew.op !== "moved") throw new Error("moved");
    expect(linesForBlock(m, atNew.new)).toEqual({ old: [9, 9], new: [6, 6] });
    expect(linesForBlock(m, atNew.id)).toEqual({ old: null, new: [6, 6] });
    expect(atNew.sourceLines).toEqual({ old: null, new: [6, 6] });
    const atOld = m.rows.find((x) => x.id === atNew.to)!;
    expect(atOld.sourceLines).toEqual({ old: [9, 9], new: null });
    expect(rowForBlock(m, atNew.new)).toBe(atNew.id);
    expect(rowForBlock(m, atNew.old)).toBe(atNew.to);
  });
  test("added and removed blocks have one side; unknown ids give nothing", () => {
    const m = diffDocuments("A.\n", "A.\n\nB.\n");
    expect(linesForBlock(m, "n1")).toEqual({ old: null, new: [3, 3] });
    expect(m.rows[1]).toMatchObject({ op: "added", sourceLines: { old: null, new: [3, 3] } });
    expect(linesForBlock(m, "n9")).toEqual({ old: null, new: null });
    expect(linesForBlock(m, "x1")).toEqual({ old: null, new: null });
    expect(linesForBlock(m, "r9")).toEqual({ old: null, new: null });
    expect(rowForBlock(m, "o7")).toBeNull();
    expect(blockForLine(m, "new", 2)).toBeNull();
    expect(blockForLine(m, "new", 99)).toBeNull();
  });
});
