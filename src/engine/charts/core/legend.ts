// The one legend (design 3). Owner: P6. Every chart with series or categories gets one: every item a button (aria-pressed, Space or
// Enter, one tab stop with the arrow keys, a 44 px tap area), "Show all" when anything is hidden, a colour ramp drawn as a key.
//
// WHO CALLS WHAT
//   - any coordinate system: `buildLegend({ items, rect, ctx, opts })` -> prims (already placed), marks, and the room it takes (`h` above or
//     below the plot, `w` beside it). `legendAt(opts)` says where. Hand it the chart's WHOLE rect; carve the plot out of what it returns.
//   - cartesian (core/build.ts, frozen): `cartesianLegendRoom` + `cartesianLegend`. They draw the xy key as before. Give them the chart's
//     `LegendOpts` (4th argument) and `legend: off` and "Show all" work there too; without it nothing changes (the old parity tests).
//
// THE ITEM ID (`LegendItem.i`, the mark's `series`, and what `spec.opts.hidden` lists, comma separated):
//   series charts (bar line area scatter bubble candlestick radar histogram spark): the series index
//   pie, doughnut, polar: the category index (index in spec.x)        funnel: the stage index        units: the group index
//   treemap, sunburst: the index of the top-level group (depth 1, in order)        waterfall: 0 rise, 1 fall, 2 total
//   i >= FIXED_FROM (1,000,000, far above any slice or series number): a fixed item (a bubble chart's size key, a candlestick's Up and Down,
//   the "+N more" word): drawn, never a button.      SHOW_ALL: the "Show all" button.
//   At most LEGEND_MAX (60) items are listed; the rest are said as "+N more" (a column that cannot hold its items in the chart's height says it too).
// A preset reads which ones are hidden with `hiddenIds(spec.opts)` and draws without them (the scales stay still: fit to the story).
import { FIXED_FROM, KEY_GAP, LEGEND_MAX, LINE_PX, keyNo, TAP_PX, buttonRows, legendH, rowY, type Ctx } from "../xy/frame";
import { buildKey, keyPrims } from "../xy/shared";
import type { XyModel } from "../xy/model";
import type { ChartSpec, ColourScale, CoreCtx, LegendIn, LegendItem, LegendOpts, LegendOut, Mark, Prim, Rect } from "./types";
import { tableMeasure } from "../data-type";

/** `Mark.series` of the "Show all" button */
export const SHOW_ALL = -2;
export { FIXED_FROM, LEGEND_MAX };
const ROW = LINE_PX + 2;
const COL_ROW = 22;
/** the gap after an item's words (part of its cell's width) */
const ITEM_GAP = 14;
const SHOW_ALL_WORDS = "Show all";
/** the cartesian "Show all" button's name (aria-label): its words say "Show all", its name says what it shows */
const SHOW_ALL_SERIES = "Show all series";

/** which items the reader has hidden: the ids in `opts.hidden` ("0,2") */
export function hiddenIds(opts: Record<string, string>): Set<number> {
  return new Set((opts.hidden ?? "").split(",").map((s) => s.trim()).filter((s) => s !== "").map(Number).filter((n) => Number.isInteger(n) && n >= 0));
}
/** where the legend sits: `auto` is above the plot (as the xy key always was) */
export function legendAt(opts: Pick<LegendOpts, "at"> | undefined): "top" | "bottom" | "right" {
  return opts?.at === "bottom" || opts?.at === "right" ? opts.at : "top";
}

/** the longest name a legend measures: a longer one is trimmed first (a 20,000-character name made the cut loop below measure it 20,000 times) */
const NAME_MAX = 80;
const trim = (text: string): string => (text.length > NAME_MAX ? text.slice(0, NAME_MAX) + "..." : text);
/** an item's label cut with "..." so it fits in `w` px */
function cut(text0: string, w: number, measure: Ctx["measure"]): string {
  const text = trim(text0);
  if (w <= 0 || measure(text, "sub") * 1.1 <= w) return text;
  let t = text;
  while (t.length > 1 && measure(t + "...", "sub") * 1.1 > w) t = t.slice(0, -1);
  return t + "...";
}

