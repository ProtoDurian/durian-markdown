// The PDF part's view (format version 11): pages drawn by pdf.js (isEvalSupported: false).
// A page at a time or scrolling, page number and count, zoom (buttons, fit width, fit page, two-finger pinch, Ctrl+wheel),
// search, the outline, Download. The words are selectable (pdf.js's text layer, built with createElement and textContent).
// 0.11.0: highlights, text notes and form fields can be edited; the edits are kept in this browser until Reset, and
// "Download my copy" writes them into a copy of the file with pdf.js's own saveDocument() (no second library).
// The file is fetched by us and checked at load (size, pages) against the caps before pdf.js parses it.
//
// Loading: nothing is fetched until the viewer is near the screen (a page that has a PDF far down does not pay for it), then
// the file, pdf.js and its worker are fetched at the same time.
//
// The worker: `new Worker(url)` is a script-URL sink, and a page that allows no policy (strict Trusted Types) cannot make a
// Trusted URL. So the default is pdf.js's own "fake worker" way: the worker module is imported (the host's bundler makes it a
// chunk of its own origin) into the main thread and handed over as `globalThis.pdfjsWorker`, which is not a sink. A host that
// wants a real Worker (the page keeps its scrolling smooth on a big file) serves pdf.worker.min.mjs from its own origin and
// says so: <html data-dh-pdf-worker="worker" data-dh-pdf-worker-src="/assets/pdf.worker.min.mjs">; that is used only when the
// page's own header does not require Trusted Types.
import React, { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Budget, partLimitsOf } from "../../core/budget";
import type { PartViewProps } from "../types";
import { Icon, STR, clamp, useMediaUrl } from "../downloads/media-ui";
import { pdfBytes } from "./load";
import { useClaims, useMediaVia } from "../../react/media-loader";
import type { PdfSpec } from "./part";
import { useStatic } from "../kit/static";
import { SelectorRow } from "../kit/selector";
import { PageView, type Hit } from "./page";
import { HL_COLORS, MAX_EDIT_BYTES, MAX_MARKS, dropEdits, editKey, editedName, editorEntries, emptyEdits, hit, lineBoxes, loadEdits, newId, saveEdits, type Box, type Edits, type HlColor, type Mark } from "./edits";

const H = { s: 380, m: 560, l: 760 } as const;
const MIN_ZOOM = 0.25, MAX_ZOOM = 4;
const T = {
  edit: "Edit", editTitle: "Highlight, add notes, fill in the form", highlight: "Highlight", note: "Note", undo: "Undo", reset: "Reset", resetAsk: "Reset all edits?", yes: "Yes", no: "No",
  copy: "Download my copy", original: "Download the original file", remove: "Remove highlight", selectFirst: "Select some words, then press Highlight.", placeNote: "Tap the page where the note goes.",
  kept: "kept in this browser until you press Reset", notKept: "Your browser would not keep the edits: download your copy so they are not lost.", tooBig: `These edits are too big to keep in this browser (at most ${MAX_MARKS} marks and ${MAX_EDIT_BYTES / 1000} KB for one file): download your copy so they are not lost.`, none: "No edits yet. Fill in the form, select words to highlight, or add a note.",
  saving: "Making your copy", saveFail: "The copy could not be made", colour: "Highlight colour",
  colours: { yellow: "Yellow", green: "Green", pink: "Pink", blue: "Blue" } as Record<HlColor, string>,
};
let libP: Promise<any> | null = null;
/** does the page's own header require Trusted Types (a HEAD request to the page itself)? */
async function strictTT(): Promise<boolean> {
  if (!(window as any).trustedTypes) return false;
  try { const r = await fetch(location.href, { method: "HEAD", cache: "force-cache" }); return (r.headers.get("content-security-policy") ?? "").toLowerCase().includes("require-trusted-types-for"); } catch { return false; }
}
/** pdf.js and its worker module, fetched at the same time */
function lib(): Promise<any> {
  return (libP ??= (async () => {
    const html = document.documentElement.dataset;
    const wantReal = html.dhPdfWorker === "worker" && !!html.dhPdfWorkerSrc;
    const [pdfjs, real, worker] = await Promise.all([
      import("pdfjs-dist/build/pdf.min.mjs") as Promise<any>,
      wantReal ? strictTT().then((t) => !t) : Promise.resolve(false),
      import("pdfjs-dist/build/pdf.worker.min.mjs") as Promise<any>,
    ]);
    if (real) pdfjs.GlobalWorkerOptions.workerSrc = new URL(html.dhPdfWorkerSrc!, location.href).href;
    else {
      // the worker module runs on the main thread: no Worker, no script URL, nothing for a Trusted Types policy to refuse
      pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdf.worker.min.mjs", location.href).href;   // never fetched: the module below answers
      (globalThis as any).pdfjsWorker = worker;
    }
    return pdfjs;
  })().catch((e) => { libP = null; throw e; }));
}
/** a budget of its own for one search over the text (the page's budget was spent when it was parsed) */
const scratch = () => new Budget(partLimitsOf(), null, null, "the pdf part");

