// Image-only base tiles. The map part owns overlays, controls and gestures.
import { applyUrlPolicy } from "../safety";
import type { Camera } from "../parts/map/model";
import type { Basemap, BasemapContext, MapHost } from "../parts/map/host";
export type { Basemap, BasemapContext, MapHost } from "../parts/map/host";

export interface TileProviderOptions {
  /** Host-owned template with {z}, {x}, {y}; there is no default server. */
  tiles?: string;
  /** Required plain-text credit. */
  attribution?: string;
  referrerPolicy?: "no-referrer" | "strict-origin" | "strict-origin-when-cross-origin";
  /** Requires the tile server to send suitable CORS headers; omits cross-origin credentials. */
  crossOrigin?: "anonymous";
  /** Per-attempt timeout, including queue time; hosts may lower the 12-second default. */
  timeoutMs?: number;
}
export class TileTemplateError extends Error { name = "TileTemplateError"; }
export const TILE_TIMEOUT_MS = 12_000;
interface Tile { key: string; z: number; x: number; y: number; left: number; top: number; size: number; xu?: number }
const MAX_TILES = 64, MAX_LOADING = 8, MAX_SPARE = 128, MAX_BACKDROP = 25, BACKDROP_LEVELS = 2;

/** where tile (z, unwrapped x, y) sits under camera v in a width by height box */
const placeOf = (v: Camera, width: number, height: number, z: number, xu: number, y: number) => {
  const zoom = Math.max(0, Math.min(18, v.zoom)), n = 2 ** z, size = 256 * 2 ** (zoom - z);
  const cx = ((v.cx % 1) + 1) % 1 * n, cy = Math.max(0, Math.min(1, v.cy)) * n;
  return { left: width / 2 + (xu - cx) * size, top: height / 2 + (y - cy) * size, size };
};
function layout(v: Camera, width: number, height: number, z: number, ring: number): Tile[] {
  if (![v.cx, v.cy, v.zoom, width, height].every(Number.isFinite) || width <= 0 || height <= 0) throw new Error("Invalid tile camera or size");
  const zoom = Math.max(0, Math.min(18, v.zoom)), n = 2 ** z;
  const size = 256 * 2 ** (zoom - z), cx = ((v.cx % 1) + 1) % 1 * n, cy = Math.max(0, Math.min(1, v.cy)) * n;
  const x0 = Math.floor(cx - width / 2 / size) - ring, x1 = Math.ceil(cx + width / 2 / size) - 1 + ring;
  const y0 = Math.max(0, Math.floor(cy - height / 2 / size) - ring), y1 = Math.min(n - 1, Math.ceil(cy + height / 2 / size) - 1 + ring);
  const tiles: Tile[] = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) tiles.push({ key: `${z}/${x}/${y}`, z, x: ((x % n) + n) % n, y, ...placeOf(v, width, height, z, x, y), xu: x });
  return tiles;
}
/** Web Mercator, 256-pixel tiles; repeat longitude, clip latitude. */
export function tileLayout(v: Camera, width: number, height: number): Tile[] {
  const tiles = layout(v, width, height, Math.floor(Math.max(0, Math.min(18, v.zoom))), 0);
  if (tiles.length > MAX_TILES) throw new Error("Tile viewport exceeds 64 tiles");
  return tiles;
}
/** pass 21d: the low-resolution backdrop: the tiles BACKDROP_LEVELS levels up (clamped at 0) under the view and one ring
 *  around it, so a zoom out shows the land around the old view while it is scaled down. None when the view is at level 0 or 1. */
export function backdropLayout(v: Camera, width: number, height: number): Tile[] {
  const z = Math.floor(Math.max(0, Math.min(18, v.zoom))), zb = Math.max(0, z - BACKDROP_LEVELS);
  if (zb === z) return [];
  const tiles = layout(v, width, height, zb, 1);
  return tiles.length > MAX_BACKDROP ? layout(v, width, height, zb, 0).slice(0, MAX_BACKDROP) : tiles;
}