/** the swatch + words of one item at (x, y) (y = the top of its row). The same drawing the xy key had; `hidden` is struck (xy-off). */
function itemPrims(it: LegendItem, x: number, y: number, label: string): Prim[] {
  const prims: Prim[] = [], cy = y + LINE_PX / 2 + 1, off = it.hidden ? " xy-off" : "", k = it.shape === "more" ? "key:more" : it.cat !== undefined ? `key:c${it.cat}` : `key:${keyNo(it.i)}`;
  const g = { x, y: cy - 5, w: 12, h: 10 };
  if (it.shape === "bar") prims.push({ k: "rect", key: `${k}:g`, rect: g, fill: "role", role: it.role, edge: "none", r: 3, cls: `xy-key${off}` });
  else if (it.shape === "up") prims.push({ k: "rect", key: `${k}:g`, rect: g, fill: "soft", role: "good", edge: "role", r: 2, cls: `xy-key xy-up${off}` });
  else if (it.shape === "down") prims.push({ k: "rect", key: `${k}:g`, rect: g, fill: "role", role: "bad", edge: "role", r: 2, cls: `xy-key xy-down${off}` });
  else if (it.shape === "area") prims.push({ k: "rect", key: `${k}:g`, rect: g, fill: "soft", role: it.role, edge: "role", r: 2, cls: `xy-key xy-key-area${off}` });
  else if (it.shape === "heat") prims.push({ k: "rect", key: `${k}:g`, rect: g, fill: "role", role: it.role, edge: "none", r: 2, cls: `xy-key xy-heat${off}` });
  else if (it.shape === "more") { /* words only */ }
  else if (it.shape === "size") { prims.push({ k: "dot", key: `${k}:g`, x: x + 3, y: cy + 2, r: 2.5, role: "muted", cls: `xy-key xy-bubble${off}` }); prims.push({ k: "dot", key: `${k}:m`, x: x + 11, y: cy, r: 5, role: "muted", cls: `xy-key xy-bubble${off}` }); }
  else if (it.shape === "line") {
    prims.push({ k: "path", key: `${k}:g`, d: `M${r2(x)} ${r2(cy)}L${r2(x + 16)} ${r2(cy)}`, role: it.role, dashed: it.line === "dashed", width: "line", cls: `xy-key ${it.line === "dotted" ? "xy-dotted" : ""}${off}` });
    if (it.marker && it.marker !== "none") prims.push({ k: "dot", key: `${k}:m`, x: x + 8, y: cy, r: 3, role: it.role, cls: `xy-key${off}` });
  } else prims.push({ k: "dot", key: `${k}:g`, x: x + 6, y: cy, r: it.shape === "slice" ? 5 : 4.5, role: it.role, cls: `xy-key${off}` }); // point, slice
  prims.push({ k: "text", key: `${k}:t`, x: x + (it.shape === "more" ? 4 : 22), y: cy + 4, lines: [label], font: "sub", anchor: "start", ink: "muted", cls: `xy-keytext${off}` });
  return prims;
}
const r2 = (n: number): number => Math.round(n * 100) / 100;

/** the "Show all" item: words only, in the accent colour (css `.lg-all`) */
function showAllPrims(x: number, y: number): Prim[] {
  return [{ k: "text", key: "key:all:t", x: x + 4, y: y + LINE_PX / 2 + 5, lines: [SHOW_ALL_WORDS], font: "sub", anchor: "start", ink: "muted", cls: "xy-keytext lg-all" }];
}

