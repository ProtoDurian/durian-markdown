import { SelectorRow } from "../kit/selector";
// The diff part's view (format version 11): files with a header that folds, line numbers on both sides, the changed words
// marked inside a changed line, long unchanged runs folded, unified or split. Unified on a narrow stage and split on a
// wide one (the part's own measured width); two buttons switch it and `view=` fixes it. A line wraps on a wide part. On a
// narrow one (under 640 px, by the part's own width in CSS) it does not wrap, because a wrapped line would lose its sign
// and its number: the body scrolls inside its own box, the two numbers and the sign stay in view at the left, and the hunk
// head and the fold button stay one box wide at the left. `wrap=on|off` fixes it and the bar's Wrap button switches it.
// With wrap on, a narrow part wraps too: the number and the sign of a wrapped line stay at its top. Static draws every
// file open with no button; a folded run stays a plain "... N lines" row. Every element is a React element.
// `anchors` (a prop, not a fence key; used by the diff feature's raw view) puts data-src-old / data-src-new, the line of each
// text, on every line row. DiffView draws a DiffData that is not a fence (rawDiffData) in the part's own stage box.
import React, { useMemo, useRef, useState } from "react";
import { Budget, partLimitsOf } from "../../core/budget";
import { useStatic } from "../kit/static";
import { cx } from "../kit/view";
import type { PartViewProps, StaticProp } from "../types";
import type { Ui } from "../../ui/ui";
import { useDh } from "../../react/context";
import { useStage } from "../react";
import { rowsOf, splitPairs, type DFile, type DLine, type DRow, type DiffData } from "./part";
import { SourceTokens } from "../../ui/source";

/** the stage width from which `auto` draws split */
export const DIFF_WIDE = 760;
/** the stage width from which `auto` wraps lines (the same line CSS draws at 640 px) */
export const DIFF_WRAP_WIDE = 640;
// a layout made while drawing pays from a budget of its own (made per diff): the page's budget was charged when the page was parsed
const scratch = () => new Budget(partLimitsOf(), null, null, "the diff part");
const u = (ui: unknown, key: string, d: string): string => ((ui as Record<string, string> | undefined)?.[key]) ?? d;
const W = { cannot: "This diff cannot be drawn:" };
const SIGN: Record<string, string> = { "+": "+", "-": "−", " ": "" };

