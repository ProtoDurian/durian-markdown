// funnel as primitives. One bar per stage, `stage:<i>` (a path of the same four corners for every number, so a step glides), the loss from
// the stage before as a ghost `stage:<i>:lost` (from this bar's end out to the stage before's width), its words `stage:<i>:name|val|share`,
// and between two stages one line of words: `stage:<i>:drop` (the share that left, red, or a plain +% when the count grew) and
// `stage:<i>:conv`. Bar widths are linear in the count (the largest count is the full width), never narrower than MIN_BAR; the words never
// sit on a bar. Two shapes: on a phone (< 480 px) each stage is its name over a full-width bar with the numbers at the right end of the
// name's first line; wider, each stage is one row, name | bar and ghost | count and share, left-aligned with the page text.
// A name is never cut: it wraps onto as many lines as it needs (a word wider than the room breaks by letters), and the rows grow by those lines. The wrap and the
// height use one measure (the stage's, a little generous), so the height the page asks for and the drawing agree at every width.
// A second look, `style: funnel` (or the reader's toggle): the same stages as centred bars, one silhouette. Each stage is its name and numbers
// (centred, one line when they fit, else the name's lines and the numbers under them), then its bar; under a bar a soft neck narrows to the
// next bar's width (`stage:<i>:lost`, the same four-corner path as the bars style's ghost, so the switch glides), and under the neck, off every
// bar and neck, the step words (the share that left, the share that went on) centred. The same keys in both looks: the switch glides.
import type { Prim } from "../../types";
import type { View } from "../../../parts/chart-kinds/compute";
import { LINE_H } from "../../../core/stage-core";
import { measureAt } from "../../render/font";
import { fullOf, paint, pct, r2 } from "./axisframe";
import type { KMark, KindImpl } from "./common";

type F = Extract<View, { kind: "funnel" }> & { shown?: Shown };
/** a funnel with stages hidden (the legend): the stages that show, their own numbers (keys and colours), how many there are in all and the first stage's value (widths stay as they were) */
export interface Shown { ids: number[]; n: number; first: number; /** every stage, hidden ones too: the name and number columns keep their widths */ all?: F["stages"] }
/** phone: a row is its name (18 px a line) over a 26 px bar, the gap under it holds the words about the drop. Wider: a row is the 26 px bar
 *  with the name beside it (as tall as its lines need). */
const PHONE = { band: 52, gap: 22 }, WIDE = { band: 30, gap: 24 }, BAR = 26, MAX_W = 720, NAME_MAX = 280, MIN_BAR = 12, PHONE_BELOW = 480, LINE = LINE_H.title;
/** a stage's bar is as wide as its share of the largest count (100% is the full width); a bar never draws narrower than MIN_BAR px, so a tiny
 *  stage is still a bar (its count and share say the real number) */
export const stageWidth = (value: number, first: number, full: number): number => Math.max(MIN_BAR, Math.min(1, Math.max(0, value) / (first || 1)) * full);
/** the width of a word at the phone's sizes or the stage's own, a little generous (the page asks for the height outside the phone-size scope and builds inside it: this measure is the same in both) */
const estAt = (phone: boolean) => (s: string): number => measureAt(s, "title", phone) * 1.1;
const SEG = typeof Intl !== "undefined" && (Intl as any).Segmenter ? (g: "grapheme" | "word") => new (Intl as any).Segmenter(undefined, { granularity: g }) as { segment(s: string): Iterable<{ segment: string; isWordLike?: boolean }> } : null;
/** the letters a person sees (grapheme clusters: an emoji with a skin tone and a joiner is one), never a half of one (code points when the runtime has no Segmenter) */
export const graphemes = (s: string): string[] => (SEG ? [...SEG("grapheme").segment(s)].map((x) => x.segment) : Array.from(s));
/** the pieces of one run of letters with no space, at its word boundaries (Japanese, Chinese and Thai have words without spaces); a piece is never a half of a grapheme */
const pieces = (word: string): string[] => (SEG ? [...SEG("word").segment(word)].map((x) => x.segment) : [word]);
/** a name in lines of at most `room` px: at spaces, then (a word with no spaces) at its word boundaries, then a piece wider than the room breaks between graphemes.
 *  Every letter of the name is in some line (none is cut or replaced by "…") and no line starts or ends inside a grapheme. */