/** a colour ramp as a key (no buttons): the low words, the ramp, the high words. `words` default to the scale's own numbers. */
export function rampKey(ramp: ColourScale, rect: Rect, ctx: Pick<Ctx, "measure">, words?: [string, string], role = "c1"): { prims: Prim[]; h: number } {
  const lo = words?.[0] ?? String(ramp.lo), hi = words?.[1] ?? String(ramp.hi);
  const wl = Math.ceil(ctx.measure(lo, "sub")), wh = Math.ceil(ctx.measure(hi, "sub"));
  const rw = Math.max(40, Math.min(120, rect.w - wl - wh - 24)), x0 = rect.x, y0 = rect.y;
  const prims: Prim[] = [{ k: "text", key: "ramp:lo", x: r2(x0 + wl), y: y0 + 12, lines: [lo], font: "sub", anchor: "end", ink: "muted", cls: "xy-keytext" }];
  const rx = x0 + wl + 8, n = ramp.steps;
  for (let k = 0; k < n; k++) {
    const v = ramp.diverge === undefined ? ramp.lo + ((ramp.hi - ramp.lo) * k) / Math.max(1, n - 1) : ramp.lo + ((ramp.hi - ramp.lo) * k) / Math.max(1, n - 1);
    prims.push({ k: "rect", key: `ramp:${k}`, rect: { x: r2(rx + (k * rw) / n), y: y0 + 2, w: r2(rw / n + (k < n - 1 ? 0.5 : 0)), h: 10 }, fill: "role", role, edge: "none", cls: `xy-heat ${ramp.cls(v)}` });
  }
  prims.push({ k: "text", key: "ramp:hi", x: r2(rx + rw + 8), y: y0 + 12, lines: [hi], font: "sub", anchor: "start", ink: "muted", cls: "xy-keytext" });
  return { prims, h: ROW };
}

interface Cell { it: LegendItem | null; x: number; y: number; w: number; label: string }
type LayoutCtx = Pick<Ctx, "measure"> & { phone?: boolean };
/** the height of a column of `n` rows (22 px each; 44 px each on a phone, so every button has a 44 px tap height) */
export const columnH = (n: number, phone: boolean): number => legendH(n, phone, COL_ROW);
/** flow the items in rows (top, bottom) or one column (right); "Show all" last. On a phone a legend of more than one row gives each row a 44 px slot. */
function layout(items: LegendItem[], width: number, at: "top" | "bottom" | "right", ctx0: LayoutCtx, showAll: boolean, anyHidden = false): { cells: Cell[]; h: number; w: number; plain: number } {
  const ctx: LayoutCtx = { ...ctx0, measure: tableMeasure(ctx0.measure) }; // p21k: rows by the table's widths, the same on the server and in the browser
  const all: (LegendItem | null)[] = [...items, ...(showAll ? [null] : [])], phone = !!ctx.phone;
  const cells: Cell[] = [], words = (it: LegendItem): string => trim(it.label);
  // p21e: a cell is as wide as its widest words (`room`), so an item whose words get shorter when it hides keeps its place, and so do the rest
  const wide = (it: LegendItem): number => Math.max(ctx.measure(words(it), "sub"), it.room ? ctx.measure(trim(it.room), "sub") : 0);
  if (at === "right") {
    const cap = Math.max(80, width), ws = all.map((it) => 22 + Math.ceil((it ? wide(it) : ctx.measure(SHOW_ALL_WORDS, "sub")) * 1.1) + 14);
    const w = Math.min(cap, Math.max(0, ...ws));
    all.forEach((it, j) => cells.push({ it, x: 0, y: rowY(j, all.length, phone, COL_ROW), w, label: it ? cut(it.label, w - 36, ctx.measure) : SHOW_ALL_WORDS }));
    return { cells, h: columnH(all.length, phone), w, plain: columnH(all.length, phone) };
  }
  let x = 0, r = 0;
  const rowOf: number[] = [];
  for (const it of all) {
    const label = it ? words(it) : SHOW_ALL_WORDS, mw = it ? 22 + Math.ceil(wide(it) * 1.1) + 14 : 8 + Math.ceil(ctx.measure(label, "sub") * 1.1) + 14;
    // pfix: "Show all" is the last cell, so its trailing gap may pass the edge: it shares the last row whenever its words fit there
    if (x > 0 && x + (it ? mw : mw - ITEM_GAP) > width) { x = 0; r++; }
    const w = it ? Math.min(mw, width) : Math.min(mw, width - x);
    cells.push({ it, x, y: 0, w, label: it ? cut(it.label, w - 36, ctx.measure) : label });
    rowOf.push(r);
    x += mw;
  }
  // 44 px slots only when more than one row has a button ("Show all" counted, even when its row is not drawn yet: the first hide moves no row)
  let rows = all.length ? r + 1 : 0;
  const slots = phone && buttonRows(rowOf, all.map((it) => !it || it.i < FIXED_FROM)) > 1;
  const itemRows = items.length ? rowOf[items.length - 1] + 1 : 0;
  // pfix (b): a legend at the foot keeps no empty "Show all" row: the row comes with the first hide, under the others, and the chart grows there
  if (at === "bottom" && showAll && rows > itemRows && !anyHidden) { cells.pop(); rowOf.pop(); rows = itemRows; }
  cells.forEach((c, j) => { c.y = slots ? rowOf[j] * TAP_PX + (TAP_PX - ROW) / 2 : rowOf[j] * ROW; });
  // p21e: `plain` counts the rows the items' own words take with nothing hidden (0.10.0's key; `base`, so it is the same whatever is hidden): a row that only the reserved room (`room`) adds grows the chart, the plot keeps its size
  let plainRows = itemRows;
  if (items.some((it) => it.room)) { let px = 0, pr = 0; for (const it of items) { const mw = 22 + Math.ceil(ctx.measure(trim(it.base ?? it.label), "sub") * 1.1) + 14; if (px > 0 && px + mw > width) { px = 0; pr++; } px += mw; } plainRows = items.length ? Math.min(itemRows, pr + 1) : 0; }
  return { cells, h: slots ? rows * TAP_PX : rows * ROW, w: width, plain: plainRows * ROW };
}

