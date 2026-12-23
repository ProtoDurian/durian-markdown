// The one hover card of every folder part (from the chart family's, DESIGN 2.3): a title line, an optional meta line, the
// text, at most two actions. It opens on hover (after a short wait), on focus, and on tap or Enter; Esc or a tap outside
// closes it. In a narrow part it is a sheet at the bottom of the part. Tokens --pop-*; slot data-dh-slot="popover".
import React, { useCallback, useEffect, useLayoutEffect as useLayoutEffectDom, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { inOtherDocument } from "../../react/document-popover";
import { nextFrame, onSize, runJobs, type Job } from "../../ui/measure";

/** one line of a card (p21g): a colour dot (a role: c1..c8, acc, good, bad, warn), the name left, the value right (tabular numbers) */
export type PopRow = { label: string; value: string; role?: string };
const dotColour = (r?: string): string | undefined => (r ? (/^var\(--[\w-]+(, ?var\(--[\w-]+\))?\)$/.test(r) ? r : /^c[1-8]$/.test(r) ? `var(--${r}-mark, var(--${r}))` : r === "good" || r === "bad" || r === "warn" ? `var(--${r})` : r === "acc" || r === "accent" ? "var(--acc)" : r === "muted" ? "var(--faint)" : undefined) : undefined);
export type PopData = { title: string; /** rows replace the text: the numbers of this place, each a dot, a name and a value (a series at this place, a slice's share, a node's size) */ rows?: PopRow[]; /** a muted line under the rows (a hint: "click to open") */ hint?: string; lead?: boolean; meta?: string; text?: React.ReactNode; actions?: { label: string; href?: string; copy?: string; run?: () => void }[];
  /** p21e: the card points at the spot pressed (a chart's slice), which it must not cover: a narrow part's sheet goes to the top of the part when that spot is in its lower half */ keepClear?: boolean;
  /** p21j (Kirin, a funnel on a phone): the numbers of the card as ONE line ("19,600 · 40.7% of the first · 59.3% dropped"). A card read in a phone's slot shows its title and this line instead of its rows (a laptop's card keeps its rows), so the slot is not tall and empty */
  compact?: string };
/** the card as a phone's slot shows it: a card with a `compact` line is its title and that line */
export const slotData = (d: PopData): PopData => (d.compact ? { title: d.title, meta: d.compact, ...(d.keepClear ? { keepClear: true } : {}) } : d);
/** a phone: a narrow screen or a touch screen. The stylesheet shows the readout slot under the same words (kit.css) */
const PHONE_MEDIA = "(max-width: 559px), (pointer: coarse)";
/** the height of a card, worked out from its words (the server has no layout): a title and 21.2 px a row (measured: one row 57, four rows 121, seven rows 184), 18.2 px a line of words, 40 characters a line */
export const estimateCard = (d0: PopData): number => {
  const d = d0; // (the estimate is for the slot, where a card with a compact line is its title and that line, wrapping at about 46 characters)
  if (d0.compact) return Math.ceil(36.1 + 17 * Math.max(1, Math.ceil(d0.compact.length / 46)));
  const lines = (t: string) => Math.max(1, Math.ceil(t.length / 40));
  const body = d.rows?.length ? d.rows.length * 21.2 : (d.meta ? 17 : 0) + (typeof d.text === "string" ? lines(d.text) * 18.2 + 4 : d.text ? 100 : 0);
  return Math.ceil(36.1 + body + (d.hint ? 21 : 0) + (d.actions?.length ? 44 : 0) + (d.rows?.length && typeof d.text !== "string" && d.text ? 100 : 0));
};
const useLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffectDom; // (no warning while a page renders on the server)
/** the card's spot, all in the part's box (host) coordinates: `k` the mark it opened from (the card keeps clear of it), `ax, ay` the point it points at (the pointer on a big mark),
 *  `ht` the part's top in the window, `w, h` the part's size */
type Box = { l: number; t: number; r: number; b: number };
type Open = { id: string; data: PopData; k: Box; /** the empty stretches of a wide row, beside the bar and its words (a funnel stage): the card goes there first */ free?: Box[]; /** things the card keeps clear of (a part's controls: data-pop-avoid) */ avoid?: Box[]; ax: number; ay: number; ht: number; w: number; h: number } | null;
/** a wide mark's box grown to everything drawn under its key (a funnel stage's dashed outline of what was lost reaches past the row's box): the card keeps clear of all of it */
function withInk(host: HTMLElement, id: string, m: DOMRect): DOMRect {
  if (m.width < 300 || m.height > 140) return m;
  let l = m.left, t = m.top, r = m.right, b = m.bottom;
  for (const e of host.querySelectorAll("[data-key]")) {
    const k = e.getAttribute("data-key") ?? "";
    if (k !== id && !k.startsWith(id + ":")) continue;
    const q = e.getBoundingClientRect();
    if (q.width <= 0 && q.height <= 0) continue;
    l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.right); b = Math.max(b, q.bottom);
  }
  return new DOMRect(l, t, r - l, b - t);
}
/** what a card keeps clear of: the part's own controls (filter chips, fold buttons: data-pop-avoid) and every other chart or part on the page */
/** the things a floating card keeps off, besides the mark it came from: a part's marked controls, its legend, its axis tick labels, a sankey's node plates, the map pins, and every control
 *  (a button, field or summary that is not itself a mark: the marks are what the card is about) */
