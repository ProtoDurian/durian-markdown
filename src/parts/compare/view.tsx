import { SelectorRow } from "../kit/selector";
// The compare part's view (format version 11): a matrix of options as columns, a value drawn as a tick, a chip, a bar or
// a word (never colour alone), a note as a button that opens the one popover card. Wide: all options in columns. Narrow
// (under 560 px of stage): an "All | One" switch and, with One, one option at a time chosen from ONE row of chips that
// slides sideways (a fade shows where more is hidden). Unless the fence names a view, a phone starts on One when all the
// columns would not fit; All keeps the matrix scrolling inside its own box with the criterion column fixed. A legend under
// the table names every symbol used (tick, cross, half, star, note, bar, dash). Every element is a React element: no HTML
// string reaches the page.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { usePopover } from "../kit/view";
import type { PartViewProps } from "../types";
import { cssWord } from "../../safety";
import { dataMeasure } from "../../engine/charts/data-type";
import type { Cell, CompareData, CompareMatrix, Row } from "./part";

/** the part's own words (the renderer's shared words come from `ui`) */
const W = {
  noData: "No data", yes: "Yes", no: "No", partial: "Partial", good: "Good", warn: "Warn", bad: "Bad", comparison: "Comparison", scrolls: "scrolls sideways when wide",
  criterion: "Criterion", pick: "Our pick", best: "best", most: "most", lower: "lower is better", bestRow: "Best in this row", hint: "↔ Swipe the matrix to see all of it",
  view: "How to show the options", all: "All", one: "One", allLong: "All options at once", oneLong: "One option at a time", options: "Options", cannot: "This comparison cannot be drawn:",
  legend: "What the marks mean", note: "Note: tap or hover", bar: "Bar: the number",
};
const word = (k: string) => (W as Record<string, string>)[k] ?? k;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** the stage width under which the matrix is narrow */
export const COMPARE_NARROW = 560;
/** p21k: the width the full matrix needs: the criteria column (its longest name in one line, never under 120 px) and 112 px for each option: a phone narrower than this opens on one option at a time */
export function compareNeed(c: CompareMatrix): number {
  const crit = Math.max(120, ...c.rows.map((r) => Math.ceil(dataMeasure(r.name, "chip")) + 20));
  return crit + c.options.length * 112 + 2;
}

const Icon = ({ kind }: { kind: "yes" | "no" | "partial" }) => (
  <svg className="cmp-ico" data-k={kind} viewBox="0 0 16 16" aria-hidden="true" focusable="false">
    <circle cx="8" cy="8" r="7" fill="currentColor" opacity=".16" />
    {kind === "yes" && <path d="M4.6 8.4 7 10.8l4.4-5" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />}
    {kind === "no" && <path d="M5.4 5.4l5.2 5.2M10.6 5.4l-5.2 5.2" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />}
    {kind === "partial" && <path d="M8 3.2a4.8 4.8 0 0 1 0 9.6z" fill="currentColor" />}
  </svg>
);

function barPct(row: Row, c: Cell): number {
  if (c.num == null) return 0;
  let lo: number, hi: number;
  if (row.scale) { lo = row.scale[0]; hi = row.scale[1]; }
  else { lo = 0; hi = 1e-9; for (const x of row.cells) if (x.num != null) { if (x.num < lo) lo = x.num; if (x.num > hi) hi = x.num; } }
  return hi === lo ? 100 : Math.max(4, Math.min(100, ((c.num - lo) / (hi - lo)) * 100));
}

function Value({ row, cell }: { row: Row; cell: Cell }) {
  if (cell.kind === "none") return <span className="cmp-v cmp-none" data-v="none"><span aria-hidden="true">–</span><span className="cmp-sr">{W.noData}</span></span>;
  if (cell.kind === "bool") return <span className="cmp-v cmp-bool" data-v={cell.text}><Icon kind={cell.text as "yes"} /><span>{word(cell.text)}</span></span>;
  if (cell.kind === "tone") return <span className="cmp-v cmp-tone" data-v={cell.text}><span className="cmp-chip">{word(cell.text)}</span></span>;
  if (cell.kind === "score") return <span className="cmp-v cmp-score"><span className="cmp-num">{cell.text}</span><span className="cmp-bar" aria-hidden="true"><i style={{ width: `${barPct(row, cell)}%` }} /></span></span>;
  return <span className="cmp-v cmp-word">{cell.text}</span>;
}