/** the items a legend lists: at most LEGEND_MAX buttons, and a column no taller than its box; the rest are the word "+N more" (not a button). The fixed items stay. */
function capItems(items: LegendItem[], at: "top" | "bottom" | "right", rect: Rect, phone: boolean): LegendItem[] {
  const btn = items.filter((it) => it.i < FIXED_FROM), fixed = items.filter((it) => it.i >= FIXED_FROM);
  let keep = Math.min(btn.length, LEGEND_MAX);
  if (at === "right" && rect.h > 0) {
    // rows that fit: 22 px each, or a 44 px slot each on a phone; the "+N more" word and "Show all" take one each
    const fit = phone ? Math.floor((rect.h - COL_ROW) / TAP_PX) + 1 : Math.floor(rect.h / COL_ROW);
    const free = fit - fixed.length - (btn.length ? 1 : 0);
    if (keep > free) keep = Math.max(1, free - 1);
  }
  if (keep >= btn.length) return items;
  const more: LegendItem = { i: FIXED_FROM + 999, label: `+${btn.length - keep} more`, role: "muted", shape: "more", line: "solid", marker: "", hidden: false };
  return [...btn.slice(0, keep), more, ...fixed];
}

/** the one legend builder: items -> prims (placed in `rect`), marks (kind "key", one button each) and the room it takes.
 *  `at: top` = above `rect`, `bottom` = at its foot, `right` = a column at its right edge; the caller takes `h` (top, bottom) or `w` (right)
 *  from the plot. A hidden item is struck; when anything is hidden a "Show all" button ends the list. `opts.off` draws nothing (h 0). */
