// One page of the PDF viewer (0.11.0): the picture (a canvas), the text layer (words you can select), the form layer (pdf.js's
// own annotation layer, built with createElement: text boxes, check boxes, radio buttons, drop-downs), and the reader's marks
// (highlights under the words, notes on top). Every node is made by React or the DOM API: no HTML strings, strict Trusted Types.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { HL_COLORS, hit, type Mark, type Note } from "./edits";

export const TEXT_UP = 4;
/** the most pixels one canvas may have; a bigger page is drawn with fewer pixels per point (iPhone Safari stops at about 16.7 million) */
const MAX_PIXELS = 16_000_000;
export type Hit = { page: number; item: number };

/** pdf.js asks a link service for links and button actions. Forms need none: nothing is followed from a PDF. */
const noLinks = { externalLinkEnabled: false, externalLinkTarget: 0, externalLinkRel: "noreferrer", baseUrl: null, isInPresentationMode: false, pagesCount: 0, page: 1, rotation: 0, addLinkAttributes() {}, getDestinationHash: () => "#", getAnchorUrl: () => "#", goToDestination() {}, goToPage() {}, navigateTo() {}, executeNamedAction() {}, executeSetOCGState() {}, setHash() {}, eventBus: { dispatch() {}, on() {}, off() {} } };

export type PageProps = {
  doc: any; num: number; scale: number; pdfjs: any; hits: Hit[]; cur: Hit | null; size: { w: number; h: number };
  onSize: (n: number, w: number, h: number) => void; eager: boolean; rootEl: HTMLElement | null;
  /** false in a static page: no form layer and no marks */
  editable: boolean; marks: Mark[]; focusId: string | null;
  onNote: (id: string, value: string) => void; onNoteGone: (id: string) => void;
  /** a click on the page (not a selection): page units and screen position */
  onPageClick: (page: number, x: number, y: number, cx: number, cy: number) => void;
};

