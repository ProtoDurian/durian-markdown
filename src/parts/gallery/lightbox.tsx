import { SelectorRow } from "../kit/selector";
// The gallery's full-screen viewer (one picture or many): pinch and wheel zoom, drag to pan, arrows, dots, Esc. While it is
// open, Cmd/Ctrl with + - 0 and Ctrl with the wheel (a trackpad pinch is a wheel with Ctrl) zoom the PICTURE and not the page.
// Our own
// code, no library. Used by the gallery part and by a plain image in prose (react/markdown.tsx loads it when the reader
// first opens a picture). It is drawn into the document's own root (a part's box is a size container, so a fixed box
// inside it would not cover the page).
import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon, STR, clamp } from "../downloads/media-ui";

export type Im = { alt: string; caption?: string; href: string };
// Which zoom a key press asks for. e.key first (it follows the reader's layout); the numpad by its code too.
export function zoomKey(e: { key: string; code?: string }): "in" | "out" | "reset" | null {
  if (e.key === "+" || e.key === "=" || e.code === "NumpadAdd") return "in";
  if (e.key === "-" || e.key === "_" || e.code === "NumpadSubtract") return "out";
  if (e.key === "0" || e.code === "Numpad0") return "reset";
  return null;
}
const HINT = (w: string, k: string) => `${w} (${k} or Cmd/Ctrl ${k})`;
const CLICK = 2.5, STEP = 2; // a click or a double tap on the picture zooms this much; one press of + or - is one step
const MAX_DOTS = 24; // the full-screen view keeps the dots up to this many pictures; more, and the "3 / 40" counter alone

