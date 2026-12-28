// durian-markdown/diff/view (package 0.12.0): draws a DiffModel (diffDocuments) as a rendered diff. React:
//   import { renderDiff } from "durian-markdown/diff/view";
//   root.render(renderDiff(model, { mode: "split" }));
// Static HTML for a host with no React: renderDiffHtml (html.ts) + hydrate (hydrate.ts).
//
// What it draws (one root, class .dh-doc .dh-diff, every rule scoped under it, colours from the theme tokens):
//   - every block with the package's own renderer (a DocumentView per cell, on the side's own parsed Document, so a part
//     is drawn exactly as a page draws it, ids prefixed dh-o- / dh-n-); word marks are drawn INSIDE the rendered text as
//     <ins> / <del> (marks.ts); a changed code block is a line diff, a changed table goes per row with cell marks;
//   - split: one grid row per model row, two cells (heights match with no script), a spacer where a side has no block;
//     unified: one column in document order, a changed block as old above new. Under 768 px of the view's own width a
//     split view is drawn unified (a short note says so);
//   - runs of unchanged rows fold into "N unchanged blocks" (a few rows of context stay), a moved block says where it went,
//     a changed part is old above new with a red and a green accent (each its own instance, still at step 1);
//   - white-space-only changes are hidden until the toggle is on; a Raw / Rendered switch shows the ordinary line diff;
//   - anchors: every cell has data-block, data-src-old, data-src-new (selection.ts maps a selection to a source line).
// The controls are plain attributes on the root (data-mode, data-view, data-ws) and on each fold (data-open), so the
// static HTML and React behave the same and hydrate.ts can drive the HTML with no React.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { DocumentView, type DocumentProps } from "../react/document";
import { ALL_PARTS } from "../react/index";
import { DEFAULT_SLOTS, type Slots } from "../react/context";
import { UI } from "../ui/ui";
import { Controls } from "../ui/parts";
import { frameMs } from "../core/start";
import { useSpeed } from "../ui/speed";
import { StepLinkProvider, type StepLinkContextValue, type StepLinkInfo } from "../ui/step-link";
import { diffWords } from "diff";
import { alignSteps, heldOf, startOf, stepTitlesOf, type StepRow } from "./steps";
import { Inline } from "../react/markdown";
import { SourceTokens } from "../ui/source";
import { splitPairs } from "../core/textdiff";
import { DiffView as RawDiff } from "../parts/diff/view";
import type { DiffData } from "../parts/diff/part";
import type { Block, Document, HostBlock, MarkdownBlock } from "../types";
import type { InlineDef, MdBlock, MdInline } from "../markdown";
import { linesForBlock } from "./anchors";
import { markBlock, markBlocks, markInlines, MARK_REF, type MarkData, type MarkKind } from "./marks";
import type { DiffBlock, DiffModel, Detail, DLine, Mark, Row, Side, TableRow } from "./model";

/** the view's own width under which split is drawn unified */
export const SPLIT_MIN = 768;
/** the view's own width from which a changed part is drawn as a side-by-side pair with one shared control row (each side keeps its desktop layout) */
export const PART_SPLIT_MIN = 1024;
/** unchanged rows kept visible on each side of a change */
export const CONTEXT_ROWS = 2;

/** the view's words (English); pass `words` to change any */
export interface DiffWords {
  rendered: string; raw: string; split: string; unified: string; whitespace: string; view: string; layout: string;
  unchanged: (n: number) => string; movedTo: string; movedFrom: string; added: string; removed: string;
  narrow: string; noChanges: string; oldSide: string; newSide: string; capped: string; rawTitle: string;
  stats: (s: DiffModel["stats"]) => string;
  /** a side that has no step on this row of the shared timeline */
  noStepAdded: string; noStepRemoved: string; resetBoth: string; timeline: string;
}
export const WORDS: DiffWords = {
  rendered: "Rendered", raw: "Raw", split: "Split", unified: "Unified", whitespace: "White space", view: "View", layout: "Layout",
  unchanged: (n) => `${n} unchanged ${n === 1 ? "block" : "blocks"}`, movedTo: "Moved to", movedFrom: "Moved from",
  added: "added", removed: "removed", narrow: "Narrow screen: shown as one column. Choose Split for two.", noChanges: "No changes.",
  oldSide: "Old", newSide: "New", capped: "Too big to compare block by block: the line diff is shown.", rawTitle: "Line diff",
  noStepAdded: "No step here (added in new)", noStepRemoved: "No step here (removed in new)", resetBoth: "Reset both", timeline: "Old and new, step by step",
  stats: (s) => [s.changed + s.stacked && `${s.changed + s.stacked} changed`, s.added && `${s.added} added`, s.removed && `${s.removed} removed`, s.moved && `${s.moved} moved`].filter(Boolean).join(", ") || "no changes",
};