function Words({ line, lang }: { line: DLine; lang: string }) {
  return <SourceTokens text={line.text} lang={lang} tokens={line.hl} marks={line.marks} markClass="diff-w" />;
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
  const isShut = shut && !still;
  const title = renamed ? <>{f.oldName} <span className="diff-to">{"→"}</span> {f.newName}</> : name;
  const opener = (k: string) => setOpen((s) => ({ ...s, [k]: true }));
  return (
    <section className={cx("diff-file dh-syntax", isShut && "is-shut")} aria-label={name}>
      <h4 className="diff-fh">
        {still
          ? <span className="diff-fb"><span className="diff-name">{title}</span></span>
          : <button type="button" className="diff-fb" aria-expanded={!isShut} onClick={() => setShut(!shut)}><span className="chev" aria-hidden="true" /><span className="diff-name">{title}</span></button>}
        {f.note && <span className="diff-note">{f.note}</span>}
        <Stat adds={adds} dels={dels} />
      </h4>
      {!isShut && (
        <div className="diff-body">
          {shown !== "split" && (
            <table className="diff-u" aria-label={`${name}, ${u(ui, "diffUnified", "Unified").toLowerCase()}`}><tbody>
              {rows.map((r, i) => r.t === "hunk"
                ? <tr key={i} className="diff-hunk"><td colSpan={4}><span className="diff-stick">{r.head}</span></td></tr>
                : r.t === "gap" ? <GapRow key={i} r={r} cols={4} fi={fi} set={opener} can={!still} ui={ui} />
                : <tr key={i} className={cx("diff-l", r.line.k === "+" && "is-add", r.line.k === "-" && "is-del")} data-src-old={anchors ? r.line.old ?? undefined : undefined} data-src-new={anchors ? r.line.new ?? undefined : undefined}>
                    <td className="diff-n">{r.line.old ?? ""}</td><td className="diff-n">{r.line.new ?? ""}</td><td className="diff-s" aria-hidden="true">{SIGN[r.line.k]}</td>
                    <td className="diff-t"><span className="diff-sr">{r.line.k === "+" ? "added: " : r.line.k === "-" ? "removed: " : ""}</span><Words line={r.line} lang={lang} /></td>
                  </tr>)}
            </tbody></table>
          )}
          {shown !== "unified" && (
            <table className="diff-sp" aria-label={`${name}, ${u(ui, "diffSplit", "Split").toLowerCase()}`}><tbody>
              {srows.map((r, i) => r.t === "hunk"
                ? <tr key={i} className="diff-hunk"><td colSpan={6}><span className="diff-stick">{r.head}</span></td></tr>
                : r.t === "gap" ? <GapRow key={i} r={r} cols={6} fi={fi} set={opener} can={!still} ui={ui} />
                : <tr key={i} className="diff-l" data-src-old={anchors ? r.a?.old ?? undefined : undefined} data-src-new={anchors ? r.b?.new ?? undefined : undefined}>
                    <td className={cx("diff-n", r.a?.k === "-" && "is-del")}>{r.a?.old ?? ""}</td><td className={cx("diff-s", r.a?.k === "-" && "is-del")} aria-hidden="true">{r.a ? SIGN[r.a.k] : ""}</td><td className={cx("diff-t", r.a?.k === "-" && "is-del", !r.a && "is-empty")}>{r.a && <Words line={r.a} lang={lang} />}</td>
                    <td className={cx("diff-n diff-mid", r.b?.k === "+" && "is-add")}>{r.b?.new ?? ""}</td><td className={cx("diff-s", r.b?.k === "+" && "is-add")} aria-hidden="true">{r.b ? SIGN[r.b.k] : ""}</td><td className={cx("diff-t", r.b?.k === "+" && "is-add", !r.b && "is-empty")}>{r.b && <Words line={r.b} lang={lang} />}</td>
                  </tr>)}
            </tbody></table>
          )}
        </div>
      )}
    </section>
  );
}

export default function DiffPartView({ data, ui, static: stp, stage, anchors = false }: PartViewProps<DiffData> & { anchors?: boolean }) {
  const sx = useStatic(stp, 0);
  const [mode, setMode] = useState<"auto" | "split" | "unified">(data.view || "auto");
  // auto wraps on a wide part and not on a narrow one; before the first measure a narrow one is assumed, as for the layout
  const [wrapMode, setWrapMode] = useState<"auto" | "on" | "off">(data.wrap || "auto");
  const wrap = wrapMode === "on" ? true : wrapMode === "off" ? false : stage.width >= DIFF_WRAP_WIDE;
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
  const label = shown ?? "unified";
  const count = data.files.length;
  return (
    <div className="diff" data-view={shown ?? "auto"} data-wrap={wrapMode} data-dh-static={sx.on || undefined}>
      <div className="diff-bar">
        <span className="diff-title">{data.title || `${count} ${count === 1 ? u(ui, "diffFile", "file") : u(ui, "diffFiles", "files")} ${u(ui, "diffChanged", "changed")}`}</span>
        <Stat adds={data.adds} dels={data.dels} />
        {!data.view && !sx.on && (
          <SelectorRow as="span" className="seg diff-seg dh-pill" role="group" aria-label={u(ui, "diffView", "View")}>
            <button className="dh-control" type="button" aria-pressed={label === "unified"} onClick={() => setMode("unified")}>{u(ui, "diffUnified", "Unified")}</button>
            <button className="dh-control" type="button" aria-pressed={label === "split"} onClick={() => setMode("split")}>{u(ui, "diffSplit", "Split")}</button>
          </SelectorRow>
        )}
        {!sx.on && (
          <button type="button" className="diff-wrap" aria-pressed={wrap} onClick={() => setWrapMode(wrap ? "off" : "on")}>{u(ui, "diffWrap", "Wrap")}: {wrap ? u(ui, "diffOn", "on") : u(ui, "diffOff", "off")}</button>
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
