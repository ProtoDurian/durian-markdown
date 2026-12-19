// The blocks of one side (package 0.12.0, the diff): every top-level block of a parsed Document with its source lines.
// The lines come from the format's own reader: parseDoc (core/dh-lib.ts) gives each Markdown run and each part its lines,
// and markdown-it (the same rules mdBlocks reads with) gives each top-level Markdown block, list item and table row its
// lines (token.map). Each block points into the Document (BlockRef), so the view draws exactly what the renderer draws.
// Pure.
import { parseDoc, type Node as DhNode } from "../core/dh-lib";
import { newReader, type InlineDef, type MdBlock } from "../markdown";
import type { Token as Tok } from "../vendor/markdown-it";
import type { Block, Document } from "../types";
import type { ParseOptions } from "../document";
import type { BlockKind, BlockRef, DiffBlock, LineRange, Side } from "./model";
import { textOfBlock, textOfItem } from "./text";

// ---- hashes: cyrb53 (a small, fast, well-spread 53-bit string hash), as 14 hex digits; the same on every runtime
export function hash53(s: string): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0");
}
/** the exact hash: line ends normalised (the Document's source already is), trailing white space of each line dropped */
export const exactKey = (src: string) => src.split("\n").map((l) => l.replace(/[ \t]+$/, "")).join("\n");
/** the whitespace-insensitive key: every run of white space one space, ends trimmed */
export const wsKey = (src: string) => src.replace(/\s+/g, " ").trim();
// a list item's marker ("- ", "* ", "3. ", "4) ") is not part of what it says: a renumbered or reordered item still matches
const ITEM_MARK = /^[ \t]*(?:[-*+]|\d{1,9}[.)])(?:[ \t]+|$)/;

// ---- the reader: the rules mdBlocks reads with, block level only (inline text is not needed for lines)
const readers = new WeakMap<object, any>();
const NO_INLINES = {};
function readerOf(inlines: InlineDef<any, any>[] | undefined) {
  const key = inlines?.length ? inlines : NO_INLINES;
  let md = readers.get(key);
  if (!md) { md = newReader(inlines?.length ? inlines : undefined); md.core.ruler.disable(["dh-inline-cap", "inline"], true); readers.set(key, md); }
  return md;
}
function closeOf(toks: Tok[], i: number): number {
  let n = 0;
  for (let j = i; j < toks.length; j++) { n += toks[j].nesting; if (n === 0) return j; }
  return toks.length - 1;
}
interface Group { type: string; map: [number, number] | null; from: number; to: number }
/** the top-level token groups of a Markdown text: one per block mdBlocks may make */
function groupsOf(toks: Tok[]): Group[] {
  const out: Group[] = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (t.nesting === 1) { const e = closeOf(toks, i); out.push({ type: t.type, map: (t.map as [number, number]) ?? null, from: i, to: e }); i = e; }
    else if (t.nesting === 0) out.push({ type: t.type, map: (t.map as [number, number]) ?? null, from: i, to: i });
  }
  return out;
}
/** the MdBlock kind mdBlocks makes from a group, or null when it makes none */
function mdKindOf(type: string): MdBlock["t"][] | null {
  switch (type) {
    case "paragraph_open": return ["p", "text"];
    case "heading_open": return ["h"];
    case "fence": case "code_block": return ["code"];
    case "hr": return ["hr"];
    case "bullet_list_open": case "ordered_list_open": return ["list"];
    case "blockquote_open": return ["quote", "callout"];
    case "table_open": return ["table"];
    case "html_block": return ["raw"];
    default: return null;
  }
}
const KIND: Record<MdBlock["t"], BlockKind> = { p: "paragraph", text: "paragraph", h: "heading", code: "code", hr: "rule", list: "item", quote: "quote", callout: "callout", table: "table", raw: "html" };

interface Raw { kind: BlockKind; name: string | null; lines: LineRange; at: BlockRef | null; text: string; depth?: number; headText?: string; list?: DiffBlock["list"]; rowLines?: number[]; item?: boolean }