export interface DiffViewOptions extends Omit<DocumentProps, "doc" | "static" | "className" | "inlines"> {
  /** "unified" (default) or "split" */
  mode?: "split" | "unified";
  /** which view starts: "rendered" (default) or "raw" (the line diff) */
  view?: "rendered" | "raw";
  /** show white-space-only changes (default off) */
  whitespace?: boolean;
  /** fold runs of unchanged blocks (default true) */
  collapse?: boolean;
  /** unchanged blocks kept visible next to a change (default 2) */
  context?: number;
  /** how a part (animation, chart, terminal, ...) is drawn: by default live, each copy its own instance paused at step 1 with its own controls (step, play, speed); a string draws that step as a still picture with no controls ("1": step 1), an explicit opt-in */
  partStatic?: string | false;
  /** the view's own width from which a changed part is drawn old left, new right with one shared control row (default 1024; under it, and in Unified, old above new) */
  partSplitMin?: number;
  /** the Split / Unified buttons (default true; renderDiffHtml turns them off: a static page has one layout) */
  modeToggle?: boolean;
  /** draws the raw (line diff) view; default: a plain line list with data-src-old / data-src-new on every row */
  renderRaw?: (model: DiffModel) => React.ReactNode;
  /** the view's words */
  words?: Partial<DiffWords>;
  /** a prefix for every DOM id the view makes (rows, folds); give each diff on one page its own (default "dh-diff-") */
  idPrefix?: string;
  /** host inline references, as DocumentView's */
  inlines?: DocumentProps["inlines"];
  /** extra class on the root */
  className?: string;
}

// ---------------------------------------------------------------------------------------------------------------
// the context every piece reads
interface Ctx { model: DiffModel; opts: DiffViewOptions; words: DiffWords; idPrefix: string; docProps: Omit<DocumentProps, "doc">; mode: "split" | "unified"; wide: boolean }
const C = React.createContext<Ctx | null>(null);
const useC = (): Ctx => { const c = React.useContext(C); if (!c) throw new Error("durian-markdown/diff/view: draw a diff with renderDiff()"); return c; };
const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(" ");
const blockOf = (m: DiffModel, id: string): DiffBlock => m.blocks[id[0] === "o" ? "old" : "new"][Number(id.slice(1))];
const range = (r?: [number, number] | null) => (r ? `${r[0]}-${r[1]}` : undefined);

// ---- the host block that draws arbitrary React inside a DocumentView (so it has the renderer's context)
const DRAW = "dh-diff-draw";
function DrawHost({ data }: { block: HostBlock; data: { render: () => React.ReactNode } }) { return <>{data.render()}</>; }
function MarkRef({ text, data }: { text: string; data: MarkData }) {
  const w = useC().words;
  const Tag = data.kind === "ins" ? "ins" : "del";
  return <Tag className={data.kind === "ins" ? "dh-ins" : "dh-del"}><span className="dh-sr">{`${data.kind === "ins" ? w.added : w.removed}: `}</span><Inline c={data.c} /></Tag>;
}
const hostBlock = (render: () => React.ReactNode): HostBlock => ({ type: "host", name: DRAW, id: null, line: 1, attrs: {}, llm: "", body: "", data: { render } } as HostBlock);

/** the parsed tree of one block (what the Document holds), as blocks of a one-block Document */
function treeOf(model: DiffModel, b: DiffBlock, marks?: { marks: readonly Mark[]; kind: MarkKind }): Block[] {
  const doc = model.docs[b.side];
  if (!b.at) return [{ type: "markdown", line: b.lines[0], md: [{ t: "code", lang: "yaml", text: b.src }] } as MarkdownBlock];
  const { block, md, item, span } = b.at;
  if (md === undefined) return doc.blocks.slice(block, block + (span ?? 1));
  const mb = doc.blocks[block] as MarkdownBlock, m = mb.md[md];
  let out: MdBlock;
  if (item !== undefined && m.t === "list") {
    const it = m.items[item], at = { n: 0 };
    const c = marks ? markBlocks(it.c, at, marks.marks, marks.kind) : it.c;
    out = { t: "list", ordered: m.ordered, start: m.ordered ? (b.list?.start ?? m.start ?? 1) + item : null, items: [{ ...it, c }] };
  } else out = marks ? markBlock(m, { n: 0 }, marks.marks, marks.kind) : m;
  return [{ ...mb, md: [out] }];
}
const synth = (model: DiffModel, blocks: Block[], side: Side): Document => ({ ...model.docs[side], blocks, headings: [], problems: [] });

/** one block drawn by the package's renderer */
function Draw({ b, marks }: { b: DiffBlock; marks?: { marks: readonly Mark[]; kind: MarkKind } }) {
  const { model, docProps, opts } = useC();
  const doc = useMemo(() => synth(model, treeOf(model, b, marks), b.side), [model, b, marks]);
  const still = b.kind === "part" && typeof opts.partStatic === "string";
  return <DocumentView {...docProps} doc={doc} static={still ? (opts.partStatic as string) : undefined} />;
}
/** arbitrary content with the renderer's context (a changed table) */
function Drawn({ side, render }: { side: Side; render: () => React.ReactNode }) {
  const { model, docProps } = useC();
  const doc = useMemo(() => synth(model, [hostBlock(render)], side), [model, side, render]);
  return <DocumentView {...docProps} doc={doc} />;
}

// ---------------------------------------------------------------------------------------------------------------
// cells
type Tint = "ins" | "del" | null;
function Cell({ b, tint, children, span, extra, className }: { b: DiffBlock; tint?: Tint; children: React.ReactNode; span?: boolean; extra?: { old?: DiffBlock | null; new?: DiffBlock | null }; className?: string }) {
  const { model } = useC();
  const l = linesForBlock(model, b.id);
  const paired = extra?.old && extra.old !== b ? extra.old : extra?.new && extra.new !== b ? extra.new : null;
  return (
    <div className={cx("dh-cell", tint && `dh-tint-${tint}`, span && "dh-span", className)} data-block={b.id} data-block-pair={paired?.id} data-side={b.side} data-kind={b.kind}
      data-src-old={range(l.old)} data-src-new={range(l.new)}>
      {children}
    </div>
  );
}
const Spacer = () => <div className="dh-cell dh-spacer" aria-hidden="true" />;

