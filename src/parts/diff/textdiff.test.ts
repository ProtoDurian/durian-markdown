// The shared text diff (src/core/textdiff.ts, pass 22): the ordinary line diff of two texts (lineHunks) and the word marks of one
// changed line (wordMarks). The diff part and the diff feature's raw view (src/diff) both draw what these return. This file sits beside
// the diff part because CI runs the tests under src/parts, not under src/core.
import { describe, expect, test } from "bun:test";
import { Budget, BudgetError } from "../../core/budget";
import { LIMITS, UNTRUSTED_LIMITS } from "./limits";
import { parseDiff } from "./part";
import { LINE_EDIT, lineHunks, splitPairs, wordMarks, type DLine, type Hunk } from "../../core/textdiff";

const lim = LIMITS;
const lines = (n: number, p = "l") => Array.from({ length: n }, (_, i) => `${p}${i + 1}`);
const text = (a: string[]) => a.join("\n");
const big = () => new Budget({ steps: 1e12, values: 1e12, chars: 1e12 });
const sign = (h: Hunk) => h.lines.map((l) => l.k + l.text).join("|");
const marked = (l: { text: string; marks?: [number, number][] }) => (l.marks ?? []).map(([a, b]) => l.text.slice(a, b));
/** the hunks written as a unified diff (what `git diff` prints), so the diff part can read them back */
const unified = (hs: Hunk[]) => hs.map((h) => `@@ -${h.oldStart},${h.oldLen} +${h.newStart},${h.newLen} @@\n` + h.lines.map((l) => l.k + l.text).join("\n")).join("\n");

