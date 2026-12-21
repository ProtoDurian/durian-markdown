// Funnel, with the reference's readable columns in both looks. Bars: right-aligned names | bars with one origin | count over percent,
// joined by thin leaders; from the second stage on an outline (ghost) bar the length of the stage before shows what was lost, and its
// drop-off percent ("-74%") sits in the number column (p21g, Kirin). Funnel (p21e: no circles, keep the drop-off; p21g: a true funnel):
// the same columns, taller evenly spaced bands CENTRED on one vertical axis, a faint symmetric drop-off shape between them, and the
// horizontal leader from each band to its number kept so the eye can follow a row.
// Words are beside the shapes, including a tiny stage and a long name. The shape's width alone encodes the count. Stage cards retain
// conversion and loss, and the table keeps every original stage; there are no competing number rows between the stages.
// Keys are stable across steps and both looks, so the bars glide and moving words fade safely. Wrapping and height share one plan.
import type { Prim } from "../../types";
import type { View } from "../../../parts/chart-kinds/compute";
import { funnelMeasure } from "../../render/font";
import { fullOf, paint, pct, r2 } from "./axisframe";
import type { KMark, KindImpl } from "./common";

type F = Extract<View, { kind: "funnel" }> & { shown?: Shown };
/** a funnel with stages hidden (the legend): the stages that show, their own numbers (keys and colours), how many there are in all and the first stage's value (widths stay as they were) */
export interface Shown { ids: number[]; n: number; first: number; /** every stage, hidden ones too: the name and number columns keep their widths */ all?: F["stages"] }
// Match the page's small type (15 px), even on a phone; counts use the body size (17 px). axis-kinds.css paints these same sizes.
const BAR = 26, BAND = 44, MAX_W = 720, NAME_MAX = 240, MIN_BAR = 12, LINE = 22, VALUE_LINE = 26, GAP = 12;
/** a stage's bar is as wide as its share of the largest count (100% is the full width); a bar never draws narrower than MIN_BAR px, so a tiny
 *  stage is still a bar (its count and share say the real number) */
export const stageWidth = (value: number, first: number, full: number): number => Math.max(MIN_BAR, Math.min(1, Math.max(0, value) / (first || 1)) * full);
/** Page-size words, measured independently of the surrounding phone-font scope; a little generous for bold and tabular figures. */
const estimate = (s: string): number => funnelMeasure(s, "kd-st-name");
const valueWidth = (s: string): number => funnelMeasure(s, "kd-st-val");
const shareWidth = (s: string): number => funnelMeasure(s, "kd-st-share");
const dropWidth = (s: string): number => funnelMeasure(s, "kd-st-drop");
/** one rule per chart for the percents drawn in the number columns (share and drop-off): whole numbers when every one is whole at 0.1%, else every one with one decimal ("8.0%", "25.8%", "-69.0%") */
export const decimalsOf = (stages: { ofFirst: number; ofPrev: number | null }[]): 0 | 1 =>
  stages.some((s) => Math.round(s.ofFirst * 1000) % 10 !== 0 || (s.ofPrev !== null && Math.round(Math.abs(s.ofPrev - 1) * 1000) % 10 !== 0)) ? 1 : 0;
export const fixedPct = (x: number, dec: 0 | 1): string => (dec ? `${(Math.round(x * 1000) / 10).toFixed(1)}%` : `${Math.round(x * 1000) / 10}%`);
/** a stage's change from the stage before, as the number column shows it: "−74%" (a drop), "+25%" (a rise), "0%" (the same); null for the first stage.
 *  The sign is the true minus (U+2212); the LLM view and the stage card say it in words. `dec`: the chart's one decimals rule (decimalsOf). */