export function Lightbox({ images, index, onIndex, onClose }: { images: Im[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const [z, setZ] = useState({ s: 1, x: 0, y: 0 });
  const zr = useRef(z); zr.current = z;
  // the slide: the finger's distance while dragging (0 at rest); the track of every picture slides by it, then settles
  const [drag, setDrag] = useState(0), axis = useRef<"" | "x" | "y">(""), t0 = useRef(0);
  const root = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), img = useRef<HTMLImageElement>(null);
  const pts = useRef(new Map<number, { x: number; y: number }>()), start = useRef<{ d: number; s: number; x: number; y: number; cx: number; cy: number; x0: number; y0: number } | null>(null), last = useRef(0), moved = useRef(0), pressed = useRef(false), clicked = useRef(performance.now()); // from the opening on: the second half of a double click that opened the viewer is not a click on the picture
  const im = images[index];
  const go = useCallback((d: number) => { onIndex((index + d + images.length) % images.length); }, [index, images.length, onIndex]);
  useEffect(() => { setZ({ s: 1, x: 0, y: 0 }); setDrag(0); }, [index]);
  // focus: in on open, back to the opener on close; the page behind stays put
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    root.current?.querySelector<HTMLElement>(".lb-close")?.focus();
    return () => { document.body.style.overflow = prev; opener?.focus?.(); };
  }, []);
  const limit = (s: number, x: number, y: number) => {
    const st = stage.current, el = img.current; if (!st || !el) return { s, x, y };
    const w = el.clientWidth * s, h = el.clientHeight * s, mx = Math.max(0, (w - st.clientWidth) / 2), my = Math.max(0, (h - st.clientHeight) / 2);
    return { s, x: s <= 1 ? 0 : clamp(x, -mx, mx), y: s <= 1 ? 0 : clamp(y, -my, my) };
  };
  const zoomAt = (ns: number, cx: number, cy: number) => {
    const st = stage.current!.getBoundingClientRect(), o = zr.current, s = clamp(ns, 1, 8);
    const px = cx - (st.left + st.width / 2), py = cy - (st.top + st.height / 2), k = s / o.s;
    setZ(limit(s, px - (px - o.x) * k, py - (py - o.y) * k));
  };
  const down = (e: React.PointerEvent) => {
    if ((e.target as Element).closest?.("button")) return; // the arrows sit inside the stage: pressing one must stay a click on the button (capturing the pointer here sent the mouse click to the stage)
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    pressed.current = e.button === 0 && e.target === img.current; // the capture above sends everything after this (up, click, dblclick) to the stage, so what was pressed is known only here
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved.current = 0; axis.current = ""; t0.current = performance.now();
    const p = [...pts.current.values()], o = zr.current;
    if (p.length === 2) setDrag(0);
    if (p.length === 2) start.current = { d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), s: o.s, x: o.x, y: o.y, cx: (p[0].x + p[1].x) / 2, cy: (p[0].y + p[1].y) / 2, x0: o.x, y0: o.y };
    else start.current = { d: 0, s: o.s, x: o.x, y: o.y, cx: e.clientX, cy: e.clientY, x0: e.clientX, y0: e.clientY };
  };
  const move = (e: React.PointerEvent) => {
    if (!pts.current.has(e.pointerId)) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const p = [...pts.current.values()], st = start.current; if (!st) return;
    if (p.length >= 2 && st.d) {
      const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), cx = (p[0].x + p[1].x) / 2, cy = (p[0].y + p[1].y) / 2, rect = stage.current!.getBoundingClientRect();
      const s = clamp(st.s * (d / st.d), 1, 8), px = st.cx - (rect.left + rect.width / 2), py = st.cy - (rect.top + rect.height / 2), k = s / st.s;
      setZ(limit(s, px - (px - st.x) * k + (cx - st.cx), py - (py - st.y) * k + (cy - st.cy))); moved.current = 99;
    } else if (p.length === 1) {
      const dx = e.clientX - st.cx, dy = e.clientY - st.cy; moved.current = Math.max(moved.current, Math.hypot(dx, dy));
      if (zr.current.s > 1) setZ(limit(zr.current.s, st.x + dx, st.y + dy));
      else if (images.length > 1) { // not zoomed: the picture follows the finger sideways (the side it first moves decides)
        if (!axis.current && Math.max(Math.abs(dx), Math.abs(dy)) > 8) axis.current = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
        if (axis.current === "x") setDrag(dx);
      }
    }
  };
  const up = (e: React.PointerEvent) => {
    const had = pts.current.has(e.pointerId); pts.current.delete(e.pointerId);
    const st = start.current;
    if (had && st && pts.current.size === 0) {
      const dx = e.clientX - st.cx, w = stage.current?.clientWidth ?? 300;
      if (zr.current.s <= 1.02 && axis.current === "x" && images.length > 1) { // a long or a quick swipe turns the page, a short slow one snaps back
        const quick = performance.now() - t0.current < 300 && Math.abs(dx) > 24;
        setDrag(0); axis.current = ""; if (Math.abs(dx) > Math.min(60, w / 5) || quick) go(dx < 0 ? 1 : -1);
      } else if (moved.current < 8 && e.pointerType === "mouse") { // a mouse click on the picture zooms in where it was clicked, the next one fits it again (the cursor says which); a drag pans
        const now = e.timeStamp; // when the hand did it, not when a busy page got to it. The second click of a double click (under 400 ms) is not another click: it would undo the first
        if (pressed.current && now - clicked.current > 400) { zoomAt(zr.current.s > 1.02 ? 1 : CLICK, e.clientX, e.clientY); clicked.current = now; }
      } else if (moved.current < 8) { // a double tap zooms in, and out again
        const now = performance.now(); if (now - last.current < 320) { zoomAt(zr.current.s > 1.2 ? 1 : CLICK, e.clientX, e.clientY); last.current = 0; } else last.current = now;
      }
      start.current = null;
    } else if (pts.current.size === 1) { setDrag(0); axis.current = ""; const p = [...pts.current.values()][0], o = zr.current; start.current = { d: 0, s: o.s, x: o.x, y: o.y, cx: p.x, cy: p.y, x0: p.x, y0: p.y }; }
  };
  const cancel = (e: React.PointerEvent) => { pts.current.delete(e.pointerId); if (!pts.current.size) { start.current = null; setDrag(0); axis.current = ""; } };
  const ctr = () => { const r = stage.current!.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  const keyZoom = (z: "in" | "out" | "reset") => { if (z === "reset") setZ({ s: 1, x: 0, y: 0 }); else { const [x, y] = ctr(); zoomAt(zr.current.s * (z === "in" ? 1.4 : 1 / 1.4), x, y); } };
  // While the viewer is open: Cmd/Ctrl + - 0 and Ctrl with the wheel (a trackpad pinch) zoom the picture, not the page. They are caught
  // at the document (capture), so it works wherever the focus is, and the browser's page zoom never sees them. Only then is the
  // default prevented; without Cmd/Ctrl a plain wheel zooms only over the picture, and everything else is the browser's.
  useEffect(() => {
    const keydown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const z = zoomKey(e); if (!z) return;
      e.preventDefault(); keyZoom(z);
    };
    const wheel = (e: WheelEvent) => {
      const st = stage.current; if (!st) return;
      const r = st.getBoundingClientRect(), over = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      if (!over && !e.ctrlKey) return;
      e.preventDefault();
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1);
      // a pinch sends many small steps, a mouse wheel notch one big one (100): Ctrl uses a capped step so both feel about the same
      const f = e.ctrlKey ? Math.exp(-clamp(dy, -40, 40) * 0.01) : Math.exp(-dy * 0.0015);
      if (over) zoomAt(zr.current.s * f, e.clientX, e.clientY); else zoomAt(zr.current.s * f, r.left + r.width / 2, r.top + r.height / 2);
    };
    document.addEventListener("keydown", keydown, true);
    document.addEventListener("wheel", wheel, { passive: false, capture: true });
    return () => { document.removeEventListener("keydown", keydown, true); document.removeEventListener("wheel", wheel, true); };
  }, []);
  const key = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return; // Cmd/Ctrl zoom keys are taken at the document (above); other combinations are the browser's
    const z = zoomKey(e);
    if (e.key === "Escape") { e.stopPropagation(); onClose(); }
    else if (e.key === "ArrowRight") { e.preventDefault(); go(1); } else if (e.key === "ArrowLeft") { e.preventDefault(); go(-1); }
    else if (z) { e.preventDefault(); keyZoom(z); }
    else if (e.key === "Tab") { // keep focus inside the dialog
      const f = [...root.current!.querySelectorAll<HTMLElement>("button:not([disabled])")]; if (!f.length) return;
      const i = f.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    }
  };
  return (
    <div ref={root} className="lb" data-dh-slot="lightbox" role="dialog" aria-modal="true" aria-label={`${STR.gallery}: ${im.alt}`} tabIndex={-1} onKeyDown={key}>
      <div className="lb-top">
        {images.length > 1 ? <span className="lb-count" aria-live="polite">{index + 1} / {images.length}</span> : null}
        <span className="m-grow" />
        <button type="button" className="m-ctl lb-z" onClick={() => { const [x, y] = ctr(); zoomAt(zr.current.s / STEP, x, y); }} aria-label={STR.zoomOut} title={HINT(STR.zoomOut, "-")}><Icon n="minus" /></button>
        <button type="button" className="m-ctl lb-z" onClick={() => { const [x, y] = ctr(); zoomAt(zr.current.s * STEP, x, y); }} aria-label={STR.zoomIn} title={HINT(STR.zoomIn, "+")}><Icon n="plus" /></button>
        <button type="button" className="m-ctl lb-z lb-fit" onClick={() => setZ({ s: 1, x: 0, y: 0 })} aria-label={STR.zoomReset} title={HINT(STR.zoomReset, "0")}>{STR.fit}</button>
        <button type="button" className="m-ctl lb-close" onClick={onClose} aria-label={STR.close}><Icon n="close" /></button>
      </div>
      <div className="lb-stage" ref={stage} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel}>
        <div className={`lb-track${drag ? " is-drag" : ""}`} data-dh-slot="track" style={{ transform: `translateX(calc(${-index} * (100% + var(--gallery-slide-gap)) + ${drag}px))` }}>
          {images.map((m, k) => (
            <div key={k} className="lb-slide" aria-hidden={k !== index}>
              {k === index
                ? <img ref={img} src={m.href} alt={m.alt} draggable={false} style={{ transform: `translate(${z.x}px, ${z.y}px) scale(${z.s})`, cursor: z.s > 1.02 ? "zoom-out" : "zoom-in" }} />
                : <img src={m.href} alt="" draggable={false} loading={Math.abs(k - index) < 2 ? "eager" : "lazy"} />}
            </div>
          ))}
        </div>
        {images.length > 1 ? <button type="button" className="m-ctl lb-nav lb-prev" onClick={() => go(-1)} aria-label={STR.prev}><Icon n="left" size={26} /></button> : null}
        {images.length > 1 ? <button type="button" className="m-ctl lb-nav lb-next" onClick={() => go(1)} aria-label={STR.next}><Icon n="right" size={26} /></button> : null}
      </div>
      {images.length > 1 && images.length <= MAX_DOTS ? (
        <SelectorRow className="lb-dots" data-dh-slot="dots" role="group" aria-label={`${images.length} ${STR.images}`}>
          {images.map((m, k) => <button key={k} type="button" className="lb-dot dh-control" aria-label={`${STR.image} ${k + 1}: ${m.alt}`} aria-current={k === index ? "true" : undefined} onClick={() => onIndex(k)}><i /></button>)}
        </SelectorRow>
      ) : null}
            {/* the caption area is as tall as the tallest caption of the gallery at this width (a hidden copy of every caption shares its cell), so the picture and the arrows do not move from one picture to the next */}
      <div className="lb-capbox">
        <p className="lb-cap" data-dh-slot="caption"><b>{im.alt}</b>{extra(im) ? <span>{im.caption}</span> : null}</p>
        <div className="lb-capsize" aria-hidden="true">{images.map((m, k) => <p key={k} className="lb-cap"><b>{m.alt}</b>{extra(m) ? <span>{m.caption}</span> : null}</p>)}</div>
      </div>
    </div>
  );
}

/** Draw into the document's own root (the nearest .dh-doc), where the theme's variables live and no size container clips a fixed box. */
export function Portal({ root, children }: { root: React.RefObject<HTMLElement | null>; children: React.ReactNode }) {
  const target = root.current?.closest(".dh-doc") ?? document.body;
  return createPortal(children, target);
}
// a caption that only repeats the alt text is not shown twice
export const extra = (im: { alt: string; caption?: string }) => !!im.caption && im.caption.trim().toLowerCase() !== im.alt.trim().toLowerCase();
