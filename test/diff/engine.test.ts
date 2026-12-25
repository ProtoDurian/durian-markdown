// The diff engine (src/diff, package 0.12.0): matching, moves, changed details, stacked parts, white space, caps.
import { describe, expect, test } from "bun:test";
import { diffDocuments, similarity, SIMILARITY, type DiffModel, type Row, type DiffBlock } from "../../src/diff";
import { SAMPLE_NAMES, sample } from "./samples";

const run = (name: string) => { const s = sample(name); return diffDocuments(s.old, s.new); };
const blk = (m: DiffModel, id: string): DiffBlock => (id[0] === "o" ? m.blocks.old : m.blocks.new)[+id.slice(1)];
const ops = (m: DiffModel) => m.rows.map((r) => r.op);
const marked = (text: string, marks: [number, number][]) => marks.map(([a, b]) => text.slice(a, b));
const only = <T extends Row["op"]>(m: DiffModel, op: T) => m.rows.filter((r): r is Extract<Row, { op: T }> => r.op === op);

describe("samples", () => {
  test("prose edit: the paragraph and the callout are changed, with word marks on the rendered text", () => {
    const m = run("prose-edit");
    expect(ops(m)).toEqual(["same", "same", "same", "changed", "changed", "same", "same"]);
    const [p, note] = only(m, "changed");
    expect(blk(m, p.old).kind).toBe("paragraph");
    if (p.detail.t !== "text" || note.detail.t !== "text") throw new Error("text detail expected");
    expect(marked(blk(m, p.old).text, p.detail.old)).toEqual(["home", "a"]);
    expect(marked(blk(m, p.new).text, p.detail.new)).toEqual(["local", "bin ", "every"]);
    expect(blk(m, note.old).kind).toBe("callout");
    expect(blk(m, note.old).name).toBe("note");
    // the callout's label is not in its text: marks fall on what it says
    expect(blk(m, note.old).text.startsWith("You need")).toBe(true);
    expect(marked(blk(m, note.new).text, note.detail.new).join("|")).toContain("22");
    expect(p.score).toBeGreaterThanOrEqual(SIMILARITY);
  });
  test("list reorder: the moved item gives two rows that link each other; the rest is the same", () => {
    const m = run("list-reorder");
    const mv = only(m, "moved");
    expect(mv.length).toBe(2);
    const [atNew, atOld] = [mv.find((r) => r.at === "new")!, mv.find((r) => r.at === "old")!];
    expect(atNew.to).toBe(atOld.id);
    expect(atOld.to).toBe(atNew.id);
    expect(blk(m, atNew.new).text).toBe("Tell support what changed");
    expect(blk(m, atNew.new).list).toMatchObject({ ordered: false, index: 1 });
    expect(m.stats).toMatchObject({ moved: 1, changed: 0, added: 0, removed: 0 });
    // every item of the list shares the list's key
    const items = m.blocks.new.filter((b) => b.kind === "item");
    expect(new Set(items.map((b) => b.list!.key)).size).toBe(1);
    expect(items.map((b) => b.list!.index)).toEqual([0, 1, 2, 3, 4]);
  });
  test("table row change: rows matched by the first column; a cell edit, a row removed, a row added", () => {
    const m = run("table-row");
    const [t] = only(m, "changed");
    if (t.detail.t !== "table") throw new Error("table detail expected");
    expect(t.detail.rows.map((r) => r.op)).toEqual(["same", "changed", "same", "removed", "added"]);
    const team = t.detail.rows[1];
    expect(team.cells![1]).toEqual({ old: [[0, 2]], new: [[0, 2]] });
    expect(blk(m, t.old).rowLines).toEqual([5, 6, 7, 8]);
  });
  test("moved section: a heading and its paragraph move together", () => {
    const m = run("moved-section");
    expect(m.stats).toMatchObject({ moved: 2, same: 5, changed: 0 });
    const kinds = only(m, "moved").filter((r) => r.at === "new").map((r) => blk(m, r.new).kind);
    expect(kinds).toEqual(["heading", "paragraph"]);
  });
  test("diagram change: stacked, never an inner diff", () => {
    const m = run("diagram-change");
    const [s] = only(m, "stacked");
    expect(blk(m, s.old)).toMatchObject({ kind: "part", name: "state" });
    expect(blk(m, s.new).lines).toEqual([5, 12]);
    expect("detail" in s).toBe(false);
  });
  test("animation change: stacked; both sides parsed with their own id prefixes", () => {
    const m = run("animation-change");
    expect(ops(m)).toEqual(["same", "stacked", "same"]);
    expect(blk(m, "o1")).toMatchObject({ kind: "part", name: "animation" });
    expect(m.docs.old.headings[0].id.startsWith("dh-o-")).toBe(true);
    expect(m.docs.new.headings[0].id.startsWith("dh-n-")).toBe(true);
  });
  test("code change: every code line, numbered inside the code, with word marks; base is the first code line", () => {
    const m = run("code-change");
    const [c] = only(m, "changed");
    if (c.detail.t !== "code") throw new Error("code detail expected");
    expect(c.detail.base).toEqual({ old: 4, new: 4 });
    expect(c.detail.lines.map((l) => l.k).join("")).toBe(" -+ +   ");
    expect(c.detail.lines.length).toBe(8);
    const del = c.detail.lines[1];
    expect(del.text.slice(...del.marks![0])).toBe("localhost");
    expect(blk(m, c.old).name).toBe("ts");
  });
  test("every sample has a raw diff with line numbers", () => {
    for (const n of SAMPLE_NAMES) {
      const m = run(n);
      expect(m.raw.hunks.length).toBeGreaterThan(0);
      for (const h of m.raw.hunks) for (const l of h.lines) expect(l.old != null || l.new != null).toBe(true);
    }
  });
});