export function nameLines(name: string, room: number, width: (s: string) => number = estAt(false)): string[] {
  const out: string[] = [];
  const put = (text: string, glue: string): void => {
    const last = out.length - 1;
    if (last >= 0 && width(out[last] + glue + text) <= room) { out[last] += glue + text; return; }
    if (width(text) <= room) { out.push(text); return; }
    const g = graphemes(text); // a piece too wide for the room: broken between graphemes
    let at = 0;
    while (at < g.length) { let n = g.length - at; while (n > 1 && width(g.slice(at, at + n).join("")) > room) n--; out.push(g.slice(at, at + n).join("")); at += n; }
  };
  for (const word of name.split(/\s+/).filter(Boolean)) pieces(word).forEach((p, k) => put(p, k ? "" : " "));
  return out.length ? out : [""];
}

interface Plan { phone: boolean; total: number; nameCol: number; colVal: number; colShare: number; nums: number; lines: string[][]; rows: number[]; h: number; /** funnel look: a stage's numbers sit on the line of its name (else on a line of their own) */ inline?: boolean[] }
/** the funnel look: a stage is its header (name and numbers, 18 px a line, 4 px under) and its 26 px bar; between two stages the neck and the step words */
const FUN = { head: 4, gap: 40, neck: 14 };
/** a chart with notes keeps this much room beside its bars (a pin is 18 px across, 26 px from the bar's end centre to bar): a note sits next to its own bar, with a short pointer, never on a bar or a number */
const NOTE = 38;
/** where a note's pin sits past its bar's end (its rim is then 16 px from the bar: room for a visible pointer) */
const PIN_AT = 26;
/** the shape of a funnel at width w: the columns, the lines of each stage's name, the height of each stage's row and the whole height */
function plan(v: F, w: number): Plan {
  if (v.style === "funnel") return planFunnel(v, w);
  const phone = w < PHONE_BELOW, G = phone ? PHONE : WIDE, every = v.shown?.all ?? v.stages, est = estAt(phone);
  const colShare = Math.max(...every.map((s) => est(pct(s.ofFirst)))) * 1.04, colVal = Math.max(...every.map((s) => est(fullOf(v.fmt, s.value)))) * 1.04, nums = colVal + 10 + colShare;
  const total = Math.min(w - 8, MAX_W);
  const nameCol = phone ? 0 : Math.min(Math.max(...every.map((s) => est(s.name))) * 1.04 + 4, NAME_MAX, total * 0.4);
  const room = phone ? total - nums - 10 : nameCol;
  const lines = v.stages.map((s) => nameLines(s.name, room, est));
  const rows = lines.map((l) => (phone ? G.band + (l.length - 1) * LINE : Math.max(G.band, l.length * LINE + 6)));
  return { phone, total, nameCol, colVal, colShare, nums, lines, rows, h: rows.reduce((a, b) => a + b, 0) + Math.max(0, rows.length - 1) * G.gap + 4 };
}