type OutlineItem = { title: string; page: number; depth: number };
type Sel = { boxes: Record<number, Box[]>; text: string };

export default function PdfView({ data: spec, static: stp }: PartViewProps<PdfSpec>) {
  // static (SPEC 4.1): one page (its page=, else the first) at the box's width, drawn at once, with no toolbar, search,
  // outline, swipe or editing; the file's address stays a plain link under it
  const sx = useStatic(stp, 0);
  const url = useMediaUrl();
  const via = useMediaVia("pdf"), claims = useClaims();
  const src = url(spec.src, "image") ?? "", caps = spec.caps;
  const root = useRef<HTMLDivElement>(null), body = useRef<HTMLDivElement>(null), pages = useRef<HTMLDivElement>(null), sheet = useRef<HTMLDivElement>(null), qin = useRef<HTMLInputElement>(null);
  const [pdfjs, setPdfjs] = useState<any>(null), [doc, setDoc] = useState<any>(null), [n, setN] = useState(0), [page, setPage] = useState(spec.page), [err, setErr] = useState(""), [note, setNote] = useState("");
  const [mode, setMode] = useState<"fitw" | "fitp" | number>("fitw"), [box, setBox] = useState({ w: 0, h: 0 }), [dims, setDims] = useState<Record<number, { w: number; h: number }>>({});
  const [outline, setOutline] = useState<OutlineItem[]>([]), [showOutline, setShowOutline] = useState(false), [q, setQ] = useState(""), [hits, setHits] = useState<Hit[]>([]), [hitI, setHitI] = useState(0), [busy, setBusy] = useState(false), [searching, setSearching] = useState(false);
  const [view, setView] = useState(spec.view), [ready, setReady] = useState(false);
  const [retry, setRetry] = useState(0), [near, setNear] = useState(false);
  const h = H[spec.height as keyof typeof H] ?? 560;
  const texts = useRef<Record<number, string[]>>({}), sw = useRef<{ x: number; y: number } | null>(null);

  // ---- editing: the marks (highlights, notes), the form values (kept by pdf.js in doc.annotationStorage), the saved copy
  const [marks, setMarks] = useState<Mark[]>([]), [fieldN, setFieldN] = useState(0), [editing, setEditing] = useState(false), [tool, setTool] = useState<"none" | "note">("none");
  const [color, setColor] = useState<HlColor>("yellow"), [hasSel, setHasSel] = useState(false), [asking, setAsking] = useState(false), [kept, setKept] = useState<"" | "big" | "blocked">(""), [making, setMaking] = useState(false);
  const [focusId, setFocusId] = useState<string | null>(null), [pop, setPop] = useState<{ id: string; x: number; y: number } | null>(null), [msg, setMsg] = useState("");
  const editId = `pv-edit-${useId().replace(/:/g, "")}`;
  const marksRef = useRef<Mark[]>([]), fp = useRef(""), base = useRef<Edits>(emptyEdits()), pending = useRef<Sel | null>(null), saveT = useRef(0), quiet = useRef(false), resume = useRef<number | null>(null), dimsRef = useRef(dims);
  dimsRef.current = dims;

  // ---- load: fetch the file ourselves, check the caps, then let pdf.js read it. Not before the viewer is near the screen.
  useEffect(() => {
    if (sx.on) { setNear(true); return; }
    const el = root.current; if (!el || typeof IntersectionObserver === "undefined") { setNear(true); return; }
    // already near (a link to this part, or it is at the top)? Start at once: an observer's first answer waits for a frame, which a
    // busy page (hydrating a long document, a slow phone) can delay by seconds.
    const r = el.getBoundingClientRect(); if (r.bottom > -1500 && r.top < innerHeight + 1500) { setNear(true); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setNear(true); io.disconnect(); } }, { rootMargin: "1500px 0px" });
    io.observe(el); return () => io.disconnect();
  }, [sx.on]);
  useEffect(() => {
    if (!near) return;
    let dead = false, task: any = null; const controller = new AbortController();
    setErr(""); setReady(false); setDoc(null); setN(0);
    (async () => {
      try {
        if (!src) throw new Error(STR.addressRefused);
        const [buf, lj] = await Promise.all([pdfBytes(src, caps.bytes, controller.signal, via(spec.src, "pdf")), lib()]);
        if (dead) return;
        const size = buf.byteLength;   // read now: pdf.js may take the buffer over
        task = lj.getDocument({ data: buf, isEvalSupported: false, enableScripting: false, useWorkerFetch: false, verbosity: 0 });
        const d = await task.promise; if (dead) { d.destroy(); return; }
        if (d.numPages > caps.pages) { try { d.destroy(); } catch {} throw new Error(`the document has ${d.numPages} pages; the most is ${caps.pages}`); }
        // the edits kept in this browser for this very file (every fingerprint and the byte length) are put back before any page is drawn
        fp.current = editKey(d.fingerprints, size);
        const saved = sx.on || !fp.current ? emptyEdits() : loadEdits(fp.current);
        for (const [k, v] of Object.entries(saved.fields)) d.annotationStorage.setValue(k, v as object);
        d.annotationStorage.resetModified();
        d.annotationStorage.onSetModified = () => { clearTimeout(saveT.current); saveT.current = window.setTimeout(() => persist(d), 400); };
        base.current = saved; marksRef.current = saved.marks; setMarks(saved.marks); setFieldN(Object.keys(saved.fields).length); setKept(""); setAsking(false);
        // the first page's real shape is read before anything is drawn, so the first picture is already at the right size (no second draw)
        const start = clamp(resume.current ?? spec.page, 1, d.numPages);
        try { const vp = (await d.getPage(start)).getViewport({ scale: 1 }); if (dead) return; setDims((x) => ({ ...x, [start]: { w: vp.width, h: vp.height } })); } catch {}
        setPdfjs(lj); setDoc(d); setN(d.numPages); setPage(start); resume.current = null; setReady(true);
        if (!sx.on && (saved.marks.length || Object.keys(saved.fields).length)) setEditing(true);
        try {
          const o = await d.getOutline(); const flat: OutlineItem[] = [];
          const walk = async (items: any[], depth: number) => { for (const it of items ?? []) { if (flat.length >= 200 || depth > 3) return; let pg = 0; try { const dest = typeof it.dest === "string" ? await d.getDestination(it.dest) : it.dest; if (dest) pg = (await d.getPageIndex(dest[0])) + 1; } catch {} const tt = String(it.title ?? "").trim(), h = tt.length / 2; // a heading that a page repeats in its anchor reads twice: keep one
          flat.push({ title: (tt.length % 2 === 0 && tt.slice(0, h) === tt.slice(h) ? tt.slice(0, h) : tt).slice(0, 120), page: pg, depth }); await walk(it.items, depth + 1); } };
          await walk(o ?? [], 0); if (!dead) setOutline(flat.filter((x) => x.page));
        } catch {}
        // a file with form fields opens the edit row, so Reset and Download my copy are where the reader looks
        if (!sx.on) { try { const a = await (await d.getPage(1)).getAnnotations({ intent: "display" }); if (!dead && a.some((x: any) => x.subtype === "Widget")) { setEditing(true); } } catch {} }
      } catch (e: any) { if (!dead) setErr(`${spec.src}: ${e?.message ?? e}`); }
    })();
    return () => { dead = true; clearTimeout(saveT.current); controller.abort(); try { task?.destroy(); } catch {} };
  }, [src, caps, retry, near]); // eslint-disable-line
  useEffect(() => {
    const el = body.current; if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: pages.current?.clientWidth ?? el.clientWidth, h: pages.current?.clientHeight ?? el.clientHeight })); ro.observe(el); if (pages.current) ro.observe(pages.current);
    return () => ro.disconnect();
  }, []);   // the box is measured from the start, so the first picture is drawn at the fitted size

  // ratio= describes a shape, not PDF point units. Normalize its width so the fit scale's lower bound is consistent.
  const loadingSize = spec.ratio ? { w: 612, h: 612 * spec.ratio.h / spec.ratio.w } : { w: 612, h: 792 };
  const first = dims[page] ?? dims[1] ?? loadingSize;
  // height= is a ceiling for one page, a fixed reading window for scrolling. Fit Page uses that ceiling rather than
  // the current (possibly shorter) body; otherwise resizing the body would repeatedly shrink the page itself.
  // The sheet has 12 px of padding on each side.
  const fitW = box.w ? Math.max(0.2, (box.w - 24) / first.w) : 1, fitP = Math.min(fitW, Math.max(0.2, (h - 24) / first.h));
  const scale = mode === "fitw" ? fitW : mode === "fitp" ? fitP : mode;
  const compact = sx.on || view === "page";
  // The size container supplies a fitted height even in SSR, before ResizeObserver or the PDF has answered.
  const bodyHeight = compact ? box.w === 0 && mode === "fitw"
    ? `min(${h}px, calc((100cqw - 24px) * ${first.h / first.w} + 24px))`
    : Math.min(h, first.h * scale + 24) : h;
  const scaleRef = useRef(scale); scaleRef.current = scale;
  const zoom = (f: number) => { const c = centre(); anchor.current = { ...c, from: scaleRef.current }; setMode(clamp(Math.round(scale * f * 100) / 100, MIN_ZOOM, MAX_ZOOM)); };
  const go = useCallback((p: number) => { const x = clamp(Math.round(p), 1, n || 1); setPage(x); if (view === "scroll") pages.current?.querySelector<HTMLElement>(`[data-page="${x}"]`)?.scrollIntoView({ block: "start" }); else pages.current?.scrollTo({ top: 0, left: 0 }); }, [n, view]);
  const onSize = useCallback((k: number, w: number, hh: number) => setDims((d) => (d[k] && Math.abs(d[k].w - w) < 0.5 && Math.abs(d[k].h - hh) < 0.5 ? d : { ...d, [k]: { w, h: hh } })), []);
  // scrolling mode: the page in view is the current one
  useEffect(() => {
    if (view !== "scroll" || !pages.current || !ready) return; const el = pages.current;
    const f = () => { let best = 1, bd = 1e9; el.querySelectorAll<HTMLElement>(".pv-page").forEach((p) => { const d = Math.abs(p.offsetTop - el.scrollTop - 20); if (d < bd) { bd = d; best = +p.dataset.page!; } }); setPage(best); };
    el.addEventListener("scroll", f, { passive: true }); return () => el.removeEventListener("scroll", f);
  }, [view, ready]);
  useEffect(() => { if (view === "scroll" && ready && spec.page > 1) window.setTimeout(() => go(spec.page), 50); }, [ready, view]); // eslint-disable-line

  // ---- zoom by gesture. A pinch or Ctrl+wheel only scales the sheet with CSS while it goes on (cheap); when it ends, the
  // pages are drawn again at the new size and the scroll position is moved so the point under the fingers stays put.
  const anchor = useRef<{ fx: number; fy: number; cx: number; cy: number; from: number } | null>(null);
  const gest = useRef<{ from: number; f: number; cx: number; cy: number } | null>(null), wheelT = useRef(0);
  const centre = () => { const el = pages.current; return el ? { fx: (el.scrollLeft + el.clientWidth / 2) / Math.max(1, el.scrollWidth), fy: (el.scrollTop + el.clientHeight / 2) / Math.max(1, el.scrollHeight), cx: el.clientWidth / 2, cy: el.clientHeight / 2 } : { fx: 0, fy: 0, cx: 0, cy: 0 }; };
  const preview = (from: number, f: number, cx: number, cy: number) => {
    const el = pages.current, s = sheet.current; if (!el || !s) return;
    const ff = clamp(from * f, MIN_ZOOM, MAX_ZOOM) / from; gest.current = { from, f: ff, cx, cy };
    s.style.transformOrigin = `${el.scrollLeft + cx}px ${el.scrollTop + cy}px`; s.style.transform = `scale(${ff})`;
  };
  const commit = () => {
    const g = gest.current, el = pages.current, s = sheet.current; gest.current = null; if (!g || !el || !s) return;
    const px = el.scrollLeft + g.cx, py = el.scrollTop + g.cy;
    s.style.transform = ""; s.style.transformOrigin = "";
    const next = clamp(Math.round(g.from * g.f * 100) / 100, MIN_ZOOM, MAX_ZOOM);
    anchor.current = { fx: px / Math.max(1, el.scrollWidth), fy: py / Math.max(1, el.scrollHeight), cx: g.cx, cy: g.cy, from: g.from };
    if (Math.abs(next - g.from) < 0.005) { anchor.current = null; return; }
    setMode(next);
  };
  // after the pages have their new size, put the point that was under the fingers back under them
  useLayoutEffect(() => {
    const a = anchor.current, el = pages.current; if (!a || !el) return; anchor.current = null;
    if (a.from === scale) return;
    el.scrollLeft = a.fx * el.scrollWidth - a.cx; el.scrollTop = a.fy * el.scrollHeight - a.cy;
  }, [scale]);
  useEffect(() => {
    const el = pages.current; if (!el || !ready || sx.on) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;     // a pinch on a laptop trackpad arrives as Ctrl+wheel
      e.preventDefault(); const r = el.getBoundingClientRect(), g = gest.current;
      const f = (g?.f ?? 1) * Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : Math.abs(e.deltaY) >= 50 ? 0.0015 : 0.01));
      preview(g?.from ?? scaleRef.current, f, g?.cx ?? e.clientX - r.left, g?.cy ?? e.clientY - r.top);
      clearTimeout(wheelT.current); wheelT.current = window.setTimeout(commit, 160);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    // Safari on a Mac sends its own gesture events for a trackpad pinch
    const gstart = (e: any) => { e.preventDefault(); const r = el.getBoundingClientRect(); preview(scaleRef.current, 1, (e.clientX ?? r.width / 2 + r.left) - r.left, (e.clientY ?? r.height / 2 + r.top) - r.top); };
    const gchange = (e: any) => { e.preventDefault(); const g = gest.current; if (g) preview(g.from, e.scale, g.cx, g.cy); };
    const gend = (e: any) => { e.preventDefault(); commit(); };
    el.addEventListener("gesturestart", gstart); el.addEventListener("gesturechange", gchange); el.addEventListener("gestureend", gend);
    return () => { el.removeEventListener("wheel", wheel); el.removeEventListener("gesturestart", gstart); el.removeEventListener("gesturechange", gchange); el.removeEventListener("gestureend", gend); clearTimeout(wheelT.current); };
  }, [ready, sx.on]); // eslint-disable-line

  // ---- search: the text of every page is read once, and each run is charged a budget of its own
  const find = useCallback(async (query: string) => {
    const qq = query.trim().toLowerCase(); if (!doc || !qq) { setHits([]); setHitI(0); return; }
    setBusy(true); const b = scratch(); const out: Hit[] = [];
    try {
      for (let p = 1; p <= n; p++) {
        if (!texts.current[p]) texts.current[p] = ((await (await doc.getPage(p)).getTextContent()).items as any[]).map((x) => String(x.str ?? ""));
        const items = texts.current[p]; b.charge(items.length, 1);
        items.forEach((s, i) => { if (s.toLowerCase().includes(qq) && out.length < 2000) out.push({ page: p, item: i }); });
      }
      setNote("");
    } catch (e: any) { setNote(`${STR.findInPdf}: too much work; make the search smaller`); out.length = 0; }
    setHits(out); setHitI(0); setBusy(false); if (out[0]) go(out[0].page);
  }, [doc, n, go]);
  const step = (d: number) => { if (!hits.length) return; const k = (hitI + d + hits.length) % hits.length; setHitI(k); go(hits[k].page); };

  // ---- keeping the edits: the form values (from pdf.js) and the marks go into localStorage under the file's fingerprint
  const readFields = (d: any): Record<string, unknown> => {
    const out: Record<string, unknown> = {}; const m: Map<string, unknown> | null = d.annotationStorage.serializable.map;
    if (m) for (const [k, v] of m) if (!k.startsWith("pdfjs_internal_editor_")) out[k] = JSON.parse(JSON.stringify(v));
    return out;
  };
  const persist = (d: any, nextMarks?: Mark[]) => {
    if (quiet.current || !fp.current) return;
    const fields = readFields(d); d.annotationStorage.resetModified();
    const e: Edits = { v: 1, fields, marks: nextMarks ?? marksRef.current };
    const r = saveEdits(fp.current, e, base.current); setKept(r.ok ? "" : r.why ?? "blocked");
    // another viewer of this file (or another tab) may have written marks since: they are shown here too. Form values stay as they are on screen.
    if (JSON.stringify(r.edits.marks) !== JSON.stringify(e.marks)) { marksRef.current = r.edits.marks; setMarks(r.edits.marks); }
    base.current = { v: 1, fields, marks: r.edits.marks }; setFieldN(Object.keys(fields).length);
  };
  const changeMarks = (f: (m: Mark[]) => Mark[]) => {
    const next = f(marksRef.current); marksRef.current = next; setMarks(next); if (doc) persist(doc, next);
  };

  // the words that are selected now, as boxes in page units (kept, because pressing a button can drop the selection on a phone)
  useEffect(() => {
    if (sx.on || !ready) return; const el = pages.current; if (!el) return;
    const on = () => {
      const s = getSelection(); if (!s || s.isCollapsed || !s.rangeCount) return;
      const r = s.getRangeAt(0); if (!el.contains(r.commonAncestorContainer)) return;
      const boxes: Record<number, Box[]> = {};
      el.querySelectorAll<HTMLElement>(".pv-page").forEach((pg) => {
        if (!r.intersectsNode(pg)) return; const num = +pg.dataset.page!, pr = pg.getBoundingClientRect(), dd = dimsRef.current[num]; if (!dd || !pr.width) return; const f = pr.width / dd.w, list: Box[] = [];
        pg.querySelectorAll<HTMLElement>(".textLayer span").forEach((sp) => {
          const t = sp.firstChild; if (!t || t.nodeType !== 3 || !r.intersectsNode(sp)) return;
          const len = (t as Text).length, a = r.startContainer === t ? r.startOffset : 0, b = r.endContainer === t ? r.endOffset : len; if (b <= a) return;
          const sub = document.createRange(); sub.setStart(t, a); sub.setEnd(t, b);
          for (const rc of Array.from(sub.getClientRects())) list.push([(rc.left - pr.left) / f, (rc.top - pr.top) / f, (rc.right - pr.left) / f, (rc.bottom - pr.top) / f]);
        });
        const lines = lineBoxes(list); if (lines.length) boxes[num] = lines;
      });
      if (Object.keys(boxes).length) { pending.current = { boxes, text: s.toString().replace(/\s+/g, " ").trim().slice(0, 300) }; setHasSel(true); }
    };
    const down = (e: Event) => { if (pages.current?.contains(e.target as Node)) { pending.current = null; setHasSel(false); } };
    document.addEventListener("selectionchange", on); el.addEventListener("pointerdown", down, true);
    return () => { document.removeEventListener("selectionchange", on); el.removeEventListener("pointerdown", down, true); };
  }, [ready, sx.on]);
  const highlight = () => {
    const s = pending.current; if (!s) return;
    changeMarks((m) => [...m, ...Object.entries(s.boxes).map(([pg, boxes]) => ({ id: newId(), kind: "hl" as const, page: +pg, color, boxes, text: s.text }))]);
    pending.current = null; setHasSel(false); try { getSelection()?.removeAllRanges(); } catch {}
    setMsg("Highlight added");
  };
  const addNote = (pg: number, x: number, y: number) => {
    const dd = dimsRef.current[pg] ?? first, w = Math.max(80, Math.min(220, dd.w - x - 8)), id = newId();
    changeMarks((m) => [...m, { id, kind: "note", page: pg, x: Math.max(0, x), y: Math.max(0, y), w, value: "", size: 12 }]); setFocusId(id); setTool("none");
  };
  const pageClick = (pg: number, x: number, y: number, cx: number, cy: number) => {
    if (tool === "note") { addNote(pg, x, y); return; }
    const m = [...marksRef.current].reverse().find((k) => k.kind === "hl" && k.page === pg && hit(k.boxes, x, y));
    const r = root.current!.getBoundingClientRect();
    setPop(m ? { id: m.id, x: cx - r.left, y: cy - r.top } : null);
  };
  useEffect(() => {
    if (!pop) return; const off = (e: Event) => { if (!(e.target as HTMLElement).closest?.(".pv-pop")) setPop(null); };
    document.addEventListener("pointerdown", off, true); return () => document.removeEventListener("pointerdown", off, true);
  }, [pop]);
  const undo = () => { const last = marksRef.current[marksRef.current.length - 1]; if (last) { changeMarks((m) => m.slice(0, -1)); setMsg("Edit undone"); } };
  const total = fieldN + marks.length;
  const reset = () => {
    dropEdits(fp.current); base.current = emptyEdits(); marksRef.current = []; setMarks([]); setFieldN(0); setAsking(false); setPop(null); setKept(""); setMsg("All edits were reset");
    resume.current = page; setRetry((r) => r + 1);     // the file is read again, so every form box is back to what the file says
  };
  const download = async () => {
    if (!doc || making) return; setMaking(true); setMsg(T.saving); quiet.current = true;
    const st = doc.annotationStorage; let keys: string[] = [];
    try {
      const vps: Record<number, any> = {};
      for (const m of marksRef.current) if (!vps[m.page]) vps[m.page] = (await doc.getPage(m.page)).getViewport({ scale: 1 });
      const entries = editorEntries(marksRef.current, (pg, x, y) => vps[pg].convertToPdfPoint(x, y));
      keys = Object.keys(entries); for (const k of keys) st.setValue(k, entries[k]);
      const bytes: Uint8Array = await doc.saveDocument();
      const a = document.createElement("a"), href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
      a.href = href; a.download = editedName(spec.src); a.rel = "noopener"; root.current?.append(a); a.click(); a.remove(); window.setTimeout(() => URL.revokeObjectURL(href), 20000);
      setMsg("Your copy was downloaded");
    } catch { setMsg(T.saveFail); }
    finally { for (const k of keys) st.remove(k); st.resetModified(); quiet.current = false; setMaking(false); }
  };

  const key = (e: React.KeyboardEvent) => {
    const t = e.target as HTMLElement; if (t.tagName === "TEXTAREA" || t.tagName === "SELECT" || (t.tagName === "INPUT" && t !== qin.current)) { if (e.key === "Escape") (t as HTMLElement).blur(); return; }
    if (t === qin.current) { if (e.key === "Enter") { e.preventDefault(); if (hits.length && qin.current?.value.trim().toLowerCase() === q.trim().toLowerCase() && hits.length) step(e.shiftKey ? -1 : 1); else void find(qin.current!.value); } else if (e.key === "Escape") { setQ(""); setHits([]); pages.current?.focus(); } return; }
    if (e.key === "Escape") { if (pop) { setPop(null); return; } if (asking) { setAsking(false); return; } if (tool === "note") { setTool("none"); return; } }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (t.tagName === "BUTTON" && (e.key === " " || e.key === "Enter")) return;
    const inPages = pages.current?.contains(t);
    if (e.key === "Enter" && tool === "note" && inPages) { e.preventDefault(); addNote(page, 36, 36); return; }
    if (e.key === "PageDown" || (view === "page" && e.key === "ArrowRight" && inPages)) { e.preventDefault(); go(page + 1); }
    else if (e.key === "PageUp" || (view === "page" && e.key === "ArrowLeft" && inPages)) { e.preventDefault(); go(page - 1); }
    else if (e.key === "Home" && inPages) { e.preventDefault(); go(1); } else if (e.key === "End" && inPages) { e.preventDefault(); go(n); }
    else if (e.key === "+" || e.key === "=") { e.preventDefault(); zoom(1.25); } else if (e.key === "-") { e.preventDefault(); zoom(0.8); } else if (e.key === "0") { e.preventDefault(); setMode("fitw"); }
    else if (e.key === "/") { e.preventDefault(); setSearching(true); window.setTimeout(() => qin.current?.focus(), 0); }
    else if (e.key === "Escape" && showOutline) setShowOutline(false);
  };
  // touch: a swipe turns the page (in the page view, when the page is not wider than the box); two fingers zoom
  const fingers = useRef(new Map<number, { x: number; y: number }>()), pinch = useRef<{ d: number; from: number } | null>(null);
  const mid = () => { const [a, b] = [...fingers.current.values()]; const r = pages.current!.getBoundingClientRect(); return { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2 - r.left, cy: (a.y + b.y) / 2 - r.top }; };
  const swipe = {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.pointerType === "mouse") return; fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.current.size === 2) { sw.current = null; const m = mid(); pinch.current = { d: Math.max(1, m.d), from: gest.current?.from ?? scaleRef.current }; preview(pinch.current.from, 1, m.cx, m.cy); }
      else if (fingers.current.size === 1) sw.current = { x: e.clientX, y: e.clientY };
    },
    onPointerMove: (e: React.PointerEvent) => {
      const f = fingers.current.get(e.pointerId); if (!f) return; f.x = e.clientX; f.y = e.clientY;
      if (pinch.current && fingers.current.size >= 2) { const m = mid(); preview(pinch.current.from, m.d / pinch.current.d, m.cx, m.cy); }
    },
    onPointerUp: (e: React.PointerEvent) => {
      const known = fingers.current.delete(e.pointerId); if (!known) return;
      if (pinch.current) { if (fingers.current.size < 2) { pinch.current = null; commit(); } sw.current = null; return; }
      const s = sw.current; sw.current = null; if (!s || view !== "page") return; const dx = e.clientX - s.x, dy = e.clientY - s.y; const el = pages.current!; if (el.scrollWidth > el.clientWidth + 2) return; if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(page + (dx < 0 ? 1 : -1));
    },
    onPointerCancel: (e: React.PointerEvent) => { fingers.current.delete(e.pointerId); sw.current = null; if (pinch.current && fingers.current.size < 2) { pinch.current = null; commit(); } },
  };
  const list = useMemo(() => (view === "scroll" && !sx.on ? Array.from({ length: n }, (_, i) => i + 1) : [sx.on ? clamp(spec.page, 1, n || 1) : page]), [view, n, page, sx.on]);
  const title = spec.title || spec.src.split("/").pop() || "";
  const cur = hits[hitI] ?? null;
  const wide = box.w > 0 && first.w * scale > box.w - 4;
  const colorsOf = Object.keys(HL_COLORS) as HlColor[];

  return (
    <div ref={root} className="pv dh-media" data-h={spec.height} data-view={sx.on ? "page" : view} data-wide={wide ? "1" : "0"} data-tool={tool} data-dh-static={sx.on || undefined} onKeyDown={sx.on ? undefined : key}>
      {!sx.on ? <div className="pv-bar" data-dh-slot="toolbar" role="toolbar" aria-label={`PDF: ${title}`}>
        {outline.length ? <button type="button" className="m-ctl" onClick={() => setShowOutline((o) => !o)} aria-expanded={showOutline} aria-label={STR.outline} title={STR.outline}><Icon n="list" /></button> : null}
        <button type="button" className="m-ctl" onClick={() => go(page - 1)} disabled={!ready || page <= 1} aria-label={STR.prev}><Icon n="left" /></button>
        <span className="pv-pn"><input type="number" min={1} max={n || 1} value={page} disabled={!ready} aria-label={STR.page} onChange={(e) => e.target.value && go(+e.target.value)} /><span>/ {n || "–"}</span></span>
        <button type="button" className="m-ctl" onClick={() => go(page + 1)} disabled={!ready || page >= n} aria-label={STR.next}><Icon n="right" /></button>
        <span className="m-grow" />
        <button type="button" className="m-ctl" onClick={() => zoom(0.8)} disabled={!ready || scale <= MIN_ZOOM} aria-label={STR.zoomOut} title={STR.zoomOut}><Icon n="minus" /></button>
        <span className="pv-zoom" aria-live="polite">{Math.round(scale * 100)}%</span>
        <button type="button" className="m-ctl" onClick={() => zoom(1.25)} disabled={!ready || scale >= MAX_ZOOM} aria-label={STR.zoomIn} title={STR.zoomIn}><Icon n="plus" /></button>
        <SelectorRow className="pv-fit" role="group" aria-label={STR.fit}>
          <button type="button" className="m-ctl dh-control" onClick={() => setMode("fitw")} disabled={!ready} aria-pressed={mode === "fitw"} aria-label={STR.fitWidth} title={STR.fitWidth}><Icon n="fitw" /></button>
          <button type="button" className="m-ctl dh-control" onClick={() => setMode("fitp")} disabled={!ready} aria-pressed={mode === "fitp"} aria-label={STR.fitPage} title={STR.fitPage}><Icon n="fitp" /></button>
        </SelectorRow>
        <button type="button" className="m-ctl" onClick={() => { setSearching((s) => !s); window.setTimeout(() => qin.current?.focus(), 0); }} disabled={!ready} aria-expanded={searching} aria-label={STR.findInPdf} title={STR.findInPdf}><Icon n="search" /></button>
        <button type="button" className="m-ctl has-text pv-edit-btn" onClick={() => setEditing((e) => !e)} disabled={!ready} aria-expanded={editing} aria-controls={editId} title={T.editTitle}>{T.edit}{total ? <span className="pv-badge" aria-label={`${total} edits`}>{total}</span> : null}</button>
        {src && !claims(spec.src) ? <a className="m-ctl" href={src} download aria-label={T.original} title={T.original}><Icon n="dl" /></a> : null}
      </div> : null}
      {editing && !sx.on ? (
        <div className="pv-edit" id={editId} data-dh-slot="edit" role="group" aria-label={T.editTitle}>
          <SelectorRow className="pv-tools" role="group" aria-label={`${T.highlight}, ${T.note}, ${T.undo}`}>
            <button type="button" className="pv-tool dh-control" onClick={highlight} disabled={!hasSel}>{T.highlight}</button>
            <span className="pv-colours dh-control" role="radiogroup" aria-label={T.colour}>
              {colorsOf.map((c) => <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={T.colours[c]} title={T.colours[c]} className="pv-dot dh-control" data-c={c} onClick={() => setColor(c)}><i style={{ background: `rgb(${HL_COLORS[c].join(",")})` }} /></button>)}
            </span>
            <button type="button" className="pv-tool dh-control" onClick={() => { setTool((t) => (t === "note" ? "none" : "note")); setPop(null); }} aria-pressed={tool === "note"}>{T.note}</button>
            <button type="button" className="pv-tool dh-control" onClick={undo} disabled={!marks.length}>{T.undo}</button>
          </SelectorRow>
          <div className="pv-tools">
            <button type="button" className="pv-tool pv-primary" onClick={() => void download()} disabled={!ready || making}>{T.copy}</button>
            {asking ? (
              <span className="pv-ask" role="group" aria-label={T.resetAsk}>
                <span>{T.resetAsk}</span>
                <button type="button" className="pv-tool pv-danger" onClick={reset}>{T.yes}</button>
                <button type="button" className="pv-tool" onClick={() => setAsking(false)} autoFocus>{T.no}</button>
              </span>
            ) : <button type="button" className="pv-tool" onClick={() => setAsking(true)} disabled={!total}>{T.reset}</button>}
          </div>
          <p className="pv-hint" aria-live="polite">{kept === "big" ? T.tooBig : kept ? T.notKept : tool === "note" ? T.placeNote : !hasSel && !total ? T.none : !hasSel ? T.selectFirst : ""}{total && !kept ? ` ${total} edit${total === 1 ? "" : "s"} ${T.kept}.` : ""}</p>
          <p className="pv-sr" role="status">{msg}</p>
        </div>
      ) : null}
      {pop ? <button type="button" className="pv-pop m-ctl has-text" style={{ left: pop.x, top: pop.y }} onClick={() => { changeMarks((m) => m.filter((k) => k.id !== pop.id)); setPop(null); }}>{T.remove}</button> : null}
      {searching && !sx.on ? (
        <div className="pv-find" data-dh-slot="search" role="search">
          <input ref={qin} type="search" value={q} placeholder={STR.findInPdf} aria-label={STR.findInPdf} onChange={(e) => setQ(e.target.value)} />
          <button type="button" className="m-ctl has-text" onClick={() => void find(q)} disabled={busy || !q.trim()}>{busy ? STR.loading : STR.search.split(" ")[0]}</button>
          <span className="pv-count" aria-live="polite">{hits.length ? `${hitI + 1} ${STR.of} ${hits.length}` : q.trim() && !busy && texts.current[1] ? STR.noMatch : ""}</span>
          <button type="button" className="m-ctl" onClick={() => step(-1)} disabled={!hits.length} aria-label={STR.prev}><Icon n="left" /></button>
          <button type="button" className="m-ctl" onClick={() => step(1)} disabled={!hits.length} aria-label={STR.next}><Icon n="right" /></button>
        </div>
      ) : null}
      <div className="pv-body" ref={body} style={{ height: bodyHeight, minHeight: compact ? 0 : undefined }}>
        {showOutline && outline.length && !sx.on ? (
          <nav className="pv-outline" data-dh-slot="outline" aria-label={STR.outline}>
            {outline.map((o, i) => <button key={i} type="button" style={{ paddingLeft: 10 + o.depth * 14 }} aria-current={o.page === page ? "true" : undefined} onClick={() => { go(o.page); if (matchMedia("(max-width: 640px)").matches) setShowOutline(false); }}><span>{o.title}</span><i>{o.page}</i></button>)}
          </nav>
        ) : null}
        <div className="pv-pages" ref={pages} tabIndex={sx.on ? undefined : 0} role="document" aria-label={title} {...(sx.on ? {} : swipe)}>
          <div className="pv-sheet" ref={sheet}>
            {ready && doc && (typeof mode === "number" || box.w > 0) ? list.map((k) => <PageView key={k} doc={doc} num={k} scale={scale} pdfjs={pdfjs} hits={hits} cur={cur} size={{ w: (dims[k] ?? first).w * scale, h: (dims[k] ?? first).h * scale }} onSize={onSize} eager={view === "page"} rootEl={pages.current} editable={!sx.on} marks={marks.filter((m) => m.page === k)} focusId={focusId}
              onNote={(id, value) => changeMarks((m) => m.map((x) => (x.id === id && x.kind === "note" ? { ...x, value } : x)))} onNoteGone={(id) => changeMarks((m) => m.filter((x) => x.id !== id))} onPageClick={pageClick} />) : <p className="pv-load">{err ? "" : STR.loading}</p>}
          </div>
        </div>
      </div>
      {err ? <p className="m-err pv-error" role="alert"><span>{err}</span><button type="button" className="m-ctl" onClick={() => setRetry(r => r + 1)}>Try again</button></p> : note ? <p className="m-note">{note}</p> : null}
    </div>
  );
}
