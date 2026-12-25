// The diff model (package 0.12.0): what diffDocuments(oldSrc, newSrc) returns. Types only, plain data (JSON-safe):
// make it on a server, send it, draw it in a browser with durian-markdown/diff/view.
//
// One model holds three things:
//   1. raw   the ordinary unified line diff of the two sources (hunks, as the diff part draws them)
//   2. docs  both sides parsed with parse() (old with id prefix "dh-o-", new with "dh-n-", so a part drawn twice never
//            shares an id), so the view draws every block exactly as the renderer draws it
//   3. blocks + rows  the block diff: every top-level block of each side with its source lines, and the rows of the
//            rendered diff in document order (same, changed, moved, stacked, added, removed)
//
// Ids are deterministic (the same two texts always give the same model): a block is "o<k>" (old) or "n<k>" (new), k its
// index in that side's block list from 0; a row is "r<k>", k its index in `rows`.
import type { Document } from "../types";
import type { DLine, Hunk } from "../core/textdiff";

export type { DLine, Hunk };
export type Side = "old" | "new";
/** source lines, 1-based, both ends included (the file's own line numbers, front matter included) */
export type LineRange = [number, number];
/** a word mark: [from, to) offsets into a text made by textOfBlock / textOfInlines (text.ts; see "Marks" below) */
export type Mark = [number, number];

/** What a top-level block is. A list is split into its items (kind "item", each its own block; `list` keeps the list's
 *  identity). "part" is every DurianMarkdown part (::: containers and rich ``` fences: animation, chart, state, diff,
 *  terminal, tabs ...): never diffed inside. "code" is a plain code fence or indented code (```ts ...). "error": a part the parser refused or a block over a cap
 *  (drawn as the Document draws it). "markdown": a run of Markdown the engine could not split into blocks (it does not
 *  happen with what parse() makes today; kept so nothing is lost): `at` spans its whole Blocks. */
export type BlockKind =
  | "frontmatter" | "heading" | "paragraph" | "item" | "quote" | "callout" | "code" | "table" | "html" | "rule"
  | "part" | "toc" | "error" | "markdown";

/** Where a block's parsed tree is in its side's Document (model.docs.old / .new):
 *  doc.blocks[block]; for Markdown, doc.blocks[block].md[md] (a MarkdownBlock's md list); for a list item,
 *  (that MdBlock, a list).items[item]. A "frontmatter" block has no tree (`at` is null): draw `src` as YAML code. */
export interface BlockRef { block: number; md?: number; item?: number; /** whole Blocks only: this many Blocks from doc.blocks[block] on make the one block (a refused part: its error, then its source as code); absent = 1 */ span?: number }

export interface DiffBlock {
  /** "o<k>" or "n<k>" */
  id: string;
  side: Side;
  kind: BlockKind;
  /** kind "part": the part's name (Block.type: "animation", "chart", "state", "diff", "tabs", a host block's name ...);
   *  kind "code": the fence's language ("" for none); kind "callout": its kind ("note", "tip" ...); else null */
  name: string | null;
  /** the block's source lines (blank lines around it not included) */
  lines: LineRange;
  /** the source of those lines, as written */
  src: string;
  /** hash of src with line ends normalised and trailing white space of every line dropped (exact match) */
  hash: string;
  /** hash of src with every run of white space made one space and the ends trimmed (whitespace-insensitive match) */
  wsHash: string;
  /** the plain rendered text (textOfBlock on the tree): what similarity is measured on and what marks index */
  text: string;
  /** the heading texts this block sits under, outermost first (a heading's own path does not include itself) */
  section: string[];
  /** the parsed tree; null for front matter */
  at: BlockRef | null;
  /** kind "item": the list it belongs to. key: "<side letter><index of the list's first item block>", the same for every
   *  item of one list; index: the item's place in the list from 0; start: an ordered list's first number (draw this
   *  item as a one-item list starting at start + index), null for a bullet list */
  list?: { key: string; ordered: boolean; index: number; start: number | null };
  /** kind "table": the source line of each body row (rows[i] is on rowLines[i]); the head is lines[0], the delimiter lines[0] + 1 */
  rowLines?: number[];
}

/** How a changed block differs.
 *  - text: prose (heading, paragraph, item, quote, callout, html): word marks on each side's `text` (deleted words on old,
 *    inserted words on new).
 *  - code: the code's lines, every one with its k (" " "+" "-"), its line numbers inside the code (1 = the first line of the
 *    code body) and word marks on a changed line; `base` is the source line of code line 1 on each side (a fence: lines[0] + 1).
 *  - table: rows matched by first-column text, else by hash; cell marks are offsets into textOfInlines(cell). Header or
 *    column count changed: never this; the op is "changed" with detail "whole".
 *  - whole: no inner diff (over a cap, or a table whose head or columns changed): draw the whole old block, then the whole new one. */
export type Detail =
  | { t: "text"; old: Mark[]; new: Mark[] }
  | { t: "code"; lines: DLine[]; base: { old: number; new: number } }
  | { t: "table"; head: { old: Mark[]; new: Mark[] }[] | null; rows: TableRow[] }
  | { t: "whole"; why: "cap" | "table-shape" };

/** one body row of a changed table. old / new: row index in that side's MdBlock.rows. cells: per column, the marks
 *  (only on a "changed" row). */
