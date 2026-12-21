// A number in a drawing and its key are two ways to read the same words.
// Delegation keeps the link through redraws; the floating card never takes layout room.
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** the words of a note: its title (a muted line) and the rest, when the words start with the title (the words stay the one source: a host that sets them gets them whole) */
function noteWords(el: HTMLElement): { words: string; title?: string } {
  const all = el.dataset.noteWords ?? el.getAttribute("aria-label") ?? el.textContent ?? "", t = el.dataset.noteTitle;
  return t && all.startsWith(t + ". ") && all.length > t.length + 2 ? { title: t, words: all.slice(t.length + 2) } : { words: all };
}
type Open = { id: string; words: string; title?: string; anchor: HTMLElement; passive: boolean };
const usePlaceEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
// A mark may have a viewport rect while its scroll box clips it away.
function visibleMark(mark: HTMLElement) {
  const r = mark.getBoundingClientRect();
  if (!r.width || r.left < 8 || r.right > innerWidth - 8 || r.top < 8 || r.bottom > innerHeight - 8) return false;
  for (let el = mark.parentElement; el; el = el.parentElement) {
    const s = getComputedStyle(el), box = el.getBoundingClientRect();
    const left = box.left + el.clientLeft, top = box.top + el.clientTop;
    if (/(auto|scroll|hidden|clip)/.test(s.overflowX) && (r.left < left || r.right > left + el.clientWidth)) return false;
    if (/(auto|scroll|hidden|clip)/.test(s.overflowY) && (r.top < top || r.bottom > top + el.clientHeight)) return false;
  }
  return true;
}
/** a part's popover, when a phone reads the numbers of a mark in a slot: a note then reads there too (the slot says what is open; nothing floats over the plot) */
export type NoteSlot = { slotOn: boolean; slotNode: () => HTMLElement | null; hide: () => void };
export function useLinkedNotes(host: React.RefObject<HTMLElement | null>, reset: unknown, enabled = true, doc = false, prefix = "", pop?: NoteSlot) {
  const slotEl = () => (pop?.slotOn ? pop.slotNode() : null);
  const tipId = useId();
  const [open, setOpen] = useState<Open | null>(null);
  const [position, setPosition] = useState<React.CSSProperties>({ visibility: "hidden" });
  const tip = useRef<HTMLDivElement>(null), leave = useRef<ReturnType<typeof setTimeout>>();
  const current = useRef<Open | null>(null);
  const clear = () => clearTimeout(leave.current);
  const hide = () => { clear(); current.current = null; setOpen(null); };
  const rootOf = () => doc ? host.current?.closest<HTMLElement>(".dh-doc") : host.current;
  const note = (target: EventTarget | null) => {
    const el = (target as Element | null)?.closest?.<HTMLElement>("[data-note-id]");
    const root = rootOf();
    return el && root?.contains(el) && (doc || el.closest("[data-note-scope]") === root) && el.dataset.noteId?.startsWith(prefix) ? el : null;
  };
  const show = (el: HTMLElement) => {
    const root = rootOf(); if (!enabled || !root) return;
    clear();
    const id = el.dataset.noteId!;
    // A key points at the mark when that mark is on screen; otherwise its own
    // row is the useful anchor (the drawing may be far above the references).
    const mark = [...root.querySelectorAll<HTMLElement>("[data-note-id]")].find((m) => m.dataset.noteId === id && m.hasAttribute("data-note-mark") && m.getBoundingClientRect().width);
    const anchor = mark && visibleMark(mark) ? mark : el;
    const next = { id, ...noteWords(el), anchor, passive: el.hasAttribute("data-note-passive") };
    if (slotEl()) pop!.hide(); // one card in the slot
    current.current = next; setOpen(next);
  };
  const enter = (e: { pointerType: string; target: EventTarget | null }) => { if (e.pointerType === "mouse") { const el = note(e.target); if (el) show(el); } };
  const exit = (e: { target: EventTarget | null; relatedTarget: EventTarget | null }) => {
    const el = note(e.target); if (!el) return;
    const to = note(e.relatedTarget);
    if (to?.dataset.noteId === el.dataset.noteId || tip.current?.contains(e.relatedTarget as Node | null)) return;
    clear(); leave.current = setTimeout(hide, 160);
  };
  const focus = (e: { target: EventTarget | null }) => { const el = note(e.target); if (el) show(el); };
  const click = focus;
  const dismissKey = (e: { key: string; preventDefault(): void; stopPropagation(): void }) => {
    // Run before the drawing's own Escape handler: a second Escape can fit it.
    if (e.key === "Escape" && current.current && !current.current.passive) { e.preventDefault(); e.stopPropagation(); hide(); }
  };
  // React handlers also receive an interaction replayed while a part hydrates.
  // Native listeners alone would miss the first tap on a deferred chart.
  const bind = doc ? {} : { "data-note-scope": "", onPointerOver: enter, onPointerOut: exit, onFocus: focus, onBlur: exit, onClick: click, onKeyDownCapture: dismissKey };
  useEffect(() => {
    if (!enabled) return;
    const root = rootOf(); if (!root) return;
    const outside = (e: PointerEvent) => { if (current.current && !note(e.target) && !tip.current?.contains(e.target as Node)) hide(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && current.current) hide(); };
    if (doc) {
      root.addEventListener("pointerover", enter); root.addEventListener("pointerout", exit);
      root.addEventListener("focusin", focus); root.addEventListener("focusout", exit); root.addEventListener("click", click);
      root.addEventListener("keydown", dismissKey, true);
    }
    document.addEventListener("pointerdown", outside, true); document.addEventListener("keydown", key);
    return () => {
      clear(); root.removeEventListener("pointerover", enter); root.removeEventListener("pointerout", exit);
      root.removeEventListener("focusin", focus); root.removeEventListener("focusout", exit); root.removeEventListener("click", click);
      root.removeEventListener("keydown", dismissKey, true);
      document.removeEventListener("pointerdown", outside, true); document.removeEventListener("keydown", key);
    };
  }, [host, enabled, doc, prefix]);
  useEffect(() => { hide(); }, [reset, enabled]);
  useEffect(() => {
    const root = doc ? host.current?.closest<HTMLElement>(".dh-doc") : host.current;
    if (!root || !open) return;
    const linked = [...root.querySelectorAll<HTMLElement>("[data-note-id]")].filter((el) => el.dataset.noteId === open.id);
    for (const el of linked) el.classList.add("is-note-active");
    const description = open.anchor.getAttribute("aria-describedby");
    const describedBy = description ? `${description} ${tipId}` : tipId;
    if (!open.passive) open.anchor.setAttribute("aria-describedby", describedBy);
    return () => {
      for (const el of linked) el.classList.remove("is-note-active");
      if (!open.passive && open.anchor.getAttribute("aria-describedby") === describedBy) {
        if (description === null) open.anchor.removeAttribute("aria-describedby");
        else open.anchor.setAttribute("aria-describedby", description);
      }
    };
  }, [open, tipId, host, doc]);
  usePlaceEffect(() => {
    if (!open || open.passive || slotEl()) return;
    const place = () => {
      const r = open.anchor.getBoundingClientRect(), t = tip.current;
      if (!t || !open.anchor.isConnected || !r.width) { hide(); return; }
      const w = t.offsetWidth, h = t.offsetHeight;
      const left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2));
      const below = r.bottom + 8 + h <= innerHeight - 8 || r.top - h - 8 < 8;
      const top = Math.max(8, Math.min(innerHeight - h - 8, below ? r.bottom + 8 : r.top - h - 8));
      t.dataset.side = below ? "below" : "above";
      setPosition({ position: "fixed", left, top, "--tip-arrow-x": `${Math.max(14, Math.min(w - 14, r.left + r.width / 2 - left))}px` } as React.CSSProperties);
    };
    place(); window.addEventListener("scroll", place, true); window.addEventListener("resize", place);
    return () => { window.removeEventListener("scroll", place, true); window.removeEventListener("resize", place); };
  }, [open]);
  const inSlot = typeof document === "undefined" ? null : slotEl();
  const portal = typeof document === "undefined" ? null : inSlot ?? host.current?.closest(".dh-doc");
  const node = portal && open && !open.passive ? createPortal(
    <div ref={tip} id={tipId} role="tooltip" className={`dh-pop dh-note-tip${inSlot ? " dh-pop-slotted" : ""}`} data-dh-slot="note-tooltip" style={inSlot ? undefined : position}
      onPointerEnter={clear} onPointerLeave={(e) => { if (e.pointerType === "mouse") { clear(); leave.current = setTimeout(hide, 160); } }}>{open.title && <div className="dh-note-tip-title">{open.title}<span className="dh-note-sep">. </span></div>}<div className="dh-note-tip-words">{open.words}</div></div>, portal) : null;
  return { bind, node };
}
