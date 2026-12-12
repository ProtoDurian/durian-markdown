// A ```chart fence's `annotations:` list read and checked (moved out of chart11.ts for B25, so the annotation lane owns it alone).
// Owner: P7. Design 4: ONE model for every chart. An annotation is a place plus words:
//   line   at: v | x: v   (a line across the plot at an x)        y: v    (a line at a value; `goal` is a named, solid y line)
//   band   x: [a, b] | from + to                                   y: [a, b]
//   point  at: [x, y]  |  on: <name>      (a ring with a short label)
//   label  kind: label + a point place   (words with a leader line, no ring)
//   note   a point place + text: (or kind: note)   (a small numbered pin; the words open in the popover)
// Old words keep their meaning: `at` (event) = an x line, `from`/`to` (range) = an x band, `y` = a y line, `y: [a, b]` = a y band.
// It fills `ext.anns` (chart11's Ann: event, range, threshold, and now point, label, note) and pushes refusals and warnings.
// Each refusal names the fix. Which kinds a chart takes is the table in `ANN_FAMILY` (design 4).
import { ANN_TONES, caps, fmtValue, type Ext } from "./chart11";
import { charge } from "./chart-work";
import { parseTime, fmtTime, isoOf } from "./chart-time";
import { pcAnnLogError } from "./pagecharts";

/** the five words of the one model (design 4) */
export type AnnWord = "line" | "band" | "point" | "label" | "note";
export const ANN_WORDS: AnnWord[] = ["line", "band", "point", "label", "note"];
/** the old chart11 Ann, grown by the three new kinds. `from` is the x of a point (a time in ms, a category index or a number);
 *  `y` its value; `on` the name of a slice, node, stage, day, row or category it sits on. Old fields keep their meaning. */
export interface ChartAnn {
  kind: "event" | "range" | "threshold" | "point" | "label" | "note";
  label: string; text: string; tone: string;
  from?: number; to?: number; y?: number; y2?: number; axis: "y" | "y2"; fill?: "above" | "below";
  when: string; goal?: boolean; on?: string;
}
export const ANN_KEYS = ["at", "from", "to", "y", "goal", "axis", "label", "text", "tone", "fill", "x", "on", "kind"];

/** where annotations are drawn and what each kind of chart takes (design 4 table) */
type Family = "cart" | "num" | "heat" | "radial" | "slice" | "cal";
const FAMILIES: Record<Family, { words: AnnWord[]; says: string }> = {
  cart: { words: ["line", "band", "point", "label", "note"], says: "" },
  num: { words: ["line", "band", "point", "label", "note"], says: "" },
  heat: { words: ["point", "label", "note"], says: "a point, label or note on a cell (at: [x, row])" },
  radial: { words: ["line", "band", "point", "label", "note"], says: "a line or band (a ring at a value: y) and a point, label or note on a category (on: <name>)" },
  slice: { words: ["point", "label", "note"], says: "a point, label or note on a slice, node or stage (on: <name>)" },
  cal: { words: ["band", "point", "label", "note"], says: "a band (x: [day, day]) and a point, label or note on a day (on: <day>)" },
};
export const ANN_FAMILY: Record<string, Family> = {
  bar: "cart", line: "cart", area: "cart", candlestick: "cart", waterfall: "cart", boxplot: "cart", violin: "cart",
  scatter: "num", bubble: "num", histogram: "num",
  heatmap: "heat", radar: "radial", polar: "radial",
  pie: "slice", doughnut: "slice", sunburst: "slice", treemap: "slice", funnel: "slice", units: "slice",
  calendar: "cal",
};
/** every chart kind that takes annotations (the old list was bar, line, area, scatter, candlestick) */
export const ANN_KINDS = Object.keys(ANN_FAMILY);

const isObj = (v: any) => v && typeof v === "object" && !Array.isArray(v);
const num = (v: any) => typeof v === "number" && Number.isFinite(v);
const xValuesOf = (d: any): any[] | undefined => (Array.isArray(d?.x) ? d.x : isObj(d?.x) && Array.isArray(d.x.values) ? d.x.values : undefined);
const article = (w: string) => (/^[aeiou]/.test(w) ? "an" : "a");