/** The blocks of one side, in document order, ids "<o|n><k>". */
export function sideBlocks(doc: Document, side: Side, opts: ParseOptions = {}): DiffBlock[] {
  const src = doc.source, lines = src.split("\n");
  const raws: Raw[] = [];
  // trim blank lines off both ends of a 1-based range (a range of only blank lines gives null)
  const trim = (a: number, b: number): LineRange | null => {
    while (a <= b && /^[ \t]*$/.test(lines[a - 1] ?? "")) a++;
    while (b >= a && /^[ \t]*$/.test(lines[b - 1] ?? "")) b--;
    return a <= b ? [a, b] : null;
  };
  // 1. front matter
  const fmOn = opts.frontMatter !== false;
  const fm = fmOn ? src.match(/^---\n([\s\S]*?)\n---\n/) : null;
  if (fm) raws.push({ kind: "frontmatter", name: null, lines: [1, fm[0].split("\n").length - 1], at: null, text: fm[1] });
  // 2. the format's nodes (what parse() walked), with their lines
  const nodes = dhNodes(src, fmOn, opts);
  const blocks = doc.blocks;
  if (!nodes) {
    // the page did not read: one block, as the Document draws it
    const r = trim(fm ? fm[0].split("\n").length : 1, lines.length);
    if (r && blocks.length) raws.push({ kind: "error", name: null, lines: r, at: { block: 0, ...(blocks.length > 1 ? { span: blocks.length } : {}) }, text: "" });
    return finish(raws, side, lines);
  }
  const rangeOf = (n: DhNode): LineRange => (n.kind === "md" ? [n.line, n.line + n.text.split("\n").length - 1] : n.kind === "part" ? [n.line, Math.max(n.endLine, n.llm?.endLine ?? 0)] : [n.line, n.line]);   // a part's own :::llm right after it is part of it
  // the Document's blocks of each node: walk() makes them in node order, each on a line inside its node
  const own: number[][] = nodes.map(() => []);
  let j = 0;
  for (let i = 0; i < blocks.length; i++) {
    const l = blocks[i].line;
    let k = j;
    while (k < nodes.length && rangeOf(nodes[k])[1] < l) k++;
    if (k < nodes.length && rangeOf(nodes[k])[0] <= l) j = k;
    own[j].push(i);
  }
  const reader = readerOf(opts.inlines);
  nodes.forEach((n, ni) => {
    const mine = own[ni];
    if (!mine.length) return;
    const [a, b] = rangeOf(n);
    if (n.kind !== "md") {
      const r = trim(a, b);
      if (!r) return;
      const allErr = mine.every((i) => blocks[i].type === "error");
      raws.push({ kind: n.kind === "toc" ? "toc" : allErr && n.kind !== "part" ? "error" : "part", name: n.kind === "part" ? n.name : null, lines: r, at: { block: mine[0], ...(mine.length > 1 ? { span: mine.length } : {}) }, text: "" });
      return;
    }
    const got = mdNode(n.text, n.line, mine, blocks, reader, trim);
    if (got) { raws.push(...got); return; }
    // the Markdown run did not split as mdBlocks read it (too deep, or a reader fallback): one block, nothing lost
    const r = trim(a, b);
    if (r) raws.push({ kind: "markdown", name: null, lines: r, at: { block: mine[0], ...(mine.length > 1 ? { span: mine.length } : {}) }, text: lines.slice(r[0] - 1, r[1]).join("\n") });
  });
  return finish(raws, side, lines);
}

function dhNodes(src: string, fmOn: boolean, opts: ParseOptions): DhNode[] | null {
  const site = opts.marks || opts.prefixes ? { marks: opts.marks, prefixes: opts.prefixes } : undefined;
  const path = opts.path ?? "page.dh.md";
  try { return parseDoc(path, src, { frontMatter: fmOn, site }).body; }
  catch {
    // as parse() does: a front matter that does not read is left out, its lines kept as blank lines
    const m = fmOn ? src.match(/^---\n[\s\S]*?\n---\n/) : null;
    if (!m) return null;
    try { return parseDoc(path, "\n".repeat(m[0].split("\n").length - 1) + src.slice(m[0].length), { site }).body; } catch { return null; }
  }
}