const AVOID = '[data-pop-avoid], .chart-mark-key, svg [data-key^="key:"], svg text[data-key^="t:"], .sk-plate, .map-pin, button, input, select, textarea, summary, [role="slider"]';
function avoidOf(host: HTMLElement, hb: DOMRect, id: string): Box[] | undefined {
  const out: Box[] = [];
  for (const e of host.querySelectorAll(AVOID)) {
    if (e.closest(".dh-pop, .dh-pop-slot")) continue;
    const pid = e.getAttribute("data-pop-id") ?? e.closest("[data-pop-id]")?.getAttribute("data-pop-id");
    if (pid === id) continue; // the mark it came from (the card keeps clear of that already)
    if ((e.matches("button.chart-mark, .chart-mark") && !e.matches(".chart-mark-key")) || (pid && !e.matches(".map-pin"))) continue; // a mark is what the card is about, not a thing to keep off
    const r = e.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) out.push({ l: r.left - hb.left, t: r.top - hb.top, r: r.right - hb.left, b: r.bottom - hb.top });
  }
  // another chart or part on the page is kept clear too (a card never lands on the next chart's words or controls)
  for (const e of document.querySelectorAll(".chart, .dh-pop-host")) { if (e === host || host.contains(e) || e.contains(host)) continue; const r = e.getBoundingClientRect(); if (r.width > 0 && r.height > 0) out.push({ l: r.left - hb.left, t: r.top - hb.top, r: r.right - hb.left, b: r.bottom - hb.top }); }
  return out.length ? out : undefined;
}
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
  // a phone (a part under 560 px, or a coarse pointer) reads a card in a slot in the part's own flow, under its drawing (PopSlot); the part that has no slot docks it in its box
  const [narrow, setNarrow] = useState(false), [ready, setReady] = useState(false), slotEl = useRef<HTMLElement | null>(null), [hasSlot, setHasSlot] = useState(false);
  // the slot keeps the height of the tallest card this part can show (zero jumps): each mark's data is noted as it is bound, the likeliest tallest few are drawn out of sight at the slot's width
  // (never painted: measured in the same pass and dropped) and the biggest height is the slot's minimum
  const known = useRef(new Map<string, PopData>()), planned = useRef(""), ghostBox = useRef<HTMLDivElement>(null);
  const [ghosts, setGhosts] = useState<PopData[]>([]), [slotH, setSlotH] = useState(0), [tall, setTall] = useState(false); // tall: this card's slot would be off the screen when it opens, so it sticks to the screen's bottom
  const estimate = () => estimateOf(known.current);
  const slot = useCallback((el: HTMLElement | null) => { slotEl.current = el; setHasSlot(!!el); }, []);
  useLayoutEffect(() => {
    // the one test of "a phone": the same media the stylesheet shows the slot for (the server's markup already holds the slot, hidden above this width)
    if (typeof window === "undefined" || typeof matchMedia !== "function") return;
    const mq = matchMedia(PHONE_MEDIA), check = () => setNarrow(mq.matches);
    check(); setReady(true); mq.addEventListener?.("change", check);
    return () => mq.removeEventListener?.("change", check);
  }, [host]);
  // the slot's width is kept, not read on every render: this effect runs after each one, and the read made the browser lay out the whole page
  const slotW = useRef(0), [, setSized] = useState(0);
  useEffect(() => {
    const el = slotEl.current; if (!narrow || !hasSlot || !el) return;
    return onSize(el, () => { const w = Math.round(el.clientWidth); return () => { if (w !== slotW.current) { slotW.current = w; setSized((n) => n + 1); } }; });
  }, [narrow, hasSlot]);
  useLayoutEffect(() => {
    if (!narrow || !hasSlot || !slotEl.current) return;
    const w = (slotW.current ||= Math.round(slotEl.current.clientWidth)), all = [...known.current.values()];
    const score = (d: PopData) => (d.rows?.length ?? 0) * 2 + (d.meta && !d.rows?.length ? 1 : 0) + (typeof d.text === "string" ? Math.ceil(d.text.length / 36) : d.text ? 6 : 0) + (d.hint ? 1 : 0) + (d.actions?.length ? 2 : 0) + Math.ceil(d.title.length / 36);
    const top = all.sort((a, b) => score(b) - score(a)).slice(0, 8), key = `${all.length}|${w}|${top.map(score).join(",")}|${top.map((d) => d.title).join("/")}`;
    if (planned.current === key) return;
    planned.current = key; setGhosts(top);
  });
  useLayoutEffect(() => {
    if (!ghosts.length) return;
    const measure: Job = () => {
      let h = 0; for (const c of Array.from(ghostBox.current?.children ?? [])) h = Math.max(h, c.getBoundingClientRect().height);
      return () => { if (h > 0) { const est = estimateOf(known.current); setSlotH(Math.abs(h - est) <= 4 ? est : Math.ceil(h)); } setGhosts([]); };
    };
    // the first time before the page paints (zero jumps); again at a new width, with every other part's
    if (slotH) return nextFrame(measure);
    runJobs([measure]);
  }, [ghosts]);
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
    const el = host.current!.querySelector(`[data-pop-id="${id.replace(/["\\]/g, "\\$&")}"]`), mr = el && el !== anchor ? el.getBoundingClientRect() : null, m0 = mr && mr.width > 0 && mr.height > 0 ? mr : ab, m = withInk(host.current!, id, m0);
    const p = ptr.current, onIt = !!p && p.x >= m.left && p.x <= m.right && p.y >= m.top && p.y <= m.bottom;
    const ax = (onIt && m.width > 300 ? p!.x : ab.left + ab.width / 2) - hb.left, ay = (onIt && m.height > 120 ? p!.y : ab.top + ab.height / 2) - hb.top;
    setOpen({ id, data, k: { l: m.left - hb.left, t: m.top - hb.top, r: m.right - hb.left, b: m.bottom - hb.top }, free: freeOf(host.current!, id, m, hb), avoid: avoidOf(host.current!, hb, id), ax, ay, ht: hb.top, w: hb.width, h: hb.height });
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
  const bind = (id: string, data: PopData, at?: {x:number;y:number}) => (known.current.set(id, data), {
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
  const phone = typeof window !== "undefined" && open ? narrow : false, slotted = phone && hasSlot && !!slotEl.current;
  const body = !!(open && (open.data.rows?.length || open.data.meta || open.data.text)); // a card with words under its title has the title muted (one look for every card); a title alone keeps the ink
  const cardNode = open ? (
    <div ref={card} className={`dh-pop${slotted ? " dh-pop-slotted" : phone ? " dh-pop-sheet dh-pop-dock" : ""}`} data-dh-slot="popover" role="group" aria-label={open.data.title}
      data-side={phone ? undefined : spot(open, cw, chh).side} style={slotted ? undefined : phone ? (() => { const d = dockAt(open, cw, chh); return { top: d.top, left: d.left, right: "auto", margin: 0 }; })() : spot(open, cw, chh).css}
      onPointerEnter={() => clear()} onPointerLeave={(e) => { if (hovering(e)) { clear(); timer.current = window.setTimeout(hide, 160); } }}>
      <CardBody d={slotted ? slotData(open.data) : open.data} head={phone} body={body} closeLabel={closeLabel} hide={hide} />
    </div>
  ) : null;
  // judged once, as a card opens in the slot: if the slot sits (even partly) below the screen it is stuck to the screen's bottom for as long as this card is open (the page never moves on a tap);
  // a slot already on the screen stays under its plot, so it never covers the plot's legend
  const openedId = open?.id ?? "";
  useLayoutEffect(() => {
    if (!slotted || !slotEl.current) { setTall(false); return; }
    const r = slotEl.current.getBoundingClientRect();
    setTall(r.bottom > innerHeight - 4);
  }, [openedId, slotted]);
  const ghostNode = ghosts.length && slotEl.current ? (
    <div ref={ghostBox} aria-hidden="true" style={{ position: "absolute", left: 0, top: 0, width: slotW.current || slotEl.current.clientWidth, visibility: "hidden", pointerEvents: "none" }}>
      {ghosts.map((g, k) => <div key={k} className="dh-pop dh-pop-slotted dh-pop-ghost"><CardBody d={slotData(g)} head body={!!(slotData(g).rows?.length || slotData(g).meta || slotData(g).text)} closeLabel={closeLabel} hide={hide} /></div>)}
    </div>
  ) : null;
  const shown = cardNode && slotted ? createPortal(cardNode, slotEl.current!) : cardNode;
  const node = ghostNode ? <>{shown}{ghostNode}</> : shown;
  return { bind, node, hide, showAt, openId: open?.id ?? null, slot, slotOn: narrow, slotH, estimate, ready, slotNode: () => slotEl.current, tall };
}
/** what is in a card: the title (with a close button on a phone), the words or rows, the hint, the actions. One piece for the open card and for the ghosts that size a phone's slot. */
function CardBody({ d, head, body, closeLabel, hide }: { d: PopData; head: boolean; body: boolean; closeLabel: string; hide: () => void }) {
  return (
    <>
      {head ? <div className="dh-pop-head"><div className={`dh-pop-title${body ? " is-muted" : ""}`}>{d.title}</div><button type="button" className="dh-pop-x" aria-label={closeLabel} onClick={hide}>×</button></div>
        : <div className={`dh-pop-title${body ? " is-muted" : ""}`}>{d.title}</div>}
      {d.meta && !d.rows?.length && <div className="dh-pop-meta">{d.meta}</div>}
      {d.rows?.length ? <PopRows rows={d.rows} /> : null}
      {d.text && (!d.rows?.length || typeof d.text !== "string") && <div className="dh-pop-text">{d.text}</div>}
      {d.hint && <div className="dh-pop-hint">{d.hint}</div>}
      {d.actions?.length ? (
        <div className="dh-pop-actions">
          {d.actions?.slice(0, 2).map((a, k) => a.href ? <a key={k} className="dh-pop-act" href={a.href}>{a.label}</a> : <button key={k} type="button" className="dh-pop-act" onClick={() => { if (a.run) { a.run(); return; } try { navigator.clipboard?.writeText(a.copy ?? a.label); } catch {} }}>{a.label}</button>)}
        </div>
      ) : null}
    </>
  );
}
const estimateOf = (m: Map<string, PopData>): number => { let h = 0; for (const d of m.values()) h = Math.max(h, estimateCard(d)); return h; };
/** the rows of a card: dot, name, value (one grid, so the values line up on the right) */
/** one case style for the names of the rows: a lower-case first letter is raised ("hours" is "Hours"); a name with a capital inside ("iOS", "eBay") stays as written */
const cap1 = (t: string): string => (/^[a-z]/.test(t) && !/[A-Z]/.test(t) ? t[0].toUpperCase() + t.slice(1) : t);
export function PopRows({ rows }: { rows: PopRow[] }) {
  return (
    <div className="dh-pop-rows" data-dh-slot="popover-rows">
      {rows.map((r, k) => { const c = dotColour(r.role); return (
        <div key={k} className="dh-pop-row"><i className="dh-pop-dot" aria-hidden="true" style={c ? { background: c } : undefined} /><span className="dh-pop-lbl">{cap1(r.label)}</span><b className="dh-pop-val">{r.value}</b></div>
      ); })}
    </div>
  );
}
const CARD_W = 280;
/** a phone's card sits in or against the part's own box (never over the page's controls far from the chart): inside it at the top, inside it at the bottom, just above it, or just
 *  under it; in the middle, or at the left or right edge when the tapped mark leaves that side free. The place that covers least of the tapped mark, the part's controls and the other
 *  charts, and is on the screen, wins (the earlier ones on a tie). Returns its top and left in the part's box. */
function dockAt(o: NonNullable<Open>, cw: number, ch: number): { top: number; left: number } {
  const h = Math.min(ch || 120, innerHeight * 0.5), w = Math.min(cw || CARD_W, o.w - 16), G = 6, k = o.k;
  const ov = (y: number, x: number, b: Box) => (x < b.r && x + w > b.l ? Math.max(0, Math.min(y + h, b.b) - Math.max(y, b.t)) : 0);
  const tops = [8, o.h - 8 - h, -h - G, o.h + G], lefts = [(o.w - w) / 2, 8, o.w - 8 - w];
  let best = { top: tops[0], left: lefts[0] }, bs = Infinity;
  tops.forEach((y, n) => lefts.forEach((x, m) => {
    const sc = 3 * ov(y, x, k) + 3 * (o.avoid ?? []).reduce((a, v) => a + ov(y, x, v), 0) + Math.max(0, 64 - (o.ht + y)) + Math.max(0, o.ht + y + h - (innerHeight - 8)) + n * 0.5 + m * 0.1;
    if (sc < bs) { bs = sc; best = { top: y, left: x }; }
  }));
  return best;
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
  const hitAvoid = (p: { left: number; top: number }) => (o.avoid ?? []).reduce((a, v) => a + (p.left < v.r && p.left + w > v.l && p.top < v.b && p.top + h > v.t ? 1000 : 0), 0);
  const over = (p: { left: number; top: number }) => hitAvoid(p) + Math.max(0, 8 - p.left) + Math.max(0, p.left + w - (o.w - 8)) + Math.max(0, 8 - (o.ht + p.top)) + Math.max(0, o.ht + p.top + h - (innerHeight - 8));
  // above or below the mark but a control, legend or tick label sits in the way: slide the card along the mark's side, to the nearest place clear of it (the arrow keeps pointing at the mark)
  for (const side of ["above", "below"] as const) {
    if (over(c[side]) === 0) continue;
    const xs = [8, o.w - w - 8, ...(o.avoid ?? []).flatMap((v) => [v.l - w - 8, v.r + 8])].map(clampX).filter((x) => Math.abs(x + w / 2 - o.ax) <= w * 2).sort((p, q) => Math.abs(p + w / 2 - o.ax) - Math.abs(q + w / 2 - o.ax));
    const alt = xs.map((x) => ({ left: x, top: c[side].top })).find((p) => over(p) === 0);
    if (alt) c[side] = alt;
  }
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

/** the readout slot of a phone (p21g round 4): an empty box in the part's own flow, right under its drawing, with its height kept, so a card opens in it without moving anything and
 *  never covers a mark, a label, a legend, a control or the text. A part puts it under its plot: <PopSlot pop={pop} />. Rendered only where the card reads in a slot (a narrow part or a touch screen). */
export function PopSlot({ pop, hint = "Tap a mark for its numbers" }: { pop: { slot: (el: HTMLElement | null) => void; slotH: number; estimate: () => number; ready: boolean; tall: boolean }; hint?: string }) {
  const h = pop.slotH || pop.estimate();
  return <div className="dh-pop-slot" data-dh-slot="readout" data-hint={pop.ready ? hint : undefined} data-est={pop.estimate() || undefined} data-tall={pop.tall || undefined} ref={pop.slot} style={h ? { minHeight: h } : undefined} />;
}
