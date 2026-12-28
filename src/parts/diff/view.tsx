import { SelectorRow } from "../kit/selector";
// The diff part's view (format version 11): files with a header that folds, line numbers on both sides, the changed words
// marked inside a changed line, long unchanged runs folded, unified or split. Split from an article column on
// (620 px, the part's own measured width: an article column is 736 px) and unified on a phone; two buttons switch it and
// `view=` fixes it. A long line runs on: the body scrolls sideways inside its own box, and both halves of a split diff move
// together, each showing the same columns of its text, while the numbers, the signs, the hunk heads and the fold buttons stand
// still. A soft edge says there is more. How: the table stands still (sticky) in a box as wide as the longest line needs
// (counted in characters, so the server's HTML has it too), and the texts follow the box's scroll (--diff-x). `wrap=on` or the
// bar's Wrap button wraps the lines instead, the number and the sign at a line's top. Static, print and a page with no script
// always wrap, for nothing can be scrolled there (static with wrap=off does as it is told). Static draws every file open with
// no button; a folded run stays a plain "... N lines" row. Every element is a React element.
// `anchors` (a prop, not a fence key; used by the diff feature's raw view) puts data-src-old / data-src-new, the line of each
// text, on every line row. DiffView draws a DiffData that is not a fence (rawDiffData) in the part's own stage box.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Budget, partLimitsOf } from "../../core/budget";
import { useStatic } from "../kit/static";
import { cx, useRowMore } from "../kit/view";
import type { PartViewProps, StaticProp } from "../types";
import type { Ui } from "../../ui/ui";
import { useDh } from "../../react/context";
import { useStage } from "../react";
import { rowsOf, splitPairs, type DFile, type DLine, type DRow, type DiffData } from "./part";
import { SourceTokens } from "../../ui/source";

/** the stage width from which `auto` draws split */
export const DIFF_WIDE = 620;
// a layout made while drawing pays from a budget of its own (made per diff): the page's budget was charged when the page was parsed
const scratch = () => new Budget(partLimitsOf(), null, null, "the diff part");
const u = (ui: unknown, key: string, d: string): string => ((ui as Record<string, string> | undefined)?.[key]) ?? d;
const W = { cannot: "This diff cannot be drawn:" };
const SIGN: Record<string, string> = { "+": "+", "-": "−", " ": "" };

function Words({ line, lang, say = "" }: { line: DLine; lang: string; say?: string }) {
  return <span className="diff-clip"><span className="diff-x">{say && <span className="diff-sr">{say}</span>}<SourceTokens text={line.text} lang={lang} tokens={line.hl} marks={line.marks} markClass="diff-w" /></span></span>;
}
/** On a cell whose line has marked words: the columns of the first mark's start and the last mark's end, for the coloured edge (style.css). */
const markedAt = (line: DLine | null) => line?.marks?.length ? { "data-marked": "", style: { ["--diff-from" as string]: columnsOf(line.text.slice(0, line.marks[0][0])), ["--diff-to" as string]: columnsOf(line.text.slice(0, line.marks[line.marks.length - 1][1])) } } : null;
/** The columns a text takes in a monospace font: a tab goes to the next stop of 8, a wide character (CJK, an emoji) takes two. */
function columnsOf(text: string): number {
  let n = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c === 9) n += 8 - (n % 8);
    else n += c < 0x1100 ? 1 : (c >= 0xdc00 && c <= 0xdfff) ? 0 : 2;
  }
  return n;
}

function Stat({ adds, dels }: { adds: number; dels: number }) {
  const total = adds + dels, n = 5, a = total ? Math.round((adds / total) * n) : 0;
  return (
    <span className="diff-stat" aria-label={`${adds} added, ${dels} removed`}>
      <b className="diff-adds">+{adds}</b><b className="diff-dels">{"−"}{dels}</b>
      <span className="diff-sq" aria-hidden="true">{Array.from({ length: n }, (_, i) => <i key={i} className={i < a ? "a" : total ? "d" : ""} />)}</span>
    </span>
  );
}

type SRow = { t: "line"; a: DLine | null; b: DLine | null } | Exclude<DRow, { t: "line" }>;
/** the rows with the opened folds put back in, then the split rows made from the same ones */
function splitRows(rows: DRow[], budget: Budget): SRow[] {
  const out: SRow[] = [];
  let run: DLine[] = [];
  const flush = () => { for (const [a, b] of splitPairs(run, budget)) out.push({ t: "line", a, b }); run = []; };
  for (const r of rows) { if (r.t === "line") run.push(r.line); else { flush(); out.push(r); } }
  flush();
  return out;
}

function GapRow({ r, cols, fi, set, can, ui }: { r: Extract<DRow, { t: "gap" }>; cols: number; fi: number; set: (k: string) => void; can: boolean; ui: unknown }) {
  const text = `… ${r.n} ${r.n === 1 ? u(ui, "diffLine", "line") : u(ui, "diffLines", "lines")}`;
  return <tr className="diff-gap"><td colSpan={cols}>{r.hidden && can ? <button type="button" className="diff-fold" onClick={() => set(`${fi}:${r.id}`)}>{text}</button> : <span className="diff-gapt">{text}</span>}</td></tr>;
}