/** the funnel look's shape at width w: the name's lines at the chart's width, whether the numbers fit on the name's last line, the height of each stage (header and bar) */
function planFunnel(v: F, w: number): Plan {
  const phone = w < PHONE_BELOW, every = v.shown?.all ?? v.stages, est = estAt(phone);
  const colShare = Math.max(...every.map((s) => est(pct(s.ofFirst)))) * 1.04, colVal = Math.max(...every.map((s) => est(fullOf(v.fmt, s.value)))) * 1.04, nums = colVal + 10 + colShare;
  const total = Math.min(w - 8, MAX_W) - (v.noted ? NOTE : 0);
  const lines = v.stages.map((s) => nameLines(s.name, total, est));
  // one line when the name (one line of it) and its numbers fit the width, else the name's lines and a line for the numbers
  const inline = lines.map((l) => l.length === 1 && est(l[0]) + 14 + nums <= total);
  const rows = lines.map((l, i) => (l.length + (inline[i] ? 0 : 1)) * LINE + FUN.head + BAR);
  return { phone, total, nameCol: 0, colVal, colShare, nums, lines, rows, inline, h: rows.reduce((a, b) => a + b, 0) + Math.max(0, rows.length - 1) * FUN.gap + 4 };
}

/** the funnel look's primitives: centred bars, the necks, the words (see the head of this file) */
function buildFunnel(v: F, rect: { x: number; y: number; w: number; h: number }, ctx: { measure(s: string, f: "title"): number }): { prims: Prim[]; marks: KMark[] } {
  const n = v.stages.length, w = rect.w, p = paint(v.tone), P = planFunnel(v, w), { total } = P, every = v.shown?.all ?? v.stages, all = v.shown?.n ?? n;
  const max = Math.max(...every.map((s) => s.value), 0) || 1, m = (s: string): number => ctx.measure(s, "title");
  const prims: Prim[] = [], texts: Prim[] = [], marks: KMark[] = [];
  const cx = rect.x + total / 2, bw = v.stages.map((s) => stageWidth(s.value, max, total));
  const vals = v.stages.map((s) => fullOf(v.fmt, s.value)), shares = v.stages.map((s) => pct(s.ofFirst)), gapN = 14, gapV = 10;
  const quad = (y1: number, y2: number, top: number, bot: number): string => `M${r2(cx - top / 2)} ${r2(y1)}H${r2(cx + top / 2)}L${r2(cx + bot / 2)} ${r2(y2)}H${r2(cx - bot / 2)}Z`;
  let y0 = rect.y;
  v.stages.forEach((s, i) => {
    const rowH = P.rows[i], nl = P.lines[i].length, inline = P.inline![i], by = y0 + rowH - BAR, id = v.shown?.ids[i] ?? i, K = `stage:${id}`, t = all > 1 ? id / (all - 1) : 0;
    prims.push({ k: "path", key: K, d: quad(by, by + BAR, bw[i], bw[i]), role: p.role, width: "thin", fill: "soft", cls: `kd-fun kd-b${Math.round(100 - t * 12)} ${p.cls}` });
    if (i > 0) { // the neck from the bar above (its bottom edge, its width) down to this bar's width; the stage keeps the key the bars look gives its loss
      const top = y0 - FUN.gap; // the bottom edge of the bar above
      prims.unshift({ k: "path", key: `${K}:lost`, d: quad(top, top + FUN.neck, bw[i - 1], bw[i]), role: p.role, width: "thin", fill: "soft", cls: `kd-fun kd-lost kd-neck ${p.cls}` });
    }
    const put = (key: string, x: number, y: number, text: string[], cls: string, ink: "ink" | "muted", anchor: "start" | "middle" | "end"): void => { texts.push({ k: "text", key: `${K}:${key}`, x: r2(x), y: r2(y), lines: text, font: "title", anchor, ink, cls }); };
    const wv = m(vals[i]), ws = m(shares[i]), nameW = inline ? m(P.lines[i][0]) : 0, block = (inline ? nameW + gapN : 0) + wv + gapV + ws, x1 = cx - block / 2;
    const ny = y0 + 14, numY = inline ? ny : y0 + 14 + nl * LINE;
    if (inline) put("name", x1, ny, P.lines[i], "kd-st-name", "ink", "start"); else put("name", cx, ny, P.lines[i], "kd-st-name", "ink", "middle");
    const vx = x1 + (inline ? nameW + gapN : 0);
    put("val", vx + wv, numY, [vals[i]], "kd-st-val", "ink", "end");
    put("share", vx + wv + gapV + ws, numY, [shares[i]], "kd-st-share", "ink", "end");
    if (i < n - 1 && s.value > 0) {
      const gy = by + BAR + FUN.neck + 16, next = v.stages[i + 1].value / s.value, down = pct(1 - next) !== "0%" && next < 1, up = pct(next - 1) !== "0%" && next > 1;
      const lost = down ? `−${pct(1 - next)}` : up ? `+${pct(next - 1)}` : "0%", went = down ? `${pct(next)} went on` : up ? "more than the stage before" : "all went on", wl = m(lost) * 1.06, ww = m(went), gx = cx - (wl + gapN + ww) / 2;
      texts.push({ k: "text", key: `${K}:drop`, x: r2(gx), y: r2(gy), lines: [lost], font: "title", anchor: "start", ink: "muted", cls: down ? "kd-drop" : "kd-rise" });
      texts.push({ k: "text", key: `${K}:conv`, x: r2(gx + wl + gapN), y: r2(gy), lines: [went], font: "title", anchor: "start", ink: "muted", cls: "kd-conv" });
    }
    // a note's pin sits right beside its own bar (the words are over it and the neck under it, so the row beside the bar is free): a short pointer
    marks.push({ key: K, kind: "stage", rect: { x: rect.x, y: r2(y0), w: r2(w), h: i < n - 1 ? rowH + FUN.gap / 2 : rowH + 4 }, title: s.name, meta: `${fullOf(v.fmt, s.value)} · ${pct(s.ofFirst)} of the first`,
      text: s.ofPrev === null ? undefined : s.ofPrev > 1 ? `${pct(s.ofPrev)} of the stage before; ${pct(s.ofPrev - 1)} more.` : `${pct(s.ofPrev)} of the stage before; ${pct(1 - s.ofPrev)} dropped out.`, pin: { x: r2(cx + bw[i] / 2 + PIN_AT), y: r2(by + BAR / 2) } });
    y0 += rowH + FUN.gap;
  });
  return { prims: [...prims, ...texts], marks };
}