describe("lineHunks: the line diff of two texts", () => {
  test("two equal texts: no hunks, nothing added or removed", () => {
    const r = lineHunks("a\nb\nc\n", "a\nb\nc\n", { lim });
    expect(r).toEqual({ hunks: [], adds: 0, dels: 0 });
    expect(lineHunks("", "", { lim })).toEqual({ hunks: [], adds: 0, dels: 0 });
  });
  test("one changed line: a hunk with 3 lines of context each side and the line numbers of both texts", () => {
    const a = lines(20), b = a.slice(); b[9] = "CHANGED";
    const r = lineHunks(text(a), text(b), { lim });
    expect(r.capped).toBeUndefined();
    expect([r.adds, r.dels]).toEqual([1, 1]);
    expect(r.hunks.length).toBe(1);
    const h = r.hunks[0];
    expect([h.oldStart, h.oldLen, h.newStart, h.newLen, h.head]).toEqual([7, 7, 7, 7, ""]);
    expect(sign(h)).toBe(" l7| l8| l9|-l10|+CHANGED| l11| l12| l13");
    expect(h.lines.map((l) => [l.old, l.new])).toEqual([[7, 7], [8, 8], [9, 9], [10, null], [null, 10], [11, 11], [12, 12], [13, 13]]);
  });
  test("a line added or removed shifts the numbers of the lines after it, on one side only", () => {
    const a = lines(10), b = a.slice(); b.splice(4, 0, "NEW", "NEW2");
    const r = lineHunks(text(a), text(b), { lim, context: 1 });
    expect(r.hunks.length).toBe(1);
    expect(r.hunks[0].lines.map((l) => [l.k, l.old, l.new])).toEqual([[" ", 4, 4], ["+", null, 5], ["+", null, 6], [" ", 5, 7]]);
    expect([r.adds, r.dels]).toEqual([2, 0]);
    const back = lineHunks(text(b), text(a), { lim, context: 1 });
    expect(back.hunks[0].lines.map((l) => [l.k, l.old, l.new])).toEqual([[" ", 4, 4], ["-", 5, null], ["-", 6, null], [" ", 7, 5]]);
    expect([back.adds, back.dels]).toEqual([0, 2]);
  });
  test("context=0 gives hunks with only changed lines, the way git writes a start for an empty side (the line before)", () => {
    const a = lines(10), b = a.slice(); b.splice(4, 0, "NEW"); b.splice(8, 1);   // add before old 5, remove old 8
    const r = lineHunks(text(a), text(b), { lim, context: 0 });
    expect(r.hunks.map((h) => [h.oldStart, h.oldLen, h.newStart, h.newLen])).toEqual([[4, 0, 5, 1], [8, 1, 8, 0]]);
    expect(r.hunks.map(sign)).toEqual(["+NEW", "-l8"]);
  });
  test("changes close together share one hunk; far apart ones make two, with the gap between them", () => {
    const a = lines(30), b = a.slice(); b[4] = "X"; b[10] = "Y";   // 5 unchanged lines between: 2 * 3 context lines cover them
    expect(lineHunks(text(a), text(b), { lim }).hunks.length).toBe(1);
    const c = a.slice(); c[4] = "X"; c[20] = "Y";
    const r = lineHunks(text(a), text(c), { lim });
    expect(r.hunks.map((h) => [h.oldStart, h.oldLen])).toEqual([[2, 7], [18, 7]]);
    expect(lineHunks(text(a), text(b), { lim, context: 2 }).hunks.length).toBe(2);   // 5 lines between > 2 * 2
  });
  test("the first and the last line: the context stops at the ends of the text", () => {
    const a = lines(6), b = a.slice(); b[0] = "FIRST"; b[5] = "LAST";
    const r = lineHunks(text(a), text(b), { lim });
    expect(r.hunks.length).toBe(1);
    expect([r.hunks[0].oldStart, r.hunks[0].oldLen, r.hunks[0].newStart, r.hunks[0].newLen]).toEqual([1, 6, 1, 6]);
  });
  test("an empty old text: every line is added, written -0,0 +1,n (as git does)", () => {
    const r = lineHunks("", "a\nb", { lim });
    expect([r.adds, r.dels]).toEqual([2, 0]);
    expect(r.hunks.map((h) => [h.oldStart, h.oldLen, h.newStart, h.newLen])).toEqual([[0, 0, 1, 2]]);
    expect(r.hunks[0].lines.map((l) => [l.k, l.old, l.new])).toEqual([["+", null, 1], ["+", null, 2]]);
    const g = lineHunks("a\nb", "", { lim });
    expect(g.hunks.map((h) => [h.oldStart, h.oldLen, h.newStart, h.newLen])).toEqual([[1, 2, 0, 0]]);
    expect([g.adds, g.dels]).toEqual([0, 2]);
  });
  test("a final newline, or a carriage return before each newline, is not a change", () => {
    expect(lineHunks("a\nb\n", "a\nb", { lim }).hunks).toEqual([]);
    expect(lineHunks("a\r\nb\r\n", "a\nb\n", { lim }).hunks).toEqual([]);
    const r = lineHunks("a\r\nb\r\n", "a\r\nB\r\n", { lim });
    expect(r.hunks[0].lines.find((l) => l.k === "-")!.text).toBe("b");   // no \r left on the text
  });
  test("a blank line is a line: a blank line in the middle is counted, one more at the end is a change", () => {
    const r = lineHunks("a\n\nb", "a\n\n\nb", { lim });
    expect([r.adds, r.dels]).toEqual([1, 0]);
    expect(lineHunks("a\nb", "a\nb\n\n", { lim }).adds).toBe(1);
  });
  test("a changed line gets the same word marks the diff part puts on a changed line", () => {
    const r = lineHunks('  const host = "localhost";\nkeep', '  const host = "0.0.0.0";\nkeep', { lim });
    const del = r.hunks[0].lines.find((l) => l.k === "-")!, add = r.hunks[0].lines.find((l) => l.k === "+")!;
    expect(marked(del).join("")).toBe("localhost");
    expect(marked(add).join("")).toBe("0.0.0.0");
    // the same lines, read back by the diff part from the unified text, carry the same marks
    const back = parseDiff(unified(r.hunks), 1, {}, lim);
    const b = back.files[0].hunks[0].lines;
    expect(b.map((l) => l.marks)).toEqual(r.hunks[0].lines.map((l) => l.marks));
  });
  test("the lines of a hunk read back by the diff part are the same lines (kinds, texts, both numbers, marks)", () => {
    const a = lines(40).map((s, i) => (i % 9 === 0 ? `${s} some words here` : s)), b = a.map((s, i) => (i % 7 === 3 ? s + " more words" : i % 9 === 0 ? s.replace("words", "WORDS") : s));
    b.splice(30, 2);
    const r = lineHunks(text(a), text(b), { lim });
    const back = parseDiff(unified(r.hunks), 1, {}, lim);
    expect(back.files[0].hunks.map((h) => h.lines)).toEqual(r.hunks.map((h) => h.lines));
    expect([back.adds, back.dels]).toEqual([r.adds, r.dels]);
  });
  test("a block of removed lines then added lines: the first of each pair get word marks, an unpaired one does not", () => {
    const r = lineHunks("one two\nthree four\nfive", "one 2\nthree 4", { lim, context: 0 });
    const L = r.hunks[0].lines;
    expect(L.map((l) => l.k + l.text)).toEqual(["-one two", "-three four", "-five", "+one 2", "+three 4"]);
    expect(L.map((l) => marked(l).join(""))).toEqual(["two", "four", "", "2", "4"]);
  });
  test("ignoreWhitespace: a line that differs only in white space is not a change; the line drawn is the new one", () => {
    const a = "x\n  a  b\ny\nz", b = "x\na b\ny\nZ";
    const plain = lineHunks(a, b, { lim, context: 0 });
    expect([plain.adds, plain.dels]).toEqual([2, 2]);
    const r = lineHunks(a, b, { lim, context: 2, ignoreWhitespace: true });
    expect([r.adds, r.dels]).toEqual([1, 1]);
    expect(r.hunks.length).toBe(1);
    const ctx = r.hunks[0].lines.filter((l) => l.k === " ");
    expect(ctx.map((l) => l.text)).toEqual(["a b", "y"]);   // the new side's text
    expect(ctx.map((l) => [l.old, l.new])).toEqual([[2, 2], [3, 3]]);
    expect(lineHunks("a b", "a  b", { lim, ignoreWhitespace: true }).hunks).toEqual([]);
    expect(lineHunks("ab", "a b", { lim, ignoreWhitespace: true }).hunks).toEqual([]);   // like git diff -w
  });
  test("the result is JSON-safe", () => {
    const r = lineHunks("a\nb c\nd", "a\nb x\nd\ne", { lim });
    expect(JSON.parse(JSON.stringify(r))).toEqual(r);
  });
});

