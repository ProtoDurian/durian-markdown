import { SelectorRow } from "../parts/kit/selector";
// The prose containers: :::tabs, :::accordion, :::columns and :::human. Their content is any blocks, drawn by the same renderer.
import React, { useEffect, useRef, useState } from "react";
import { Blocks } from "./document";
import { useDh } from "./context";
import type { TabsBlock, AccordionBlock, ColumnsBlock, HumanBlock } from "../types";

export function TabsPart({ block }: { block: TabsBlock }) {
  const [i, setI] = useState(0);
  const tabs = block.items;
  const go = (k: number, focus: boolean) => { const n = (k + tabs.length) % tabs.length; setI(n); if (focus && typeof document !== "undefined") document.getElementById(`${tabs[n].id}-t`)?.focus(); };
  return (
    <div className="tabs">
      <SelectorRow className="tab-bar" role="tablist">
        {tabs.map((t, k) => (
          <button className="dh-control" key={k} type="button" role="tab" id={`${t.id}-t`} aria-controls={`${t.id}-p`} aria-selected={k === i} tabIndex={k === i ? 0 : -1}
            onClick={() => setI(k)} onKeyDown={(e) => { if (e.key === "ArrowRight") { go(i + 1, true); e.preventDefault(); } if (e.key === "ArrowLeft") { go(i - 1, true); e.preventDefault(); } }}>{t.title}</button>
        ))}
      </SelectorRow>
      {tabs.map((t, k) => <div key={k} role="tabpanel" className="tab-panel" id={`${t.id}-p`} aria-labelledby={`${t.id}-t`} data-title={t.title} hidden={k !== i}><Blocks blocks={t.body} /></div>)}
    </div>
  );
}
/** Print (SPEC 4.1): a sheet cannot be clicked, so every row prints open. base.css opens them for print where the
 * browser has ::details-content; elsewhere the rows the reader left closed open on beforeprint and close again after. */
function usePrintOpen(ref: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const el = ref.current; if (!el || typeof window === "undefined") return;
    let opened: HTMLDetailsElement[] = [];
    const before = () => { opened = [...el.querySelectorAll<HTMLDetailsElement>(":scope > details:not([open])")]; for (const d of opened) d.open = true; };
    const after = () => { for (const d of opened) d.open = false; opened = []; };
    window.addEventListener("beforeprint", before); window.addEventListener("afterprint", after);
    return () => { window.removeEventListener("beforeprint", before); window.removeEventListener("afterprint", after); };
  }, [ref]);
}
export function AccordionPart({ block }: { block: AccordionBlock }) {
  const ref = useRef<HTMLDivElement>(null);
  usePrintOpen(ref);
  return <div className="accordion" ref={ref}>{block.items.map((it, k) => <details key={k} className="acc-item" id={it.id}><summary>{it.title}</summary><div className="acc-body"><Blocks blocks={it.body} /></div></details>)}</div>;
}
/** Free content side by side. base.css stacks the columns in order when the box is narrow (a phone), so the grid's
 *  template is the only style here: the author's shares as whole numbers (columnWidths checked them). */
export function ColumnsPart({ block }: { block: ColumnsBlock }) {
  const n = block.items.length;
  const even = block.widths.every((w) => w === block.widths[0]);
  const l = block.layout;
  const style: Record<string, string> = {};
  if (!even) style.gridTemplateColumns = block.widths.map((w) => `minmax(0, ${Math.max(1, Math.min(9, Math.round(w)))}fr)`).join(" ");
  // the author's gap=, align=, justify=, min= and max= (0.11.0): CSS grid words. min= wraps by itself (auto-fit); max= caps a column's width.
  const size = (v: string) => (/^[1-9]\d{0,2}(px|rem|ch)$/.test(v) ? v : "");
  const min = l?.min ? size(l.min) : "", max = l?.max ? size(l.max) : "";
  if (min) style.gridTemplateColumns = `repeat(auto-fit, minmax(min(100%, ${min}), ${max || "1fr"}))`;
  else if (max) style.gridTemplateColumns = `repeat(${Math.min(n, 4)}, minmax(0, ${max}))`;
  if (l?.gap !== undefined) { const g = l.gap === "none" ? "0px" : l.gap === "small" ? "12px" : l.gap === "large" ? "56px" : l.gap === "medium" ? "" : /^\d{1,2}$/.test(l.gap) ? `${l.gap}px` : ""; if (g) { style["--cols-gap"] = g; style["--cols-stack-gap"] = g; } }
  if (l?.align) style.alignItems = l.align === "start" || l.align === "end" ? `flex-${l.align}` : l.align;
  if (l?.justify) style.justifyContent = l.justify === "between" ? "space-between" : l.justify === "start" || l.justify === "end" ? `flex-${l.justify}` : l.justify;
  return (
    <div className="columns" data-n={Math.min(n, 4)} data-flow={min ? "wrap" : undefined} data-wrap={l?.wrap === "no" ? "no" : undefined}>
      <div className="cols" style={Object.keys(style).length ? (style as React.CSSProperties) : undefined}>
        {block.items.map((it, k) => <div key={k} className="column"><Blocks blocks={it.body} /></div>)}
      </div>
    </div>
  );
}
export function HumanPart({ block }: { block: HumanBlock }) {
  const { ui, llmPeek } = useDh();
  return (
    <section className="human" id={block.id ?? undefined}>
      <div className="human-tag"><span className="human-chip">{ui.forPeople}</span><span>{block.llm ? ui.llmShort : ui.llmSkips}</span></div>
      <Blocks blocks={block.body} />
      {block.llm && llmPeek ? <details className="llm-peek"><summary>{ui.llmInstead}</summary><pre className="pane-llm">{block.llm}</pre></details> : null}
    </section>
  );
}