function Badge({ r, from }: { r: Extract<Row, { op: "moved" }>; from: boolean }) {
  const { words, idPrefix, model } = useC();
  const here = model.rows.findIndex((x) => x.id === r.id), there = model.rows.findIndex((x) => x.id === r.to);
  const arrow = there > here ? "↓" : "↑";
  return <a className={cx("dh-badge", from ? "dh-badge-from" : "dh-badge-to")} href={`#${idPrefix}${r.to}`}>{`${from ? words.movedFrom : words.movedTo} ${arrow}`}</a>;
}

// ---- a changed code block: the lines, with word marks
function CodeDiff({ d, b, split }: { d: Extract<Detail, { t: "code" }>; b: DiffBlock; split: boolean }) {
  const lang = b.name || "text";
  const src = (l: DLine) => ({ "data-src-old": l.old != null ? d.base.old + l.old - 1 : undefined, "data-src-new": l.new != null ? d.base.new + l.new - 1 : undefined });
  const Words = ({ l }: { l: DLine }) => <SourceTokens text={l.text} lang={lang} tokens={l.hl} marks={l.marks} markClass="dh-w" />;
  const SIGN = { "+": "+", "-": "−", " ": "" } as const;
  if (!split) {
    return (
      <div className="dh-code dh-syntax"><table className="dh-ct"><tbody>
        {d.lines.map((l, i) => (
          <tr key={i} className={cx("dh-cl", l.k === "+" && "is-add", l.k === "-" && "is-del")} {...src(l)}>
            <td className="dh-n">{l.old ?? ""}</td><td className="dh-n">{l.new ?? ""}</td><td className="dh-s" aria-hidden="true">{SIGN[l.k]}</td>
            <td className="dh-t">{l.k !== " " && <span className="dh-sr">{l.k === "+" ? "added: " : "removed: "}</span>}<Words l={l} /></td>
          </tr>
        ))}
      </tbody></table></div>
    );
  }
  return (
    <div className="dh-code dh-syntax"><table className="dh-ct dh-ct-split"><tbody>
      {splitPairs(d.lines).map(([a, c], i) => (
        <tr key={i} className="dh-cl" {...(a ? { "data-src-old": src(a)["data-src-old"] } : {})} {...(c ? { "data-src-new": src(c)["data-src-new"] } : {})}>
          <td className={cx("dh-n", a?.k === "-" && "is-del")}>{a?.old ?? ""}</td><td className={cx("dh-s", a?.k === "-" && "is-del")} aria-hidden="true">{a ? SIGN[a.k] : ""}</td>
          <td className={cx("dh-t", a?.k === "-" && "is-del", !a && "is-empty")}>{a && a.k === "-" && <span className="dh-sr">removed: </span>}{a && <Words l={a} />}</td>
          <td className={cx("dh-n dh-mid", c?.k === "+" && "is-add")}>{c?.new ?? ""}</td><td className={cx("dh-s", c?.k === "+" && "is-add")} aria-hidden="true">{c ? SIGN[c.k] : ""}</td>
          <td className={cx("dh-t", c?.k === "+" && "is-add", !c && "is-empty")}>{c && c.k === "+" && <span className="dh-sr">added: </span>}{c && <Words l={c} />}</td>
        </tr>
      ))}
    </tbody></table></div>
  );
}

