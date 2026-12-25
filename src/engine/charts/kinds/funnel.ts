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

type F = Extract<View, { kind: "funnel" }> & { shown?: Shown; /** the width of the whole part when a side key takes some of it (partition.ts): the phone layout follows the part, not the plot beside a key */ outer?: number };
/** a funnel with stages hidden (the legend): the stages that show, their own numbers (keys and colours), how many there are in all and the first stage's value (widths stay as they were) */
export interface Shown { ids: number[]; n: number; first: number; /** every stage, hidden ones too: the name and number columns keep their widths */ all?: F["stages"] }
// p21g TYPE: the data face on the data scale (names 14 px, counts 16 px, shares 13 px, the same on a phone; render/font.ts funnelTextMetrics, axis-kinds.css paints these same sizes).
// A name takes ONE line: its column gets room first (up to NAME_SHARE of the width, the bars keeping BAR_SHARE of it at least), and a name still wider is cut with an ellipsis (the stage card and the table keep the whole name).
const BAR = 26, BAND = 44, MAX_W = 720, NAME_MAX = 240, NAME_SHARE = 0.6, BAR_SHARE = 0.14, MIN_BAR = 12, LINE = 20, VALUE_LINE = 24, GAP = 12;
/** a stage's bar is as wide as its share of the largest count (100% is the full width); a bar never draws narrower than MIN_BAR px, so a tiny
 *  stage is still a bar (its count and share say the real number) */
export const stageWidth = (value: number, first: number, full: number): number => Math.max(MIN_BAR, Math.min(1, Math.max(0, value) / (first || 1)) * full);
/** Page-size words, measured independently of the surrounding phone-font scope; a little generous for bold and tabular figures. */
const estimate = (s: string): number => funnelMeasure(s, "kd-st-name");
const valueWidth = (s: string): number => funnelMeasure(s, "kd-st-val");
const shareWidth = (s: string): number => funnelMeasure(s, "kd-st-share");
const dropWidth = (s: string): number => funnelMeasure(s, "kd-st-drop");
/** a stage's change from the stage before, as the number column shows it: "−74%" (a drop), "+25%" (a rise), "0%" (the same); null for the first stage.
 *  The sign is the true minus (U+2212); the LLM view and the stage card say it in words. */
export const dropText = (ofPrev: number | null): string | null => {
  if (ofPrev === null) return null;
  if (ofPrev - 1 > MAX_RISE) return `>+${MAX_RISE * 100}%`; // a huge rise (a stage thousands of times the one before) has a short form
  const d = pct(Math.abs(ofPrev - 1)); // the page's percent rule: a whole value has no ".0" (100%, -69%), else one decimal (2.8%, -74.2%)
  return Math.round(Math.abs(ofPrev - 1) * 1000) === 0 ? "0%" : ofPrev < 1 ? `\u2212${d}` : `+${d}`;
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
  // a word that fits the room whole stays whole (a hyphenated "sign-up" is not split at its hyphen); only a word wider than the room breaks at its word boundaries
  for (const word of name.split(/\s+/).filter(Boolean)) (width(word) <= room ? [word] : pieces(word)).forEach((p, k) => put(p, k ? "" : " "));
  return out.length ? out : [""];
}

/** a name on ONE line in `room` px: whole when it fits, else its letters cut at a grapheme with an ellipsis (a space before the ellipsis is dropped) */
export function oneLine(name: string, room: number, width: (s: string) => number = estimate): string {
  const t = name.replace(/\s+/g, " ").trim();
  if (width(t) <= room) return t;
  const g = graphemes(t); let n = g.length;
  while (n > 1 && width(g.slice(0, n).join("").trimEnd() + "…") > room) n--;
  // the cut uses the whole room the column has (a back-off to the word before left a blank band to its left; the card keeps the whole name)
  const head = g.slice(0, n).join("");
  return head.trimEnd() + "…";
}

/** where a stage's drop-off percent sits: beside its share (one line, a column of its own), under the share (a third line), or nowhere (the Funnel look, or no stage has one) */
type DropAt = "beside" | "under" | "none";
interface Plan { total: number; nameCol: number; nums: number; badge: number; barMax: number; lines: string[][]; values: string[][]; shares: string[][]; drops: (string | null)[]; dropAt: DropAt; rows: number[]; h: number;
  /** p21j (Kirin, a phone): a part narrower than PHONE_W draws each stage in TWO rows, its words above its shape: row 1 the name on the left (wrapped, never cut) and "count · share · drop" on the right as one line,
   *  row 2 the shape across the whole width. `cy`: where the shape's middle is in its stage's row; `stack`: the words had no room beside the name, so they sit on a line under it. */
  phone?: { cy: number[]; stack: boolean[]; split: boolean[]; band: number } }
