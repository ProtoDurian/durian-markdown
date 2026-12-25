// diffDocuments (package 0.12.0): the diff of two DurianMarkdown documents. Pure, JSON-safe, deterministic.
//
// 1. Both sides are parsed (parse(), id prefixes "<p>o-" and "<p>n-") and split into top-level blocks (blocks.ts).
// 2. Exact matches in order: the longest common subsequence (jsdiff's diffArrays, an edit cap) of the blocks' keys (kind +
//    whitespace-insensitive hash) = same (a white-space-only difference is flagged ws).
// 3. Exact matches out of order (a leftover old and a leftover new block with the same key) = moved.
// 4. Leftover pairs between the same two matched blocks, of the same kind (a part: the same part name), in the same section
//    (their headings are paired, or both are unpaired), similar enough (SIMILARITY) = changed, with a detail (word marks,
//    a code line diff, table rows); a part = stacked (never an inner diff).
// 5. The rest = added / removed.
// Caps: the diff part's (diffLines, diffWordLine, diffWordTokens, diffEditLength) and maxDiffBlocks; the block match is
// capped at BLOCK_EDIT changed blocks. Over a cap: the raw diff only (model.capped), or a pair drawn whole (detail whole).
import { diffArrays } from "diff";
import { parse } from "../document";
import { UNTRUSTED_LIMITS as PAGE_UNTRUSTED } from "../safety";
import { LIMITS as PART_DIFF, UNTRUSTED_LIMITS as PART_DIFF_UNTRUSTED } from "../parts/diff/limits";
import { lineHunks, wordMarks, type DLine, type Lim } from "../core/textdiff";
import type { Document, MdBlock, MdInline } from "../types";
import type { DiffBlock, DiffLimits, DiffModel, DiffOptions, Detail, LineRange, Mark, Row, RowBody, Side, TableRow, DiffStats } from "./model";
import { sideBlocks } from "./blocks";
import { textOfInlines } from "./text";

/** The least similarity (0 to 1) for two leftover blocks to be one changed block. Measured on the plain rendered text:
 *  the Dice coefficient of the word multisets when both texts have at least SIM_WORDS words, else of the character
 *  bigrams (short texts: a heading "Install" and "Installation" are alike). Two parts of the same name always pair. */
export const SIMILARITY = 0.4;
const SIM_WORDS = 6;
/** text compared for similarity, at most (the rest of a long block is not read) */
const SIM_CHARS = 20_000;
/** the old blocks after the last pair that one new block is compared with, at most (so a big gap costs a count, not a square) */
export const SIM_WINDOW = 64;
/** the most changed blocks (removed plus added) the in-order match searches; past it the block diff is capped */
export const BLOCK_EDIT = 1000;
/** prose blocks are longer than a line: they get this many times the diff part's line caps for their word marks */
export const PROSE_SCALE = 4;
export const DIFF_LIMITS: DiffLimits = { ...PART_DIFF, maxDiffBlocks: 4000 };
export const DIFF_UNTRUSTED_LIMITS: DiffLimits = { ...PART_DIFF_UNTRUSTED, maxDiffBlocks: 2000 };

export function diffDocuments(oldSrc: string, newSrc: string, opts: DiffOptions = {}): DiffModel {
  const untrusted = opts.limits === "untrusted";
  const lim: DiffLimits = opts.limits === "untrusted" ? DIFF_UNTRUSTED_LIMITS : opts.limits === "trusted" || !opts.limits ? DIFF_LIMITS : { ...DIFF_LIMITS, ...opts.limits };
  const sim = opts.similarity ?? SIMILARITY;
  const base = opts.parse?.idPrefix ?? "dh-";
  const pOpts = { ...(untrusted ? { limits: PAGE_UNTRUSTED } : {}), ...(opts.parse ?? {}) };
  const docs = { old: parse(String(oldSrc ?? ""), { ...pOpts, idPrefix: `${base}o-` }), new: parse(String(newSrc ?? ""), { ...pOpts, idPrefix: `${base}n-` }) };
  const raw = lineHunks(docs.old.source, docs.new.source, { context: opts.context ?? 3, lim });
  const stats: DiffStats = { same: 0, changed: 0, moved: 0, stacked: 0, added: 0, removed: 0, ws: 0 };
  const blocks = { old: sideBlocks(docs.old, "old", pOpts), new: sideBlocks(docs.new, "new", pOpts) };
  const model: DiffModel = { diff: 1, raw: { hunks: raw.hunks, adds: raw.adds, dels: raw.dels, ...(raw.capped ? { capped: raw.capped } : {}) }, docs, blocks, rows: [], stats };
  const most = Math.max(blocks.old.length, blocks.new.length);
  if (most > lim.maxDiffBlocks) { model.capped = `a side has ${most} blocks; the block diff reads at most ${lim.maxDiffBlocks}`; return model; }
  const rows = matchBlocks(blocks.old, blocks.new, docs, lim, sim);
  if (!rows) { model.capped = `more than ${BLOCK_EDIT} blocks changed; too many to compare block by block`; return model; }
  model.rows = rows;
  for (const r of rows) {
    if (r.op === "moved") { if (r.at === "new") stats.moved++; }
    else stats[r.op]++;
    if ((r.op === "same" || r.op === "changed") && r.ws) stats.ws++;
  }
  return model;
}