// ---- a changed table: rows matched, cell marks drawn inside the cells
function tableOf(model: DiffModel, b: DiffBlock): Extract<MdBlock, { t: "table" }> | null {
  const t = b.at ? (model.docs[b.side].blocks[b.at.block] as MarkdownBlock | undefined)?.md?.[b.at.md ?? -1] : null;
  return t && t.t === "table" ? t : null;
}
function TableDiff({ d, ob, nb, split }: { d: Extract<Detail, { t: "table" }>; ob: DiffBlock; nb: DiffBlock; split: boolean }) {
  const { model } = useC();
  const ot = tableOf(model, ob), nt = tableOf(model, nb);
  if (!ot || !nt) return null;
  const n = nt.head.length;
  const cell = (c: MdInline[] | undefined, marks: readonly Mark[] | undefined, kind: MarkKind, j: number, k: string | number, align: ("left" | "right" | "center" | null)[]) =>
    <td key={k} style={align[j] ? { textAlign: align[j]! } : undefined}>{c ? <Inline c={marks?.length ? markInlines(c, { n: 0 }, marks, kind) : c} /> : null}</td>;
  const tr = (key: string, cls: string, oldCells: MdInline[][] | null, newCells: MdInline[][] | null, om: (Mark[] | undefined)[], nm: (Mark[] | undefined)[], oldLine?: number, newLine?: number) => (
    <tr key={key} className={cls} data-src-old={oldLine} data-src-new={newLine}>
      {split ? <>
        {Array.from({ length: n }, (_, j) => cell(oldCells?.[j], om[j], "del", j, `o${j}`, ot.align))}
        <td className="dh-tgap" aria-hidden="true" />
        {Array.from({ length: n }, (_, j) => cell(newCells?.[j], nm[j], "ins", j, `n${j}`, nt.align))}
      </> : Array.from({ length: n }, (_, j) => cell((newCells ?? oldCells)?.[j], newCells ? nm[j] : om[j], newCells ? "ins" : "del", j, j, nt.align))}
    </tr>
  );
  const rows: React.ReactNode[] = [];
  const hm = d.head;
  const headRow = (key: string, cells: MdInline[][], marks: (Mark[] | undefined)[], kind: MarkKind, cls: string) => (
    <tr key={key} className={cls}>{cells.map((c, j) => <th key={j} style={nt.align[j] ? { textAlign: nt.align[j]! } : undefined}><Inline c={marks[j]?.length ? markInlines(c, { n: 0 }, marks[j]!, kind) : c} /></th>)}</tr>
  );
  const head = split
    ? <tr key="h" className="dh-tr-head">{ot.head.map((c, j) => <th key={`o${j}`} style={ot.align[j] ? { textAlign: ot.align[j]! } : undefined}><Inline c={hm?.[j]?.old.length ? markInlines(c, { n: 0 }, hm[j].old, "del") : c} /></th>)}<th className="dh-tgap" aria-hidden="true" />{nt.head.map((c, j) => <th key={`n${j}`} style={nt.align[j] ? { textAlign: nt.align[j]! } : undefined}><Inline c={hm?.[j]?.new.length ? markInlines(c, { n: 0 }, hm[j].new, "ins") : c} /></th>)}</tr>
    : hm && hm.some((x) => x.old.length || x.new.length)
      ? <React.Fragment key="h">{headRow("ho", ot.head, hm.map((x) => x.old), "del", "dh-tr-head dh-row-del")}{headRow("hn", nt.head, hm.map((x) => x.new), "ins", "dh-tr-head dh-row-ins")}</React.Fragment>
      : headRow("h", nt.head, [], "ins", "dh-tr-head");
  d.rows.forEach((r: TableRow, i) => {
    const o = r.old != null ? ot.rows[r.old] : null, w = r.new != null ? nt.rows[r.new] : null;
    const ol = r.old != null ? ob.rowLines?.[r.old] : undefined, nl = r.new != null ? nb.rowLines?.[r.new] : undefined;
    const cm = (side: "old" | "new") => (r.cells ?? []).map((c) => c[side]);
    if (r.op === "same") rows.push(tr(`r${i}`, "dh-tr", o, w, [], [], ol, nl));
    else if (r.op === "added") rows.push(tr(`r${i}`, "dh-tr dh-row-ins", split ? null : null, w, [], [], undefined, nl));
    else if (r.op === "removed") rows.push(tr(`r${i}`, "dh-tr dh-row-del", o, null, [], [], ol, undefined));
    else if (split) rows.push(tr(`r${i}`, "dh-tr dh-row-chg", o, w, cm("old"), cm("new"), ol, nl));
    else { rows.push(tr(`r${i}o`, "dh-tr dh-row-del", o, null, cm("old"), [], ol, undefined)); rows.push(tr(`r${i}n`, "dh-tr dh-row-ins", null, w, [], cm("new"), undefined, nl)); }
  });
  return <div className="table-wrap dh-tbl"><table><thead>{head}</thead><tbody>{rows}</tbody></table></div>;
}

// ---------------------------------------------------------------------------------------------------------------
// a changed part in split: old left, new right, ONE control row under both (steps matched by title: steps.ts)
const CAMERA_RESET = ".scn-reset:not(:disabled), .scn-back, .stg-btn";
/** a caption: the old and new step titles with word marks when they differ */
export function pairCaption(a: string | null, b: string | null, words: DiffWords): React.ReactNode {
  if (a != null && b != null && a === b) return a;
  if (a == null || b == null) return a ?? b ?? "";
  const parts = diffWords(a, b);
  return <>
    <del className="dh-del"><span className="dh-sr">{words.removed}: </span>{parts.filter((p) => !p.added).map((p, i) => p.removed ? <mark key={i} className="dh-w">{p.value}</mark> : p.value)}</del>{" "}
    <ins className="dh-ins"><span className="dh-sr">{words.added}: </span>{parts.filter((p) => !p.removed).map((p, i) => p.added ? <mark key={i} className="dh-w">{p.value}</mark> : p.value)}</ins>
  </>;
}
/** A diagram whose stage takes its top-to-bottom layout below some width (the part's own style lists it: --wh<width>:var(--wh-a>, --ar<width>)
 *  would flip at a half-width stage but not at the full width: the pair would change the picture's direction, so the row stays stacked. */