/** `names`: what `on:` may name when it is not the x values (a tree's nodes, a funnel's stages, a calendar's days) */
export function readChartAnns(d: any, base: any, ext: Ext, tz: string, errors: string[], warnings: string[], names?: string[]): void {
  if (d.annotations === undefined) return;
  const list = d.annotations, anns = ext.anns as ChartAnn[];
  const fam = ANN_FAMILY[d.kind] as Family | undefined;
  if (!Array.isArray(list)) { errors.push(`annotations must be a list (each with at, from and to, or y)`); return; }
  if (!fam) { errors.push(`annotations are drawn on kind ${ANN_KINDS.slice(0, -1).join(", ")} or ${ANN_KINDS[ANN_KINDS.length - 1]} (this chart is ${d.kind}); remove them`); return; }
  const F = FAMILIES[fam];
  if (list.length > caps().annotations) errors.push(`at most ${caps().annotations} annotations (this chart has ${list.length}); keep the ones that matter`);
  const xs = ext.time ? ext.timesMs : (xValuesOf(d) ?? []);
  const lo = ext.time ? (ext.pc?.time?.min ?? Math.min(...ext.timesMs)) : 0, hi = ext.time ? (ext.pc?.time?.max ?? Math.max(...ext.timesMs)) : xs.length - 1;
  const numbers = fam === "num"; // scatter, bubble, histogram: x is a number
  const onNames = (names ?? (fam === "cal" ? [] : xs.map(String))).map(String);
  // category look-ups through one map (the first x value with that text), charged for building it
  const catAt = new Map<string, number>();
  if (!ext.time && !numbers && fam !== "slice" && fam !== "radial" && fam !== "cal") { charge(xs.length + 1, xs.length); xs.forEach((x: any, i: number) => { const k = String(x); if (!catAt.has(k)) catAt.set(k, i); }); }
  const cat = (v: any): number | null => catAt.get(String(v)) ?? null;
  const pos = (v: any, what: string, i: number): number | null => {
    if (ext.time) {
      const t = parseTime(v instanceof Date ? v.toISOString() : v, tz);
      if (t === null) { errors.push(`annotation ${i + 1}: ${what} ${JSON.stringify(v)} is not an ISO time; write 2026-11-20T10:08`); return null; }
      if (t < lo || t > hi) { errors.push(`annotation ${i + 1}: ${what} ${JSON.stringify(v)} is outside the x axis (${isoOf(lo, tz, ext.dateOnly)} to ${isoOf(hi, tz, ext.dateOnly)}); move it inside, or add data that covers it`); return null; }
      return t;
    }
    if (numbers) { if (!num(v)) { errors.push(`annotation ${i + 1}: ${what} must be a number on a ${d.kind} chart's x axis`); return null; } return v; }
    const c = cat(v);
    if (c === null) { errors.push(`annotation ${i + 1}: ${what} ${JSON.stringify(v)} is not one of the x values (${xs.slice(0, 6).map(String).join(", ")}${xs.length > 6 ? ", ..." : ""}); name one of them`); return null; }
    return c;
  };
  charge(list.length * 4, list.length); // before the loop that reads every annotation
  list.forEach((a: any, i: number) => {
    const at = `annotation ${i + 1}`;
    if (!isObj(a)) { errors.push(`${at} must be an object with at, from and to, or y`); return; }
    for (const k of Object.keys(a)) if (!ANN_KEYS.includes(k)) errors.push(`${at}: unknown key "${k}" (keys: ${ANN_KEYS.join(", ")})`);
    const hasGoal = a.goal !== undefined; // p11 pagecharts: a goal is a threshold that may stop at a time
    const isArr = Array.isArray;
    const hasAtPair = isArr(a.at), hasAtOne = a.at !== undefined && !hasAtPair;
    const hasXOne = a.x !== undefined && !isArr(a.x), hasXPair = isArr(a.x);
    const hasFromTo = !hasGoal && (a.from !== undefined || a.to !== undefined);
    const hasY = a.y !== undefined || hasGoal, hasOn = a.on !== undefined;
    if (hasGoal && a.y !== undefined) { errors.push(`${at} has both goal and y; a goal is a line or band of its own: keep one`); return; }
    if (hasAtOne && a.x !== undefined) { errors.push(`${at} has both at and x; they are the same place: keep one`); return; }
    if (hasXPair && hasFromTo) { errors.push(`${at} has both x: [from, to] and from and to; keep one`); return; }
    const places = [hasAtOne || hasXOne, hasXPair || hasFromTo, hasY, hasAtPair || hasOn].filter(Boolean).length;
    if (places !== 1) { errors.push(places === 0 ? `${at} needs one of at (an event), from and to (a range), y (a threshold), or at: [x, y] or on (a point)` : `${at} has more than one of at, from and to, y and on; an annotation is one kind`); return; }
    if (a.tone !== undefined && !ANN_TONES.includes(String(a.tone))) errors.push(`${at}: tone must be c1 to c8 (or 1 to 8), acc, good, warn, bad or muted (got ${JSON.stringify(a.tone)})`);
    if (a.label !== undefined && typeof a.label !== "string") errors.push(`${at}: label must be text`);
    if (a.text !== undefined && typeof a.text !== "string") errors.push(`${at}: text must be text`);
    if (typeof a.label === "string" && a.label.length > caps().label) warnings.push(`${at}: the label "${a.label.slice(0, 30)}..." is ${a.label.length} characters; keep it to ${caps().label} (put the rest in text)`);
    if (a.kind !== undefined && !ANN_WORDS.includes(a.kind)) { errors.push(`${at}: kind must be ${ANN_WORDS.slice(0, -1).join(", ")} or ${ANN_WORDS[ANN_WORDS.length - 1]} (got ${JSON.stringify(a.kind)})`); return; }
    const pointPlace = hasAtPair || hasOn;
    // which of the five words this place makes (a point place: point, label or note)
    const placeWord: AnnWord = pointPlace ? "point" : hasAtOne || hasXOne ? "line" : hasXPair || hasFromTo ? "band" : isArr(hasGoal ? a.goal : a.y) ? "band" : "line";
    const text = typeof a.text === "string" ? a.text : "";
    let word: AnnWord = placeWord;
    if (pointPlace) word = a.kind === "label" ? "label" : a.kind === "note" || (a.kind === undefined && text) ? "note" : "point";
    if (a.kind !== undefined) {
      if (pointPlace && !["point", "label", "note"].includes(a.kind)) { errors.push(`${at}: kind: ${a.kind} needs a ${a.kind === "line" ? "line" : "band"} place (${a.kind === "line" ? "at or y: one value" : "from and to, or y: [low, high]"}); a point takes at: [x, y] or on, with kind point, label or note`); return; }
      if (!pointPlace && a.kind !== placeWord) { errors.push(a.kind === "point" || a.kind === "label" || a.kind === "note" ? `${at}: kind: ${a.kind} sits at a point: write at: [x, y] or on: <name>; for a line or band with longer words, keep it and add text` : `${at}: kind: ${a.kind} does not match its place (it is ${article(placeWord)} ${placeWord}: ${placeWord === "line" ? "one value" : "a range"}); change kind to ${placeWord}, or fix the place`); return; }
    }
    if (!F.words.includes(word === "label" || word === "note" ? "point" : word)) {
      errors.push(`${at}: ${article(d.kind)} ${d.kind} chart takes ${F.says}; ${article(word)} ${word} has no place on it: change it, or remove it`);
      return;
    }
    const tone = String(a.tone ?? (hasGoal ? "good" : pointPlace ? "" : "acc"));
    const axis = a.axis === undefined ? "y" : a.axis;
    if (axis !== "y" && axis !== "y2") errors.push(`${at}: axis must be y or y2`);
    else if (a.axis !== undefined && !hasY && !hasAtPair) errors.push(`${at}: axis goes with y (a threshold) or at: [x, y]; an event or range sits on the x axis`);
    else if (axis === "y2" && !isObj(d.y2)) errors.push(`${at}: axis: y2 needs a second axis; add y2: { label: ... } to the chart, or use axis: y`);
    if (a.fill !== undefined && !hasY) errors.push(`${at}: fill goes with y (a threshold)`);
    else if (a.fill !== undefined && a.fill !== "above" && a.fill !== "below") errors.push(`${at}: fill must be above or below`);
    const label = typeof a.label === "string" ? a.label : "";
    const whenOf = (p: number) => (ext.time ? fmtTime(p, ext.dateOnly ? "yyyy-MM-dd" : "yyyy-MM-dd HH:mm", tz) : String(xs[p] ?? p));
    const rangeOf = (f: number, t: number) => (ext.time && !ext.dateOnly && fmtTime(f, "yyyy-MM-dd", tz) === fmtTime(t, "yyyy-MM-dd", tz) ? `${whenOf(f)} to ${fmtTime(t, "HH:mm", tz)}` : `${whenOf(f)} to ${whenOf(t)}`);
    const fo = axis === "y2" ? ext.formats.y2 : ext.formats.y, vt = (v: number) => (fo ? fmtValue(v, fo.format, fo.currency) : fmtValue(v));
    // ---- a point, label or note: at: [x, y] or on: a name
    if (pointPlace) {
      const kind = word as "point" | "label" | "note";
      if (hasAtPair) {
        const pr = a.at as any[];
        if (pr.length !== 2) { errors.push(`${at}: at: [x, y] takes two values (got ${pr.length}); a line takes at: one value`); return; }
        if (fam === "heat") {
          const rows = isObj(d.y) && isArr(d.y.values) ? d.y.values.map(String) : [];
          const c = cat(pr[0]), r = rows.indexOf(String(pr[1]));
          if (c === null) { errors.push(`${at}: at: [x, row]: ${JSON.stringify(pr[0])} is not one of the x values (${xs.slice(0, 6).map(String).join(", ")}${xs.length > 6 ? ", ..." : ""}); name one of them`); return; }
          if (r < 0) { errors.push(`${at}: at: [x, row]: ${JSON.stringify(pr[1])} is not one of the rows (${rows.slice(0, 6).join(", ")}${rows.length > 6 ? ", ..." : ""}); name one of them`); return; }
          anns.push({ kind, label: label || `${String(pr[0])}, ${String(pr[1])}`, text, tone, from: c, y: r, on: String(pr[1]), axis: "y", when: `${String(pr[0])}, ${String(pr[1])}` });
          return;
        }
        if (fam === "radial" || fam === "slice" || fam === "cal") { errors.push(`${at}: a ${d.kind} chart has no x and y: name the place with on: <name>`); return; }
        const p = pos(pr[0], "at x", i);
        if (!num(pr[1])) { errors.push(`${at}: at: [x, y]: y must be a number`); return; }
        if (p !== null) anns.push({ kind, label: label || `${whenOf(p)}, ${vt(pr[1])}`, text, tone, from: p, y: pr[1], axis: axis === "y2" ? "y2" : "y", when: `${whenOf(p)}, ${vt(pr[1])}` });
        return;
      }
      // on: a category, slice, node, stage, day or time
      if (fam === "heat") { errors.push(`${at}: a heatmap cell is at: [x, row] (for example at: [Mon, Morning]); on is for a chart with named parts`); return; }
      if (fam === "cart") {
        const p = pos(a.on, "on", i);
        if (p !== null) anns.push({ kind, label: label || whenOf(p), text, tone, from: p, axis: axis === "y2" ? "y2" : "y", when: whenOf(p) });
        return;
      }
      if (fam === "num") { errors.push(`${at}: a ${d.kind} chart's x is a number: write at: [x, y] for a point`); return; }
      const nm = String(a.on);
      if (fam === "cal" && !names) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(nm)) { errors.push(`${at}: on ${JSON.stringify(a.on)} is not a day; write 2026-11-20`); return; }
      } else if (!onNames.includes(nm)) { errors.push(`${at}: on ${JSON.stringify(a.on)} is not one of the ${fam === "cal" ? "days" : fam === "slice" ? "names" : "categories"} (${onNames.slice(0, 6).join(", ")}${onNames.length > 6 ? ", ..." : ""}); name one of them`); return; }
      anns.push({ kind, label: label || nm, text, tone, on: nm, axis: "y", when: nm });
      return;
    }
    // ---- a line or band at an x
    if (hasAtOne || hasXOne) {
      if (fam === "radial" || fam === "slice" || fam === "heat" || fam === "cal") { errors.push(`${at}: ${article(d.kind)} ${d.kind} chart has no x axis to put a line on: use on: <name> for a point`); return; }
      const v = hasAtOne ? a.at : a.x, p = pos(v, hasAtOne ? "at" : "x", i);
      if (p !== null) anns.push({ kind: "event", label: label || whenOf(p), text, tone, from: p, to: p, axis: "y", when: whenOf(p) });
    } else if (hasXPair || hasFromTo) {
      const [fv, tv] = hasXPair ? [a.x[0], a.x[1]] : [a.from, a.to];
      if (hasXPair && a.x.length !== 2) { errors.push(`${at}: x: [from, to] takes two values (got ${a.x.length}); a line takes x: one value`); return; }
      if (fv === undefined || tv === undefined) { errors.push(`${at}: a range needs both from and to`); return; }
      if (fam === "cal") {
        const ok = (s: any) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
        if (!ok(fv) || !ok(tv)) { errors.push(`${at}: a calendar band takes two days: x: [2026-11-02, 2026-11-06]`); return; }
        if (fv > tv) { errors.push(`${at}: from ${JSON.stringify(fv)} is after to ${JSON.stringify(tv)}; swap them`); return; }
        anns.push({ kind: "range", label: label || `${fv} to ${tv}`, text, tone, on: `${fv}|${tv}`, axis: "y", when: `${fv} to ${tv}` });
        return;
      }
      if (fam === "radial" || fam === "slice" || fam === "heat") { errors.push(`${at}: ${article(d.kind)} ${d.kind} chart has no x axis to put a band on: use on: <name> for a point`); return; }
      const f = pos(fv, hasXPair ? "x from" : "from", i), t = pos(tv, hasXPair ? "x to" : "to", i);
      if (f !== null && t !== null) {
        if (f > t) errors.push(`${at}: from ${JSON.stringify(fv)} is after to ${JSON.stringify(tv)}; swap them`);
        else anns.push({ kind: "range", label: label || rangeOf(f, t), text, tone, from: f, to: t, axis: "y", when: rangeOf(f, t) });
      }
    } else {
      // ---- a line or band at a value
      const word2 = hasGoal ? "goal" : "y", yv = hasGoal ? a.goal : a.y;
      const ys = Array.isArray(yv) ? yv : [yv];
      if (!ys.every(num) || ys.length > 2 || ys.length === 0) { errors.push(`${at}: ${word2} is a number (a line) or [low, high] (a band)`); return; }
      if (ys.length === 2 && ys[0] >= ys[1]) { errors.push(`${at}: ${word2}: [low, high] needs low below high`); return; }
      if (ys.length === 2 && a.fill !== undefined) { errors.push(`${at}: a band ${word2}: [low, high] is already tinted; remove fill`); return; }
      const when = hasGoal ? (ys.length === 2 ? `goal ${vt(ys[0])} to ${vt(ys[1])}` : `goal ${vt(ys[0])}`) : ys.length === 2 ? `${axis} from ${ys[0]} to ${ys[1]}` : `${axis} = ${ys[0]}`;
      const ann: ChartAnn = { kind: "threshold", label: label || (hasGoal ? when[0].toUpperCase() + when.slice(1) : when), text, tone, y: ys[0], y2: ys.length === 2 ? ys[1] : undefined, axis: axis === "y2" ? "y2" : "y", fill: a.fill, when };
      if (hasGoal) {
        ann.goal = true;
        if (a.from !== undefined || a.to !== undefined) {
          if (a.from === undefined || a.to === undefined) { errors.push(`${at}: a goal that stops at a time needs both from and to (leave both out for the whole chart)`); return; }
          const f = pos(a.from, "from", i), t = pos(a.to, "to", i);
          if (f === null || t === null) return;
          if (f > t) { errors.push(`${at}: from ${JSON.stringify(a.from)} is after to ${JSON.stringify(a.to)}; swap them`); return; }
          ann.from = f; ann.to = t; ann.when = `${when}, ${rangeOf(f, t)}`;
        }
      }
      anns.push(ann);
    }
  });
  { const le = pcAnnLogError(anns as any, base, ext.pc); if (le) errors.push(le); } // p11 pagecharts
}