// ---- similarity
function dice(a: Map<string, number>, b: Map<string, number>, na: number, nb: number): number {
  if (!na && !nb) return 1;
  if (a.size > b.size) [a, b] = [b, a];
  let both = 0;
  for (const [k, n] of a) { const m = b.get(k); if (m) both += Math.min(n, m); }
  return (2 * both) / (na + nb);
}
function bag(xs: Iterable<string>): [Map<string, number>, number] { const m = new Map<string, number>(); let n = 0; for (const x of xs) { m.set(x, (m.get(x) ?? 0) + 1); n++; } return [m, n]; }
function* bigrams(s: string) { for (let i = 0; i + 1 < s.length; i++) yield s.slice(i, i + 2); }
/** what similarity reads of a text, made once per block */
interface Profile { text: string; words: [Map<string, number>, number]; big: [Map<string, number>, number] | null; flat: string }
function profile(x: string): Profile {
  const text = x.slice(0, SIM_CHARS).toLowerCase();
  return { text, words: bag(text.match(/[\p{L}\p{N}_]+/gu) ?? []), big: null, flat: text.replace(/\s+/g, " ").trim() };
}
function simOf(p: Profile, q: Profile): number {
  if (p.text === q.text) return 1;
  if (p.words[1] >= SIM_WORDS && q.words[1] >= SIM_WORDS) return dice(p.words[0], q.words[0], p.words[1], q.words[1]);
  p.big ??= bag(bigrams(p.flat)); q.big ??= bag(bigrams(q.flat));
  return dice(p.big[0], q.big[0], p.big[1], q.big[1]);
}
/** how alike two texts are, 0 to 1 (see SIMILARITY) */
export function similarity(x: string, y: string): number { return simOf(profile(x), profile(y)); }
const simText = (b: DiffBlock) => (b.kind === "markdown" || b.kind === "error" || b.kind === "toc" || b.kind === "part" ? b.src : b.text);

// ---- the parsed tree of a block
function treeOf(doc: Document, b: DiffBlock): MdBlock | null {
  const at = b.at;
  if (!at || at.md == null) return null;
  const x = doc.blocks[at.block];
  return x?.type === "markdown" ? x.md[at.md] ?? null : null;
}

/** innermost heading (block index) each block sits under; a heading's own entry is its parent heading; -1 for none */
function headsOf(bs: DiffBlock[]): number[] {
  const out: number[] = [];
  let stack: number[] = [];
  bs.forEach((b, i) => {
    stack = stack.slice(0, b.section.length);
    out.push(stack.length ? stack[stack.length - 1] : -1);
    if (b.kind === "heading") stack.push(i);
  });
  return out;
}

const STACKED = new Set(["part", "toc"]);
const NEVER_MOVED = new Set(["rule", "frontmatter"]);