/** One file's body. It scrolls sideways, and its texts follow by --diff-x; `data-more` (the kit's) says on which side there is more. */
function Body({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useRowMore(ref);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let at = 0;
    const follow = () => { const x = Math.max(0, el.scrollLeft); if (x !== at) { at = x; el.style.setProperty("--diff-x", `${-x}px`); } };
    follow();
    el.addEventListener("scroll", follow, { passive: true });
    return () => el.removeEventListener("scroll", follow);
  }, []);
  return <div className="diff-body" ref={ref}>{children}</div>;
}

function FileView({ f, fi, shown, ui, still, anchors }: { f: DFile; fi: number; shown: "split" | "unified" | null; ui: unknown; still: boolean; anchors: boolean }) {
  const [shut, setShut] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const adds = f.hunks.reduce((n, h) => n + h.lines.filter((l) => l.k === "+").length, 0), dels = f.hunks.reduce((n, h) => n + h.lines.filter((l) => l.k === "-").length, 0);
  const name = f.newName && f.newName !== "/dev/null" ? f.newName : f.oldName;
  const lang = name.split('.').pop() ?? 'text';
  const renamed = f.oldName && f.newName && f.oldName !== f.newName && f.oldName !== "/dev/null" && f.newName !== "/dev/null";
  const base = useMemo(() => rowsOf(f, scratch()), [f]);
  const rows = useMemo(() => {
    const out: DRow[] = [];
    for (const r of base) { if (r.t === "gap" && r.hidden && open[`${fi}:${r.id}`]) for (const l of r.hidden) out.push({ t: "line", line: l }); else out.push(r); }
    return out;
  }, [base, open, fi]);
  const srows = useMemo(() => (shown === "unified" ? [] : splitRows(rows, scratch())), [rows, shown]);
  const size = useMemo(() => { let cols = 0, last = 0; for (const h of f.hunks) for (const l of h.lines) { cols = Math.max(cols, columnsOf(l.text)); last = Math.max(last, l.old ?? 0, l.new ?? 0); } return { cols, digits: String(last).length }; }, [f]);
  const isShut = shut && !still;
  const title = renamed ? <>{f.oldName} <span className="diff-to">{"→"}</span> {f.newName}</> : name;
  const opener = (k: string) => setOpen((s) => ({ ...s, [k]: true }));
  return (
    <section className={cx("diff-file dh-syntax", isShut && "is-shut")} aria-label={name} style={{ ["--diff-cols" as string]: size.cols, ["--diff-digits" as string]: size.digits }}>
      <h4 className="diff-fh">
        {still
          ? <span className="diff-fb"><span className="diff-name">{title}</span></span>
          : <button type="button" className="diff-fb" aria-expanded={!isShut} onClick={() => setShut(!shut)}><span className="chev" aria-hidden="true" /><span className="diff-name">{title}</span></button>}
        {f.note && <span className="diff-note">{f.note}</span>}
        <Stat adds={adds} dels={dels} />
      </h4>
      {!isShut && (
        <Body><div className="diff-wide">
          {shown !== "split" && (
            <table className="diff-u" aria-label={`${name}, ${u(ui, "diffUnified", "Unified").toLowerCase()}`}><colgroup><col className="diff-cn" /><col className="diff-cn" /><col className="diff-cs" /><col /></colgroup><tbody>
              {rows.map((r, i) => r.t === "hunk"
                ? <tr key={i} className="diff-hunk"><td colSpan={4}><span className="diff-stick">{r.head}</span></td></tr>
                : r.t === "gap" ? <GapRow key={i} r={r} cols={4} fi={fi} set={opener} can={!still} ui={ui} />
                : <tr key={i} className={cx("diff-l", r.line.k === "+" && "is-add", r.line.k === "-" && "is-del")} data-src-old={anchors ? r.line.old ?? undefined : undefined} data-src-new={anchors ? r.line.new ?? undefined : undefined}>
                    <td className="diff-n">{r.line.old ?? ""}</td><td className="diff-n">{r.line.new ?? ""}</td><td className="diff-s" aria-hidden="true">{SIGN[r.line.k]}</td>
                    <td className="diff-t" {...markedAt(r.line)}><Words line={r.line} lang={lang} say={r.line.k === "+" ? "added: " : r.line.k === "-" ? "removed: " : ""} /></td>
                  </tr>)}
            </tbody></table>
          )}
          {shown !== "unified" && (
            <table className="diff-sp" aria-label={`${name}, ${u(ui, "diffSplit", "Split").toLowerCase()}`}><colgroup><col className="diff-cn" /><col className="diff-cs" /><col /><col className="diff-cn" /><col className="diff-cs" /><col /></colgroup><tbody>
              {srows.map((r, i) => r.t === "hunk"
                ? <tr key={i} className="diff-hunk"><td colSpan={6}><span className="diff-stick">{r.head}</span></td></tr>
                : r.t === "gap" ? <GapRow key={i} r={r} cols={6} fi={fi} set={opener} can={!still} ui={ui} />
                : <tr key={i} className="diff-l" data-src-old={anchors ? r.a?.old ?? undefined : undefined} data-src-new={anchors ? r.b?.new ?? undefined : undefined}>
                    <td className={cx("diff-n", r.a?.k === "-" && "is-del")}>{r.a?.old ?? ""}</td><td className={cx("diff-s", r.a?.k === "-" && "is-del", !r.a && "is-empty")} aria-hidden="true">{r.a ? SIGN[r.a.k] : ""}</td><td className={cx("diff-t", r.a?.k === "-" && "is-del", !r.a && "is-empty")} {...markedAt(r.a)}>{r.a && <Words line={r.a} lang={lang} />}</td>
                    <td className={cx("diff-n diff-mid", r.b?.k === "+" && "is-add")}>{r.b?.new ?? ""}</td><td className={cx("diff-s", r.b?.k === "+" && "is-add", !r.b && "is-empty")} aria-hidden="true">{r.b ? SIGN[r.b.k] : ""}</td><td className={cx("diff-t", r.b?.k === "+" && "is-add", !r.b && "is-empty")} {...markedAt(r.b)}>{r.b && <Words line={r.b} lang={lang} />}</td>
                  </tr>)}
            </tbody></table>
          )}
        </div></Body>
      )}
    </section>
  );
}