/** A note keeps room past the largest bar for its pin and pointer. */
const PIN_PHONE = 12, NOTE = 38, PIN_AT = 26, PIN_UP = 24, PIN_FIRST = 15, PIN_NEAR = 14; // p21g TYPE: PIN_FIRST 17 to 15, the first row is 4 px lower (20 and 24 px lines), the pin stays inside the plot
/** the room the bars keep when the drop-off percent sits beside the share; with less the percent goes under the share instead */
const BESIDE_BARS = 120, DROP_GAP = 10;
/** a part narrower than this (css px) draws the phone layout: the words above each shape (p21j) */
export const PHONE_W = 560;
/** the phone layout's measures: the words row (a count line is 24 px tall, its baseline 18 px down), the gap between the words and the shape, the shape's height in each look,
 *  the space under a stage, the pieces of the number line ("19,600 · 40.7% · −59.3%": a dot with SEP_PAD px each side) and the least room a name keeps beside the numbers */
const P_BAR = 26, P_BAND = 36, P_NECK = 30, P_BASE = 18, P_AFTER = 8, P_UNDER = 6, P_GAP = 14, SEP_PAD = 8, FACE_SLACK = 1.1, SEP = "\u00b7";
/** the number line of a stage on a phone, in pieces: the count, the share and (Bars look, a stage after the first) the drop-off */
const pieceTexts = (v: F, s: F["stages"][number], fancy: boolean): { val: string; share: string; drop: string | null } => ({ val: fullOf(v.fmt, s.value), share: pct(s.ofFirst), drop: fancy ? null : dropText(s.ofPrev) });
const numberLine = (p: { val: string; share: string; drop: string | null }): number => valueWidth(p.val) + 2 * SEP_PAD + funnelMeasure(SEP, "kd-st-share") + shareWidth(p.share) + (p.drop === null ? 0 : 2 * SEP_PAD + funnelMeasure(SEP, "kd-st-share") + dropWidth(p.drop)) + 2;
function planPhone(v: F, w: number): Plan {
  const every = v.shown?.all ?? v.stages, fancy = v.style === "funnel", total = Math.max(1, Math.min(w - 2, MAX_W)), band = fancy ? P_BAND : P_BAR;
  const barMax = total; // the shape spans the whole row; a note's pin overlaps its end when the bar is the full row
  const numbers = (s: F["stages"][number]): number => numberLine(pieceTexts(v, s, fancy)) * FACE_SLACK;
  // ONE rule for every stage of the chart (Kirin: stages laid out differently read as a mistake): the name and the numbers share a line only when EVERY stage's whole name fits beside its numbers
  // (both measured with FACE_SLACK of room, for a host whose face is wider than the one measured: CI's fallback is about 10% wider); otherwise EVERY stage has the numbers on a line under its name
  const oneLine = [...every, ...v.stages].every((s) => nameLines(s.name, (total - numbers(s) - GAP) / FACE_SLACK, estimate).length === 1);
  const of = (s: F["stages"][number]) => {
    const wide = numbers(s), stack = !oneLine, lines = nameLines(s.name, total, estimate);
    // numbers too wide even for the whole row ("count · share · drop" of a huge count): the drop-off goes on a line of its own under them
    const split = stack && wide > total && pieceTexts(v, s, fancy).drop !== null;
    return { lines, stack, split, head: stack ? P_BASE + (lines.length - 1) * LINE + VALUE_LINE + (split ? LINE : 0) : P_BASE + (lines.length - 1) * LINE + P_AFTER - 2 };
  };
  const mine = v.stages.map(of), head = mine.map((m) => m.head);
  // the Funnel look spaces its stages evenly, measured over every stage, hidden ones too. A stage after the first has a neck (P_NECK tall) between its words and its band:
  // the words sit in their own row ABOVE the shape (the shape never passes under them)
  const most = fancy ? Math.max(...head, ...every.map((s) => of(s).head)) : 0;
  const hs = fancy ? head.map(() => most) : head, neck = (i: number): number => (fancy && i ? P_NECK : 0);
  const cy = hs.map((h, i) => h + P_UNDER + neck(i) + band / 2), rows = hs.map((h, i) => h + P_UNDER + neck(i) + band + P_AFTER);
  const NONE = v.stages.map(() => [""]);
  return { total, nameCol: 0, nums: 0, badge: 0, barMax, lines: mine.map((m) => m.lines), values: NONE, shares: NONE, drops: v.stages.map((s) => pieceTexts(v, s, fancy).drop), dropAt: "none", rows, h: rows.reduce((a, b) => a + b, 0) + Math.max(0, rows.length - 1) * P_GAP + 4,
    phone: { cy, stack: mine.map((m) => m.stack), split: mine.map((m) => m.split), band } };
}
function plan(v: F, w: number): Plan {
  if ((v.outer ?? w) < PHONE_W) return planPhone(v, w);
  const every = v.shown?.all ?? v.stages, est = estimate, fancy = v.style === "funnel";
  const total = Math.max(1, Math.min(w - 8, MAX_W));
  const note = v.noted ? NOTE : 0, minName = Math.max(20, ...every.map(s => Math.min(est(s.name), est(graphemes(s.name)[0] + "…")))); // p21g TYPE: a name needs its whole width, or at least its first letter and the ellipsis (never drawn outside the plot)
  const naturalValue = Math.max(0, ...every.map(s => valueWidth(fullOf(v.fmt, s.value)))) + 2;
  const naturalShare = Math.max(0, ...every.map(s => shareWidth(pct(s.ofFirst)))) + 2;
  // the drop-off percent is drawn in the Bars look only (the Funnel look has its drop-off shape between the bands), but both looks keep the same columns
  // (a switch moves no number), so the Funnel look reserves the room too. Measured over what is drawn too: hiding a stage recomputes the shown stages' percents from the stage shown before.
  const naturalDrop = Math.max(0, ...[...every, ...v.stages].map(s => { const t = dropText(s.ofPrev); return t === null ? 0 : dropWidth(t); })) + 2;
  const desiredName = Math.min(Math.max(0, ...every.map(s => est(s.name))) + 4, NAME_MAX, total * NAME_SHARE);
  // Reserve every fixed piece first. Names wrap before a bar's floor can eat the number column or its note gutter.
  const badge = 0; // p21e (Kirin): the Funnel look has no percent circles; its percent sits in the Bars column
  const available = Math.max(minName, total - note - 2 * GAP - Math.max(MIN_BAR, Math.round(total * BAR_SHARE)) - badge);
  // the columns for a number column of at most `want` px: the number column, the name column and what is left for the bars
  const columns = (want: number) => {
    const nums = Math.min(want, Math.max(20, available - minName));
    const nameCol0 = Math.max(minName, Math.min(desiredName, available - nums));
    // p21g TYPE: a name is one line (cut with an ellipsis when it does not fit), so the column needs no room for a whole word
    const nameCol = nameCol0;
    return { nums, nameCol, barMax: total - note - 2 * GAP - badge - nameCol - nums };
  };
  let dropAt: DropAt = naturalDrop > 2 ? "beside" : "none";
  let cols = columns(dropAt === "beside" ? Math.max(naturalValue, naturalShare + DROP_GAP + naturalDrop) : Math.max(naturalValue, naturalShare));
  // p21g: beside the share only when the bars keep real room (and the number column really holds both); else the percent is a third line under the share
  if (dropAt === "beside" && (cols.barMax < BESIDE_BARS || cols.nums < naturalShare + DROP_GAP + naturalDrop)) { dropAt = "under"; cols = columns(Math.max(naturalValue, naturalShare, naturalDrop)); }
  const { nums, nameCol, barMax } = cols;
  const lines = v.stages.map((s) => [oneLine(s.name, nameCol, est)]);
  const values = v.stages.map(s => nameLines(fullOf(v.fmt, s.value), nums, valueWidth));
  const shares = v.stages.map(s => nameLines(pct(s.ofFirst), nums, shareWidth));
  const drops = v.stages.map((s) => (fancy || dropAt === "none" ? null : dropText(s.ofPrev)));
  const under = (t: string | null): number => (dropAt === "under" && t !== null ? LINE : 0); // drawn in the Bars look only
  const rows0 = lines.map((l, i) => Math.max(fancy ? BAND : 0, l.length * LINE, values[i].length * VALUE_LINE + shares[i].length * LINE + under(drops[i])) + 8);
  // the Funnel look spaces its bands evenly (one row height for all), so the drop-off between any two bands has the same height
  // measured over every stage, hidden ones too, so hiding a stage with a long name moves no band
  const rowOf = (s: { name: string; value: number; ofFirst: number }) => Math.max(BAND, LINE, nameLines(fullOf(v.fmt, s.value), nums, valueWidth).length * VALUE_LINE + nameLines(pct(s.ofFirst), nums, shareWidth).length * LINE) + 8;
  const rows = fancy ? rows0.map(() => Math.max(...rows0, ...every.map(rowOf))) : rows0;
  return { total, nameCol, nums, badge, barMax, lines, values, shares, drops, dropAt, rows, h: rows.reduce((a, b) => a + b, 0) + Math.max(0, rows.length - 1) * GAP + 4 };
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
    const ph = P.phone, nameX = rect.x + P.nameCol, barX = ph ? rect.x : nameX + GAP, BANDH = ph ? ph.band : BAND;
    const numX = rect.x + P.total - P.nums, bw = v.stages.map((s) => stageWidth(s.value, max, P.barMax));
    // p21g: the Funnel look's bands are centred on one vertical axis in the middle of the bar column; the Bars look's share one left edge
    const axis = barX + P.barMax / 2, left = (i: number): number => (fancy ? axis - bw[i] / 2 : barX), rightOf = (i: number): number => left(i) + bw[i];
    const shapes: Prim[] = [], texts: Prim[] = [], marks: KMark[] = [];
    const cy: number[] = [], ys: number[] = []; let y = rect.y;
    P.rows.forEach((h, i) => { ys.push(y); cy.push(y + (ph ? ph.cy[i] : h / 2)); y += h + (ph ? P_GAP : GAP); });
    v.stages.forEach((s, i) => {
      const id = v.shown?.ids[i] ?? i, K = `stage:${id}`, t = all > 1 ? id / (all - 1) : 0, band = ph ? ph.band : fancy ? BAND : BAR;
      const top = cy[i] - band / 2, right = rightOf(i);
      let reach = right; // how far this stage's shapes reach to the right (its ghost, in the Bars look)
      if (fancy && i) {
        // A translucent silhouette carries the narrowing from one band to the next (symmetric about the axis), behind the bands.
        shapes.push({ k: "path", key: `${K}:lost`, d: quad(left(i - 1), rightOf(i - 1), ph ? top - P_NECK : cy[i - 1] + BANDH / 2, top, right, left(i)), role: p.role, width: "thin", fill: "soft", cls: `kd-fun kd-lost kd-neck ${p.cls}` });
      } else if (!fancy && i) {
        // p21g (Kirin): the drop-off is an outline (ghost) bar the length of the stage before, behind the filled bar. A stage that did not shrink (a rise, or under 2 px)
        // keeps the ghost's key as an invisible bar of its own length (kd-ghost-off), so a step that turns a drop into a rise glides instead of adding and removing a shape.
        const gw = ghostWidth(bw[i - 1], bw[i], isDrop(s.ofPrev)), none = gw <= bw[i];
        if (!none) reach = barX + gw;
        shapes.push({ k: "path", key: `${K}:lost`, d: quad(barX, barX + gw, top, top + band), role: p.role, width: "thin", fill: "soft", cls: `kd-fun kd-lost kd-ghost${none ? " kd-ghost-off" : ""} ${p.cls}` });
      }
      shapes.push({ k: "path", key: K, d: quad(left(i), right, top, top + band), role: p.role, width: "thin", fill: "soft", cls: `kd-fun kd-b${Math.round(100 - t * 12)} ${p.cls}` });
      const leadTo = numX - 7 - (reach + 1) < MIN_LEADER ? reach + 1 : numX - 7; // a line shorter than 12 px reads as a minus sign: the key stays, drawn as no length
      if (!ph) shapes.push({ k: "path", key: `${K}:lead`, d: `M${r2(reach + 1)} ${r2(cy[i])}H${r2(leadTo)}`, role: null, width: "thin", cls: "kd-st-lead" });
      const put = (key: string, x: number, ty: number, lines: string[], cls: string, anchor: "start" | "middle" | "end", ink: "ink" | "muted" = "ink") => texts.push({ k: "text", key: `${K}:${key}`, x: r2(x), y: r2(ty), lines, font: "title", anchor, ink, cls });
      if (ph) {
        // p21j: row 1, the words above the shape: the name from the left edge (every line of it), "count · share · drop" ending at the right edge, on the name's first line (or under the name when there is no room beside it)
        const piece = pieceTexts(v, s, fancy), nLines = P.lines[i].length;
        const rowTop = ys[i], base = rowTop + P_BASE, numY = ph.stack[i] ? base + (nLines - 1) * LINE + VALUE_LINE : base;
        const parts: [string, string, string, "ink" | "muted"][] = [["val", piece.val, "kd-st-val", "ink"], ["sep1", SEP, "kd-st-share", "muted"], ["share", piece.share, "kd-st-share", "muted"]];
        const split = ph.split[i] && piece.drop !== null; // (the drop-off is on a line of its own under the numbers)
        if (piece.drop !== null && !split) parts.push(["sep2", SEP, "kd-st-share", "muted"], ["drop", piece.drop, `kd-st-drop ${s.ofPrev !== null && s.ofPrev > 1 ? "kd-st-rise" : ""}`.trim(), "muted"]);
        const widths = parts.map(([, t, c]) => (t === SEP ? funnelMeasure(SEP, c) + 2 * SEP_PAD : funnelMeasure(t, c)));
        // a number line that shares the name's row is anchored by its right edge and chained to the left (a wider face grows leftwards into the gaps, never into its neighbour or past the edge); a stacked one starts at the left edge
        const end = rect.x + P.total;
        put("name", rect.x, base, P.lines[i], "kd-st-name", "start");
        if (split) put("drop", rect.x, numY + LINE, [piece.drop!], `kd-st-drop ${s.ofPrev !== null && s.ofPrev > 1 ? "kd-st-rise" : ""}`.trim(), "start", "muted");
        if (ph.stack[i]) { let x = rect.x; parts.forEach(([key, t, c, ink], k) => { const sep = key.startsWith("sep"); put(key, sep ? x + widths[k] / 2 : x, numY, [t], c, sep ? "middle" : "start", ink); x += widths[k]; }); }
        else { let x = end; for (let k = parts.length - 1; k >= 0; k--) { const [key, t, c, ink] = parts[k], sep = key.startsWith("sep"); put(key, sep ? x - widths[k] / 2 : x, numY, [t], c, sep ? "middle" : "end", ink); x -= widths[k]; } }
      }
      const nl = P.lines[i].length, vl = P.values[i].length, sl = P.shares[i].length, drop = P.drops[i], below = P.dropAt === "under" && drop !== null;
      const numberH = vl * VALUE_LINE + sl * LINE + (below ? LINE : 0);
      const ny = cy[i] - (nl - 1) * LINE / 2 + 5, vy = cy[i] - numberH / 2 + 18;
      if (!ph) put("name", nameX, ny, P.lines[i], "kd-st-name", "end");
      if (!ph) put("val", numX, vy, P.values[i], "kd-st-val", "start");
      if (!ph) put("share", numX, vy + vl * VALUE_LINE - 3, P.shares[i], "kd-st-share", "start", "muted");
      // the drop-off percent: on the share's line, right-aligned to the number column's edge, or (a narrow column) a line under the share
      if (!ph && drop !== null) put("drop", P.dropAt === "beside" ? numX + P.nums : numX, vy + vl * VALUE_LINE - 3 + (below ? sl * LINE : 0), [drop], `kd-st-drop ${s.ofPrev !== null && s.ofPrev > 1 ? "kd-st-rise" : ""}`.trim(), P.dropAt === "beside" ? "end" : "start", "muted");
      // a note's pin. The first stage has no ghost, so its pin sits beside its bar end (a chart with notes does not grow); Funnel look: just past the band, level with it. Bars look: just above the end of its filled bar, clear of the ghost (its dashed top edge, which a level pointer
      // would run along) and of the number leader; the pointer is a short slant down to the bar's end
      const pin = ph ? { x: r2(Math.min(reach + PIN_PHONE, rect.x + P.total - PIN_PHONE)), y: r2(cy[i]) } : fancy ? { x: r2(right + PIN_AT), y: r2(cy[i]) } : { x: r2(right + PIN_NEAR), y: r2(cy[i] - (i ? PIN_UP : PIN_FIRST)) };
      marks.push({ key: K, kind: "stage", rect: { x: rect.x, y: r2(ys[i]), w: r2(rect.w), h: P.rows[i] + (i < n - 1 ? GAP / 2 : 4) }, title: s.name,
        meta: `${fullOf(v.fmt, s.value)} · ${pct(s.ofFirst)} of the first`,
        text: s.ofPrev === null ? undefined : s.ofPrev > 1 ? `${pct(s.ofPrev)} of the stage before; ${pct(s.ofPrev - 1)} more.` : `${pct(s.ofPrev)} of the stage before; ${pct(1 - s.ofPrev)} dropped out.`,
        pin });
    });
    return { prims: [...shapes, ...texts], marks };
  },
};
