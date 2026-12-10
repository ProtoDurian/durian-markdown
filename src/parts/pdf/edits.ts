// The PDF part's edits (0.11.0): highlights and text notes the reader adds, and the form values they type. Pure code (no DOM
// beyond localStorage, which is wrapped): the shapes, merging a selection's boxes into line boxes, keeping the edits in this
// browser, and turning them into the entries pdf.js's own saveDocument() writes into a copy of the file.
//
// Boxes are in "page units": the page at scale 1, y down from the top-left corner of the visible page. They do not change
// with zoom. At save time they are turned into PDF points with the page's own viewport (convertToPdfPoint).

export const HL_COLORS = { yellow: [255, 235, 59], green: [128, 230, 128], pink: [255, 150, 200], blue: [130, 200, 255] } as const;
export type HlColor = keyof typeof HL_COLORS;
export type Box = [number, number, number, number];   // left, top, right, bottom
export type Highlight = { id: string; kind: "hl"; page: number; color: HlColor; boxes: Box[]; text: string };
export type Note = { id: string; kind: "note"; page: number; x: number; y: number; w: number; value: string; size: number };
export type Mark = Highlight | Note;
export type Edits = { v: 1; fields: Record<string, unknown>; marks: Mark[] };
export const emptyEdits = (): Edits => ({ v: 1, fields: {}, marks: [] });
export const editCount = (e: Edits) => Object.keys(e.fields).length + e.marks.length;

/** the boxes of one text selection become one box per line: boxes on the same line that touch or overlap are joined,
 *  tiny ones dropped, and a box that is inside another is dropped. */
export function lineBoxes(boxes: Box[]): Box[] {
  const list = boxes.filter((b) => b[2] - b[0] >= 1 && b[3] - b[1] >= 1).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const lines: Box[] = [];
  for (const b of list) {
    const l = lines[lines.length - 1];
    const h = Math.min(b[3] - b[1], l ? l[3] - l[1] : 0), overlapY = l ? Math.min(b[3], l[3]) - Math.max(b[1], l[1]) : 0;
    if (l && overlapY > h * 0.6 && b[0] <= l[2] + 3) { l[0] = Math.min(l[0], b[0]); l[1] = Math.min(l[1], b[1]); l[2] = Math.max(l[2], b[2]); l[3] = Math.max(l[3], b[3]); }
    else lines.push([...b] as Box);
  }
  return lines.map((b) => b.map((n) => Math.round(n * 100) / 100) as Box);
}

/** does a page-unit point sit inside one of the boxes? */
export const hit = (boxes: Box[], x: number, y: number) => boxes.some((b) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]);

let counter = 0;
export const newId = () => `m${Date.now().toString(36)}${(counter++).toString(36)}`;

// ---- keeping the edits in this browser (localStorage; it can throw or be blocked, so every call is wrapped)
// Limits (pass 19, S12): one file keeps at most MAX_MARKS marks and MAX_EDIT_BYTES of JSON; the newest MAX_FILES files are kept
// and older ones are dropped, so form values (often personal) do not pile up for ever and the site's 5 MB is not used up.
export const MAX_EDIT_BYTES = 200_000, MAX_MARKS = 500, MAX_FILES = 20;
const PREFIX = "dh-pdf-edits:1:", INDEX = "dh-pdf-edits-index:1";
const memory = new Map<string, string>();
/** the key one file's edits are kept under: every pdf.js fingerprint (the permanent ID and the changing one) and the byte length,
 *  so a revised file, or a copy this part saved (same permanent ID, other bytes), never gets another file's edits. "" = no key. */
