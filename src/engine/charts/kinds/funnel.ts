// Funnel, with the reference's readable columns in both looks. Bars: right-aligned names | bars with one origin | count over percent,
// joined by thin leaders. Funnel: linked percent circles | bold name over count | bands, with a faint silhouette between them.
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

interface Plan { total: number; nameCol: number; nums: number; badge: number; barMax: number; lines: string[][]; values: string[][]; shares: string[][]; rows: number[]; h: number }
/** A note keeps room past the largest bar for its pin and pointer. */
const NOTE = 38, PIN_AT = 26;
function plan(v: F, w: number): Plan {
  const every = v.shown?.all ?? v.stages, est = estimate, fancy = v.style === "funnel";
  const total = Math.max(1, Math.min(w - 8, MAX_W));
  const note = v.noted ? NOTE : 0, minName = Math.max(20, ...every.flatMap(s => graphemes(s.name).map(est)));
  const naturalValue = Math.max(0, ...every.map(s => valueWidth(fullOf(v.fmt, s.value)))) + 2;
  const naturalShare = Math.max(0, ...every.map(s => shareWidth(pct(s.ofFirst)))) + 2;
  const desiredName = Math.min(Math.max(0, ...every.map(s => est(s.name))) + 4, NAME_MAX, total * (fancy ? 0.32 : 0.34));
  // Reserve every fixed piece first. Names wrap before a bar's floor can eat the number column or its note gutter.
  const badge = fancy ? Math.min(Math.max(58, naturalShare + 16), Math.max(58, total - note - 2 * GAP - MIN_BAR - minName)) : 0;
  const available = Math.max(minName, total - note - 2 * GAP - MIN_BAR - badge);
  const nums = fancy ? Math.min(naturalValue, available) : Math.min(Math.max(naturalValue, naturalShare), Math.max(20, available - minName));
  const nameCol0 = fancy ? Math.min(available, Math.max(minName, desiredName, nums)) : Math.max(minName, Math.min(desiredName, available - nums));
  // p21e: the column holds the longest word whenever the bar floor and the numbers still fit, so a name wraps at its spaces ("Applicatio / ns" on a phone)
  const longestWord = Math.max(0, ...every.flatMap((s) => s.name.split(/\s+/).filter(Boolean).flatMap(pieces).map(est))) + 2;
  const nameCol = Math.max(nameCol0, Math.min(longestWord, fancy ? available : total - note - 2 * GAP - MIN_BAR - badge - nums));
  const barMax = total - note - 2 * GAP - badge - nameCol - (fancy ? 0 : nums);
  const lines = v.stages.map((s) => nameLines(s.name, nameCol, est));
  const values = v.stages.map(s => nameLines(fullOf(v.fmt, s.value), fancy ? nameCol : nums, valueWidth));
  const shares = v.stages.map(s => nameLines(pct(s.ofFirst), fancy ? (naturalShare + 16 <= badge ? badge - 16 : badge * 0.65) : nums, shareWidth));
  const rows = lines.map((l, i) => Math.max(fancy ? badge : 0, fancy ? l.length * LINE + values[i].length * VALUE_LINE + 4 : Math.max(l.length * LINE, values[i].length * VALUE_LINE + shares[i].length * LINE)) + 8);
  return { total, nameCol, nums, badge, barMax, lines, values, shares, rows, h: rows.reduce((a, b) => a + b, 0) + Math.max(0, rows.length - 1) * GAP + 4 };
}
/** Four corners in the same order in both looks, so counts and style changes interpolate as paths. */
const quad = (left: number, right: number, top: number, bottom: number, rightBelow = right): string => `M${r2(left)} ${r2(top)}H${r2(right)}L${r2(rightBelow)} ${r2(bottom)}H${r2(left)}Z`;