export function PageView(p: PageProps) {
  const { doc, num, scale, pdfjs, hits, cur, size, onSize, eager, rootEl, editable, marks, focusId } = p;
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), tl = useRef<HTMLDivElement>(null), al = useRef<HTMLDivElement>(null), layer = useRef<any>(null);
  const [vis, setVis] = useState(eager);
  useEffect(() => { setVis(eager); }, [eager]);
  useEffect(() => {
    if (eager || !box.current) return;
    const io = new IntersectionObserver((es) => setVis(es[es.length - 1].isIntersecting), { root: rootEl, rootMargin: "600px 0px" });
    io.observe(box.current); return () => io.disconnect();
  }, [eager, rootEl]);
  useEffect(() => {
    if (!vis) return; let dead = false, task: any = null; let tmp: HTMLCanvasElement | null = null;
    (async () => {
      const page = await doc.getPage(num); if (dead) return;
      const vp = page.getViewport({ scale }), c = cv.current!;
      const dpr = Math.max(0.5, Math.min(2, devicePixelRatio || 1, Math.sqrt(MAX_PIXELS / Math.max(1, vp.width * vp.height))));
      onSize(num, vp.width / scale, vp.height / scale);
      // The first picture is drawn straight onto the page's canvas (nothing to keep on screen yet). A later one (a zoom) is drawn on
      // a canvas of its own and copied over in one step, so the page never goes blank between two pictures.
      const target = c.dataset.drawn ? (tmp = document.createElement("canvas")) : c;
      target.width = Math.floor(vp.width * dpr); target.height = Math.floor(vp.height * dpr);
      task = page.render({ canvas: target, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined, ...(editable ? { annotationMode: pdfjs.AnnotationMode.ENABLE_FORMS } : {}) });
      try { await task.promise; } catch (e: any) { if (e?.name === "RenderingCancelledException") return; throw e; }
      if (dead) return;
      if (tmp) { c.width = tmp.width; c.height = tmp.height; c.getContext("2d")!.drawImage(tmp, 0, 0); tmp.width = 0; }
      c.dataset.drawn = "1";
      // The text layer is laid out TEXT_UP times larger and scaled back down by the browser, so each word keeps a real font size
      // (small print on a small page is not a word under 11 px) while the box over the picture is exactly the page.
      const t = tl.current!, up = page.getViewport({ scale: scale * TEXT_UP }); t.textContent = ""; t.style.setProperty("--total-scale-factor", String(scale * TEXT_UP));
      t.style.width = `${up.width}px`; t.style.height = `${up.height}px`; t.style.transform = `scale(${1 / TEXT_UP})`;
      const L = new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: t, viewport: up });
      layer.current = L; await L.render();
      if (dead) return; mark();
      if (editable && al.current) {
        // the form: pdf.js's annotation layer, only for form fields (links in a PDF are never followed here)
        const annots = ((await page.getAnnotations({ intent: "display" })) as any[]).filter((a) => a.subtype === "Widget");
        if (dead) return; al.current.textContent = "";
        if (annots.length) {
          const view = vp.clone({ dontFlip: true });
          const AL = new pdfjs.AnnotationLayer({ div: al.current, page, viewport: view, linkService: noLinks, annotationStorage: doc.annotationStorage, accessibilityManager: null, annotationCanvasMap: null, annotationEditorUIManager: null, structTreeLayer: null, commentManager: null });
          await AL.render({ annotations: annots, viewport: view, div: al.current, linkService: noLinks, annotationStorage: doc.annotationStorage, renderForms: true, enableScripting: false, hasJSActions: false, downloadManager: null, imageResourcesPath: "", enableAnnotationEditing: false, fieldObjects: null });
        }
      }
    })().catch(() => {});
    return () => { dead = true; if (tmp) tmp.width = 0; try { task?.cancel(); } catch {} };
  }, [vis, doc, num, scale]); // eslint-disable-line
  const mark = useCallback(() => {
    const L = layer.current; if (!L) return;
    const mine = new Set(hits.filter((h) => h.page === num).map((h) => h.item));
    (L.textDivs as HTMLElement[]).forEach((d, i) => { d.classList.toggle("is-hit", mine.has(i)); d.classList.toggle("is-cur", !!cur && cur.page === num && cur.item === i); });
    if (cur && cur.page === num) (L.textDivs[cur.item] as HTMLElement | undefined)?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [hits, cur, num]);
  useEffect(mark, [mark]);
  const unit = size.w > 0 ? scale : 1;
  const click = (e: React.MouseEvent) => {
    if (!editable) return;
    const t = e.target as HTMLElement; if (t.closest("textarea,input,select,button,.annotationLayer section,.pv-note")) return;
    if (!getSelection()?.isCollapsed) return;
    const r = box.current!.getBoundingClientRect(), f = r.width / ((size.w || 1) / scale);
    p.onPageClick(num, (e.clientX - r.left) / f, (e.clientY - r.top) / f, e.clientX, e.clientY);
  };
  return (
    <div ref={box} className="pv-page" data-dh-slot="page" data-page={num} onClick={click}
      style={{ width: size.w || undefined, height: size.h || undefined, ["--total-scale-factor" as any]: scale, ["--scale-round-x" as any]: "1px", ["--scale-round-y" as any]: "1px" }}>
      <canvas ref={cv} />
      {editable ? <div className="pv-marks" aria-hidden="true">
        {marks.filter((m) => m.kind === "hl" && m.page === num).flatMap((m: any) => m.boxes.map((b: number[], i: number) => (
          <i key={`${m.id}-${i}`} data-mark={m.id} style={{ left: b[0] * unit, top: b[1] * unit, width: (b[2] - b[0]) * unit, height: (b[3] - b[1]) * unit, background: `rgb(${HL_COLORS[m.color as keyof typeof HL_COLORS].join(",")})` }} />
        )))}
      </div> : null}
      <div ref={tl} className="textLayer" />
      {editable ? <div ref={al} className="annotationLayer" data-dh-slot="form" /> : null}
      {editable ? marks.filter((m): m is Note => m.kind === "note" && m.page === num).map((m) => (
        <NoteBox key={m.id} m={m} unit={unit} focus={focusId === m.id} onChange={p.onNote} onGone={p.onNoteGone} />
      )) : null}
    </div>
  );
}

/** a text note: a box you type in, in place. Empty when you leave it: it is dropped. */
function NoteBox({ m, unit, focus, onChange, onGone }: { m: Note; unit: number; focus: boolean; onChange: (id: string, v: string) => void; onGone: (id: string) => void }) {
  const ta = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (focus) ta.current?.focus(); }, [focus]);
  const rows = Math.max(1, m.value.split("\n").length);
  return (
    <textarea ref={ta} className="pv-note" data-note={m.id} value={m.value} rows={rows} aria-label="Note" spellCheck
      style={{ left: m.x * unit, top: m.y * unit, width: m.w * unit, fontSize: m.size * unit, lineHeight: 1.25, height: rows * m.size * 1.25 * unit + 6 }}
      onChange={(e) => onChange(m.id, e.target.value)} onBlur={() => { if (!m.value.trim()) onGone(m.id); }} />
  );
}
