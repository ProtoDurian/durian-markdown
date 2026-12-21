// The one hover card of every folder part (from the chart family's, DESIGN 2.3): a title line, an optional meta line, the
// text, at most two actions. It opens on hover (after a short wait), on focus, and on tap or Enter; Esc or a tap outside
// closes it. In a narrow part it is a sheet at the bottom of the part. Tokens --pop-*; slot data-dh-slot="popover".
import React, { useCallback, useEffect, useLayoutEffect as useLayoutEffectDom, useRef, useState } from "react";
import { inOtherDocument } from "../../react/document-popover";

/** one line of a card (p21g): a colour dot (a role: c1..c8, acc, good, bad, warn), the name left, the value right (tabular numbers) */
export type PopRow = { label: string; value: string; role?: string };
const dotColour = (r?: string): string | undefined => (r ? (/^c[1-8]$/.test(r) || r === "good" || r === "bad" || r === "warn" ? `var(--${r})` : r === "acc" || r === "accent" ? "var(--acc)" : r === "muted" ? "var(--faint)" : undefined) : undefined);
export type PopData = { title: string; /** rows replace the text: the numbers of this place, each a dot, a name and a value (a series at this place, a slice's share, a node's size) */ rows?: PopRow[]; /** a muted line under the rows (a hint: "click to open") */ hint?: string; lead?: boolean; meta?: string; text?: React.ReactNode; actions?: { label: string; href?: string; copy?: string; run?: () => void }[];
  /** p21e: the card points at the spot pressed (a chart's slice), which it must not cover: a narrow part's sheet goes to the top of the part when that spot is in its lower half */ keepClear?: boolean };
const useLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffectDom; // (no warning while a page renders on the server)
/** the card's spot, all in the part's box (host) coordinates: `k` the mark it opened from (the card keeps clear of it), `ax, ay` the point it points at (the pointer on a big mark),
 *  `ht` the part's top in the window, `w, h` the part's size */