describe("matching", () => {
  test("the same text: every block same, no raw hunks", () => {
    const s = sample("prose-edit");
    const m = diffDocuments(s.old, s.old);
    expect(m.rows.every((r) => r.op === "same")).toBe(true);
    expect(m.raw.hunks).toEqual([]);
    expect(m.rows.length).toBe(m.blocks.old.length);
  });
  test("an empty side: all added, or all removed", () => {
    const s = sample("prose-edit");
    expect(ops(diffDocuments("", s.new)).every((o) => o === "added")).toBe(true);
    expect(ops(diffDocuments(s.old, "")).every((o) => o === "removed")).toBe(true);
    expect(diffDocuments("", "").rows).toEqual([]);
  });
  test("a new paragraph between two kept ones is added, in place", () => {
    const m = diffDocuments("# T\n\nOne.\n\nThree.\n", "# T\n\nOne.\n\nTwo, a new one.\n\nThree.\n");
    expect(ops(m)).toEqual(["same", "same", "added", "same"]);
    expect(blk(m, (m.rows[2] as any).new).lines).toEqual([5, 5]);
  });
  test("a paragraph rewritten past the similarity is removed and added, not changed", () => {
    const m = diffDocuments("Cats sleep most of the day in warm places near windows.\n", "Quarterly revenue rose by eight percent on strong cloud sales.\n");
    expect(ops(m)).toEqual(["removed", "added"]);
  });
  test("a renamed heading pairs (short texts compare by letters), and so does its edited paragraph", () => {
    const m = diffDocuments("## Install\n\nRun the installer once and restart the shell afterwards.\n", "## Installation\n\nRun the installer once and then restart the shell afterwards.\n");
    expect(ops(m)).toEqual(["changed", "changed"]);
    expect(similarity("Install", "Installation")).toBeGreaterThan(SIMILARITY);
  });
  test("blocks only pair with the same kind", () => {
    const m = diffDocuments("Ship it on Friday after the review.\n", "- Ship it on Friday after the review.\n");
    expect(ops(m)).toEqual(["removed", "added"]);
  });
  test("a list item edit is changed per item, with marks", () => {
    const m = diffDocuments("- Freeze the main branch\n- Run the full test suite\n", "- Freeze the main branch\n- Run the whole test suite twice\n");
    expect(ops(m)).toEqual(["same", "changed"]);
    const c = only(m, "changed")[0];
    if (c.detail.t !== "text") throw new Error("text");
    expect(marked(blk(m, c.new).text, c.detail.new)).toEqual(["whole", " twice"]);
  });
  test("a renumbered ordered list still matches item by item", () => {
    const m = diffDocuments("1. one\n2. two\n3. three\n", "1. one\n1. two\n1. three\n");
    expect(ops(m).every((o) => o === "same")).toBe(true);
    expect(m.rows.some((r) => r.op === "same" && r.ws)).toBe(false);
  });
  test("a table whose head changed is drawn whole (old, then new)", () => {
    const m = diffDocuments("| A | B |\n|---|---|\n| 1 | 2 |\n", "| A | C |\n|---|---|\n| 1 | 2 |\n");
    expect((only(m, "changed")[0].detail as any)).toEqual({ t: "whole", why: "table-shape" });
    const m2 = diffDocuments("| A | B |\n|---|---|\n| 1 | 2 |\n", "| A | B | C |\n|---|---|---|\n| 1 | 2 | 3 |\n");
    expect((only(m2, "changed")[0].detail as any).why).toBe("table-shape");
  });
  test("a table without unique first cells matches rows by their text", () => {
    const m = diffDocuments("| A | B |\n|---|---|\n| x | 1 |\n| x | 2 |\n", "| A | B |\n|---|---|\n| x | 1 |\n| x | 3 |\n| y | 4 |\n");
    const d = only(m, "changed")[0].detail as any;
    expect(d.rows.map((r: any) => r.op)).toEqual(["same", "changed", "added"]);
  });
  test("front matter: its own block (no tree), changed with a line diff numbered from the line after ---", () => {
    const m = diffDocuments("---\ntitle: A\ntags: [x]\n---\n\nBody.\n", "---\ntitle: B\ntags: [x]\n---\n\nBody.\n");
    expect(blk(m, "o0")).toMatchObject({ kind: "frontmatter", lines: [1, 4], at: null });
    const c = only(m, "changed")[0];
    expect(c.detail).toMatchObject({ t: "code", base: { old: 2, new: 2 } });
    expect(ops(m)).toEqual(["changed", "same"]);
  });
  test("a heading's section path", () => {
    const m = diffDocuments("# A\n\n## B\n\ntext\n\n## C\n\nmore\n", "x\n");
    expect(m.blocks.old.map((b) => b.section.join("/"))).toEqual(["", "A", "A/B", "A", "A/C"]);
  });
  test("parts of different names never pair; containers are parts", () => {
    const a = "```state\n[start] -> a\na -> [end]\n```\n";
    const b = "```class\nclass A\n```\n";
    expect(ops(diffDocuments(a, b))).toEqual(["removed", "added"]);
    const tabs = (x: string) => `:::tabs\n## One\n${x}\n## Two\nsecond\n:::\n`;
    const m = diffDocuments(tabs("first"), tabs("first, edited"));
    expect(ops(m)).toEqual(["stacked"]);
    expect(blk(m, "o0")).toMatchObject({ kind: "part", name: "tabs", lines: [1, 6] });
  });
  test("html, quote, rule and indented code are blocks of their own kinds", () => {
    const src = "<div>hi</div>\n\n> a quote\n\n---\n\n    code here\n";
    const m = diffDocuments(src, src);
    expect(m.blocks.old.map((b) => b.kind)).toEqual(["html", "quote", "rule", "code"]);
    expect(m.blocks.old.map((b) => b.lines)).toEqual([[1, 1], [3, 3], [5, 5], [7, 7]]);
  });
});

