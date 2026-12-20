// The one hover card of every folder part (from the chart family's, DESIGN 2.3): a title line, an optional meta line, the
// text, at most two actions. It opens on hover (after a short wait), on focus, and on tap or Enter; Esc or a tap outside
// closes it. In a narrow part it is a sheet at the bottom of the part. Tokens --pop-*; slot data-dh-slot="popover".
import React, { useCallback, useEffect, useLayoutEffect as useLayoutEffectDom, useRef, useState } from "react";
import { inOtherDocument } from "../../react/document-popover";

/** one line of a card (p21g): a colour dot (a role: c1..c8, acc, good, bad, warn), the name left, the value right (tabular numbers) */
export type PopRow = { label: string; value: string; role?: string };
const dotColour = (r?: string): string | undefined => (r ? (/^c[1-8]$/.test(r) || r === "good" || r === "bad" || r === "warn" ? `var(--${r})` : r === "acc" || r === "accent" ? "var(--acc)" : r === "muted" ? "var(--faint)" : undefined) : undefined);
export type PopData = { title: string; /** rows replace the text: a series at this place, a slice (`lead`: the first row carries the title, so no title line) */ rows?: PopRow[]; lead?: boolean; meta?: string; text?: React.ReactNode; actions?: { label: string; href?: string; copy?: string; run?: () => void }[];
  /** p21e: the card points at the spot pressed (a chart's slice), which it must not cover: a narrow part's sheet goes to the top of the part when that spot is in its lower half */ keepClear?: boolean };
const useLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffectDom; // (no warning while a page renders on the server)
type Open = { id: string; data: PopData; x: number; y: number; w: number; h: number } | null;

/** when a finger or pen last pressed anywhere on the page (one listener for every card): a tap on a note pin, which opens its own tooltip
 *  and not this card, is followed by WebKit's compatibility mouse events too (p21e: the card of the sunburst arc under the pin opened) */
let touchedAt = 0, watching = false;
const watchTouches = (): void => {
  if (watching || typeof document === "undefined") return;
  watching = true;
  document.addEventListener("pointerdown", (e) => { if (e.pointerType !== "mouse") touchedAt = Date.now(); }, true);
};

