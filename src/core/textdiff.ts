// The shared text diff (pass 22): the line and word diff of the diff part (src/parts/diff, the diff fence) and of the
// diff feature's raw view (src/diff), written once so both draw the same lines with the same marks. Pure, JSON-safe, no
// DOM. The jsdiff library (BSD-3) does the comparing, under the diff part's own caps (diffLines, diffWordLine,
// diffWordTokens, diffEditLength), so two long files cost a count, not a hang; every loop charges the budget it is given.
//
//   lineHunks(old, new, opts)  the ordinary unified line diff of two texts: hunks with old and new line numbers on every
//                              line and the word marks of a changed line; or a plain-words `capped` when over a cap
//   wordMarks(a, b, lim)       the words that differ between two lines, or null when over the caps
//   splitPairs(lines)          a hunk's lines as side-by-side pairs
import { diffArrays, diffWordsWithSpace } from "diff";
import type { Budget } from "./budget";
import type { SourceToken } from "./source";

/** the diff part's caps: lines in one diff, files in one diff; characters and words of a changed line that still gets word marks; the edit length jsdiff may search to */
export interface Lim { diffLines: number; diffFiles: number; diffWordLine: number; diffWordTokens: number; diffEditLength: number }
export interface DLine { k: " " | "+" | "-"; text: string; old: number | null; new: number | null; marks?: [number, number][]; hl?: SourceToken[] }   // marks: [from, to) in text
export interface Hunk { oldStart: number; oldLen: number; newStart: number; newLen: number; head: string; lines: DLine[] }

/** the most changed lines (removed plus added) lineHunks compares: past it the diff is capped, not searched (jsdiff's search grows with the square of it) */
export const LINE_EDIT = 1000;
/** context lines each side of a change, as `git diff` prints */
export const CONTEXT = 3;

const isSpace = (c: string | undefined) => c !== undefined && c !== "" && c.trim() === "";