export function buildLegend(input: LegendIn & { rampWords?: [string, string]; rampRole?: string }): LegendOut {
  const { items: all, rect, ctx, opts, ramp } = input;
  if (opts.off) return { prims: [], marks: [], h: 0, w: 0 };
  const at = legendAt(opts), anyHidden = all.some((it) => it.hidden && it.i < FIXED_FROM); // an item past the cap that is hidden still gives "Show all"
  const items = capItems(all, at, rect, !!ctx.phone);
  const prims: Prim[] = [], marks: Mark[] = [];
  let room = { h: 0, w: 0 }, grow = 0;
  if (items.length) {
    const L = layout(items, at === "right" ? Math.max(120, Math.min(220, rect.w * 0.4)) : rect.w, at, ctx, items.some((it) => it.i < FIXED_FROM), anyHidden); // the "Show all" cell has its room from the start (at the foot: from the first hide, under the rest): hiding never moves the plot
    const ox = at === "right" ? rect.x + rect.w - L.w : rect.x, oy = at === "bottom" ? rect.y + rect.h - L.h : rect.y;
    for (const c of L.cells) {
      const x = ox + c.x, y = oy + c.y;
      if (!c.it) { if (!anyHidden) continue; prims.push(...showAllPrims(x, y)); marks.push({ key: "key:all", kind: "key", rect: { x, y, w: c.w, h: ROW }, title: SHOW_ALL_WORDS, series: SHOW_ALL }); continue; }
      prims.push(...itemPrims(c.it, x, y, c.label));
      if (c.it.i < FIXED_FROM) marks.push({ key: c.it.cat !== undefined ? `key:c${c.it.cat}` : `key:${c.it.i}`, kind: "key", rect: { x, y, w: c.w, h: at === "right" ? COL_ROW : ROW }, title: c.it.label, series: c.it.i });
    }
    room = { h: at === "right" ? 0 : L.h, w: at === "right" ? L.w + 8 : 0 };
    grow = at === "right" ? 0 : Math.max(0, L.h - L.plain);
  }
  if (ramp) {
    const k = rampKey(ramp, { x: rect.x, y: at === "bottom" ? rect.y + rect.h - room.h - ROW : rect.y + room.h, w: rect.w, h: ROW }, ctx, input.rampWords, input.rampRole);
    prims.push(...k.prims);
    room.h += at === "right" ? 0 : k.h;
    if (at === "right") room.h = Math.max(room.h, k.h);
  }
  return { prims, marks, h: room.h, w: room.w || (at === "right" ? 0 : rect.w), grow };
}

// ------------------------------------------------------------------ cartesian (core/build.ts calls these two)
type Room = { h: number; /** the room the same key takes in plain 18 px rows with no "Show all" (0.10.0's): `h - plain` is what the chart grows by (pfix) */ plain?: number; items: ReturnType<typeof buildKey>["items"]; /** the "Show all" cell (x, y, w in the key's own box; `abs`: in the chart's box): its room is kept from the start, so hiding a series never moves the plot (`opts` given) */ all?: { x: number; y: number; w: number; abs?: boolean };
  /** `at: bottom | right`: the whole legend, already placed in the chart's rect (its room is taken from `frame`, not from `h`, which is 0) */
  placed?: LegendOut;
  /** the rect the frame is made in: the chart's rect less the legend's room at the bottom or the right (absent: the chart's rect, `h` above the plot) */
  frame?: Rect };
/** the cartesian legend's room (an xy model's series), before the frame is made: the frame leaves `h` above the plot.
 *  With `opts`: `legend: off` is no room, and the "Show all" cell is counted always (room kept, drawn only when a series is hidden). */