/** `host` is the part's own box (position: relative); the card sits inside it */
export function usePopover(host: React.RefObject<HTMLElement | null>, closeLabel = "Close") {
  const [open, setOpen] = useState<Open>(null);
  const [cw, setCw] = useState(0); // the card's own width (it is as wide as its words, up to --tip-max-w): the spot is worked out from it before the first paint
  const timer = useRef<number>(0);
  const card = useRef<HTMLDivElement>(null);
  const openId = useRef<string | null>(null);
  const openedAt = useRef(0);
  const pressAt = useRef(0); // when a pointer last pressed a thing that opens the card
  // when a finger or pen last pressed: WebKit then sends compatibility mouse events (pointerType "mouse", no mouse there) to what lies under
  // the finger's path, and a "hover" from one swapped the card to a neighbour (p21e, a doughnut's inner ring); a mouse hover within 1 s is not one
  const touchAt = useRef(0);
  const hovering = (e: React.PointerEvent) => e.pointerType === "mouse" && Date.now() - Math.max(touchAt.current, touchedAt) > 1000;
  useEffect(watchTouches, []);
  openId.current = open?.id ?? null;
  const clear = () => { clearTimeout(timer.current); };
  const show = useCallback((id: string, data: PopData, anchor: Element) => {
    const hb = host.current?.getBoundingClientRect(), ab = anchor.getBoundingClientRect();
    if (!hb) return;
    openedAt.current = Date.now();
    setOpen({ id, data, x: ab.left - hb.left + ab.width / 2, y: ab.top - hb.top, w: hb.width, h: hb.height });
  }, [host]);
  const showAt = useCallback((id: string, data: PopData, at: {x:number;y:number}) => {
    const box = host.current?.getBoundingClientRect(); if (!box) return;
    openedAt.current = Date.now(); setOpen({id,data,...at,w:box.width,h:box.height});
  },[host]);
  const hide = useCallback(() => { clear(); setOpen(null); }, []);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !inOtherDocument(host.current, e.target)) { hide(); } };
    const down = (e: PointerEvent) => { const t = e.target as Node; if (inOtherDocument(host.current, e.target) || card.current?.contains(t)) return; if ((t as Element).closest?.("[data-pop-id]")) return; hide(); };
    document.addEventListener("keydown", key); document.addEventListener("pointerdown", down, true);
    return () => { document.removeEventListener("keydown", key); document.removeEventListener("pointerdown", down, true); };
  }, [open?.id, hide]);
  useEffect(() => () => clear(), []);
  useLayoutEffect(() => { const w = card.current?.offsetWidth ?? 0; if (open && w && w !== cw) setCw(w); });
  /** props for the thing that opens the card */
  const bind = (id: string, data: PopData, at?: {x:number;y:number}) => ({
    "data-pop-id": id,
    "aria-expanded": open?.id === id,
    onPointerEnter: (e: React.PointerEvent) => { if (!hovering(e)) return; clear(); const el = e.currentTarget; timer.current = window.setTimeout(() => at ? showAt(id,data,at) : show(id, data, el), 150); },
    onPointerLeave: (e: React.PointerEvent) => { if (!hovering(e)) return; clear(); timer.current = window.setTimeout(() => { if (openId.current === id) hide(); }, 160); },
    onFocus: (e: React.FocusEvent) => at ? showAt(id,data,at) : show(id, data, e.currentTarget),
    onBlur: (e: React.FocusEvent) => { const to = e.relatedTarget as Node | null; if (to && card.current?.contains(to)) return; if (openId.current === id) hide(); },
    onPointerDown: (e: React.PointerEvent) => { pressAt.current = Date.now(); if (e.pointerType !== "mouse") touchAt.current = pressAt.current; },
    // A click that ends the tap whose focus just opened the card keeps it open, however long the press took (a browser
    // may focus at the press and click at the release, 800 ms later in WebKit). Otherwise a click on the open card's own
    // thing closes it; a keyboard click (detail 0) keeps the 500 ms rule.
    onClick: (e: React.MouseEvent) => {
      if (openId.current === id) {
        const samePress = e.detail > 0 && pressAt.current > 0 && openedAt.current >= pressAt.current;
        if (samePress || Date.now() - openedAt.current <= 500) return;
        hide(); return;
      }
      if (at) showAt(id, data, at); else show(id, data, e.currentTarget);
    },
  });
  const phone = typeof window !== "undefined" && open ? open.w < 560 : false;
  const node = open ? (
    <div ref={card} className={`dh-pop${phone ? " dh-pop-sheet" : ""}${phone && open.data.keepClear && open.y > open.h / 2 ? " dh-pop-sheet-top" : ""}`} data-dh-slot="popover" role="group" aria-label={open.data.title}
      data-side={phone ? undefined : open.y > 130 ? "above" : "below"} style={phone ? undefined : placed(open, cw)}
      onPointerEnter={() => clear()} onPointerLeave={(e) => { if (hovering(e)) { clear(); timer.current = window.setTimeout(hide, 160); } }}>
      <div className={`dh-pop-title${open.data.lead ? " dh-pop-title-sr" : ""}`}>{open.data.title}</div>
      {open.data.meta && <div className="dh-pop-meta">{open.data.meta}</div>}
      {open.data.rows?.length ? <PopRows rows={open.data.rows} lead={open.data.lead} /> : open.data.text && <div className="dh-pop-text">{open.data.text}</div>}
      {(open.data.actions?.length || phone) ? (
        <div className="dh-pop-actions">
          {open.data.actions?.slice(0, 2).map((a, k) => a.href ? <a key={k} className="dh-pop-act" href={a.href}>{a.label}</a> : <button key={k} type="button" className="dh-pop-act" onClick={() => { if (a.run) { a.run(); return; } try { navigator.clipboard?.writeText(a.copy ?? a.label); } catch {} }}>{a.label}</button>)}
          {phone && <button type="button" className="dh-pop-act dh-pop-close" onClick={hide}>{closeLabel}</button>}
        </div>
      ) : null}
    </div>
  ) : null;
  return { bind, node, hide, showAt, openId: open?.id ?? null };
}
/** the rows of a card: dot, name, value (one grid, so the values line up on the right) */
export function PopRows({ rows, lead }: { rows: PopRow[]; lead?: boolean }) {
  return (
    <div className="dh-pop-rows" data-dh-slot="popover-rows">
      {rows.map((r, k) => { const c = dotColour(r.role); return (
        <div key={k} className="dh-pop-row"><i className="dh-pop-dot" aria-hidden="true" style={c ? { background: c } : undefined} data-none={c ? undefined : ""} /><span className="dh-pop-lbl" aria-hidden={lead || undefined}>{r.label}</span><b className="dh-pop-val">{r.value}</b></div>
      ); })}
    </div>
  );
}
const CARD_W = 280;
function placed(o: NonNullable<Open>, cw: number): React.CSSProperties {
  const w = Math.min(cw || CARD_W, o.w - 16);
  const left = Math.max(8, Math.min(o.w - w - 8, o.x - w / 2));
  // above the anchor when there is room, else below it
  const above = o.y > 130;
  const arrow = { "--tip-arrow-x": `${Math.max(16, Math.min(w - 16, o.x - left))}px` } as React.CSSProperties; // the arrow stays on the card and points at the anchor
  return above ? { left, bottom: o.h - o.y + 10, ...arrow } : { left, top: o.y + 34, ...arrow };
}