describe("lineHunks: the caps (the diff part's, the same keys)", () => {
  test("a text of more than diffLines lines is not diffed: capped, no hunks, in plain words", () => {
    const a = text(lines(lim.diffLines + 1)), b = text(lines(5));
    const r = lineHunks(a, b, { lim });
    expect(r.hunks).toEqual([]);
    expect(r.capped).toBe(`a text of more than ${lim.diffLines} lines; the most is ${lim.diffLines}`);
    expect(lineHunks(b, a, { lim }).capped).toBe(r.capped);
    expect(lineHunks(text(lines(lim.diffLines)), text(lines(lim.diffLines, "m")), { lim: { ...lim, diffLines: 4000 } }).capped).toBeDefined();   // all different: over the edit cap, below
    expect(lineHunks(text(lines(UNTRUSTED_LIMITS.diffLines + 1)), "x", { lim: UNTRUSTED_LIMITS }).capped).toContain(String(UNTRUSTED_LIMITS.diffLines));
  });
  test("more changed lines than the edit cap: capped, in plain words, and quickly (two different 4000-line texts cost a count)", () => {
    const t0 = performance.now();
    const r = lineHunks(text(lines(4000, "a")), text(lines(4000, "b")), { lim });
    expect(performance.now() - t0).toBeLessThan(2000);
    expect(r.hunks).toEqual([]);
    expect(r.capped).toBe(`more than ${LINE_EDIT} changed lines; too many to compare`);
    expect([r.adds, r.dels]).toEqual([0, 0]);   // not counted when capped
  });
  test("just under the edit cap still diffs", () => {
    const a = lines(3000), b = a.slice();
    for (let i = 0; i < 3000; i += 8) b[i] = "c" + i;   // 375 removed + 375 added
    const r = lineHunks(text(a), text(b), { lim });
    expect(r.capped).toBeUndefined();
    expect([r.adds, r.dels]).toEqual([375, 375]);
  });
  test("a long or a many-word changed line is marked whole (no word marks); the lines still diff", () => {
    const long = "w ".repeat(lim.diffWordLine);
    const r = lineHunks(long + "a", long + "b", { lim });
    expect(r.hunks[0].lines.map((l) => l.k)).toEqual(["-", "+"]);
    expect(r.hunks[0].lines.every((l) => l.marks === undefined)).toBe(true);
    const many = Array.from({ length: lim.diffWordTokens + 1 }, (_, i) => "x").join(" ");
    expect(lineHunks(many + " a", many + " b", { lim: { ...lim, diffWordLine: 1e6 } }).hunks[0].lines.every((l) => l.marks === undefined)).toBe(true);
  });
  test("the budget is charged for the lines and the words, and a small one refuses (a BudgetError, as a part does)", () => {
    const b1 = big();
    lineHunks(text(lines(100)), text(lines(100, "m")), { lim, budget: b1 });
    expect(b1.steps).toBeGreaterThan(0);
    const tiny = new Budget({ steps: 20, values: 1e9, chars: 1e9 });
    expect(() => lineHunks(text(lines(100)), text(lines(100, "m")), { lim, budget: tiny })).toThrow(BudgetError);
  });
  test("the budget charge grows with the input, never with time: the charge at 2n is under 2.5 times the charge at n", () => {
    const run = (n: number) => { const b = big(); const a = lines(n).map((s) => s + " some words"), c = a.map((s, i) => (i % 5 === 0 ? s + " x" : s)); lineHunks(text(a), text(c), { lim, budget: b }); return b.steps; };
    expect(run(2000) / run(1000)).toBeLessThan(2.5);
  });
});