export function cartesianLegendRoom(m: XyModel, rect: Rect, ctx: Ctx, opts?: LegendOpts, skip?: ReadonlySet<number>): Room {
  if (opts?.off) return { h: 0, items: [] };
  const k = buildKey(m, rect, ctx, undefined, skip); // `skip`: the series of a layer a step has turned off (no button; its room stays)
  const at = legendAt(opts);
  if (opts && at !== "top" && k.items.some((it) => it.i < FIXED_FROM)) {
    const items = k.items.map(({ rect: _r, ...it }) => it as LegendItem), out = buildLegend({ items, rect, ctx: ctx as CoreCtx, opts });
    const frame: Rect = at === "bottom" ? { ...rect, h: Math.max(60, rect.h - out.h - 6) } : { ...rect, w: Math.max(120, rect.w - out.w) };
    return { h: 0, items: k.items, placed: out, frame };
  }
  if (!opts || !k.items.some((it) => it.i < FIXED_FROM)) return { h: k.h, items: k.items };
  // "Show all" ends the list: one more cell in the same rows (a new row when it does not fit)
  const last = k.items[k.items.length - 1], w = 8 + Math.ceil(ctx.measure(SHOW_ALL_WORDS, "sub") * 1.1) + 14;
  let x = last.rect.x + last.rect.w, y = last.rect.y;
  // pfix: when all the buttons sit in one row and the last row holds only fixed items (a candlestick's Up and Down), "Show all" joins the
  // buttons' row if it fits there: the legend then has one row of buttons, so a phone needs no 44 px rows (0.10.0's key, unchanged)
  const btnRows = new Set(k.items.filter((it) => it.i < FIXED_FROM).map((it) => it.rect.y));
  if (btnRows.size === 1 && !btnRows.has(y)) {
    const by = [...btnRows][0], end = Math.max(...k.items.filter((it) => it.rect.y === by).map((it) => it.rect.x + it.rect.w));
    if (end + w - ITEM_GAP <= rect.w) { x = end; y = by; }
  }
  if (x > 0 && x + w - ITEM_GAP > rect.w) {
    // pfix: no room on the last row. A row of its own was an empty band until something is hidden, so first a free spot that needs no row
    const spot = showAllSpot(m, k, rect, ctx, w - ITEM_GAP);
    if (spot) {
      const rowOf = (yy: number): number => Math.round(yy / ROW), rows = Math.round(k.h / ROW);
      const slots = ctx.phone && rows > 1 && buttonRows(k.items.map((it) => rowOf(it.rect.y)), k.items.map((it) => it.i < FIXED_FROM)) > 1;
      const items = slots ? k.items.map((it) => ({ ...it, rect: { ...it.rect, y: rowY(rowOf(it.rect.y), rows, true, ROW) } })) : k.items, h = slots ? legendH(rows, true, ROW) : k.h;
      return { h, plain: k.h, items, all: { ...spot, y: spot.abs ? spot.y : h + KEY_GAP, w: w - ITEM_GAP } };
    }
    x = 0; y += ROW;
  }
  const h = Math.max(k.h, y + ROW), rows = Math.round(h / ROW), rowOf = (yy: number): number => Math.round(yy / ROW);
  // a phone, more than one row of buttons: every row gets a 44 px slot (see rowY), so each button has a 44 px tap height
  if (ctx.phone && rows > 1 && buttonRows([...k.items.map((it) => rowOf(it.rect.y)), rowOf(y)], [...k.items.map((it) => it.i < FIXED_FROM), true]) > 1) {
    const at = (yy: number) => rowY(Math.round(yy / ROW), rows, true, ROW);
    return { h: legendH(rows, true, ROW), plain: k.h, items: k.items.map((it) => ({ ...it, rect: { ...it.rect, y: at(it.rect.y) } })), all: { x, y: at(y), w: Math.min(w, rect.w - x) } };
  }
  return { h, plain: k.h, items: k.items, all: { x, y, w: Math.min(w, rect.w - x) } };
}
/** pfix: where "Show all" goes when it cannot share the legend's last row, without a row of its own: the right end of the axis-title row
 *  under the legend (when no item of the legend's last row is above it, so every button keeps its 44 px tap area), else the left end of
 *  the axis-title row at the foot of the chart (`abs`: in the chart's box). null when neither row is there or has room: then a row of its own. */