type Box = { l: number; t: number; r: number; b: number };
type Open = { id: string; data: PopData; k: Box; /** the empty stretches of a wide row, beside the bar and its words (a funnel stage): the card goes there first */ free?: Box[]; ax: number; ay: number; ht: number; w: number; h: number } | null;
/** a wide mark (a row) is mostly empty beside its own drawn parts: the stretches (60 px or more) left between the shapes and words drawn under the mark's key (data-key id or id:...) */
function freeOf(host: HTMLElement, id: string, m: DOMRect, hb: DOMRect): Box[] | undefined {
  if (m.width < 300 || m.height > 140) return undefined;
  const ink: [number, number][] = [];
  for (const e of host.querySelectorAll("[data-key]")) {
    const k = e.getAttribute("data-key") ?? "";
    if (k !== id && !k.startsWith(id + ":")) continue;
    const r = e.getBoundingClientRect();
    if (r.width > 0 && r.bottom >= m.top && r.top <= m.bottom) ink.push([r.left, r.right]); // (a thin leader line from the bar to its numbers counts: a card over it cuts the bar off from its number)
  }
  if (!ink.length) return undefined;
  ink.sort((a, b) => a[0] - b[0]);
  const out: Box[] = []; let at = m.left;
  for (const [l, r] of [...ink, [m.right, m.right] as [number, number]]) { if (l - at >= 60) out.push({ l: at - hb.left, t: m.top - hb.top, r: l - hb.left, b: m.bottom - hb.top }); at = Math.max(at, r); }
  return out.length ? out : undefined;
}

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
  const [chh, setChh] = useState(0); // the card's own height, for the choice of the side that has room
  const [cw, setCw] = useState(0); // the card's own width (it is as wide as its words, up to --tip-max-w): the spot is worked out from it before the first paint
  const timer = useRef<number>(0);
  const card = useRef<HTMLDivElement>(null);
  const openId = useRef<string | null>(null);
  const openedAt = useRef(0);
  const ptr = useRef<{ x: number; y: number } | null>(null); // where the pointer last entered a thing that opens the card (window x and y)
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
    // the mark it opened from (a chart's button, a flame's frame) is what the card keeps clear of; a card pointed at a spot inside it (a slice's middle) still clears the whole mark
    const el = host.current!.querySelector(`[data-pop-id="${id.replace(/["\\]/g, "\\$&")}"]`), mr = el && el !== anchor ? el.getBoundingClientRect() : null, m = mr && mr.width > 0 && mr.height > 0 ? mr : ab;
    const p = ptr.current, onIt = !!p && p.x >= m.left && p.x <= m.right && p.y >= m.top && p.y <= m.bottom;
    const ax = (onIt && m.width > 300 ? p!.x : ab.left + ab.width / 2) - hb.left, ay = (onIt && m.height > 120 ? p!.y : ab.top + ab.height / 2) - hb.top;
    setOpen({ id, data, k: { l: m.left - hb.left, t: m.top - hb.top, r: m.right - hb.left, b: m.bottom - hb.top }, free: freeOf(host.current!, id, m, hb), ax, ay, ht: hb.top, w: hb.width, h: hb.height });
  }, [host]);
  const showAt = useCallback((id: string, data: PopData, at: {x:number;y:number}) => {
    const box = host.current?.getBoundingClientRect(); if (!box) return;
    openedAt.current = Date.now(); setOpen({ id, data, k: { l: at.x - 10, t: at.y - 10, r: at.x + 10, b: at.y + 10 }, ax: at.x, ay: at.y, ht: box.top, w: box.width, h: box.height });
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
  useLayoutEffect(() => { const w = card.current?.offsetWidth ?? 0, h = card.current?.offsetHeight ?? 0; if (open && w && w !== cw) setCw(w); if (open && h && h !== chh) setChh(h); });
  /** props for the thing that opens the card */
  const bind = (id: string, data: PopData, at?: {x:number;y:number}) => ({
    "data-pop-id": id,
    "aria-expanded": open?.id === id,
    onPointerEnter: (e: React.PointerEvent) => { ptr.current = { x: e.clientX, y: e.clientY }; if (!hovering(e)) return; clear(); const el = e.currentTarget; timer.current = window.setTimeout(() => at ? showAt(id,data,at) : show(id, data, el), 150); },
    onPointerLeave: (e: React.PointerEvent) => { if (!hovering(e)) return; clear(); timer.current = window.setTimeout(() => { if (openId.current === id) hide(); }, 160); },
    onFocus: (e: React.FocusEvent) => at ? showAt(id,data,at) : show(id, data, e.currentTarget),
    onBlur: (e: React.FocusEvent) => { const to = e.relatedTarget as Node | null; if (to && card.current?.contains(to)) return; if (openId.current === id) hide(); },
    onPointerDown: (e: React.PointerEvent) => { pressAt.current = Date.now(); if (e.pointerType !== "mouse") touchAt.current = pressAt.current; },
    // A click that ends the tap whose focus just opened the card keeps it open, however long the press took (a browser
    // may focus at the press and click at the release, 800 ms later in WebKit). Otherwise a click on the open card's own
    // thing closes it; a keyboard click (detail 0) keeps the 500 ms rule.
    onClick: (e: React.MouseEvent) => {
      ptr.current = e.detail > 0 ? { x: e.clientX, y: e.clientY } : null;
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
    <div ref={card} className={`dh-pop${phone ? " dh-pop-sheet" : ""}${phone && dockTop(open, chh) ? " dh-pop-sheet-top" : ""}`} data-dh-slot="popover" role="group" aria-label={open.data.title}
      data-side={phone ? undefined : spot(open, cw, chh).side} style={phone ? undefined : spot(open, cw, chh).css}
      onPointerEnter={() => clear()} onPointerLeave={(e) => { if (hovering(e)) { clear(); timer.current = window.setTimeout(hide, 160); } }}>
      {phone ? <div className="dh-pop-head"><div className={`dh-pop-title${open.data.rows?.length ? " is-muted" : ""}`}>{open.data.title}</div><button type="button" className="dh-pop-x" aria-label={closeLabel} onClick={hide}>×</button></div>
        : <div className={`dh-pop-title${open.data.rows?.length ? " is-muted" : ""}`}>{open.data.title}</div>}
      {open.data.meta && !open.data.rows?.length && <div className="dh-pop-meta">{open.data.meta}</div>}
      {open.data.rows?.length ? <PopRows rows={open.data.rows} /> : null}
      {open.data.text && (!open.data.rows?.length || typeof open.data.text !== "string") && <div className="dh-pop-text">{open.data.text}</div>}
      {open.data.hint && <div className="dh-pop-hint">{open.data.hint}</div>}
      {open.data.actions?.length ? (
        <div className="dh-pop-actions">
          {open.data.actions?.slice(0, 2).map((a, k) => a.href ? <a key={k} className="dh-pop-act" href={a.href}>{a.label}</a> : <button key={k} type="button" className="dh-pop-act" onClick={() => { if (a.run) { a.run(); return; } try { navigator.clipboard?.writeText(a.copy ?? a.label); } catch {} }}>{a.label}</button>)}
        </div>
      ) : null}
    </div>
  ) : null;
  return { bind, node, hide, showAt, openId: open?.id ?? null };
}
/** the rows of a card: dot, name, value (one grid, so the values line up on the right) */
export function PopRows({ rows }: { rows: PopRow[] }) {
  return (
    <div className="dh-pop-rows" data-dh-slot="popover-rows">
      {rows.map((r, k) => { const c = dotColour(r.role); return (
        <div key={k} className="dh-pop-row"><i className="dh-pop-dot" aria-hidden="true" style={c ? { background: c } : undefined} /><span className="dh-pop-lbl">{r.label}</span><b className="dh-pop-val">{r.value}</b></div>
      ); })}
    </div>
  );
}
const CARD_W = 280;
/** a phone's card is docked to the top or the bottom of the screen: the one the tapped mark does not reach (the less covered when it reaches both) */
function dockTop(o: NonNullable<Open>, ch: number): boolean {
  const h = Math.min(ch || 120, innerHeight * 0.5), vt = o.ht + o.k.t, vb = o.ht + o.k.b, ov = (a0: number, a1: number) => Math.max(0, Math.min(a1, vb) - Math.max(a0, vt));
  const top = ov(64, 64 + h), bottom = ov(innerHeight - 8 - h, innerHeight - 8);
  return top === bottom ? (vt + vb) / 2 > innerHeight / 2 : top < bottom;
}
/** where the card goes: beside or above or under the mark it opened from, 10 px clear of it, never on it. A narrow mark that is tall (a column of a line or bar chart) takes
 *  the sides first and the card stays inside its height (so it never covers the words under the plot); any other mark takes above, under, then the sides. The first that fits
 *  the window and the part wins; if none fits, the one with the least overflow. */
function spot(o: NonNullable<Open>, cw: number, ch: number): { side: "above" | "below" | "left" | "right"; css: React.CSSProperties } {
  const w = Math.min(cw || CARD_W, o.w - 16), h = ch || 90, G = 10, k = o.k, kw = k.r - k.l, kh = k.b - k.t;
  const clampX = (x: number) => Math.max(8, Math.min(o.w - w - 8, x));
  const sideY = (y: number) => (kh >= h ? Math.max(k.t, Math.min(k.b - h, y)) : k.t + (kh - h) / 2);
  const c = {
    above: { left: clampX(o.ax - w / 2), top: k.t - G - h }, below: { left: clampX(o.ax - w / 2), top: k.b + G },
    right: { left: k.r + G, top: sideY(o.ay - h / 2) }, left: { left: k.l - G - w, top: sideY(o.ay - h / 2) },
  };
  const over = (p: { left: number; top: number }) => Math.max(0, 8 - p.left) + Math.max(0, p.left + w - (o.w - 8)) + Math.max(0, 8 - (o.ht + p.top)) + Math.max(0, o.ht + p.top + h - (innerHeight - 8));
  // a wide row: the empty stretch beside its bar and words, if the card fits in it (the widest stretch first, the card centred on the row)
  for (const z of (o.free ?? []).slice().sort((a, b) => b.r - b.l - (a.r - a.l))) {
    if (z.r - z.l < w + 16) continue;
    const p = { left: Math.max(z.l + 8, Math.min(z.r - w - 8, o.ax - w / 2)), top: (z.t + z.b) / 2 - h / 2 };
    if (over(p) === 0) return { side: "right", css: { left: p.left, top: p.top } as React.CSSProperties };
  }
  const tall = kh > 120 && kh > kw * 1.5, order = (tall ? ["right", "left", "above", "below"] : ["above", "below", "right", "left"]) as ("above" | "below" | "left" | "right")[];
  const side = order.find((x) => over(c[x]) === 0) ?? order.slice().sort((a, b) => over(c[a]) - over(c[b]))[0], p = c[side];
  const css = { left: p.left, top: p.top, ...(side === "above" || side === "below" ? { "--tip-arrow-x": `${Math.max(16, Math.min(w - 16, o.ax - p.left))}px` } : {}) } as React.CSSProperties;
  return { side, css };
}
