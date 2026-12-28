// A citation mark in the text (format version 11): `(Smith & Lee, 2020)` or `[1]`, each cite a button. Hover (after a short wait, mouse
// only), focus-and-Enter or a tap opens one card with the entry (title line, the formatted reference, "Open source" and Copy). Esc or a
// tap outside closes it and gives the focus back; Tab goes into the card and back. On a phone the card is a sheet at the bottom.
// The card is drawn into the document's own root (so its stylesheet reaches it), by a portal, only after a reader opened it.
import React, { useCallback, useEffect, useLayoutEffect as useLayoutEffectDom, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { openDocumentPopover, forgetDocumentPopover, inOtherDocument } from "../../react/document-popover";
import type { InlineViewProps } from "../inline";
import type { CiteMark, CiteUse } from "./inline";
import { useDh } from "../../react/context";
import { applyUrlPolicy } from "../../safety";

/** the part's own words */
const W = { open: "Open source", copy: "Copy", copied: "Copied", failed: "Copy failed", entry: "Reference" };
const SHEET_W = 640, HOVER_MS = 150, LEAVE_MS = 250;
/** the page's own bars that stay on screen (a fixed or sticky header or nav at the top, a bar at the bottom): a sheet keeps clear of them like of a control */
function chromeInsets(): { top: number; bottom: number } {
  let top = 0, bottom = 0;
  const seen = (e: Element, depth: number) => {
    if (depth > 3 || e.closest(".dh-pop")) return;
    const cs = getComputedStyle(e);
    if (cs.position === "fixed" || cs.position === "sticky") {
      const r = e.getBoundingClientRect();
      if (r.width >= window.innerWidth * 0.5 && r.height > 0 && r.height < window.innerHeight * 0.3 && cs.display !== "none" && cs.visibility !== "hidden") {
        if (r.top < window.innerHeight * 0.25 && r.bottom > 0) top = Math.max(top, r.bottom);
        else if (r.bottom > window.innerHeight * 0.75 && r.top < window.innerHeight) bottom = Math.max(bottom, window.innerHeight - r.top);
      }
    }
    for (const c of Array.from(e.children)) seen(c, depth + 1);
  };
  for (const c of Array.from(document.body.children)) seen(c, 1);
  return { top, bottom };
}

function Mark({ use, shown }: { use: CiteUse; shown: string }) {
  const { urlPolicy } = useDh(), link = (h: string) => applyUrlPolicy(h, "link", urlPolicy);   // a reference's link goes through the host's urlPolicy like every other link
  const mark = useRef<HTMLButtonElement>(null), card = useRef<HTMLDivElement>(null), timer = useRef(0), leave = useRef(0);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | "sheet" | "sheet-top" | null>(null);
  const [inset, setInset] = useState({ top: 0, bottom: 0 }); // the page's own bars (a header, a nav) the sheet stays clear of // null: not placed yet (the card is measured as it will be drawn, compact, not as the sheet)
  const [copy, setCopy] = useState<string>(W.copy);
  const cardId = `${use.id}-card`;
  const skipFocus = useRef(false);
  const noteId = `cite:${use.id.slice(0, -`cite-${use.key}-${use.n}`.length)}ref-${use.key}`;
  const close = useCallback(() => { clearTimeout(timer.current); clearTimeout(leave.current); setOpen(false); setPos(null); }, []);
  const place = useCallback(() => {
    const m = mark.current, c = card.current;
    if (!m || !c) return;
    if (window.innerWidth <= SHEET_W) {
      // a phone's sheet goes to the side of the screen that covers neither the tapped mark nor the entry it points to (that entry's words are what the card says)
      const h = c.offsetHeight, boxes = [m, document.querySelector<HTMLElement>(`[data-note-id="${noteId}"]:not([data-note-mark])`)].filter(Boolean).map((e) => e!.getBoundingClientRect()).filter((r) => r.width && r.bottom > 0 && r.top < window.innerHeight);
      const over = (top: number) => boxes.reduce((a, r) => a + Math.max(0, Math.min(top + h, r.bottom) - Math.max(top, r.top)), 0);
      const ci = chromeInsets(), topAt = ci.top + 8, bottomAt = window.innerHeight - 8 - ci.bottom - h;
      setInset((p) => (p.top === ci.top && p.bottom === ci.bottom ? p : ci));
      // the top is the second choice: the bottom, unless the mark or its entry is there (a top sheet starts under the page's header and nav)
      setPos((p) => p === "sheet" || p === "sheet-top" ? p : over(bottomAt) > 0 && over(topAt) < over(bottomAt) ? "sheet-top" : "sheet"); return; // chosen once, when it opens (a scroll never flips it)
    }
    // Both phone sheet positions wrap differently. Commit the hidden compact card before measuring desktop placement.
    if (c.classList.contains("dh-pop-sheet")) { setPos(null); return; }
    const r = m.getBoundingClientRect(), w = c.offsetWidth, h = c.offsetHeight;
    const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
    const below = r.bottom + 8 + h <= window.innerHeight || r.top - 8 - h < 0;
    setPos({ left, top: below ? r.bottom + 8 : r.top - 8 - h });
  }, []);
  const show = useCallback(() => { clearTimeout(leave.current); openDocumentPopover(mark.current, close); setOpen(true); }, [close]);
  useLayoutEffect(() => { if (open) place(); }, [open, pos === "sheet" || pos === "sheet-top", place]);
  useEffect(() => {
    if (!open) return;
    const owner = mark.current;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !inOtherDocument(mark.current, e.target)) { close(); if (document.activeElement !== mark.current) { skipFocus.current = true; mark.current?.focus(); } } };
    const down = (e: PointerEvent) => { const t = e.target as Node; if (inOtherDocument(mark.current, e.target)) return; if (card.current?.contains(t) || mark.current?.contains(t)) return; close(); };
    const move = () => place();
    document.addEventListener("keydown", key); document.addEventListener("pointerdown", down, true);
    window.addEventListener("resize", move); window.addEventListener("scroll", move, true);
    return () => { document.removeEventListener("keydown", key); document.removeEventListener("pointerdown", down, true); window.removeEventListener("resize", move); window.removeEventListener("scroll", move, true); forgetDocumentPopover(owner, close); };
  }, [open, close, place]);
  useEffect(() => () => { clearTimeout(timer.current); clearTimeout(leave.current); }, []);
  const host = typeof document !== "undefined" && open ? (mark.current?.closest(".dh-doc") ?? document.body) : null;
  const copyIt = async () => {
    try { await navigator.clipboard.writeText(use.card.plain); setCopy(W.copied); } catch { setCopy(W.failed); }
    window.setTimeout(() => setCopy(W.copy), 1500);
  };
  const cardKeys = (e: React.KeyboardEvent) => {
    if (e.key !== "Tab") return;
    const items = [...(card.current?.querySelectorAll<HTMLElement>("a, button") ?? [])], i = items.indexOf(document.activeElement as HTMLElement);
    if ((e.shiftKey && i <= 0) || (!e.shiftKey && i === items.length - 1)) { e.preventDefault(); mark.current?.focus(); }
  };
  return (
    <>
      <button ref={mark} type="button" id={use.id} className="cite-mark" data-cite={use.key} data-dh-slot="cite" aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? cardId : undefined}
        data-note-id={noteId} data-note-mark="" data-note-passive="" aria-label={`Reference ${shown}`} aria-describedby={noteId.slice(5)}
        onPointerEnter={(e) => { if (e.pointerType === "touch") return; clearTimeout(timer.current); timer.current = window.setTimeout(show, HOVER_MS); }}
        onPointerLeave={() => { clearTimeout(timer.current); leave.current = window.setTimeout(() => { if (!card.current?.matches(":hover")) close(); }, LEAVE_MS); }}
        onFocus={() => { if (skipFocus.current) { skipFocus.current = false; return; } show(); }}
        onBlur={(e) => { if (!card.current?.contains(e.relatedTarget as Node | null)) close(); }}
        onClick={show}
        onKeyDown={(e) => { if (e.key === "Tab" && !e.shiftKey && open) { const first = card.current?.querySelector<HTMLElement>("a, button"); if (first) { e.preventDefault(); first.focus(); } } }}>{shown}</button>
      {host && createPortal(
        <div ref={card} id={cardId} className={`dh-pop cite-card${pos === "sheet" || pos === "sheet-top" ? " dh-pop-sheet" : ""}`} role="dialog" aria-label={W.entry} data-dh-slot="popover"
          style={pos === "sheet" ? { position: "fixed", bottom: `max(${inset.bottom + 8}px, env(safe-area-inset-bottom))` } : pos === "sheet-top" ? { position: "fixed", top: inset.top + 8, bottom: "auto" } : pos ? { position: "fixed", left: pos.left, top: pos.top } : { position: "fixed", left: 0, top: 0, visibility: "hidden" }}
          onKeyDown={cardKeys} onPointerEnter={() => clearTimeout(leave.current)}
          onPointerLeave={(e) => { if (e.pointerType !== "touch") leave.current = window.setTimeout(close, LEAVE_MS); }}>
          <div className="dh-pop-title is-muted">{shown}</div>
          <p className="dh-pop-text cite-entry">{use.card.segs.map((s, k) => (s.href && link(s.href) ? <a key={k} href={link(s.href)!} rel="noreferrer">{s.t}</a> : s.href ? <span key={k} className="dh-link-off">{s.t}</span> : s.i ? <i key={k}>{s.t}</i> : <React.Fragment key={k}>{s.t}</React.Fragment>))}</p>
          <div className="dh-pop-actions">
            {use.card.link && link(use.card.link) && <a href={link(use.card.link)!} className="dh-pop-act" rel="noreferrer">{W.open}</a>}
            <button type="button" className="dh-pop-act" onClick={copyIt}>{copy}</button>
          </div>
        </div>, host)}
    </>
  );
}

const useLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffectDom; // (no warning while a page renders on the server)
export default function ReferencesInline({ data, text }: InlineViewProps<CiteMark>) {
  if (!data.cites.length) return <>{text}</>;
  // numbered (the default): each mark is its own short button, "[1]", the brackets inside the button so the tap area is wider; apa and chicago keep the parentheses
  const num = data.style === "ieee";
  const marks = data.cites.map((c, k) => <React.Fragment key={c.id}>{k > 0 && (num ? " " : "; ")}<Mark use={c} shown={num ? `[${c.label}]` : c.label} /></React.Fragment>);
  return <span className="cite" data-dh-slot="cite-group">{num ? null : "("}{marks}{num ? null : ")"}</span>;
}