function showAllSpot(m: XyModel, k: { items: { rect: Rect }[]; h: number }, rect: Rect, ctx: Ctx, w: number): { x: number; y: number; abs?: boolean } | null {
  const H = m.horizontal, words = (s: string | undefined): number => (s ? Math.ceil(ctx.measure(s, "sub") * 1.1) : 0);
  // the row under the legend holds the value axis' title (a horizontal chart: the category axis' title) at its left, a y2 title at its right
  const upper = H ? m.ax.x.label : m.ax.y.label, y2 = !H && m.hasY2 ? m.ax.y2.label : undefined;
  if (upper && !y2 && words(upper) + 12 + w <= rect.w) {
    const x = rect.w - w, lastY = Math.max(...k.items.map((it) => it.rect.y));
    if (k.items.every((it) => it.rect.y < lastY - 0.5 || it.rect.x + it.rect.w <= x)) return { x, y: 0 };
  }
  // the row at the foot holds the category axis' title (a horizontal chart: the value axis' title) at its right
  const lower = H ? m.ax.y.label : m.ax.x.label;
  if (lower && words(lower) + 12 + w <= rect.w) return { x: 0, y: rect.h - ROW, abs: true };
  return null;
}
/** the cartesian legend's prims and marks (kind "key", `series` = the series index the button hides or shows) */
export function cartesianLegend(m: XyModel, room: Room, rect: Rect, opts?: LegendOpts): LegendOut {
  if (opts?.off || !room.items.length) return { prims: [], marks: [], h: room.h, w: rect.w };
  if (room.placed) return room.placed;
  const top = rect.y + (m.title ? LINE_PX + 4 : 0);
  const kp = keyPrims(room.items, { x: rect.x, y: top, w: rect.w, h: room.h });
  if (room.all && room.items.some((it) => it.hidden && it.i < FIXED_FROM)) {
    const ay = (room.all.abs ? rect.y : top) + room.all.y;
    kp.prims.push(...showAllPrims(rect.x + room.all.x, ay));
    kp.marks.push({ key: "key:all", kind: "key", rect: { x: rect.x + room.all.x, y: ay, w: room.all.w, h: ROW }, title: SHOW_ALL_SERIES, series: SHOW_ALL }); // its name says what it shows (lead, pass 19: it may sit apart from the items)
  }
  return { prims: kp.prims, marks: kp.marks as Mark[], h: room.h, w: rect.w };
}

/** a series-chart's items from its xy model (the same list `buildKey` makes), for a lane that wants the generic builder */
export function itemsOfSeries(m: XyModel): LegendItem[] {
  return m.sers.filter((s) => s.kind !== "candles").map((s) => ({
    i: s.i, label: s.name, role: s.role, shape: s.kind === "line" ? "line" : s.kind === "scatter" || s.kind === "bubble" ? "point" : s.kind === "area" ? "area" : "bar",
    line: s.line, marker: s.marker, hidden: s.hidden,
  }) as LegendItem);
}
/** the items of a chart of categories (pie, doughnut, polar, funnel, treemap, units ...): one dot each, hidden from `spec.opts.hidden` */
export function itemsOfCategories(spec: Pick<ChartSpec, "opts">, labels: string[], roles: (string | null)[], /** p21e: the words each cell is sized for (see LegendItem.room) */ rooms?: string[], /** p21e: the words with nothing hidden (LegendItem.base) */ bases?: string[]): LegendItem[] {
  const h = hiddenIds(spec.opts);
  return labels.map((label, i) => ({ i, cat: i, label, role: roles[i] ?? `c${(i % 8) + 1}`, shape: "slice", line: "solid", marker: "", hidden: h.has(i), ...(rooms?.[i] && rooms[i] !== label ? { room: rooms[i] } : {}), ...(bases?.[i] ? { base: bases[i] } : {}) }) as LegendItem);
}