export function flipsInHalf(style: string | null | undefined, half: number, full: number): boolean {
  if (!style) return false;
  let top = 0;
  for (const m of style.matchAll(/--wh(\d+):var\(--wh-a\)|--ar(\d+):/g)) top = Math.max(top, Number(m[1] ?? m[2]));
  return top > 0 && half > 0 && half < top + 16 && full >= top + 16;
}
function PartPair({ r, ob, nb, cellProps, onFlat }: { r: Extract<Row, { op: "stacked" }>; ob: DiffBlock; nb: DiffBlock; cellProps: { old: DiffBlock; new: DiffBlock }; onFlat: () => void }) {
  const { model, words, mode, opts } = useC();
  const ui = useMemo(() => ({ ...UI.en, ...(opts.ui ?? {}) }), [opts.ui]);
  const oldT = useMemo(() => stepTitlesOf(treeOf(model, ob)[0]), [model, ob]);
  const newT = useMemo(() => stepTitlesOf(treeOf(model, nb)[0]), [model, nb]);
  const starts = useMemo(() => !!startOf(treeOf(model, ob)[0]) && !!startOf(treeOf(model, nb)[0]), [model, ob, nb]);
  const rows = useMemo<StepRow[]>(() => alignSteps(oldT ?? [], newT ?? [], starts), [oldT, newT, starts]);
  const [at, setAt] = useState(0);
  const [live, setLive] = useState(false);   // the shared buttons do nothing in static HTML: they are disabled (same size) until React has hydrated
  useEffect(() => setLive(true), []);
  const [playing, setPlaying] = useState(false);
  const [speed, cycleSpeed] = useSpeed();
  const ms = useRef<{ old: number; new: number }>({ old: 0, new: 0 });
  const infos = useRef<{ old?: StepLinkInfo; new?: StepLinkInfo }>({});
  const root = useRef<HTMLFieldSetElement>(null);
  const stages = useRef<(HTMLDivElement | null)[]>([null, null]);
  useEffect(() => {
    const check = () => {
      const view = stages.current[0]?.closest<HTMLElement>(".dh-diff");
      const full = (view?.clientWidth ?? 0) - 28;
      for (const st of stages.current) for (const el of st?.querySelectorAll<HTMLElement>("[style]") ?? []) {
        if (flipsInHalf(el.getAttribute("style"), el.clientWidth, full)) { onFlat(); return; }
      }
    };
    check();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(check);
    const mo = typeof MutationObserver === "undefined" ? null : new MutationObserver(check);
    stages.current.forEach((e) => { if (!e) return; ro?.observe(e); mo?.observe(e, { childList: true, subtree: true }); });
    return () => { ro?.disconnect(); mo?.disconnect(); };
  }, [onFlat]);
  const n = rows.length;
  const go = (k: number) => setAt(Math.max(0, Math.min(n - 1, k)));
  const link = (side: "old" | "new"): StepLinkContextValue => {
    const h = heldOf(rows, side, at);
    return {
      side, step: h && !h.held ? h.step : null,
      register: (info) => { infos.current[side] = info; return () => { if (infos.current[side] === info) delete infos.current[side]; }; },
      report: (t) => { ms.current[side] = t; },
    };
  };
  const oldLink = link("old"), newLink = link("new");
  // one timer for the pair: waits for the slower side's step, then the usual pause
  useEffect(() => {
    if (!playing) return;
    if (at >= n - 1) { setPlaying(false); return; }
    const wait = frameMs(Math.max(ms.current.old, ms.current.new), [oldTitle, newTitle].reduce<string>((a, b) => (b && b.length > a.length ? b : a), "")) / speed;
    const t = setTimeout(() => setAt((x) => Math.min(n - 1, x + 1)), wait);
    return () => clearTimeout(t);
  }, [playing, at, n, speed]);
  const row = rows[Math.min(at, n - 1)];
  const oh = heldOf(rows, "old", at), nh = heldOf(rows, "new", at);
  const oldTitle = oldT && oh ? oldT[oh.step] : null, newTitle = newT && nh ? newT[nh.step] : null;
  const keys = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest("input,select,textarea")) return;
    if (e.key === "ArrowRight" || e.key === "PageDown") { go(at + 1); e.preventDefault(); }
    if (e.key === "ArrowLeft" || e.key === "PageUp") { go(at - 1); e.preventDefault(); }
  };
  // the animation stage's own "Back to the story" button (a .stg-btn among its zoom buttons) and the diagram's "Reset the view" / "Back to the story"
  const resetBoth = () => root.current?.closest(".dh-pair")?.querySelectorAll<HTMLElement>(CAMERA_RESET).forEach((b) => { if (!b.classList.contains("stg-btn") || b.textContent === ui.backToStory) b.click(); });
  const held = (side: "old" | "new") => {
    const h = side === "old" ? oh : nh;
    return !!h?.held;
  };
  const chip = (side: "old" | "new") => held(side) && <span className="dh-held-chip" role="note">{row?.op === "removed" ? words.noStepRemoved : words.noStepAdded}</span>;
  const cell = (side: "old" | "new") => {
    const b = side === "old" ? ob : nb;
    return (
      <Cell b={b} tint={side === "old" ? "del" : "ins"} extra={cellProps} className={cx("dh-pair-cell", held(side) && "is-held")}>
        <div className="dh-pair-head"><span className="dh-pair-side">{side === "old" ? words.oldSide : words.newSide}</span></div>
        {chip(side)}
        <div className="dh-pair-stage" ref={(e) => { stages.current[side === "old" ? 0 : 1] = e; }}><StepLinkProvider value={side === "old" ? oldLink : newLink}><Draw b={b} /></StepLinkProvider></div>
      </Cell>
    );
  };
  const stepped = n > 0;
  return <>
    {cell("old")}{cell("new")}
    {stepped && mode === "split" && (
      <fieldset className="dh-pair-ctl" ref={root} disabled={!live} role="group" aria-label={words.timeline} onKeyDown={keys} data-row={r.id}>
        <Controls ui={ui} i={Math.min(at, n - 1)} n={n} onGo={go} playing={playing} speed={speed} onSpeed={cycleSpeed}
          onPlay={() => { if (!playing) { if (at < n - 1) setAt(at + 1); else { setAt(0); requestAnimationFrame(() => setAt(1)); } } setPlaying(!playing); }} start={starts} stepNames={rows.map((x) => (x.new != null ? newT![x.new] : oldT![x.old!]))} />
        <p className="dh-pair-cap dh-sr" aria-live="polite">{pairCaption(oldTitle, newTitle, words)}</p>
        <button type="button" className="btn dh-pair-reset" onClick={resetBoth}>{words.resetBoth}</button>
      </fieldset>
    )}
  </>;
}