function openTiles(options: TileProviderOptions, el: HTMLElement, first: Camera, context: BasemapContext): Basemap {
  if (!options.tiles?.trim()) throw new Error("Tile template is required");
  if (!options.attribution?.trim()) throw new Error("Tile attribution is required");
  const template = options.tiles;
  if (!["z", "x", "y"].every(k => template.includes(`{${k}}`)) || /[{}]/.test(template.replace(/\{[zxy]\}/g, ""))) throw new TileTemplateError("Invalid tile template: require {z}, {x}, {y} and no other placeholders");
  const referrerPolicy = options.referrerPolicy ?? "no-referrer";
  if (!["no-referrer", "strict-origin", "strict-origin-when-cross-origin"].includes(referrerPolicy)) throw new Error("Invalid tile referrer policy");
  if (options.crossOrigin !== undefined && options.crossOrigin !== "anonymous") throw new Error("Invalid tile cross-origin mode");
  const timeoutMs = options.timeoutMs ?? TILE_TIMEOUT_MS;
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1 || timeoutMs > TILE_TIMEOUT_MS) throw new Error("Invalid tile timeout");
  const doc = el.ownerDocument, layer = doc.createElement("div"), credit = doc.createElement("div");
  layer.style.position = "absolute"; layer.style.inset = "0"; layer.style.overflow = "hidden"; layer.style.pointerEvents = "none";
  credit.className = "map-attr"; credit.textContent = options.attribution;
  credit.style.pointerEvents = "none";
  type Entry = { img: HTMLImageElement; url: string; state: "queued" | "loading" | "done" | "failed"; retries: number; timedOut?: boolean; timer?: ReturnType<typeof setTimeout>; at?: { left: number; top: number; size: number }; back?: { raw: string; z: number; xu: number; y: number } };
  const entries = new Map<string, Entry>();
  // pass 21d: loaded tiles the view just left stay in memory, detached (the level above and below after a zoom), so going back
  // costs no request; and when a zoom changes level, the loaded tiles are kept as one picture (a canvas under the layer) that
  // follows the camera until the new level's tiles have all loaded or failed, so the map never goes blank between levels.
  const spare = new Map<string, Entry>();
  // pass 21d: the backdrop (see backdropLayout) in its own layer under everything. Its requests start only once every tile
  // of the view has finished, through the same 8-at-a-time queue, and never while the camera moves (the same 100 ms quiet).
  // Backdrop tiles of the level before stay until the new level's backdrop has loaded.
  const backLayer = doc.createElement("div");
  backLayer.style.position = "absolute"; backLayer.style.inset = "0"; backLayer.style.zIndex = "-2"; backLayer.style.pointerEvents = "none";
  const backs = new Map<string, Entry>(), staleBacks = new Map<string, Entry>();
  let backTimer: ReturnType<typeof setTimeout> | undefined;
  let under: HTMLCanvasElement | null = null, underAt: { v: Camera; w: number; h: number } | null = null, laid: { v: Camera; w: number; h: number } | null = null;
  const inFlight = new Set<Entry>();
  let view = first, dead = false, failed = false;
  let quietUntil = 0, timer: ReturnType<typeof setTimeout> | undefined;
  // Removing an image source does not reliably abort its network request. Detached images
  // keep their sources, handlers and slots until the browser reports completion.
  const discard = (e: Entry) => { clearTimeout(e.timer); e.img.remove(); if (!inFlight.has(e)) { e.img.onload = null; e.img.onerror = null; e.img.removeAttribute("src"); } };
  const dropUnder = () => { under?.remove(); under = null; underAt = null; };
  const clear = () => { for (const m of [entries, spare, backs, staleBacks]) { for (const e of m.values()) discard(e); m.clear(); } clearTimeout(backTimer); dropUnder(); };
  /** keep a loaded tile that left the view, detached, for a later return (oldest first out) */
  const keep = (key: string, e: Entry) => {
    e.img.remove(); spare.delete(key); spare.set(key, e);
    while (spare.size > MAX_SPARE) { const [k, old] = spare.entries().next().value as [string, Entry]; spare.delete(k); discard(old); }
  };
  /** where a picture drawn for camera a (in an aw by ah box) sits under camera b (bw by bh): scale k about the top left, then shift */
  const carry = (a: Camera, aw: number, ah: number, b: Camera, bw: number, bh: number) => {
    const k = 2 ** (b.zoom - a.zoom), S = 256 * 2 ** b.zoom;
    return { k, tx: bw / 2 - (k * aw) / 2 + (a.cx - b.cx) * S, ty: bh / 2 - (k * ah) / 2 + (a.cy - b.cy) * S };
  };
  /** paint the loaded tiles that are leaving (and the picture already under them) into one canvas, in the last laid-out view */
  const paintUnder = (leaving: Entry[]) => {
    if (!laid || !leaving.length) return;
    const c = doc.createElement("canvas") as HTMLCanvasElement, ctx = typeof c.getContext === "function" ? c.getContext("2d") : null;
    if (!ctx) return;
    const dpr = Math.min(3, doc.defaultView?.devicePixelRatio || 1), { v, w, h } = laid;
    c.width = Math.max(1, Math.round(w * dpr)); c.height = Math.max(1, Math.round(h * dpr));
    Object.assign(c.style, { position: "absolute", left: "0", top: "0", width: `${w}px`, height: `${h}px`, transformOrigin: "0 0", zIndex: "-1", pointerEvents: "none" });
    c.setAttribute?.("aria-hidden", "true");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    try {
      if (under && underAt) { const t = carry(underAt.v, underAt.w, underAt.h, v, w, h); ctx.drawImage(under, t.tx, t.ty, underAt.w * t.k, underAt.h * t.k); }
      for (const e of leaving) if (e.at) ctx.drawImage(e.img, e.at.left, e.at.top, e.at.size, e.at.size);
    } catch { /* a picture that cannot be drawn is only a missing backdrop */ }
    dropUnder(); under = c; underAt = { v, w, h }; el.append(c);
  };
  const placeUnder = () => { if (under && underAt && laid) { const t = carry(underAt.v, underAt.w, underAt.h, laid.v, laid.w, laid.h); under.style.transform = `translate(${t.tx}px, ${t.ty}px) scale(${t.k})`; } };
  /** the backdrop goes once every tile of the view has loaded or failed */
  const settleUnder = () => { if (under && ![...entries.values()].some(e => e.state === "queued" || e.state === "loading")) dropUnder(); };
  const fail = (reason: string) => { failed = true; clearTimeout(timer); clear(); credit.remove(); context.onStatus?.(reason); };
  const allFailed = () => { if (entries.size && [...entries.values()].every(e => e.state === "failed")) fail([...entries.values()].some(e => e.timedOut) ? "Tile server did not answer" : "Tile images could not load"); };
  const image = (previous?: HTMLImageElement) => {
    const img = doc.createElement("img");
    img.alt = ""; img.draggable = false; img.referrerPolicy = referrerPolicy;
    if (options.crossOrigin) img.crossOrigin = options.crossOrigin;
    img.style.position = "absolute"; img.style.maxWidth = "none";
    img.style.width = "256px"; img.style.height = "256px"; img.style.transformOrigin = "0 0";
    if (previous) { img.style.left = previous.style.left; img.style.top = previous.style.top; img.style.transform = previous.style.transform; }
    return img;
  };
  const arm = (key: string, e: Entry) => { clearTimeout(e.timer); e.timer = setTimeout(() => expire(key, e), timeoutMs); };
  const expire = (key: string, e: Entry): void => {
    if (dead || failed || entries.get(key) !== e || e.state === "done" || e.state === "failed") return;
    const next: Entry = {img:image(e.img),url:e.url,state:e.retries ? "failed" : "queued",retries:1,timedOut:true};
    // A timed-out request still owns its physical slot. Its replacement may wait for
    // that slot, and has its own timeout so a fully hung queue can still fall back.
    discard(e); entries.set(key,next); layer.append(next.img);
    if (next.state === "failed") { next.img.style.visibility = "hidden"; settleUnder(); }
    else arm(key,next);
    pump(); allFailed();
  };
  const pump = () => {
    if (dead || failed) return;
    if (Date.now() < quietUntil) { clearTimeout(timer); timer = setTimeout(pump, quietUntil - Date.now()); return; }
    for (const [key, e] of entries) {
      if (inFlight.size >= MAX_LOADING) break;
      if (e.state !== "queued") continue;
      inFlight.add(e); e.state = "loading";
      const current = () => !dead && !failed && entries.get(key) === e;
      const settle = (ok: boolean) => {
        if (!inFlight.delete(e)) return;
        e.img.onload = null; e.img.onerror = null;
        if (!current()) { e.img.removeAttribute("src"); pump(); return; }
        clearTimeout(e.timer);
        if (ok) { e.state = "done"; settleUnder(); }
        else {
          e.img.removeAttribute("src"); e.state = e.retries++ < 1 ? "queued" : "failed";
          if (e.state === "failed") { e.img.style.visibility = "hidden"; settleUnder(); }
          else arm(key,e);
        }
        pump(); allFailed();
      };
      e.img.onload = () => settle(true); e.img.onerror = () => settle(false);
      e.img.src = e.url;
    }
    // the view's own tiles have all finished (none waiting, none on the wire): the backdrop may follow, a moment later
    if (backs.size && ![...entries.values()].some(e => e.state === "queued" || e.state === "loading") && ![...inFlight].some(e => !e.back) && backTimer === undefined) backTimer = setTimeout(() => { backTimer = undefined; pumpBack(); }, 50);
  };
  const dropStale = () => { if ([...backs.values()].every(e => e.state === "done" || e.state === "failed")) { for (const [k, e] of staleBacks) { if (e.state === "done") keep(k, e); else discard(e); } staleBacks.clear(); } };
  const pumpBack = (): void => {
    if (dead || failed) return;
    if (Date.now() < quietUntil) { clearTimeout(backTimer); backTimer = setTimeout(() => { backTimer = undefined; pumpBack(); }, quietUntil - Date.now()); return; }
    if ([...entries.values()].some(e => e.state === "queued" || e.state === "loading")) return; // the view first; its pump calls back
    for (const [key, e] of backs) {
      if (inFlight.size >= MAX_LOADING) break;
      if (e.state !== "queued") continue;
      const url = applyUrlPolicy(e.back!.raw, "image", context.urlPolicy);
      if (!url) { e.state = "failed"; e.img.style.visibility = "hidden"; continue; }
      e.url = url; inFlight.add(e); e.state = "loading";
      e.img.onload = () => done(true); e.img.onerror = () => done(false);
      function done(ok: boolean) {
        if (!inFlight.delete(e)) return;
        e.img.onload = null; e.img.onerror = null;
        if (dead || failed || backs.get(key) !== e) { e.img.removeAttribute("src"); pump(); return; } // left the backdrop while loading
        if (ok) e.state = "done"; else { e.state = "failed"; e.img.removeAttribute("src"); e.img.style.visibility = "hidden"; }
        dropStale(); pumpBack(); pump();
      }
      e.img.src = url;
    }
    dropStale();
  };
  const draw = () => {
    if (dead || failed) return;
    const r = el.getBoundingClientRect();
    // A hidden stage is measured again by resize before it loads anything.
    if (!r.width || !r.height) return;
    // Check the whole camera before making any request, including reused tiles.
    const wanted = tileLayout(view, r.width, r.height).map(t => {
      const raw = template.replace(/\{([zxy])\}/g, (_, k: "z" | "x" | "y") => String(t[k]));
      const url = applyUrlPolicy(raw, "image", context.urlPolicy);
      if (!url) throw new Error("Tile URL refused by image policy");
      return { ...t, url };
    });
    const keys = new Map(wanted.map(t => [t.key, t.url]));
    const leaving: [string, Entry][] = [];
    for (const [key, e] of entries) if (keys.get(key) !== e.url) { leaving.push([key, e]); entries.delete(key); }
    // a change of level: what was on screen stays as the picture under the new tiles until they load
    if (laid && Math.floor(Math.max(0, laid.v.zoom)) !== Math.floor(Math.max(0, view.zoom))) paintUnder(leaving.filter(([, e]) => e.state === "done").map(([, e]) => e));
    for (const [key, e] of leaving) { if (e.state === "done" && keys.has(key)) discard(e); else if (e.state === "done") keep(key, e); else discard(e); }
    for (const t of wanted) {
      let e = entries.get(t.key);
      if (!e) {
        // a backdrop tile of this very level (after a zoom out of two levels) is already here
        for (const m of [backs, staleBacks]) { const b = m.get(t.key); if (!e && b && b.state === "done" && b.url === t.url) { m.delete(t.key); b.back = undefined; e = b; entries.set(t.key, e); layer.append(e.img); } }
      }
      if (!e) {
        const back = spare.get(t.key);
        if (back && back.url === t.url) { spare.delete(t.key); e = back; e.back = undefined; entries.set(t.key, e); layer.append(e.img); }
        else {
          const img = image();
          e = { img, url: t.url, state: "queued", retries: 0 }; entries.set(t.key, e); layer.append(img); arm(t.key,e);
        }
      }
      e.at = { left: t.left, top: t.top, size: t.size };
      e.img.style.left = `${t.left}px`; e.img.style.top = `${t.top}px`;
      e.img.style.transform = `scale(${t.size / 256})`;
    }
    laid = { v: view, w: r.width, h: r.height };
    placeUnder(); settleUnder();
    // the backdrop: what it wants now; a loaded tile of the level before stays (stale) until the new ones have loaded
    const want = backdropLayout(view, r.width, r.height), wantKeys = new Set(want.map(t => t.key));
    for (const [key, e] of backs) if (!wantKeys.has(key)) { backs.delete(key); if (e.state === "done") staleBacks.set(key, e); else discard(e); }
    while (staleBacks.size > MAX_BACKDROP) { const [k, old] = staleBacks.entries().next().value as [string, Entry]; staleBacks.delete(k); keep(k, old); }
    for (const t of want) {
      if (backs.has(t.key)) continue;
      const raw = template.replace(/\{([zxy])\}/g, (_, k: "z" | "x" | "y") => String(t[k]));
      const back = { raw, z: t.z, xu: t.xu ?? t.x, y: t.y };
      let e = staleBacks.get(t.key);
      if (e) staleBacks.delete(t.key);
      else { const sp = spare.get(t.key); if (sp && sp.state === "done" && sp.url === applyUrlPolicy(raw, "image", context.urlPolicy)) { spare.delete(t.key); e = sp; } }
      if (e) { e.back = back; backLayer.append(e.img); }
      else { e = { img: image(), url: raw, state: "queued", retries: 1, back }; backLayer.append(e.img); }
      backs.set(t.key, e);
    }
    for (const m of [staleBacks, backs]) for (const e of m.values()) {
      const p = placeOf(view, r.width, r.height, e.back!.z, e.back!.xu, e.back!.y);
      e.img.style.left = `${p.left}px`; e.img.style.top = `${p.top}px`; e.img.style.transform = `scale(${p.size / 256})`;
    }
    dropStale();
    clearTimeout(timer); quietUntil = Date.now() + 100;
    timer = setTimeout(pump, 100); allFailed();
  };
  // Initial refusal throws into the map part's ordinary still-picture note.
  try { draw(); } catch (e) { clear(); throw e; }
  el.append(layer); el.append(credit); el.append(backLayer);
  const redraw = () => { try { draw(); } catch (e) { fail(e instanceof Error ? e.message : "Tile provider failed"); } };
  return { setView(v) { view = v; redraw(); }, resize: redraw, destroy() { dead = true; clearTimeout(timer); clear(); layer.remove(); credit.remove(); backLayer.remove(); } };
}

/** Safe to import alongside react/strict. The document supplies its image URL policy. */
export function tileProvider(options: TileProviderOptions): MapHost {
  return { provider: "tiles", attribution: options.attribution, openBasemap: async (el, first, context = {}) => openTiles(options, el, first, context) };
}