export const funnel: KindImpl = {
  kind: "funnel",
  height: (view, w) => plan(view as F, w).h,
  build(view, rect) {
    const v = view as F, n = v.stages.length, fancy = v.style === "funnel", P = plan(v, rect.w), p = paint(v.tone);
    const every = v.shown?.all ?? v.stages, all = v.shown?.n ?? n, max = Math.max(...every.map((s) => s.value), 0) || 1;
    const nameX = rect.x + (fancy ? P.badge + GAP : P.nameCol), barX = fancy ? nameX + P.nameCol + GAP : nameX + GAP;
    const numX = rect.x + P.total - P.nums, bw = v.stages.map((s) => stageWidth(s.value, max, P.barMax));
    const shapes: Prim[] = [], texts: Prim[] = [], marks: KMark[] = [];
    const cy: number[] = [], ys: number[] = []; let y = rect.y;
    for (const h of P.rows) { ys.push(y); cy.push(y + h / 2); y += h + GAP; }
    v.stages.forEach((s, i) => {
      const id = v.shown?.ids[i] ?? i, K = `stage:${id}`, t = all > 1 ? id / (all - 1) : 0, band = fancy ? BAND : BAR;
      const top = cy[i] - band / 2, right = barX + bw[i], badgeX = rect.x + P.badge / 2;
      if (fancy && i) {
        // A translucent silhouette carries the narrowing from one band to the next, behind the bands.
        shapes.push({ k: "path", key: `${K}:lost`, d: quad(barX, barX + bw[i - 1], cy[i - 1] + BAND / 2, top, right), role: p.role, width: "thin", fill: "soft", cls: `kd-fun kd-lost kd-neck ${p.cls}` });
        shapes.push({ k: "path", key: `${K}:link`, d: `M${r2(badgeX)} ${r2(cy[i - 1] + P.badge / 2)}V${r2(cy[i] - P.badge / 2)}`, role: null, width: "thin", cls: "kd-st-link" });
      }
      shapes.push({ k: "path", key: K, d: quad(barX, right, top, top + band), role: p.role, width: "thin", fill: "soft", cls: `kd-fun kd-b${Math.round(100 - t * 12)} ${p.cls}` });
      if (fancy) shapes.push({ k: "dot", key: `${K}:badge`, x: r2(badgeX), y: r2(cy[i]), r: P.badge / 2, role: p.role, cls: `kd-fun kd-st-badge ${p.cls}` });
      else shapes.push({ k: "path", key: `${K}:lead`, d: `M${r2(right + 1)} ${r2(cy[i])}H${r2(numX - 7)}`, role: null, width: "thin", cls: "kd-st-lead" });
      const put = (key: string, x: number, ty: number, lines: string[], cls: string, anchor: "start" | "middle" | "end", ink: "ink" | "muted" = "ink") => texts.push({ k: "text", key: `${K}:${key}`, x: r2(x), y: r2(ty), lines, font: "title", anchor, ink, cls });
      const nl = P.lines[i].length, vl = P.values[i].length, sl = P.shares[i].length;
      const labelH = nl * LINE + vl * VALUE_LINE + 4, numberH = vl * VALUE_LINE + sl * LINE;
      const ny = fancy ? cy[i] - labelH / 2 + 16 : cy[i] - (nl - 1) * LINE / 2 + 5;
      const vy = fancy ? ny + (nl - 1) * LINE + VALUE_LINE : cy[i] - numberH / 2 + 17;
      put("name", nameX, ny, P.lines[i], fancy ? "kd-st-name kd-st-band-name" : "kd-st-name", fancy ? "start" : "end");
      put("val", fancy ? nameX : numX, vy, P.values[i], "kd-st-val", "start");
      put("share", fancy ? badgeX : numX, fancy ? cy[i] - (sl - 1) * LINE / 2 + 5 : vy + vl * VALUE_LINE, P.shares[i], "kd-st-share", fancy ? "middle" : "start", "muted");
      marks.push({ key: K, kind: "stage", rect: { x: rect.x, y: r2(ys[i]), w: r2(rect.w), h: P.rows[i] + (i < n - 1 ? GAP / 2 : 4) }, title: s.name,
        meta: `${fullOf(v.fmt, s.value)} · ${pct(s.ofFirst)} of the first`,
        text: s.ofPrev === null ? undefined : s.ofPrev > 1 ? `${pct(s.ofPrev)} of the stage before; ${pct(s.ofPrev - 1)} more.` : `${pct(s.ofPrev)} of the stage before; ${pct(1 - s.ofPrev)} dropped out.`,
        pin: { x: r2(right + PIN_AT), y: r2(cy[i] - (fancy ? 0 : 12)) } });
    });
    return { prims: [...shapes, ...texts], marks };
  },
};