export const dropText = (ofPrev: number | null, dec: 0 | 1 = 0): string | null => {
  if (ofPrev === null) return null;
  if (ofPrev - 1 > MAX_RISE) return `>+${MAX_RISE * 100}%`; // a huge rise (a stage thousands of times the one before) has a short form
  const d = fixedPct(Math.abs(ofPrev - 1), dec);
  return Math.round(Math.abs(ofPrev - 1) * 1000) === 0 ? fixedPct(0, dec) : ofPrev < 1 ? `\u2212${d}` : `+${d}`;
};
/** a rise past this (+999%) is drawn as ">+999%" */
export const MAX_RISE = 9.99;
/** a real drop (at least 0.1% lost) */
export const isDrop = (ofPrev: number | null): boolean => ofPrev !== null && Math.round((1 - ofPrev) * 1000) >= 1;
/** the least the ghost reaches past its filled bar when the stage really dropped, even where the bars sit at the minimum width (the width bends the scale; the percent says the truth) */
export const GHOST_TAIL = 6;
/** a stage's ghost bar (the loss from the stage before) is as long as the stage before, and at least GHOST_TAIL px past its own bar for any real drop; none (its own length) for a rise or the same count */
export const ghostWidth = (prev: number, own: number, drop = prev - own >= 2): number => (drop ? Math.max(prev, own + GHOST_TAIL) : own);
/** the shortest number leader that is drawn: a shorter line reads as a minus sign */
export const MIN_LEADER = 12;
const SEG = typeof Intl !== "undefined" && (Intl as any).Segmenter ? (g: "grapheme" | "word") => new (Intl as any).Segmenter(undefined, { granularity: g }) as { segment(s: string): Iterable<{ segment: string; isWordLike?: boolean }> } : null;
/** the letters a person sees (grapheme clusters: an emoji with a skin tone and a joiner is one), never a half of one (code points when the runtime has no Segmenter) */
export const graphemes = (s: string): string[] => (SEG ? [...SEG("grapheme").segment(s)].map((x) => x.segment) : Array.from(s));
/** the pieces of one run of letters with no space, at its word boundaries (Japanese, Chinese and Thai have words without spaces); a piece is never a half of a grapheme */
const pieces = (word: string): string[] => (SEG ? [...SEG("word").segment(word)].map((x) => x.segment) : [word]);
/** a name in lines of at most `room` px: at spaces, then (a word with no spaces) at its word boundaries, then a piece wider than the room breaks between graphemes.
 *  Every letter of the name is in some line (none is cut or replaced by "…") and no line starts or ends inside a grapheme. */