export default function DiffPartView({ data, ui, static: stp, stage, anchors = false }: PartViewProps<DiffData> & { anchors?: boolean }) {
  const sx = useStatic(stp, 0);
  const [mode, setMode] = useState<"auto" | "split" | "unified">(data.view || "auto");
  // a line runs on unless the author or the reader says wrap; a static diff cannot be scrolled everywhere it goes, so it wraps
  const [wrapped, setWrap] = useState(data.wrap === "on");
  const wrap = sx.on ? data.wrap !== "off" : wrapped;
  if (data.plain) {
    return (
      <div className="diff diff-plain" data-dh-static={sx.on || undefined}>
        {data.errors[0] && <div className="cw-error">{W.cannot} {data.errors[0].msg}</div>}
        {data.src && <pre className="diff-src dh-syntax" tabIndex={0}><SourceTokens text={data.src} lang="diff" /></pre>}
      </div>
    );
  }
  // auto: the part's own measured width decides; before the first measure (the server's HTML) both are drawn and CSS shows one
  const auto = stage.width === 0 ? null : stage.width >= DIFF_WIDE ? "split" : "unified";
  const shown = mode === "auto" ? auto : mode;
  const label = shown;   // no button is pressed until the width is known: the page's first HTML cannot say which one CSS shows
  const count = data.files.length;
  return (
    <div className="diff" data-view={shown ?? "auto"} data-wrap={wrap ? "on" : "off"} data-dh-static={sx.on || undefined}>
      <div className="diff-bar">
        <span className="diff-title">{data.title || `${count} ${count === 1 ? u(ui, "diffFile", "file") : u(ui, "diffFiles", "files")} ${u(ui, "diffChanged", "changed")}`}</span>
        {count > 1 && <Stat adds={data.adds} dels={data.dels} />}
        {!data.view && !sx.on && (
          <SelectorRow as="span" className="seg diff-seg dh-pill" role="group" aria-label={u(ui, "diffView", "View")}>
            <button type="button" aria-pressed={label === "unified"} onClick={() => setMode("unified")}>{u(ui, "diffUnified", "Unified")}</button>
            <button type="button" aria-pressed={label === "split"} onClick={() => setMode("split")}>{u(ui, "diffSplit", "Split")}</button>
          </SelectorRow>
        )}
        {!sx.on && (
          <button type="button" className="diff-wrap" aria-pressed={wrap} onClick={() => setWrap(!wrap)}>{u(ui, "diffWrap", "Wrap")}: {wrap ? u(ui, "diffOn", "on") : u(ui, "diffOff", "off")}</button>
        )}
      </div>
      {data.files.map((f, fi) => <FileView key={fi} f={f} fi={fi} shown={shown} ui={ui} still={sx.on} anchors={anchors} />)}
    </div>
  );
}

/** The diff part's own view for a DiffData that is not a fence (see rawDiffData): it measures its own width like a part in a page, so unified or split, the two buttons, wrap and static work the same. With `anchors`, every line row carries data-src-old / data-src-new. */
export function DiffView({ data, anchors = false, static: st, ui }: { data: DiffData; anchors?: boolean; static?: StaticProp; ui?: Ui }) {
  const dh = useDh();
  const ref = useRef<HTMLDivElement>(null);
  const stage = useStage(ref);
  const block = { type: "diff", id: null, line: 1, attrs: {}, llm: null, llmKind: "as-is" as const, data };
  return (
    <div ref={ref} className="dh-part-stage dh-part-diff" data-dh-part="diff">
      <DiffPartView data={data} block={block} ui={ui ?? dh.ui} static={st} stage={stage} anchors={anchors} />
    </div>
  );
}