describe("white space", () => {
  test("a re-wrapped paragraph is same, flagged ws", () => {
    const m = diffDocuments("One two three\nfour five.\n", "One two\nthree four five.\n");
    expect(m.rows).toEqual([{ id: "r0", op: "same", old: "o0", new: "n0", ws: true, sourceLines: { old: [1, 2], new: [1, 2] } }]);
    expect(m.stats.ws).toBe(1);
  });
  test("trailing spaces are not a difference at all", () => {
    const m = diffDocuments("Hello there.\n", "Hello there.   \n");
    expect(m.rows).toEqual([{ id: "r0", op: "same", old: "o0", new: "n0", sourceLines: { old: [1, 1], new: [1, 1] } }]);
  });
  test("re-indented code is changed, flagged ws, with the line diff", () => {
    const m = diffDocuments("```py\nif x:\n  y()\n```\n", "```py\nif x:\n    y()\n```\n");
    const [r] = m.rows;
    expect(r).toMatchObject({ op: "changed", ws: true, detail: { t: "code" } });
  });
});

describe("caps", () => {
  test("too many blocks: raw diff only, a message, no hang", () => {
    const big = (n: number, w: string) => Array.from({ length: n }, (_, i) => `Paragraph ${i} ${w}.`).join("\n\n");
    const t0 = performance.now();
    const m = diffDocuments(big(300, "a"), big(300, "b"), { limits: { maxDiffBlocks: 100 } });
    expect(m.capped).toContain("at most 100");
    expect(m.rows).toEqual([]);
    expect(performance.now() - t0).toBeLessThan(4000);
  });
  test("too many changed blocks: capped, not searched", () => {
    const a = Array.from({ length: 1200 }, (_, i) => `Old ${i}.`).join("\n\n"), b = Array.from({ length: 1200 }, (_, i) => `New ${i}.`).join("\n\n");
    const m = diffDocuments(a, b);
    expect(m.capped).toContain("too many");
  });
  test("a long paragraph past the prose caps is drawn whole", () => {
    const long = (w: string) => Array.from({ length: 2000 }, (_, i) => (i === 1000 ? w : `word${i}`)).join(" ");
    const m = diffDocuments(long("alpha"), long("beta"));
    expect(only(m, "changed")[0].detail).toEqual({ t: "whole", why: "cap" });
  });
  test("one big gap of unrelated blocks: each block is compared with a window, not every block (a count, not a square)", () => {
    const a = Array.from({ length: 495 }, (_, i) => `Paragraph ${i} talks about old things in the release and how the team ships them.`).join("\n\n");
    const b = Array.from({ length: 495 }, (_, i) => `Totally different sentence number ${i} about cats ${i}.`).join("\n\n");
    const t0 = performance.now();
    const m = diffDocuments(a, b);
    expect(m.stats).toMatchObject({ added: 495, removed: 495, changed: 0 });
    expect(performance.now() - t0).toBeLessThan(4000);
  });
  test("untrusted limits are smaller", () => {
    const a = Array.from({ length: 2500 }, (_, i) => `line ${i}`).join("\n");
    expect(diffDocuments(a, a + "\nmore", { limits: "untrusted" }).raw.capped).toBeTruthy();
    expect(diffDocuments(a, a + "\nmore").raw.capped).toBeUndefined();
  });
});