/** the symbols this comparison uses, in the order they read; a symbol it never uses has no line */
function legendOf(c: CompareMatrix): string[] {
  const used = new Set<string>();
  for (const r of c.rows) {
    if (r.kind === "score") used.add("bar");
    for (const cell of r.cells) {
      if (cell.kind === "bool") used.add(cell.text);
      else if (cell.kind === "none") used.add("none");
      if (cell.note) used.add("note");
    }
    if (c.winner && r.best.length) used.add("best");
  }
  return ["yes", "partial", "no", "best", "bar", "note", "none"].filter((k) => used.has(k));
}
function Legend({ compare }: { compare: CompareMatrix }) {
  const keys = legendOf(compare);
  if (!keys.length) return null;
  const mark = (k: string) => k === "yes" || k === "no" || k === "partial" ? <Icon kind={k} />
    : k === "best" ? <span className="cmp-star"><svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M8 1.6l1.9 4.1 4.5.5-3.3 3.1.9 4.4L8 11.5l-4 2.2.9-4.4L1.6 6.2l4.5-.5z" fill="currentColor" /></svg></span>
    : k === "bar" ? <span className="cmp-bar-key" aria-hidden="true"><i /></span>
    : k === "note" ? <span className="cmp-i" aria-hidden="true">i</span>
    : <span className="cmp-none-key" aria-hidden="true">–</span>;
  const words: Record<string, string> = { yes: W.yes, partial: W.partial, no: W.no, best: W.bestRow, bar: W.bar, note: W.note, none: W.noData };
  return (
    <ul className="cmp-legend" aria-label={W.legend} data-dh-slot="legend">
      {keys.map((k) => <li key={k} data-k={k}>{mark(k)}<span>{words[k]}</span></li>)}
    </ul>
  );
}