export interface TableRow {
  op: "same" | "changed" | "added" | "removed";
  old?: number;
  new?: number;
  cells?: { old: Mark[]; new: Mark[] }[];
}

/** One row of the rendered diff, in document order (unified draws them top to bottom; split draws each as one grid row,
 *  old cell left, new cell right, an empty spacer where a side has no block).
 *  - same: identical blocks (by hash). ws: only white space differs (wsHash equal, hash not); the view hides that
 *    difference by default and shows it (as "changed", detail text) when the whitespace toggle is on.
 *  - changed: a pair of the same kind in the same section, similar enough (see SIMILARITY in match.ts), with its detail.
 *    ws: true when the only difference is white space (detail then has no marks on the rendered text, or only on code).
 *  - moved: an exact (wsHash) match out of order. It gives two rows: at "old" (the block's old place: old cell only, a
 *    "moved to" link to the other row) and at "new" (its new place: new cell only, "moved from"). `to` is the other row's id.
 *  - stacked: a part (any kind "part") that changed: never an inner diff; draw old above (red accent), new below (green).
 *  - added / removed: one side only.
 *  Every row carries sourceLines: the source lines of the blocks it draws, per side (null for a side it does not draw: an
 *  added row's old, a removed row's new, a moved row's other side). */
export type Row = RowBody & { sourceLines: SourceLines };
export type RowBody =
  | { id: string; op: "same"; old: string; new: string; ws?: true }
  | { id: string; op: "changed"; old: string; new: string; detail: Detail; score: number; ws?: true }
  | { id: string; op: "moved"; at: Side; old: string; new: string; to: string }
  | { id: string; op: "stacked"; old: string; new: string }
  | { id: string; op: "added"; new: string }
  | { id: string; op: "removed"; old: string };
/** source lines per side, 1-based, both ends included; null: no block on that side */
export interface SourceLines { old: LineRange | null; new: LineRange | null }
export type RowOp = Row["op"];

export interface DiffStats { same: number; changed: number; moved: number; stacked: number; added: number; removed: number; ws: number }

export interface DiffModel {
  /** the model's shape version (bumped on a breaking change) */
  diff: 1;
  /** the raw diff: the ordinary unified line diff of the two sources (src/core/textdiff.ts lineHunks), line numbers on
   *  every line; capped: why it stopped (over diffLines / diffEditLength), absent when whole */
  raw: { hunks: Hunk[]; adds: number; dels: number; capped?: string };
  /** both sides parsed (see the top of this file) */
  docs: { old: Document; new: Document };
  /** both sides' blocks, in document order; index k is the block "o<k>" / "n<k>" */
  blocks: { old: DiffBlock[]; new: DiffBlock[] };
  /** the rendered diff's rows, in document order */
  rows: Row[];
  stats: DiffStats;
  /** the block diff was not made (a side has more than maxDiffBlocks blocks, or matching went over its edit cap): rows
   *  is empty; show the raw diff and this message */
  capped?: string;
}

/** diffDocuments' options. */
export interface DiffOptions {
  /** lines of context around each raw hunk (default 3) */
  context?: number;
  /** "trusted" (default: LIMITS) or "untrusted" (UNTRUSTED_LIMITS: smaller caps, for text nobody reviewed), or own caps */
  limits?: "trusted" | "untrusted" | Partial<DiffLimits>;
  /** passed to parse() for both sides (idPrefix is the engine's: "<idPrefix>o-" and "<idPrefix>n-", default "dh-") */
  parse?: import("../document").ParseOptions;
  /** the minimum similarity (0 to 1) for a leftover pair to count as "changed" (default SIMILARITY, 0.4) */
  similarity?: number;
}
/** the diff part's caps (src/parts/diff/limits.ts) and the block diff's own */
export interface DiffLimits {
  diffLines: number; diffFiles: number; diffWordLine: number; diffWordTokens: number; diffEditLength: number;
  /** blocks per side the block diff reads (past it: raw diff only) */
  maxDiffBlocks: number;
}

/** Anchors (anchors.ts): blockForLine(model, side, line) -> block id | null (the block whose lines hold the line; a blank
 *  line between blocks gives null); linesForBlock(model, id) -> SourceLines { old: [a, b] | null; new: [c, d] | null } (id: a
 *  block id "o3"/"n5", which also gives the block it is paired with, or a row id "r7": then the row's own sourceLines;
 *  an unknown id gives both null); rowForBlock(model, id) -> row id | null. */
export type AnchorSides = SourceLines;

/** Marks: the view draws them inside the rendered text, not the raw source. Both the engine and the view walk a block
 *  with the same function (text.ts):
 *   textOfInlines(c): text, code -> v; strong, em, del, link, coderef -> their children; br -> "\n"; img, kbd, mouse, ref,
 *     reference -> "￼" (one character: a mark over it marks the whole chip).
 *   textOfBlock(b): p, text, h -> textOfInlines(c); quote, callout -> c.map(textOfBlock).join("\n") (the callout's label is
 *     not in it); list -> items.map(textOfItem).join("\n"); textOfItem(it) = it.c.map(textOfBlock).join("\n");
 *     code, raw -> text; table -> rows (head first) of cells joined by "\t", rows joined by "\n"; hr -> "".
 *  So a view keeps one offset while it draws a block: every text run advances it by its length, every separator ("\n")
 *  by 1, every chip by 1; markSegments(run, at, marks) (text.ts) cuts a run into marked and plain pieces. */