function matchBlocks(ob: DiffBlock[], nb: DiffBlock[], docs: { old: Document; new: Document }, lim: DiffLimits, sim: number): Row[] | null {
  const parts = ob.length && nb.length ? diffArrays(ob.map((b) => b.wsHash), nb.map((b) => b.wsHash), { maxEditLength: BLOCK_EDIT }) : [{ count: ob.length, removed: true, added: false, value: [] }, { count: nb.length, added: true, removed: false, value: [] }];
  if (!parts) return null;
  const pairO = new Array<number>(ob.length).fill(-1), pairN = new Array<number>(nb.length).fill(-1);
  type How = "same" | "moved" | "changed";
  const howO: (How | null)[] = ob.map(() => null), howN: (How | null)[] = nb.map(() => null);
  // gaps between in-order matches: [old from, old to, new from, new to)
  const gaps: [number, number, number, number][] = [];
  let oi = 0, ni = 0, gap: [number, number, number, number] | null = null;
  for (const p of parts) {
    const n = p.count ?? 0;
    if (!p.added && !p.removed) {
      for (let k = 0; k < n; k++) { pairO[oi + k] = ni + k; pairN[ni + k] = oi + k; howO[oi + k] = howN[ni + k] = "same"; }
      oi += n; ni += n; gap = null; continue;
    }
    if (!gap) { gap = [oi, oi, ni, ni]; gaps.push(gap); }
    if (p.removed) { oi += n; gap[1] = oi; } else { ni += n; gap[3] = ni; }
  }
  // moves: the same key out of order
  const leftO = new Map<string, number[]>();
  for (let i = 0; i < ob.length; i++) if (pairO[i] < 0 && !NEVER_MOVED.has(ob[i].kind)) { const l = leftO.get(ob[i].wsHash); if (l) l.push(i); else leftO.set(ob[i].wsHash, [i]); }
  for (let j = 0; j < nb.length; j++) {
    if (pairN[j] >= 0 || NEVER_MOVED.has(nb[j].kind)) continue;
    const l = leftO.get(nb[j].wsHash);
    if (!l?.length) continue;
    const i = l.shift()!;
    pairO[i] = j; pairN[j] = i; howO[i] = howN[j] = "moved";
  }
  // changed and stacked pairs, gap by gap, in the new side's order
  const hO = headsOf(ob), hN = headsOf(nb);
  const sameSection = (i: number, j: number) => {
    const a = hO[i], b = hN[j];
    if (a < 0 && b < 0) return true;
    if (a >= 0 && pairO[a] === b) return true;
    return (a < 0 || pairO[a] < 0) && (b < 0 || pairN[b] < 0);
  };
  const scores = new Map<string, number>();
  const profs = new Map<string, Profile>();
  const prof = (b: DiffBlock) => { let p = profs.get(b.id); if (!p) { p = profile(simText(b)); profs.set(b.id, p); } return p; };
  for (const [o0, o1, n0, n1] of gaps) {
    let last = o0 - 1;
    for (let j = n0; j < n1; j++) {
      if (pairN[j] >= 0) continue;
      const n = nb[j];
      let best = -1, bestScore = -1;
      for (let i = last + 1; i < Math.min(o1, last + 1 + SIM_WINDOW); i++) {
        const o = ob[i];
        if (pairO[i] >= 0 || o.kind !== n.kind || o.kind === "rule") continue;
        if (STACKED.has(o.kind) && o.name !== n.name) continue;
        if (!sameSection(i, j)) continue;
        const s = simOf(prof(o), prof(n));
        if (!STACKED.has(o.kind) && s < sim) continue;
        if (s > bestScore) { best = i; bestScore = s; }
      }
      if (best < 0) continue;
      pairO[best] = j; pairN[j] = best; howO[best] = howN[j] = "changed"; last = best;
      scores.set(`${best}.${j}`, Math.round(bestScore * 1000) / 1000);
    }
  }
  // rows, in document order: each gap's removed and added blocks around its pairs, then the in-order match after it
  const rows: Row[] = [];
  const linesAt = (bs: DiffBlock[], id: string | undefined): LineRange | null => (id ? [...bs[+id.slice(1)].lines] as LineRange : null);
  const push = (r: Omit<RowBody, "id">) => {
    const x = r as any, side = x.op === "moved" ? x.at : null;
    const sourceLines = { old: side === "new" ? null : linesAt(ob, x.old), new: side === "old" ? null : linesAt(nb, x.new) };
    rows.push({ id: `r${rows.length}`, ...r, sourceLines } as Row);
  };
  const movedRow = new Map<string, string>();   // "o3" / "n5" -> its row id
  const lone = (side: Side, k: number) => {
    const b = side === "old" ? ob[k] : nb[k], how = side === "old" ? howO[k] : howN[k];
    if (how === "moved") {
      const other = side === "old" ? nb[pairO[k]] : ob[pairN[k]];
      push({ op: "moved", at: side, old: side === "old" ? b.id : other.id, new: side === "old" ? other.id : b.id, to: "" } as RowBody);
      movedRow.set(b.id, rows[rows.length - 1].id);
    } else push(side === "old" ? { op: "removed", old: b.id } as RowBody : { op: "added", new: b.id } as RowBody);
  };
  const pairRow = (i: number, j: number) => {
    const o = ob[i], n = nb[j];
    if (howO[i] === "same") {
      if (o.hash === n.hash) return push({ op: "same", old: o.id, new: n.id } as RowBody);
      const d = o.kind === "code" || o.kind === "frontmatter" ? detail(o, n, docs, lim) : null;
      return push(d && d.t === "code" && d.lines.some((l) => l.k !== " ") ? { op: "changed", old: o.id, new: n.id, detail: d, score: 1, ws: true } as RowBody : { op: "same", old: o.id, new: n.id, ws: true } as RowBody);
    }
    if (STACKED.has(o.kind)) return push({ op: "stacked", old: o.id, new: n.id } as RowBody);
    const r: any = { op: "changed", old: o.id, new: n.id, detail: detail(o, n, docs, lim), score: scores.get(`${i}.${j}`) ?? 1 };
    if (o.wsHash === n.wsHash) r.ws = true;
    push(r);
  };
  oi = 0; ni = 0;
  const walkGap = (o1: number, n1: number) => {
    // the gap's pairs are in order on both sides; everything else in the gap is one-sided
    while (oi < o1 || ni < n1) {
      const oPaired = oi < o1 && howO[oi] === "changed", nPaired = ni < n1 && howN[ni] === "changed";
      if (oi < o1 && !oPaired) { lone("old", oi++); continue; }
      if (ni < n1 && !nPaired) { lone("new", ni++); continue; }
      if (oPaired && nPaired && pairO[oi] === ni) { pairRow(oi++, ni++); continue; }
      // a pair is open on one side only: the other side's blocks before it come first
      if (oPaired && !(ni < n1)) { lone("old", oi++); continue; }
      if (nPaired && !(oi < o1)) { lone("new", ni++); continue; }
      if (oPaired && pairO[oi] > ni) { lone("new", ni++); continue; }
      lone("old", oi++);
    }
  };
  for (let g = 0; g <= gaps.length; g++) {
    const [o0, o1, n0, n1] = gaps[g] ?? [ob.length, ob.length, nb.length, nb.length];
    // the in-order matches before this gap
    while (oi < o0 && ni < n0) pairRow(oi++, ni++);
    walkGap(o1, n1);
  }
  for (const r of rows) if (r.op === "moved") r.to = movedRow.get(r.at === "old" ? r.new : r.old) ?? "";
  return rows;
}