describe("wordMarks: the marks of one changed line", () => {
  test("the words that differ, as [from, to) ranges of each line", () => {
    const m = wordMarks("const a = 1;", "const b = 1;", lim)!;
    expect(m.a.map(([x, y]) => "const a = 1;".slice(x, y))).toEqual(["a"]);
    expect(m.b.map(([x, y]) => "const b = 1;".slice(x, y))).toEqual(["b"]);
    expect(JSON.parse(JSON.stringify(m))).toEqual(m);
  });
  test("the same line: nothing marked (not null: it was not over a cap)", () => {
    expect(wordMarks("same", "same", lim)).toEqual({ a: [], b: [] });
  });
  test("nothing in common: no marks (the line colour already says it)", () => {
    expect(wordMarks("abc", "xyz", lim)).toEqual({ a: [], b: [] });
  });
  test("a mark that is only spaces is not a mark", () => {
    const m = wordMarks("a b", "a  b", lim)!;
    expect(m).toEqual({ a: [], b: [] });
  });
  test("null over the caps: a line longer than diffWordLine, more words than diffWordTokens, an edit longer than diffEditLength", () => {
    expect(wordMarks("x".repeat(lim.diffWordLine + 1), "y", lim)).toBeNull();
    expect(wordMarks("y", "x".repeat(lim.diffWordLine + 1), lim)).toBeNull();
    const many = (n: number, p: string) => Array.from({ length: n }, (_, i) => p + i).join(" ");
    expect(wordMarks(many(lim.diffWordTokens, "a"), many(lim.diffWordTokens, "b"), { ...lim, diffWordLine: 1e6 })).toBeNull();
    const a = many(80, "a"), b = many(80, "b");   // 160 words differ: more than the edit limit of 60
    expect(wordMarks(a, b, { ...lim, diffWordTokens: 1000, diffWordLine: 1e6 })).toBeNull();
    expect(wordMarks("a b c", "a x c", { ...lim, diffEditLength: 1 })).toBeNull();
  });
  test("a changed line by the diff part and by wordMarks get the same marks", () => {
    const a = "  server.listen(port, host);", b = "  server.listen(port, host, () => log.info(\"up\"));";
    const m = wordMarks(a, b, lim)!;
    const part = parseDiff(`@@ -1,1 +1,1 @@\n-${a}\n+${b}`, 1, {}, lim).files[0].hunks[0].lines;
    expect(part[0].marks ?? []).toEqual(m.a);
    expect(part[1].marks ?? []).toEqual(m.b);
  });
});

describe("splitPairs (moved from the diff part)", () => {
  const L = (k: DLine["k"], t: string): DLine => ({ k, text: t, old: null, new: null });
  test("a removed block and the added block after it sit side by side; an unchanged line is on both sides", () => {
    const a = L("-", "a"), b = L("-", "b"), c = L("+", "c"), ctx = L(" ", "x");
    expect(splitPairs([ctx, a, b, c], undefined)).toEqual([[ctx, ctx], [a, c], [b, null]]);
  });
});