export function nameLines(name: string, room: number, width: (s: string) => number = estimate): string[] {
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

/** where a stage's drop-off percent sits: beside its share (one line, a column of its own), under the share (a third line), or nowhere (the Funnel look, or no stage has one) */
type DropAt = "beside" | "under" | "none";
interface Plan { total: number; nameCol: number; nums: number; badge: number; barMax: number; lines: string[][]; values: string[][]; shares: string[][]; drops: (string | null)[]; dropAt: DropAt; rows: number[]; pad: number; h: number }
/** A note keeps room past the largest bar for its pin and pointer. */
const NOTE = 38, PIN_AT = 26, PIN_TOP = 6, PIN_UP = 24, PIN_NEAR = 14;
/** the room the bars keep when the drop-off percent sits beside the share; with less the percent goes under the share instead */
const BESIDE_BARS = 120, DROP_GAP = 10;
function plan(v: F, w: number): Plan {
  const every = v.shown?.all ?? v.stages, est = estimate, fancy = v.style === "funnel", dec = decimalsOf([...every, ...v.stages]);
  const total = Math.max(1, Math.min(w - 8, MAX_W));
  const note = v.noted ? NOTE : 0, minName = Math.max(20, ...every.flatMap(s => graphemes(s.name).map(est)));
  const naturalValue = Math.max(0, ...every.map(s => valueWidth(fullOf(v.fmt, s.value)))) + 2;
  const naturalShare = Math.max(0, ...every.map(s => shareWidth(fixedPct(s.ofFirst, dec)))) + 2;
  // the drop-off percent is drawn in the Bars look only (the Funnel look has its drop-off shape between the bands), but both looks keep the same columns
  // (a switch moves no number), so the Funnel look reserves the room too. Measured over what is drawn too: hiding a stage recomputes the shown stages' percents from the stage shown before.
  const naturalDrop = Math.max(0, ...[...every, ...v.stages].map(s => { const t = dropText(s.ofPrev, dec); return t === null ? 0 : dropWidth(t); })) + 2;
  const desiredName = Math.min(Math.max(0, ...every.map(s => est(s.name))) + 4, NAME_MAX, total * 0.34);
  // Reserve every fixed piece first. Names wrap before a bar's floor can eat the number column or its note gutter.
  const badge = 0; // p21e (Kirin): the Funnel look has no percent circles; its percent sits in the Bars column
  const available = Math.max(minName, total - note - 2 * GAP - MIN_BAR - badge);
  // the columns for a number column of at most `want` px: the number column, the name column and what is left for the bars
  const columns = (want: number) => {
    const nums = Math.min(want, Math.max(20, available - minName));
    const nameCol0 = Math.max(minName, Math.min(desiredName, available - nums));
    // p21e: the column holds the longest word whenever the bar floor and the numbers still fit, so a name wraps at its spaces ("Applicatio / ns" on a phone)
    const longestWord = Math.max(0, ...every.flatMap((s) => s.name.split(/\s+/).filter(Boolean).flatMap(pieces).map(est))) + 2;
    const nameCol = Math.max(nameCol0, Math.min(longestWord, total - note - 2 * GAP - MIN_BAR - badge - nums));
    return { nums, nameCol, barMax: total - note - 2 * GAP - badge - nameCol - nums };
  };
  let dropAt: DropAt = naturalDrop > 2 ? "beside" : "none";
  let cols = columns(dropAt === "beside" ? Math.max(naturalValue, naturalShare + DROP_GAP + naturalDrop) : Math.max(naturalValue, naturalShare));
  // p21g: beside the share only when the bars keep real room (and the number column really holds both); else the percent is a third line under the share
  if (dropAt === "beside" && (cols.barMax < BESIDE_BARS || cols.nums < naturalShare + DROP_GAP + naturalDrop)) { dropAt = "under"; cols = columns(Math.max(naturalValue, naturalShare, naturalDrop)); }
  const { nums, nameCol, barMax } = cols;
  const lines = v.stages.map((s) => nameLines(s.name, nameCol, est));
  const values = v.stages.map(s => nameLines(fullOf(v.fmt, s.value), nums, valueWidth));
  const shares = v.stages.map(s => nameLines(fixedPct(s.ofFirst, dec), nums, shareWidth));
  const drops = v.stages.map((s) => (fancy || dropAt === "none" ? null : dropText(s.ofPrev, dec)));
  const under = (t: string | null): number => (dropAt === "under" && t !== null ? LINE : 0); // drawn in the Bars look only
  const rows0 = lines.map((l, i) => Math.max(fancy ? BAND : 0, l.length * LINE, values[i].length * VALUE_LINE + shares[i].length * LINE + under(drops[i])) + 8);
  // the Funnel look spaces its bands evenly (one row height for all), so the drop-off between any two bands has the same height
  // measured over every stage, hidden ones too, so hiding a stage with a long name moves no band
  const rowOf = (s: { name: string; value: number; ofFirst: number }) => Math.max(BAND, nameLines(s.name, nameCol, est).length * LINE, nameLines(fullOf(v.fmt, s.value), nums, valueWidth).length * VALUE_LINE + nameLines(fixedPct(s.ofFirst, dec), nums, shareWidth).length * LINE) + 8;
  const rows = fancy ? rows0.map(() => Math.max(...rows0, ...every.map(rowOf))) : rows0;
  // a note's pin in the Bars look sits above its bar end (clear of the ghost's top edge), so a chart with notes keeps a little room above its first row
  const pad = v.noted && !fancy ? PIN_TOP : 0;
  return { total, nameCol, nums, badge, barMax, lines, values, shares, drops, dropAt, rows, pad, h: pad + rows.reduce((a, b) => a + b, 0) + Math.max(0, rows.length - 1) * GAP + 4 };
}
/** Four corners in the same order in both looks, so counts and style changes interpolate as paths: the top edge from `left` to `right`, the bottom edge back from `rightBelow` to `leftBelow`
 *  (a funnel's neck is wider or narrower below than above, on both sides). */
const quad = (left: number, right: number, top: number, bottom: number, rightBelow = right, leftBelow = left): string => `M${r2(left)} ${r2(top)}H${r2(right)}L${r2(rightBelow)} ${r2(bottom)}H${r2(leftBelow)}Z`;

export const funnel: KindImpl = {
  kind: "funnel",
  height: (view, w) => plan(view as F, w).h,
  build(view, rect) {
    const v = view as F, n = v.stages.length, fancy = v.style === "funnel", P = plan(v, rect.w), p = paint(v.tone);
    const every = v.shown?.all ?? v.stages, all = v.shown?.n ?? n, max = Math.max(...every.map((s) => s.value), 0) || 1;
    const nameX = rect.x + P.nameCol, barX = nameX + GAP;
    const numX = rect.x + P.total - P.nums, bw = v.stages.map((s) => stageWidth(s.value, max, P.barMax));
    // p21g: the Funnel look's bands are centred on one vertical axis in the middle of the bar column; the Bars look's share one left edge
    const axis = barX + P.barMax / 2, left = (i: number): number => (fancy ? axis - bw[i] / 2 : barX), rightOf = (i: number): number => left(i) + bw[i];
    const shapes: Prim[] = [], texts: Prim[] = [], marks: KMark[] = [];
    const cy: number[] = [], ys: number[] = []; let y = rect.y + P.pad;
    for (const h of P.rows) { ys.push(y); cy.push(y + h / 2); y += h + GAP; }
    v.stages.forEach((s, i) => {
      const id = v.shown?.ids[i] ?? i, K = `stage:${id}`, t = all > 1 ? id / (all - 1) : 0, band = fancy ? BAND : BAR;
      const top = cy[i] - band / 2, right = rightOf(i);
      let reach = right; // how far this stage's shapes reach to the right (its ghost, in the Bars look)
      if (fancy && i) {
        // A translucent silhouette carries the narrowing from one band to the next (symmetric about the axis), behind the bands.
        shapes.push({ k: "path", key: `${K}:lost`, d: quad(left(i - 1), rightOf(i - 1), cy[i - 1] + BAND / 2, top, right, left(i)), role: p.role, width: "thin", fill: "soft", cls: `kd-fun kd-lost kd-neck ${p.cls}` });
      } else if (!fancy && i) {
        // p21g (Kirin): the drop-off is an outline (ghost) bar the length of the stage before, behind the filled bar. A stage that did not shrink (a rise, or under 2 px)
        // keeps the ghost's key as an invisible bar of its own length (kd-ghost-off), so a step that turns a drop into a rise glides instead of adding and removing a shape.
        const gw = ghostWidth(bw[i - 1], bw[i], isDrop(s.ofPrev)), none = gw <= bw[i];
        if (!none) reach = barX + gw;
        shapes.push({ k: "path", key: `${K}:lost`, d: quad(barX, barX + gw, top, top + band), role: p.role, width: "thin", fill: "soft", cls: `kd-fun kd-lost kd-ghost${none ? " kd-ghost-off" : ""} ${p.cls}` });
      }
      shapes.push({ k: "path", key: K, d: quad(left(i), right, top, top + band), role: p.role, width: "thin", fill: "soft", cls: `kd-fun kd-b${Math.round(100 - t * 12)} ${p.cls}` });
      const leadTo = numX - 7 - (reach + 1) < MIN_LEADER ? reach + 1 : numX - 7; // a line shorter than 12 px reads as a minus sign: the key stays, drawn as no length
      shapes.push({ k: "path", key: `${K}:lead`, d: `M${r2(reach + 1)} ${r2(cy[i])}H${r2(leadTo)}`, role: null, width: "thin", cls: "kd-st-lead" });
      const put = (key: string, x: number, ty: number, lines: string[], cls: string, anchor: "start" | "middle" | "end", ink: "ink" | "muted" = "ink") => texts.push({ k: "text", key: `${K}:${key}`, x: r2(x), y: r2(ty), lines, font: "title", anchor, ink, cls });
      const nl = P.lines[i].length, vl = P.values[i].length, sl = P.shares[i].length, drop = P.drops[i], below = P.dropAt === "under" && drop !== null;
      const numberH = vl * VALUE_LINE + sl * LINE + (below ? LINE : 0);
      const ny = cy[i] - (nl - 1) * LINE / 2 + 5, vy = cy[i] - numberH / 2 + 17;
      put("name", nameX, ny, P.lines[i], "kd-st-name", "end");
      put("val", numX, vy, P.values[i], "kd-st-val", "start");
      put("share", numX, vy + vl * VALUE_LINE, P.shares[i], "kd-st-share", "start", "muted");
      // the drop-off percent: on the share's line, right-aligned to the number column's edge, or (a narrow column) a line under the share
      if (drop !== null) put("drop", P.dropAt === "beside" ? numX + P.nums : numX, vy + vl * VALUE_LINE + (below ? sl * LINE : 0), [drop], `kd-st-drop ${s.ofPrev !== null && s.ofPrev > 1 ? "kd-st-rise" : ""}`.trim(), P.dropAt === "beside" ? "end" : "start", "muted");
      // a note's pin. Funnel look: just past the band, level with it. Bars look: just above the end of its filled bar, clear of the ghost (its dashed top edge, which a level pointer
      // would run along) and of the number leader; the pointer is a short slant down to the bar's end
      const pin = fancy ? { x: r2(right + PIN_AT), y: r2(cy[i]) } : { x: r2(right + PIN_NEAR), y: r2(cy[i] - PIN_UP) };
      marks.push({ key: K, kind: "stage", rect: { x: rect.x, y: r2(ys[i]), w: r2(rect.w), h: P.rows[i] + (i < n - 1 ? GAP / 2 : 4) }, title: s.name,
        meta: `${fullOf(v.fmt, s.value)} · ${pct(s.ofFirst)} of the first`,
        text: s.ofPrev === null ? undefined : s.ofPrev > 1 ? `${pct(s.ofPrev)} of the stage before; ${pct(s.ofPrev - 1)} more.` : `${pct(s.ofPrev)} of the stage before; ${pct(1 - s.ofPrev)} dropped out.`,
        pin });
    });
    return { prims: [...shapes, ...texts], marks };
  },
};
