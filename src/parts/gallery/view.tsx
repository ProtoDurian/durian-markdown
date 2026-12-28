import { SelectorRow } from "../kit/selector";
// The gallery part's view (format version 11): one image with zoom, a grid, or a carousel (swipe, keys, dots), and the
// full-screen viewer (lightbox.tsx: pinch and wheel zoom, drag to pan, arrows, Esc). Our own code, no library. Every
// address goes through the host's urlPolicy (as an image).
import React, { useEffect, useRef, useState } from "react";
import type { PartViewProps } from "../types";
import { Icon, STR, clamp } from "../downloads/media-ui";
import { refusedText, useMediaSrcs, useSeen } from "../../react/media-loader";
import type { GallerySpec } from "./part";
import { useStatic } from "../kit/static";
import { useExpandedHistory } from "../kit/expanded-history";
import { Lightbox, Portal, extra, type Im } from "./lightbox";
type GIm = GallerySpec["images"][number] & { href: string };

function GalleryLoaded({ data: spec, stage, static: stp, hrefs, why }: PartViewProps<GallerySpec> & { hrefs: (string | null)[]; why: string }) {
  // static (SPEC 4.1: the fence, the page, the host, print or reduce motion): every image at once, as a grid, with no arrows,
  // dots, swipe or lightbox; a printed carousel shows all its images, not the first one
  const sx = useStatic(stp, 0);
  const all = spec.images.map((im, k) => ({ ...im, href: hrefs[k] ?? null }));
  const imgs: GIm[] = all.filter((im): im is GIm => im.href !== null);
  const refused = all.length - imgs.length;
  const rootRef = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(Math.min(Math.max(0, spec.start - 1), Math.max(0, imgs.length - 1))), [lb, setLb] = useState<number | null>(null), [drag, setDrag] = useState(0);
  const ds = useRef<{ x: number; y: number; moved: boolean; w: number; t: number; axis: "" | "x" | "y" } | null>(null), openerRef = useRef<HTMLElement | null>(null);
  const { open: openHistory, close: closeHistory } = useExpandedHistory(() => { setLb(null); window.setTimeout(() => openerRef.current?.focus?.(), 0); });
  useEffect(() => { if (sx.on && lb !== null) closeHistory(); }, [sx.on, lb, closeHistory]);
  const n = imgs.length;
  void stage;
  const step = (d: number) => setI((k) => (spec.loop ? (k + d + n) % n : clamp(k + d, 0, n - 1)));
  const open = (k: number, el: HTMLElement) => { if (openHistory()) { openerRef.current = el; setLb(k); } };
  const cap = (im: GIm) => (extra(im) ? <figcaption data-dh-slot="caption"><b>{im.alt}</b><span>{im.caption}</span></figcaption> : <figcaption data-dh-slot="caption" className="is-alt"><span>{im.alt}</span></figcaption>);
  const box = n === 0 ? null : (
    sx.on && n > 1 ? (
      <div className="gl-grid" data-dh-slot="grid" style={{ "--gallery-cols": spec.view === "grid" ? spec.columns : Math.min(3, n) } as React.CSSProperties} data-ratio={spec.ratio}>
        {imgs.map((im, k) => <figure key={k} className="gl-cell" data-dh-slot="image"><img src={im.href} alt={im.alt} draggable={false} style={spec.ratio !== "auto" ? { aspectRatio: spec.ratio.replace(":", " / ") } : undefined} />{cap(im)}</figure>)}
      </div>
    ) : spec.view === "carousel" && n > 1 ? (
      <div className="gl-car" data-dh-slot="carousel" role="group" aria-roledescription="carousel" aria-label={spec.title || STR.gallery}
        onKeyDown={(e) => { if (e.key === "ArrowRight") { e.preventDefault(); step(1); } else if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); } else if (e.key === "Home") { e.preventDefault(); setI(0); } else if (e.key === "End") { e.preventDefault(); setI(n - 1); } }}>
        <div className="gl-view" tabIndex={0} aria-live="polite"
          onPointerDown={(e) => { ds.current = { x: e.clientX, y: e.clientY, moved: false, w: e.currentTarget.clientWidth, t: performance.now(), axis: "" }; (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); }}
          onPointerMove={(e) => { // the slide follows the finger once the move is mostly sideways; a mostly upward or downward move is the page's scroll
            const s = ds.current; if (!s) return; const dx = e.clientX - s.x, dy = e.clientY - s.y;
            if (!s.axis && Math.max(Math.abs(dx), Math.abs(dy)) > 8) { s.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y"; s.moved = true; }
            if (s.axis === "x") setDrag(!spec.loop && ((i === 0 && dx > 0) || (i === n - 1 && dx < 0)) ? dx * 0.3 : dx); }}
          onPointerUp={(e) => { // a long or a quick swipe goes to the next picture; a short slow one snaps back
            const s = ds.current; ds.current = null; const dx = e.clientX - (s?.x ?? e.clientX); setDrag(0);
            if (s?.moved) { if (s.axis === "x" && (Math.abs(dx) > Math.min(60, s.w / 5) || (performance.now() - s.t < 300 && Math.abs(dx) > 24))) step(dx < 0 ? 1 : -1); } else open(i, e.currentTarget as HTMLElement); }}
          onPointerCancel={() => { ds.current = null; setDrag(0); }}>
          <div className={`gl-track${drag ? " is-drag" : ""}`} style={{ transform: `translateX(calc(${-i} * (100% + var(--gallery-slide-gap)) + ${drag}px))` }}>
            {imgs.map((im, k) => (
              <figure key={k} className="gl-slide" data-dh-slot="image" aria-hidden={k !== i} aria-label={`${k + 1} ${STR.of} ${n}`} aria-roledescription="slide">
                <img src={im.href} alt={im.alt} draggable={false} loading={Math.abs(k - i) < 2 ? "eager" : "lazy"} style={spec.ratio !== "auto" ? { aspectRatio: spec.ratio.replace(":", " / ") } : undefined} />
                {cap(im)}
              </figure>
            ))}
          </div>
        </div>
        <button type="button" className="m-ctl gl-nav gl-prev" onClick={() => step(-1)} disabled={!spec.loop && i === 0} aria-label={STR.prev}><Icon n="left" size={24} /></button>
        <button type="button" className="m-ctl gl-nav gl-next" onClick={() => step(1)} disabled={!spec.loop && i === n - 1} aria-label={STR.next}><Icon n="right" size={24} /></button>
        <SelectorRow className="gl-dots" data-dh-slot="dots" role="group" aria-label={`${n} ${STR.images}`}>
          {imgs.map((im, k) => <button key={k} type="button" className="gl-dot dh-control" aria-label={`${STR.image} ${k + 1}: ${im.alt}`} aria-current={k === i ? "true" : undefined} onClick={() => setI(k)}><i /></button>)}
        </SelectorRow>
      </div>
    ) : spec.view === "grid" && n > 1 ? (
      <div className="gl-grid" data-dh-slot="grid" style={{ "--gallery-cols": spec.columns } as React.CSSProperties} data-ratio={spec.ratio}>
        {imgs.map((im, k) => (
          <figure key={k} className="gl-cell" data-dh-slot="image">
            <button type="button" className="gl-img" onClick={(e) => open(k, e.currentTarget)} aria-label={`${STR.image} ${k + 1}: ${im.alt}`}>
              <img src={im.href} alt="" loading="lazy" draggable={false} style={spec.ratio !== "auto" ? { aspectRatio: spec.ratio.replace(":", " / ") } : undefined} />
            </button>
            {cap(im)}
          </figure>
        ))}
      </div>
    ) : (
      <figure className="gl-one" data-dh-slot="image">
        <button type="button" className="gl-img" onClick={(e) => open(0, e.currentTarget)} aria-label={`${STR.image}: ${imgs[0].alt}`}><img src={imgs[0].href} alt={imgs[0].alt} loading="lazy" draggable={false} /></button>
        {cap(imgs[0])}
      </figure>
    )
  );
  return (
    <div ref={rootRef} className={`gl dh-media gl-v-${sx.on && n > 1 ? "grid" : spec.view}`} data-dh-static={sx.on || undefined}>
      {spec.title ? <p className="gl-title">{spec.title}</p> : null}
      {box}
      {refused ? <p className="m-err" role="note">{why}{refused === all.length ? "" : ` (${refused})`}</p> : null}
      {lb !== null && !sx.on ? <Portal root={rootRef}><Lightbox images={imgs} index={lb} onIndex={(k) => { setLb(k); setI(k); }} onClose={closeHistory} /></Portal> : null}
    </div>
  );
}

/** Asks the host's loader (when there is one) for every image first; the gallery is drawn once all have answered. Without a loader this is the urlPolicy, on the render, as in 0.7.0. */
export default function GalleryView(p: PartViewProps<GallerySpec>) {
  // with a loader the images are asked for once the gallery is near the viewport
  const wait = useRef<HTMLDivElement>(null), seen = useSeen(wait, 300, p.static !== undefined && p.static !== false);
  const states = useMediaSrcs("gallery", p.data.images.map((im) => ({ url: im.src, kind: "image" as const })), seen);
  if (states.some((s) => s.status === "loading" || s.status === "idle")) return <div ref={wait} className={`gl dh-media gl-v-${p.data.view}`}>{p.data.title ? <p className="gl-title">{p.data.title}</p> : null}<p className="m-note" role="status">{STR.loading}</p></div>;
  const firstRefused = states.find((s) => s.status === "refused");
  return <GalleryLoaded {...p} hrefs={states.map((s) => (s.status === "ready" ? s.src : null))} why={refusedText(STR.addressRefused, firstRefused)} />;
}