// ---- word marks: the words that differ between two lines ----
/** the tokens of a line (a run of white space, a run of letters and digits, or one other character), counted up to `cap + 1` */
export function countTokens(s: string, cap: number): number {
  let n = 0, i = 0;
  const kind = (c: string) => (isSpace(c) ? 1 : (c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || (c >= "0" && c <= "9") || c === "_" ? 2 : 0);
  while (i < s.length && n <= cap) {
    const k = kind(s[i]);
    i++;
    if (k) while (i < s.length && kind(s[i]) === k) i++;
    n++;
  }
  return n;
}
// a mark that is only spaces is not a mark
const real = (t: string, ms: [number, number][]) => ms.filter(([x, y]) => t.slice(x, y).trim() !== "");
type Marks = [number, number][];
/** a side's marks as the diff part keeps them: none when nothing differs or the whole line does (the line colour says it); a side with a mark list that comes out empty keeps the empty list */
function pairMarks(a: string, b: string, lim: Lim, budget?: Budget): { a?: Marks; b?: Marks } | null {
  if (a === b) return {};
  const la = a.length, lb = b.length;
  budget?.charge(8 + ((la + lb) >> 4));
  if (la > lim.diffWordLine || lb > lim.diffWordLine) return null;   // too long to mark words: the line is marked whole
  const ta = countTokens(a, lim.diffWordTokens), tb = countTokens(b, lim.diffWordTokens);
  if (ta > lim.diffWordTokens || tb > lim.diffWordTokens) return null;
  budget?.charge((ta + tb) * 6);
  const parts = diffWordsWithSpace(a, b, { maxEditLength: lim.diffEditLength });
  if (!parts) return null;
  let pa = 0, pb = 0;
  const ma: Marks = [], mb: Marks = [];
  for (const p of parts) {
    const n = p.value.length;
    if (p.removed) { ma.push([pa, pa + n]); pa += n; }
    else if (p.added) { mb.push([pb, pb + n]); pb += n; }
    else { pa += n; pb += n; }
  }
  const out: { a?: Marks; b?: Marks } = {};
  // nothing in common: marking every word says nothing more than the line colour
  if (ma.length && ma.reduce((s, x) => s + x[1] - x[0], 0) < la) out.a = real(a, ma);
  if (mb.length && mb.reduce((s, x) => s + x[1] - x[0], 0) < lb) out.b = real(b, mb);
  return out;
}
/** The words that differ between two lines, as [from, to) ranges of each: empty for a side that has none (the same line, or nothing in common). null when over the caps (a line of more than diffWordLine characters or diffWordTokens words, or an edit longer than diffEditLength): the line is then marked whole. */
export function wordMarks(a: string, b: string, lim: Lim, budget?: Budget): { a: Marks; b: Marks } | null {
  const m = pairMarks(a, b, lim, budget);
  return m && { a: m.a ?? [], b: m.b ?? [] };
}

/** Is most of a line new? From 3 marks up, and when they hold at least 60 percent of its words: marking word after word then says less than the colour of the line. */
const MOSTLY_NEW = 0.6;
function mostlyNew(text: string, marks: Marks | undefined): boolean {
  if (!marks || marks.length < 3) return false;
  let all = 0, hit = 0, k = 0;
  for (const m of text.matchAll(/[\p{L}\p{N}_]+/gu)) {
    const from = m.index!, to = from + m[0].length;
    while (k < marks.length && marks[k][1] <= from) k++;
    all++;
    if (k < marks.length && marks[k][0] < to) hit++;
  }
  return all > 0 && hit >= all * MOSTLY_NEW;
}

/** Marks on the lines of one hunk: the removed and the added lines of one change block are paired in order, line by line. */
export function markHunk(h: Hunk, lim: Lim, budget?: Budget) {
  const L = h.lines;
  for (let i = 0; i < L.length;) {
    if (L[i].k !== "-") { i++; continue; }
    let j = i; while (j < L.length && L[j].k === "-") j++;
    let e = j; while (e < L.length && L[e].k === "+") e++;
    const dels = j - i, adds = e - j;
    if (adds > 0) for (let p = 0; p < Math.min(dels, adds); p++) {
      const x = L[i + p], y = L[j + p], m = pairMarks(x.text, y.text, lim, budget);
      if (m && (mostlyNew(x.text, m.a) || mostlyNew(y.text, m.b))) continue;   // two different lines, not one changed line
      if (m?.a) x.marks = m.a;
      if (m?.b) y.marks = m.b;
    }
    i = e;
  }
}

/** Split view: a removed block and the added block after it sit side by side. */
export function splitPairs(lines: DLine[], budget?: Budget): [DLine | null, DLine | null][] {
  const out: [DLine | null, DLine | null][] = [];
  budget?.charge(1 + lines.length);
  for (let i = 0; i < lines.length;) {
    const l = lines[i];
    if (l.k === " ") { out.push([l, l]); i++; continue; }
    const dels: DLine[] = [], adds: DLine[] = [];
    while (i < lines.length && lines[i].k === "-") dels.push(lines[i++]);
    while (i < lines.length && lines[i].k === "+") adds.push(lines[i++]);
    for (let p = 0; p < Math.max(dels.length, adds.length); p++) out.push([dels[p] ?? null, adds[p] ?? null]);
  }
  return out;
}

// ---- the line diff of two texts ----
export interface LineHunkOpts {
  /** unchanged lines kept each side of a change (3, as git does) */
  context?: number;
  lim: Lim;
  /** lines that differ only in white space are not changes (as `git diff -w`); an unchanged line is drawn as its new text */
  ignoreWhitespace?: boolean;
  /** charged for the lines read, the diff and the word marks; a BudgetError when it runs out, as in a part */
  budget?: Budget;
}
export interface LineHunks { hunks: Hunk[]; adds: number; dels: number; /** plain words, when a cap stopped the diff: no hunks, and adds and dels are not counted */ capped?: string }

/** `\n` count + 1, stopping past `cap` (a text is not split before it is known to be under the cap) */
function lineCount(s: string, cap: number): number {
  if (s === "") return 0;
  let n = 1;
  for (let at = s.indexOf("\n"); at >= 0 && n <= cap; at = s.indexOf("\n", at + 1)) n++;
  return s.endsWith("\n") ? n - 1 : n;
}
/** the lines of a text: a final newline ends the last line (it does not start another), and a carriage return before a newline is not part of the line */
function linesOf(s: string): string[] {
  if (s === "") return [];
  const a = s.split("\n");
  if (a[a.length - 1] === "") a.pop();
  return a.map((l) => (l.endsWith("\r") ? l.slice(0, -1) : l));
}
const strip = (l: string) => l.replace(/\s+/g, "");

/** The ordinary unified line diff of two texts: hunks of changed lines with `context` lines each side, old and new line numbers (1-based) on every line, hunk numbers as git writes them (an empty side starts at the line before), and the word marks the diff part puts on a changed line. Texts over lim.diffLines lines, or more than LINE_EDIT changed lines, are not diffed: `capped` says so. */
export function lineHunks(oldText: string, newText: string, opts: LineHunkOpts): LineHunks {
  const { lim, budget } = opts, context = Math.max(0, Math.floor(opts.context ?? CONTEXT));
  budget?.charge(1 + ((oldText.length + newText.length) >> 4));
  if (lineCount(oldText, lim.diffLines) > lim.diffLines || lineCount(newText, lim.diffLines) > lim.diffLines) return { hunks: [], adds: 0, dels: 0, capped: `a text of more than ${lim.diffLines} lines; the most is ${lim.diffLines}` };
  const A = linesOf(oldText), B = linesOf(newText), na = A.length, nb = B.length;
  budget?.charge((na + nb) * 2, na + nb);
  const KA = opts.ignoreWhitespace ? A.map(strip) : A, KB = opts.ignoreWhitespace ? B.map(strip) : B;
  // what both texts share at the start and at the end is not searched
  let pre = 0;
  while (pre < na && pre < nb && KA[pre] === KB[pre]) pre++;
  let suf = 0;
  while (suf < na - pre && suf < nb - pre && KA[na - 1 - suf] === KB[nb - 1 - suf]) suf++;
  // the change regions: [old index, removed count, new index, added count], 0-based
  const regions: [number, number, number, number][] = [];
  const ma = na - pre - suf, mb = nb - pre - suf;
  if (ma === 0 && mb === 0) return { hunks: [], adds: 0, dels: 0 };
  if (ma === 0 || mb === 0) regions.push([pre, ma, pre, mb]);
  else {
    const parts = diffArrays(KA.slice(pre, na - suf), KB.slice(pre, nb - suf), { maxEditLength: LINE_EDIT });
    if (!parts) return { hunks: [], adds: 0, dels: 0, capped: `more than ${LINE_EDIT} changed lines; too many to compare` };
    let oi = pre, ni = pre, cur: [number, number, number, number] | null = null;
    for (const p of parts) {
      if (!p.added && !p.removed) { cur = null; oi += p.count ?? 0; ni += p.count ?? 0; continue; }
      if (!cur) { cur = [oi, 0, ni, 0]; regions.push(cur); }
      if (p.removed) { cur[1] += p.count ?? 0; oi += p.count ?? 0; } else { cur[3] += p.count ?? 0; ni += p.count ?? 0; }
    }
  }
  // the regions that are at most 2 * context lines apart share a hunk
  const groups: [number, number, number, number][][] = [];
  for (const r of regions) {
    const g = groups[groups.length - 1];
    const last = g?.[g.length - 1];
    if (g && last && r[0] - (last[0] + last[1]) <= 2 * context) g.push(r); else groups.push([r]);
  }
  const hunks: Hunk[] = [];
  let adds = 0, dels = 0;
  for (const g of groups) {
    const first = g[0], last = g[g.length - 1];
    const before = Math.min(context, first[0]), after = Math.min(context, na - (last[0] + last[1]));
    const lines: DLine[] = [];
    // an unchanged line is drawn as the new side's text, and numbered on both
    const keep = (oi: number, ni: number, n: number) => { for (let q = 0; q < n; q++) lines.push({ k: " ", text: B[ni + q], old: oi + q + 1, new: ni + q + 1 }); };
    keep(first[0] - before, first[2] - before, before);
    g.forEach((r, ri) => {
      if (ri > 0) { const prev = g[ri - 1]; keep(prev[0] + prev[1], prev[2] + prev[3], r[0] - (prev[0] + prev[1])); }
      for (let q = 0; q < r[1]; q++) lines.push({ k: "-", text: A[r[0] + q], old: r[0] + q + 1, new: null });
      for (let q = 0; q < r[3]; q++) lines.push({ k: "+", text: B[r[2] + q], old: null, new: r[2] + q + 1 });
      dels += r[1]; adds += r[3];
    });
    keep(last[0] + last[1], last[2] + last[3], after);
    const oldLen = lines.filter((l) => l.old !== null).length, newLen = lines.length - lines.filter((l) => l.k === "-").length;
    const oi0 = first[0] - before, ni0 = first[2] - before;
    const h: Hunk = { oldStart: oldLen ? oi0 + 1 : oi0, oldLen, newStart: newLen ? ni0 + 1 : ni0, newLen, head: "", lines };
    budget?.charge(2 + lines.length, 1, 0);
    markHunk(h, lim, budget);
    hunks.push(h);
  }
  return { hunks, adds, dels };
}