export default function CompareView({ data, ui, stage }: PartViewProps<CompareData>) {
  const host = useRef<HTMLDivElement>(null), scroller = useRef<HTMLDivElement>(null);
  const compare = data.compare;
  // the reader's own pick (null until they press All or One), then the fence's view=, then the phone's own choice
  const [picked, setPicked] = useState<"table" | "single" | null>(null);
  const [opt, setOpt] = useState(compare && compare.pick >= 0 ? compare.pick : 0);
  const [edge, setEdge] = useState<"none" | "start" | "mid" | "end">("none");
  const [more, setMore] = useState<"" | "l" | "r" | "lr">("");   // the chip row: where more options are out of sight
  const tabs = useRef<HTMLDivElement>(null), holdRef = useRef<HTMLDivElement>(null);
  const pop = usePopover(host, ui.close);
  const narrow = stage.width > 0 && stage.width < COMPARE_NARROW;
  // p21k: whether the full matrix fits a phone is a pure function (the width its columns need against the width it has), the same on the server and in the browser
  const need = compare ? compareNeed(compare) : 0, overflows = narrow && need > stage.width;
  const view = picked ?? (compare?.viewSet ? compare.view : overflows ? "single" : "table");
  const single = view === "single" && narrow;
  useEffect(() => { holdRef.current?.toggleAttribute("inert", !single); });   // (the chips are out of the tab order while their row has no room)
  const full = useRef(true);
  full.current = !single;
  const measure = useCallback(() => {
    const s = scroller.current;
    if (s) {
      const max = s.scrollWidth - s.clientWidth;
      setEdge(max < 3 ? "none" : s.scrollLeft < 3 ? "start" : s.scrollLeft > max - 3 ? "end" : "mid");
    }
  }, []);
  const measureTabs = useCallback(() => {
    const t = tabs.current;
    if (t) { const max = t.scrollWidth - t.clientWidth; setMore(max < 3 ? "" : t.scrollLeft < 3 ? "r" : t.scrollLeft > max - 3 ? "l" : "lr"); }
  }, []);
  useEffect(() => {
    measure();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    if (ro && scroller.current) ro.observe(scroller.current);
    return () => ro?.disconnect();
  }, [measure, single, view, stage.width]);
  // the chip row: bring the chosen option into view (sideways only: the page never jumps) and keep the fades current
  useEffect(() => {
    const t = tabs.current;
    if (!single || !t) { setMore(""); return; }
    const on = t.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (on) { const left = on.offsetLeft - (t.clientWidth - on.offsetWidth) / 2; t.scrollTo({ left: Math.max(0, left), behavior: stage.motion === "off" ? "auto" : "smooth" }); }
    measureTabs();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measureTabs) : null;
    ro?.observe(t);
    // the row hides its scrollbar, so a mouse wheel (which only turns up and down) slides it sideways while it has room to move (pass 19, S20);
    // at either end the wheel goes to the page again. Not passive, because it must be able to stop the page's own scroll.
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.deltaX !== 0 || e.deltaY === 0 || t.scrollWidth <= t.clientWidth) return;
      const before = t.scrollLeft; t.scrollLeft = before + (e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY);
      if (t.scrollLeft !== before) e.preventDefault();
    };
    t.addEventListener("wheel", wheel, { passive: false });
    return () => { ro?.disconnect(); t.removeEventListener("wheel", wheel); };
  }, [single, opt, measureTabs, stage.width, stage.motion]);
  if (!compare || data.errors.length) return <div className="cmp"><div className="cw-error">{W.cannot} {data.errors[0]?.msg ?? "it has no options"}</div></div>;
  const { options, rows } = compare;
  const cols = single ? [opt] : options.map((_, i) => i);
  const wins = (i: number) => compare.winner && compare.wins[i] > 0;
  const optStyle = (colour: string) => (colour ? ({ ["--compare-opt" as string]: `var(--${cssWord(colour, "acc")})` } as React.CSSProperties) : undefined);
  const label = `${data.title || W.comparison} (${W.scrolls})`;
  return (
    <div className="cmp dh-pop-host" ref={host} data-view={single ? "single" : "table"} data-narrow={narrow ? "1" : undefined} data-edge={edge}>
      {data.title && <div className="cmp-title" data-dh-slot="title">{data.title}</div>}
      {options.length > 1 && (   // p21k: drawn on the server and in the first client render for every width; CSS (style.css: container query) shows it under COMPARE_NARROW
        <div className="cmp-ctls">
          <SelectorRow className="cmp-switch dh-pill" role="group" aria-label={W.view} data-dh-slot="switch">
            <button className="dh-control" type="button" aria-pressed={!single} aria-label={W.allLong} title={W.allLong} onClick={() => setPicked("table")}>{W.all}</button>
            <button className="dh-control" type="button" aria-pressed={single} aria-label={W.oneLong} title={W.oneLong} onClick={() => setPicked("single")}>{W.one}</button>
          </SelectorRow>
          <div className="cmp-tabs-hold" data-off={(picked ?? (compare?.viewSet ? compare.view : null)) === "table" ? "" : undefined} ref={holdRef} style={{ ["--cmp-need" as string]: `${(picked ?? (compare?.viewSet ? compare.view : null)) === "single" ? 99999 : need}px` }}>
            <SelectorRow className="cmp-tabs" role="group" aria-label={W.options} data-dh-slot="tabs" rowRef={tabs} data-more={more || undefined} onScroll={measureTabs}>
              {options.map((o, i) => <button className="dh-control" type="button" key={i} aria-pressed={i === opt} data-c={o.colour || undefined} onClick={() => setOpt(i)} style={optStyle(o.colour)}>{o.name}</button>)}
            </SelectorRow>
          </div>
        </div>
      )}
      <div className="cmp-wrap">
        <div className="cmp-scroll" ref={scroller} tabIndex={0} role="region" aria-label={label} onScroll={measure} data-dh-slot="scroll">
          <table className="cmp-table" data-dh-slot="table">
            <thead>
              <tr>
                <th scope="col" className="cmp-corner"><span className="cmp-sr">{W.criterion}</span></th>
                {cols.map((i) => {
                  const o = options[i];
                  return (
                    <th scope="col" key={i} className="cmp-opt" data-pick={compare.pick === i ? "1" : undefined} data-most={compare.winner && compare.mostWins === i ? "1" : undefined} data-c={o.colour || undefined} style={optStyle(o.colour)}>
                      {compare.pick === i && <span className="cmp-flag" data-dh-slot="pick">{W.pick}</span>}
                      <span className="cmp-opt-name">{o.name}</span>
                      {wins(i) && <span className="cmp-wins" data-dh-slot="wins">{compare.wins[i]} {W.best}{compare.mostWins === i ? ` · ${W.most}` : ""}</span>}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri} data-kind={r.kind}>
                  <th scope="row" className="cmp-crit">{r.name}{r.lower && <span className="cmp-lower"> {W.lower}</span>}</th>
                  {cols.map((i) => {
                    const c = r.cells[i], best = compare.winner && r.best.includes(i);
                    const inner = (<><Value row={r} cell={c} />{best && <span className="cmp-star" data-dh-slot="best" title={W.bestRow}><svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M8 1.6l1.9 4.1 4.5.5-3.3 3.1.9 4.4L8 11.5l-4 2.2.9-4.4L1.6 6.2l4.5-.5z" fill="currentColor" /></svg><span className="cmp-sr">{W.bestRow}</span></span>}</>);
                    return (
                      <td key={i} data-best={best ? "1" : undefined} data-pick={compare.pick === i ? "1" : undefined} data-v={c.text}>
                        {c.note ? (
                          <button type="button" className="cmp-note" aria-label={`${options[i].name}, ${r.name}: ${c.text}. ${c.note}`} {...pop.bind(`${ri}:${i}`, { title: `${r.name} · ${options[i].name}`, meta: c.text === "–" ? undefined : cap(c.text), text: c.note })}>{inner}<span className="cmp-i" aria-hidden="true">i</span></button>
                        ) : <div className="cmp-cell">{inner}</div>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {narrow && edge !== "none" && !single && <div className="cmp-hint" aria-hidden="true">{W.hint}</div>}
      {compare.legend && <Legend compare={compare} />}
      {pop.node}
    </div>
  );
}