export function editKey(fingerprints: readonly unknown[] | undefined, bytes: number): string {
  const f = (fingerprints ?? []).map((x) => String(x ?? "")).filter(Boolean);
  return f.length ? `${f.join("|")}:${Math.max(0, Math.trunc(bytes) || 0)}` : "";
}
export function loadEdits(fp: string): Edits {
  let raw: string | null | undefined;
  try { raw = localStorage.getItem(PREFIX + fp); } catch { raw = memory.get(fp); }
  if (!raw || raw.length > MAX_EDIT_BYTES) return emptyEdits();
  try {
    const e = JSON.parse(raw);
    if (!e || e.v !== 1 || typeof e.fields !== "object" || !Array.isArray(e.marks)) return emptyEdits();
    return { v: 1, fields: e.fields ?? {}, marks: (e.marks as Mark[]).filter(okMark).slice(0, MAX_MARKS) };
  } catch { return emptyEdits(); }
}
const num = (n: unknown) => typeof n === "number" && Number.isFinite(n);
function okMark(m: any): m is Mark {
  if (!m || typeof m.id !== "string" || !num(m.page) || m.page < 1) return false;
  if (m.kind === "hl") return m.color in HL_COLORS && Array.isArray(m.boxes) && m.boxes.every((b: unknown) => Array.isArray(b) && b.length === 4 && b.every(num));
  if (m.kind === "note") return num(m.x) && num(m.y) && num(m.w) && num(m.size) && typeof m.value === "string";
  return false;
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** three-way merge by key: `base` is what this viewer last read or wrote, `mine` what it holds now, `theirs` what the browser keeps now
 *  (another viewer of the same file, or another tab, may have written since). A key this viewer did not touch takes the other side. */
function mergeBy<T>(base: Map<string, T>, mine: Map<string, T>, theirs: Map<string, T>): Map<string, T> {
  const out = new Map<string, T>();
  for (const k of new Set([...theirs.keys(), ...mine.keys()])) {
    const m = mine.get(k), v = same(m, base.get(k)) ? theirs.get(k) : m;
    if (v !== undefined) out.set(k, v);
  }
  return out;
}
export function mergeEdits(base: Edits, mine: Edits, theirs: Edits): Edits {
  const ids = (x: Edits) => new Map(x.marks.map((m) => [m.id, m] as [string, Mark]));
  const fields = (x: Edits) => new Map(Object.entries(x.fields));
  return { v: 1, fields: Object.fromEntries(mergeBy(fields(base), fields(mine), fields(theirs))), marks: [...mergeBy(ids(base), ids(mine), ids(theirs)).values()] };
}
const readIndex = (): Record<string, number> => { try { const x = JSON.parse(localStorage.getItem(INDEX) ?? "{}"); return x && typeof x === "object" && !Array.isArray(x) ? x : {}; } catch { return {}; } };
/** note this file as the newest; drop the oldest files past MAX_FILES (and any stored file the index does not know, as the oldest) */
function touch(fp: string, drop: boolean) {
  const idx = readIndex();
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k?.startsWith(PREFIX) && !(k.slice(PREFIX.length) in idx)) idx[k.slice(PREFIX.length)] = 0; } } catch {}
  if (drop) delete idx[fp]; else idx[fp] = Date.now();
  const keys = Object.keys(idx).sort((a, b) => idx[a] - idx[b]);
  while (keys.length > MAX_FILES) { const k = keys.shift()!; if (k === fp) continue; delete idx[k]; try { localStorage.removeItem(PREFIX + k); } catch {} }
  try { Object.keys(idx).length ? localStorage.setItem(INDEX, JSON.stringify(idx)) : localStorage.removeItem(INDEX); } catch {}
}
export type Saved = { ok: boolean; why?: "big" | "blocked"; edits: Edits };
/** Keep the edits. Reads what the browser holds first and merges it with `e` (three-way against `base`, what this viewer last read or
 *  wrote), so two viewers of one file do not erase each other. Not kept when over the caps (`why: "big"`) or when the browser
 *  refuses (`why: "blocked"`): the caller says so. `edits` is what is stored now (the merged set). */
export function saveEdits(fp: string, e: Edits, base?: Edits): Saved {
  let merged = e;
  if (base) { try { const raw = localStorage.getItem(PREFIX + fp); if (raw) { const theirs = loadEdits(fp); if (!same(theirs, base)) merged = mergeEdits(base, e, theirs); } } catch {} }
  if (editCount(merged) === 0) { try { localStorage.removeItem(PREFIX + fp); touch(fp, true); } catch {} memory.delete(fp); return { ok: true, edits: merged }; }
  const text = JSON.stringify(merged);
  if (merged.marks.length > MAX_MARKS || text.length > MAX_EDIT_BYTES) { memory.set(fp, text); return { ok: false, why: "big", edits: merged }; }
  try { localStorage.setItem(PREFIX + fp, text); memory.delete(fp); touch(fp, false); return { ok: true, edits: merged }; }
  catch { memory.set(fp, text); return { ok: false, why: "blocked", edits: merged }; }
}
export function dropEdits(fp: string) { try { localStorage.removeItem(PREFIX + fp); touch(fp, true); } catch {} memory.delete(fp); }

// ---- writing: the entries pdf.js's saveDocument() turns into /Highlight and /FreeText annotations
export type Convert = (page: number, x: number, y: number) => [number, number];   // page units -> PDF points
const rectOf = (pts: [number, number][]): Box => [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
/** the editor entries for the marks, keyed the way pdf.js's worker looks for them (it reads every key that starts with
 *  `pdfjs_internal_editor_`). A note's text is kept to what Helvetica draws (Latin-1); other letters are left out of the copy. */
export function editorEntries(marks: Mark[], convert: Convert, now = new Date()): Record<string, any> {
  const out: Record<string, any> = {}; let i = 0;
  for (const m of marks) {
    const key = `pdfjs_internal_editor_${i++}`;
    if (m.kind === "hl") {
      const rects = m.boxes.map((b) => [convert(m.page, b[0], b[1]), convert(m.page, b[2], b[1]), convert(m.page, b[0], b[3]), convert(m.page, b[2], b[3])] as [number, number][]);
      const all = rects.flat(), r = rectOf(all);
      out[key] = {
        annotationType: 9, pageIndex: m.page - 1, color: [...HL_COLORS[m.color]], opacity: 0.45, rotation: 0, date: now, structTreeParentId: null,
        rect: r, quadPoints: rects.flatMap((q) => q.flatMap((p) => p)),
        outlines: rects.map((q) => [q[0], q[1], q[3], q[2]].flatMap((p) => p)),
      };
    } else if (m.value.trim()) {
      const p0 = convert(m.page, m.x, m.y), p1 = convert(m.page, m.x + m.w, m.y + lineHeight(m) * Math.max(1, m.value.split("\n").length));
      out[key] = { annotationType: 3, pageIndex: m.page - 1, color: [20, 20, 90], fontSize: m.size, rect: rectOf([p0, p1]), rotation: 0, value: m.value.replace(/[^\n\x20-\xff]/g, "?"), date: now, structTreeParentId: null };
    }
  }
  return out;
}
export const lineHeight = (m: Note) => m.size * 1.25;

/** a safe file name for the edited copy: report.pdf -> report-edited.pdf */
export function editedName(src: string): string {
  const base = (src.split(/[?#]/)[0].split("/").pop() || "document").replace(/\.pdf$/i, "").replace(/[^\w.\- ]+/g, "_") || "document";
  return `${base}-edited.pdf`;
}