export const funnel: KindImpl = {
  kind: "funnel",
  height: (view, w) => plan(view as F, w).h,
  build(view, rect, ctx) {
    if ((view as F).style === "funnel") return buildFunnel(view as F, rect, ctx);
    const v = view as F, n = v.stages.length, w = rect.w, p = paint(v.tone), P = plan(v, w), { phone, total } = P, G = phone ? PHONE : WIDE;
    const every = v.shown?.all ?? v.stages, all = v.shown?.n ?? n;
    // widths are scaled to the largest count, so a stage that grows past the one before is the longer bar (the first stage is the full width when nothing grows)
    const max = Math.max(...every.map((s) => s.value), 0) || 1;
    const prims: Prim[] = [], texts: Prim[] = [], marks: KMark[] = [];
    const m = (s: string): number => ctx.measure(s, "title");
    const gapW = 10, gapC = 14, vals = v.stages.map((s) => fullOf(v.fmt, s.value)), shares = v.stages.map((s) => pct(s.ofFirst));
    const x0 = rect.x, nameCol = P.nameCol, colShare = P.colShare;
    const gut = v.noted ? NOTE : 0;
    const barX = phone ? x0 : x0 + nameCol + 16, barRoom = phone ? total : Math.max(60 + gut, total - nameCol - 16 - P.nums - 16), barMax = barRoom - gut, edge = phone ? x0 + total : barX + barRoom + 16 + P.nums;
    let y0 = rect.y;
    v.stages.forEach((s, i) => {
      const rowH = P.rows[i], nl = P.lines[i].length, by = phone ? y0 + G.band - BAR + (nl - 1) * LINE : y0 + (WIDE.band - BAR) + (rowH - WIDE.band) / 2, bw = stageWidth(s.value, max, barMax);
      const id = v.shown?.ids[i] ?? i, K = `stage:${id}`, t = all > 1 ? id / (all - 1) : 0;
      let ghostEnd = barX + bw;
      if (i > 0) {
        const pw = stageWidth(v.stages[i - 1].value, max, barMax);
        if (pw > bw + 1) { /* only a stage shorter than the one before has a ghost: a rise has none */ ghostEnd = barX + pw; prims.unshift({ k: "path", key: `${K}:lost`, d: `M${r2(barX + bw)} ${r2(by)}H${r2(barX + pw)}L${r2(barX + pw)} ${r2(by + BAR)}H${r2(barX + bw)}Z`, role: p.role, width: "thin", fill: "soft", cls: `kd-fun kd-lost ${p.cls}` }); }
      }
      prims.push({ k: "path", key: K, d: `M${r2(barX)} ${r2(by)}H${r2(barX + bw)}L${r2(barX + bw)} ${r2(by + BAR)}H${r2(barX)}Z`, role: p.role, width: "thin", fill: "soft", cls: `kd-fun kd-b${Math.round(100 - t * 12)} ${p.cls}` });
      const put = (key: string, x: number, y: number, text: string[], cls: string, ink: "ink" | "muted", anchor: "start" | "end" = "start"): void => { texts.push({ k: "text", key: `${K}:${key}`, x: r2(x), y: r2(y), lines: text, font: "title", anchor, ink, cls }); };
      // the first line of the words sits over the bar (phone) or level with the middle of the lines (wide)
      const ny = phone ? y0 + 17 : by + BAR / 2 - ((nl - 1) * LINE) / 2 + 4.5;
      put("name", x0, ny, P.lines[i], "kd-st-name", "ink");
      put("val", edge - colShare - gapW, ny, [vals[i]], "kd-st-val", "ink", "end");
      put("share", edge, ny, [shares[i]], "kd-st-share", "ink", "end");
      if (i < n - 1 && s.value > 0) {
        // the step to the next stage: fewer is a red drop (−18%), more is a plain rise (+25%), the same count says so; one sign only
        const gy = y0 + rowH + 16, next = v.stages[i + 1].value / s.value, down = pct(1 - next) !== "0%" && next < 1, up = pct(next - 1) !== "0%" && next > 1;
        const lost = down ? `−${pct(1 - next)}` : up ? `+${pct(next - 1)}` : "0%", went = down ? `${pct(next)} went on` : up ? "more than the stage before" : "all went on", wl = m(lost) * 1.06;
        texts.push({ k: "text", key: `${K}:drop`, x: r2(barX), y: r2(gy), lines: [lost], font: "title", anchor: "start", ink: "muted", cls: down ? "kd-drop" : "kd-rise" });
        texts.push({ k: "text", key: `${K}:conv`, x: r2(barX + wl + gapC), y: r2(gy), lines: [went], font: "title", anchor: "start", ink: "muted", cls: "kd-conv" });
      }
      // a note's pin sits just past its own bar and ghost (the ghost is soft data: no pin on it), in the room the chart keeps for notes; its pointer crosses the ghost and ends at the bar's end, the stage's value
      marks.push({ key: K, kind: "stage", rect: { x: rect.x, y: r2(y0), w: r2(w), h: i < n - 1 ? rowH + G.gap / 2 : rowH + 4 }, title: s.name, meta: `${fullOf(v.fmt, s.value)} · ${pct(s.ofFirst)} of the first`,
        text: s.ofPrev === null ? undefined : s.ofPrev > 1 ? `${pct(s.ofPrev)} of the stage before; ${pct(s.ofPrev - 1)} more.` : `${pct(s.ofPrev)} of the stage before; ${pct(1 - s.ofPrev)} dropped out.`, pin: { x: r2(Math.max(ghostEnd, barX + bw) + PIN_AT), y: r2(by + BAR / 2) } });
      y0 += rowH + G.gap;
    });
    return { prims: [...prims, ...texts], marks };
  },
};