/** the pair, or (when a diagram would flip direction in half the width) the stacked row; a wider view tries the pair again */
function PairOrStack({ cls, idp, r, ob, nb, stacked }: { cls: string; idp: Record<string, string>; r: Extract<Row, { op: "stacked" }>; ob: DiffBlock; nb: DiffBlock; stacked: React.ReactNode }) {
  const { wide } = useC();
  const [flat, setFlat] = useState(false);
  const was = useRef(wide);   // not on mount: the child's first check (a child effect runs before this one) must not be undone
  useEffect(() => { if (was.current !== wide) { was.current = wide; setFlat(false); } }, [wide]);
  const onFlat = React.useCallback(() => setFlat(true), []);
  if (flat) return <div className={cls} {...idp}>{stacked}</div>;
  return <div className={cx(cls, "dh-pair")} {...idp}><PartPair r={r} ob={ob} nb={nb} cellProps={{ old: ob, new: nb }} onFlat={onFlat} /></div>;
}

// ---------------------------------------------------------------------------------------------------------------
// one row
function RowView({ r }: { r: Row }) {
  const { model, words, idPrefix, mode, wide, opts } = useC();
  const split = mode === "split";
  const ob = "old" in r ? blockOf(model, r.old) : null, nb = "new" in r ? blockOf(model, r.new) : null;
  const pair = { old: ob, new: nb };
  const ws = (r.op === "same" || r.op === "changed") && r.ws === true;
  const cls = cx("dh-row", `dh-op-${r.op}`, ws && "dh-ws", r.op === "stacked" && "dh-stacked");
  const idp = { "data-row": r.id, id: idPrefix + r.id };
  const old = (tint: Tint, marks?: Mark[], children?: React.ReactNode) =>
    <Cell b={ob!} tint={tint} extra={pair}>{children ?? <Draw b={ob!} marks={marks ? { marks, kind: "del" } : undefined} />}</Cell>;
  const neu = (tint: Tint, marks?: Mark[], children?: React.ReactNode) =>
    <Cell b={nb!} tint={tint} extra={pair}>{children ?? <Draw b={nb!} marks={marks ? { marks, kind: "ins" } : undefined} />}</Cell>;

  // a changed part stacked (a phone, Unified, under 1024 px): each side says Old or New in words, not only by its accent
  const side = (w: string) => <div className="dh-pair-head"><span className="dh-pair-side">{w}</span></div>;
  const stackedCells = () => <>
    {old("del", undefined, <>{ob!.kind === "part" && side(words.oldSide)}<Draw b={ob!} /></>)}
    {neu("ins", undefined, <>{nb!.kind === "part" && side(words.newSide)}<Draw b={nb!} /></>)}
  </>;
  switch (r.op) {
    case "same":
      return <div className={cls} {...idp}>{split ? <>{old(null)}{neu(null)}</> : neu(null)}</div>;
    case "added":
      return <div className={cls} {...idp}>{split && <Spacer />}{neu("ins")}</div>;
    case "removed":
      return <div className={cls} {...idp}>{old("del")}{split && <Spacer />}</div>;
    case "moved": {
      const atOld = r.at === "old";
      const bd = atOld ? ob! : nb!;
      const cell = <Cell b={bd} extra={pair}><div className="dh-badgebar"><Badge r={r} from={!atOld} /></div><Draw b={bd} /></Cell>;
      return <div className={cls} {...idp}>{split ? (atOld ? <>{cell}<Spacer /></> : <><Spacer />{cell}</>) : cell}</div>;
    }
    case "stacked": {
      // a changed part in split on a wide view: side by side with one control row (a still picture, a toc or a narrow view stays stacked)
      const pair = split && wide && ob!.kind === "part" && nb!.kind === "part" && typeof opts.partStatic !== "string";
      if (pair) return <PairOrStack cls={cls} idp={idp} r={r} ob={ob!} nb={nb!} stacked={stackedCells()} />;
      return <div className={cls} {...idp}>{stackedCells()}</div>;
    }
    case "changed": {
      const d = r.detail;
      if (d.t === "whole") return <div className={cls} {...idp}>{old("del")}{neu("ins")}</div>;
      if (d.t === "text") {
        if (split) return <div className={cls} {...idp}>{old("del", d.old)}{neu("ins", d.new)}</div>;
        return <div className={cls} {...idp}><div className={cx(ws && "dh-ws-only")}>{old("del", d.old)}</div>{neu("ins", d.new)}</div>;
      }
      const inner = d.t === "code"
        ? <CodeDiff d={d} b={nb!} split={split} />
        : <Drawn side="new" render={() => <TableDiff d={d} ob={ob!} nb={nb!} split={split} />} />;
      const detail = <Cell b={nb!} extra={pair} span className="dh-detail">{inner}</Cell>;
      if (!ws) return <div className={cls} {...idp}>{detail}</div>;
      // white space only: the plain new block until the toggle is on, then the changed lines
      return <div className={cls} {...idp}><div className="dh-ws-off"><Cell b={nb!} extra={pair} span><Draw b={nb!} /></Cell></div><div className="dh-ws-on">{detail}</div></div>;
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// folds: runs of unchanged rows
type Item = { t: "row"; row: Row } | { t: "gap"; id: string; rows: Row[]; ws: boolean };
const quiet = (r: Row) => r.op === "same" || (r.op === "changed" && r.ws === true);
export function layout(rows: Row[], collapse: boolean, context: number): Item[] {
  const out: Item[] = [];
  let g = 0;
  for (let i = 0; i < rows.length;) {
    if (!quiet(rows[i])) { out.push({ t: "row", row: rows[i++] }); continue; }
    let j = i;
    while (j < rows.length && quiet(rows[j])) j++;
    const lead = i > 0 ? context : 0, tail = j < rows.length ? context : 0;
    if (collapse && j - i - lead - tail >= 2) {
      for (let k = i; k < i + lead; k++) out.push({ t: "row", row: rows[k] });
      const mid = rows.slice(i + lead, j - tail);
      out.push({ t: "gap", id: `g${g++}`, rows: mid, ws: mid.some((r) => r.op === "changed" || (r.op === "same" && r.ws === true)) });
      for (let k = j - tail; k < j; k++) out.push({ t: "row", row: rows[k] });
    } else for (let k = i; k < j; k++) out.push({ t: "row", row: rows[k] });
    i = j;
  }
  return out;
}

function Gap({ item, open, toggle }: { item: Extract<Item, { t: "gap" }>; open: boolean; toggle: () => void }) {
  const { words, idPrefix } = useC();
  const id = idPrefix + item.id;
  return (
    <div className="dh-gap" data-open={open ? "1" : "0"} data-gap={item.id} data-has-ws={item.ws ? "1" : undefined}>
      <button type="button" className="dh-gap-btn" aria-expanded={open} aria-controls={id} data-dh-act="gap" onClick={toggle}>
        <span className="dh-chev" aria-hidden="true" />{words.unchanged(item.rows.length)}
      </button>
      <div className="dh-gap-body" id={id}>{item.rows.map((r) => <RowView key={r.id} r={r} />)}</div>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// the raw view: the ordinary line diff, drawn by the diff part's own view (src/parts/diff, anchors on every line row); a host swaps it with `renderRaw`
function RawDefault({ model }: { model: DiffModel }) {
  const { mode } = useC();   // the layout of the one Split | Unified switch; a fixed view hides the diff part's own two buttons
  const data = useMemo<DiffData>(() => {
    const name = model.docs.new.path || model.docs.old.path || "";
    const out: DiffData = { title: "", view: mode, wrap: "on",   /* wrapped from the start at every width; the Wrap button still toggles (the diff part's own default for authors is not changed) */ files: [], adds: model.raw.adds, dels: model.raw.dels, plain: false, src: "", errors: [], warnings: [] };
    if (model.raw.capped) { out.plain = true; out.errors.push({ line: 0, msg: model.raw.capped }); return out; }
    out.files = [{ oldName: model.docs.old.path || name, newName: name, note: "", hunks: model.raw.hunks }];
    return out;
  }, [model, mode]);
  const render = useMemo(() => () => <RawDiff data={data} anchors />, [data]);
  return <Drawn key={mode} side="new" render={render} />;   // the diff part reads its fixed layout once: a new layout is a new drawing
}

// ---------------------------------------------------------------------------------------------------------------
const NEVER = /(?!)/;
const inlineDefs = (extra: DocumentProps["inlines"]): InlineDef<any, any>[] => [
  { name: MARK_REF.ins, match: NEVER, Component: MarkRef }, { name: MARK_REF.del, match: NEVER, Component: MarkRef }, ...(extra ?? []),
];

function DiffRoot({ model, opts }: { model: DiffModel; opts: DiffViewOptions }) {
  const words = useMemo<DiffWords>(() => ({ ...WORDS, ...(opts.words ?? {}) }), [opts.words]);
  const idPrefix = opts.idPrefix ?? "dh-diff-";
  // the layout: the host's or the reader's choice is honoured at any width; with none chosen it is automatic (split from 768 px of the view's own width, unified under)
  const [chosen, setChosen] = useState<"split" | "unified" | null>(opts.mode ?? null);
  const [view, setView] = useState<"rendered" | "raw">(model.capped ? "raw" : opts.view ?? "rendered");
  const [ws, setWs] = useState(!!opts.whitespace);
  // a fold that holds white-space changes is open while White space is on (state, chevron, aria-expanded and what shows agree)
  const [open, setOpen] = useState<Record<string, boolean>>(() => opts.whitespace ? Object.fromEntries(layout(model.rows, opts.collapse !== false, opts.context ?? CONTEXT_ROWS).flatMap((it) => it.t === "gap" && it.ws ? [[it.id, true]] : [])) : {});
  const [narrow, setNarrow] = useState(false);
  const [wide, setWide] = useState(true);   // a changed part is a pair from PART_SPLIT_MIN (the server draws it: CSS stacks it under that width before the script runs)
  const [js, setJs] = useState(false);
  const partMin = opts.partSplitMin ?? PART_SPLIT_MIN;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const f = () => { setNarrow(el.clientWidth < SPLIT_MIN); setWide(el.clientWidth >= partMin); setJs(true); };   // the same width the container query sees (the content box: the 1 px border is not in it)
    f();
    let raf = 0;   // measured on the next frame: a state change inside the observer callback can make the browser report "ResizeObserver loop completed with undelivered notifications"
    const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(f); });
    ro.observe(el);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [partMin]);
  const eff: "split" | "unified" = chosen ?? (narrow ? "unified" : "split");

  // one Frame for the diff's own host block (no figure around it), the host's (or the default) for every real part
  const Base = (opts.slots?.Frame ?? DEFAULT_SLOTS.Frame) as Slots["Frame"];
  const Frame = useMemo<Slots["Frame"]>(() => function DiffFrame(p) { return p.block.type === "host" && (p.block as HostBlock).name === DRAW ? <>{p.children}</> : <Base {...p} />; }, [Base]);
  const docProps = useMemo<Omit<DocumentProps, "doc">>(() => {
    const { mode: _m, view: _v, whitespace: _w, collapse: _c, context: _x, partStatic: _p, partSplitMin: _ps, modeToggle: _t, renderRaw: _r, words: _wo, idPrefix: _i, inlines, className: _cn, components, blocks, slots, ...rest } = opts;
    return { ...rest, components: components ?? ALL_PARTS, blocks: [{ name: DRAW, Component: DrawHost } as any, ...(blocks ?? [])], inlines: inlineDefs(inlines) as any, slots: { ...slots, Frame } };
  }, [opts, Frame]);
  const ctx = useMemo<Ctx>(() => ({ model, opts, words, idPrefix, docProps, mode: eff, wide }), [model, opts, words, idPrefix, docProps, eff, wide]);
  const items = useMemo(() => layout(model.rows, opts.collapse !== false, opts.context ?? CONTEXT_ROWS), [model, opts.collapse, opts.context]);
  const raw = model.capped || view === "raw";
  const showMode = opts.modeToggle !== false;

  return (
    <C.Provider value={ctx}>
      <div ref={ref} className={cx("dh-doc dh-diff", opts.className)} data-mode={eff} data-want={chosen ?? "auto"} data-view={view} data-ws={ws ? "on" : "off"} data-narrow={narrow ? "1" : undefined} data-pair-js={js ? "1" : undefined} data-dh-motion={opts.motion === "off" ? "off" : undefined}>
        <div className="dh-bar">
          <span className="dh-stats">{words.stats(model.stats)}</span>
          <span className="dh-ctl">
            <span className="dh-seg dh-pill" role="group" aria-label={words.view}>
              <button type="button" data-dh-act="view:rendered" aria-pressed={view === "rendered"} disabled={!!model.capped} onClick={() => setView("rendered")}>{words.rendered}</button>
              <button type="button" data-dh-act="view:raw" aria-pressed={view === "raw"} onClick={() => setView("raw")}>{words.raw}</button>
            </span>
            {showMode && (
              <span className="dh-seg dh-pill" role="group" aria-label={words.layout}>
                <button type="button" data-dh-act="mode:unified" aria-pressed={eff === "unified"} onClick={() => setChosen("unified")}>{words.unified}</button>
                <button type="button" data-dh-act="mode:split" aria-pressed={eff === "split"} onClick={() => setChosen("split")}>{words.split}</button>
              </span>
            )}
            {model.stats.ws > 0 && <button type="button" className="dh-ws-btn dh-only-rendered" data-dh-act="ws" aria-pressed={ws} onClick={() => { const on = !ws; setWs(on); setOpen((s) => { const n = { ...s }; for (const it of items) if (it.t === "gap" && it.ws) n[it.id] = on; return n; }); }}>{`${words.whitespace} (${model.stats.ws})`}</button>}
          </span>
        </div>
        {model.capped && <p className="dh-note dh-capped">{words.capped} {model.capped}</p>}
        <p className="dh-note dh-narrow-note" role="note">{words.narrow}</p>
        <div className="dh-rendered" hidden={raw ? true : undefined}>
          {model.rows.length === 0 && !model.capped && <p className="dh-note">{words.noChanges}</p>}
          <div className="dh-scroll">
            {items.map((it) => it.t === "row"
              ? <RowView key={it.row.id} r={it.row} />
              : <Gap key={it.id} item={it} open={!!open[it.id]} toggle={() => setOpen((s) => ({ ...s, [it.id]: !s[it.id] }))} />)}
          </div>
        </div>
        <div className="dh-rawview" hidden={raw ? undefined : true}>{opts.renderRaw ? opts.renderRaw(model) : <RawDefault model={model} />}</div>
      </div>
    </C.Provider>
  );
}

/** The diff as a React element (one root: draw it with root.render, or put it in a tree). */
export function renderDiff(model: DiffModel, opts: DiffViewOptions = {}): React.ReactElement {
  return <DiffRoot model={model} opts={opts} />;
}
export { DiffRoot as DiffView };