// ---- a changed pair's detail
const proseLim = (l: Lim): Lim => ({ ...l, diffWordLine: l.diffWordLine * PROSE_SCALE, diffWordTokens: l.diffWordTokens * PROSE_SCALE });
const fenced = (b: DiffBlock) => /^[ \t]*(`{3,}|~{3,})/.test(b.src);

function codeDetail(a: string, b: string, base: { old: number; new: number }, lim: Lim): Detail {
  const h = lineHunks(a, b, { context: Number.MAX_SAFE_INTEGER, lim });
  if (h.capped) return { t: "whole", why: "cap" };
  let lines: DLine[] = h.hunks.flatMap((x) => x.lines);
  if (!lines.length) lines = (b === "" ? [] : b.split("\n")).map((t, k) => ({ k: " ", text: t, old: k + 1, new: k + 1 }));
  return { t: "code", lines, base };
}

function detail(o: DiffBlock, n: DiffBlock, docs: { old: Document; new: Document }, lim: Lim): Detail {
  if (o.kind === "code") return codeDetail(o.text, n.text, { old: o.lines[0] + (fenced(o) ? 1 : 0), new: n.lines[0] + (fenced(n) ? 1 : 0) }, lim);
  if (o.kind === "frontmatter") return codeDetail(o.text, n.text, { old: o.lines[0] + 1, new: n.lines[0] + 1 }, lim);
  if (o.kind === "table") {
    const a = treeOf(docs.old, o), b = treeOf(docs.new, n);
    if (a?.t === "table" && b?.t === "table") return tableDetail(a, b, lim);
    return { t: "whole", why: "cap" };
  }
  if (o.kind === "markdown" || o.kind === "error") return { t: "whole", why: "cap" };
  const m = wordMarks(o.text, n.text, proseLim(lim));
  return m ? { t: "text", old: m.a, new: m.b } : { t: "whole", why: "cap" };
}

type TB = Extract<MdBlock, { t: "table" }>;
function tableDetail(a: TB, b: TB, lim: Lim): Detail {
  const ha = a.head.map(textOfInlines), hb = b.head.map(textOfInlines);
  if (ha.length !== hb.length || ha.some((x, k) => x !== hb[k])) return { t: "whole", why: "table-shape" };
  const rowText = (r: MdInline[][]) => r.map(textOfInlines);
  const ra = a.rows.map(rowText), rb = b.rows.map(rowText);
  const first = (rs: string[][]) => rs.map((r) => (r[0] ?? "").trim());
  const fa = first(ra), fb = first(rb);
  const unique = (xs: string[]) => xs.every((x) => x !== "") && new Set(xs).size === xs.length;
  const byKey = unique(fa) && unique(fb);
  const ka = byKey ? fa : ra.map((r) => r.join("\t")), kb = byKey ? fb : rb.map((r) => r.join("\t"));
  const parts = ra.length && rb.length ? diffArrays(ka, kb, { maxEditLength: lim.diffEditLength * 10 }) : [{ count: ra.length, removed: true, added: false, value: [] }, { count: rb.length, added: true, removed: false, value: [] }];
  if (!parts) return { t: "whole", why: "cap" };
  const out: TableRow[] = [];
  const cells = (x: string[], y: string[]) => x.map((c, k) => {
    const d = y[k] ?? "";
    if (c === d) return { old: [] as Mark[], new: [] as Mark[] };
    const m = wordMarks(c, d, lim);
    return m && (m.a.length || m.b.length) ? { old: m.a, new: m.b } : { old: c ? [[0, c.length]] as Mark[] : [], new: d ? [[0, d.length]] as Mark[] : [] };
  });
  const pair = (i: number, j: number) => {
    const same = ra[i].join("\t") === rb[j].join("\t");
    out.push(same ? { op: "same", old: i, new: j } : { op: "changed", old: i, new: j, cells: cells(ra[i], rb[j]) });
  };
  let i = 0, j = 0, gO: number[] = [], gN: number[] = [];
  const flushGap = () => {
    // rows without a key match: pair them in order when alike (only when rows are matched by their whole text)
    let last = -1;
    const paired = new Map<number, number>();
    if (!byKey) for (const y of gN) {
      let best = -1, bs = -1;
      for (const x of gO) if (x > last && !paired.has(x)) { const s = similarity(ra[x].join(" "), rb[y].join(" ")); if (s >= SIMILARITY && s > bs) { best = x; bs = s; } }
      if (best >= 0) { paired.set(best, y); last = best; }
    }
    const pn = new Set(paired.values());
    let x = 0, y = 0;
    while (x < gO.length || y < gN.length) {
      const ox = gO[x], ny = gN[y];
      if (x < gO.length && !paired.has(ox)) { out.push({ op: "removed", old: ox }); x++; continue; }
      if (y < gN.length && !pn.has(ny)) { out.push({ op: "added", new: ny }); y++; continue; }
      if (x < gO.length && y < gN.length && paired.get(ox) === ny) { pair(ox, ny); x++; y++; continue; }
      if (x < gO.length) { out.push({ op: "removed", old: ox }); x++; } else { out.push({ op: "added", new: ny }); y++; }
    }
    gO = []; gN = [];
  };
  for (const p of parts) {
    const n = p.count ?? 0;
    if (p.removed) { for (let k = 0; k < n; k++) gO.push(i++); continue; }
    if (p.added) { for (let k = 0; k < n; k++) gN.push(j++); continue; }
    flushGap();
    for (let k = 0; k < n; k++) pair(i++, j++);
  }
  flushGap();
  return { t: "table", head: null, rows: out };
}