/** The blocks of one Markdown run: its Document blocks (markdown, references) matched to the reader's groups in order. */
function mdNode(text: string, line: number, mine: number[], blocks: Block[], reader: any, trim: (a: number, b: number) => LineRange | null): Raw[] | null {
  let toks: Tok[];
  try { toks = reader.parse(text, {}); } catch { return null; }
  const groups = groupsOf(toks).filter((g) => mdKindOf(g.type));
  const out: Raw[] = [];
  let gi = 0;
  const abs = (g: Group): LineRange | null => (g.map ? trim(line + g.map[0], line + g.map[1] - 1) : null);
  for (const bi of mine) {
    const b = blocks[bi];
    // a reference-only fence's message: its code block follows and is the block; a refused reference stands for its line
    if (b.type === "error" && b.part !== "reference") continue;
    if (b.type === "reference" || b.type === "error") {
      const g = groups[gi++];
      if (!g || g.type !== "paragraph_open") return null;
      const r = abs(g); if (!r) return null;
      out.push({ kind: b.type === "error" ? "error" : "part", name: "reference", lines: r, at: { block: bi }, text: "" });
      continue;
    }
    if (b.type !== "markdown") return null;
    for (let mi = 0; mi < b.md.length; mi++) {
      const m = b.md[mi], g = groups[gi++];
      if (!g || !mdKindOf(g.type)!.includes(m.t)) return null;
      const r = abs(g); if (!r) return null;
      if (m.t === "list") {
        const items: [number, number][] = [];
        for (let t = g.from + 1; t < g.to; t++) if (toks[t].type === "list_item_open" && toks[t].level === 1) items.push(toks[t].map as [number, number]);
        if (items.length !== m.items.length) return null;
        const key = `${out.length}`;
        for (let k = 0; k < items.length; k++) {
          const ir = trim(line + items[k][0], line + items[k][1] - 1) ?? [line + items[k][0], line + items[k][0]];
          out.push({ kind: "item", name: null, lines: ir, at: { block: bi, md: mi, item: k }, text: textOfItem(m.items[k]), item: true,
            list: { key, ordered: m.ordered, index: k, start: m.start } });
        }
        continue;
      }
      const raw: Raw = { kind: KIND[m.t], name: m.t === "code" ? m.lang : m.t === "callout" ? m.kind : null, lines: r, at: { block: bi, md: mi }, text: textOfBlock(m) };
      if (m.t === "h") { raw.depth = m.depth; raw.headText = m.text; }
      if (m.t === "table") {
        const rows: number[] = [];
        let inBody = false;
        for (let t = g.from + 1; t < g.to; t++) {
          if (toks[t].type === "tbody_open") inBody = true;
          else if (toks[t].type === "tr_open" && inBody) rows.push(line + (toks[t].map?.[0] ?? 0));
        }
        if (rows.length !== m.rows.length) return null;
        raw.rowLines = rows;
      }
      out.push(raw);
    }
  }
  return gi === groups.length ? out : null;
}

function finish(raws: Raw[], side: Side, lines: string[]): DiffBlock[] {
  const p = side === "old" ? "o" : "n";
  const stack: { depth: number; text: string }[] = [];
  const out: DiffBlock[] = [];
  const firstOfList = new Map<string, number>();
  for (const r of raws) {
    if (r.list && !firstOfList.has(`${r.at!.block}.${r.at!.md}`)) firstOfList.set(`${r.at!.block}.${r.at!.md}`, out.length);
    if (r.kind === "heading") while (stack.length && stack[stack.length - 1].depth >= r.depth!) stack.pop();
    const src = lines.slice(r.lines[0] - 1, r.lines[1]).join("\n");
    const keySrc = r.item ? src.replace(ITEM_MARK, "") : src;
    const b: DiffBlock = {
      id: `${p}${out.length}`, side, kind: r.kind, name: r.name, lines: r.lines, src,
      hash: hash53(r.kind + "\0" + exactKey(keySrc)), wsHash: hash53(r.kind + "\0" + wsKey(keySrc)),
      text: r.text, section: stack.map((s) => s.text), at: r.at,
    };
    if (r.list) b.list = { ...r.list, key: `${p}${firstOfList.get(`${r.at!.block}.${r.at!.md}`)}` };
    if (r.rowLines) b.rowLines = r.rowLines;
    out.push(b);
    if (r.kind === "heading") stack.push({ depth: r.depth!, text: r.headText ?? r.text });
  }
  return out;
}