describe("model", () => {
  test("deterministic: the same texts give the same model", () => {
    for (const n of SAMPLE_NAMES) expect(JSON.stringify(run(n))).toBe(JSON.stringify(run(n)));
  });
  test("JSON round trip keeps every field", () => {
    for (const n of SAMPLE_NAMES) { const m = run(n); expect(JSON.parse(JSON.stringify(m))).toStrictEqual(m); }
  });
  test("ids: o<k>, n<k>, r<k>; every block appears in exactly one row (a moved one in two)", () => {
    for (const n of SAMPLE_NAMES) {
      const m = run(n);
      m.blocks.old.forEach((b, k) => expect(b.id).toBe(`o${k}`));
      m.blocks.new.forEach((b, k) => expect(b.id).toBe(`n${k}`));
      m.rows.forEach((r, k) => expect(r.id).toBe(`r${k}`));
      const seen = { old: new Map<string, number>(), new: new Map<string, number>() };
      for (const r of m.rows) {
        if (r.op === "moved") { seen[r.at].set(r[r.at], (seen[r.at].get(r[r.at]) ?? 0) + 1); continue; }
        if ("old" in r) seen.old.set(r.old, (seen.old.get(r.old) ?? 0) + 1);
        if ("new" in r) seen.new.set(r.new, (seen.new.get(r.new) ?? 0) + 1);
      }
      for (const b of m.blocks.old) expect(seen.old.get(b.id)).toBe(1);
      for (const b of m.blocks.new) expect(seen.new.get(b.id)).toBe(1);
    }
  });
  test("rows keep both sides in document order", () => {
    for (const n of SAMPLE_NAMES) {
      const m = run(n);
      const seq = (side: "old" | "new") => m.rows.flatMap((r) => (r.op === "moved" ? (r.at === side ? [r[side]] : []) : side in r ? [(r as any)[side] as string] : [])).map((id) => +id.slice(1));
      for (const side of ["old", "new"] as const) { const s = seq(side); expect(s).toEqual([...s].sort((a, b) => a - b)); }
    }
  });
  test("CRLF sources give the same blocks and lines as LF", () => {
    const s = sample("prose-edit");
    const a = diffDocuments(s.old, s.new), b = diffDocuments(s.old.replace(/\n/g, "\r\n"), s.new.replace(/\n/g, "\r\n"));
    expect(b.rows).toEqual(a.rows);
    expect(b.blocks.new.map((x) => x.lines)).toEqual(a.blocks.new.map((x) => x.lines));
  });
});

describe("pages that do not read cleanly", () => {
  test("a refused reference is an error block on its own line; a fixed one pairs", () => {
    const m = diffDocuments("# R\n\n[[chart:../x \"a path\"]]\n", "# R\n\n[[chart:sales \"Sales\"]]\n");
    expect(m.blocks.old[1]).toMatchObject({ kind: "error", name: "reference", lines: [3, 3] });
    expect(m.blocks.new[1]).toMatchObject({ kind: "part", name: "reference", lines: [3, 3] });
    expect(ops(m)).toEqual(["same", "removed", "added"]);
  });
  test("a page that does not read is one error block over its lines", () => {
    const m = diffDocuments("# T\n\n```animation\nbox a\n", "# T\n");
    expect(m.blocks.old.map((b) => b.kind)).toContain("error");
    expect(m.rows.length).toBeGreaterThan(0);
  });
  test("a part over a cap (refused, shown as its source) is one part block spanning its error and its code", () => {
    // an alignment grid of 21 x 21 cells is over its cap (400): parse() shows an error, then the source as code
    const axis = Array.from({ length: 21 }, (_, i) => `c${i}`).join(" .. ");
    const big = "```alignment\nx: " + axis + "\ny: " + axis + "\nc1 / c1: A point\n```\n";
    const m = diffDocuments(big, big.replace("A point", "Another point"));
    expect(m.docs.old.blocks.map((x) => x.type)).toEqual(["error", "markdown"]);
    const b = m.blocks.old[0];
    expect(b).toMatchObject({ kind: "part", name: "alignment", lines: [1, 5], at: { block: 0, span: 2 } });
    expect(ops(m)).toEqual(["stacked"]);
  });
});
