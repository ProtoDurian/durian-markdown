// The gantt's layout (format version 11): pure. Where the rows, the scale, the ticks and the weekend bands go for the
// tasks at one step and one width. One row height for every width, so the part is the same height before and after the
// script measures it, and the control row under it never moves.
import type { Budget } from "../../core/budget";
import { DAY, add, monthLabel, partsOf, startOf, timeTicks, type TimeUnit } from "./time";
import type { GanttSpec, Sched } from "./part";

export const GANTT = { namesW: 190, row: 52, head: 34, section: 28, bar: 18, phoneBelow: 640 };
/** pixels a day takes at each scale */
export const SCALES = { day: 32, week: 14, month: 5 } as const;
export type Scale = keyof typeof SCALES;
export type GRow = { kind: "section"; name: string; y: number } | { kind: "task"; s: Sched; y: number; cy: number };
export interface GanttLayout {
  /** the names sit above the bars and the scale scrolls inside its box */
  phone: boolean;
  scale: Scale; ppd: number; min: number; max: number; days: number; timeW: number; svgW: number; totalH: number;
  rows: GRow[];
  ticks: { t: number[]; unit: TimeUnit }; labelUnit: TimeUnit;
  weekends: number[];
  /** Month scale only: the month starts (a line each, a name when the month's band is wide enough) and the weeks (light lines, no names) */
  months: { t: number; label: string | null }[]; weeks: { t: number; label: string | null }[];
}
/** the x of a time */
export const xOf = (l: GanttLayout, t: number) => ((t - l.min) / DAY) * l.ppd;

/** `width`: the room of the part's body, in CSS pixels. `scale`: the reader's choice, or null for the one that fits. */
export function layoutGantt(spec: GanttSpec, sched: Sched[], width: number, scale: Scale | null, budget?: Budget): GanttLayout {
  const tz = spec.tz;
  const phone = width < GANTT.phoneBelow;
  const min = add(startOf(spec.extent.min, "day", tz), -1, "day", tz), max = add(startOf(spec.extent.max, "day", tz), 2, "day", tz);
  const days = Math.max(1, Math.round((max - min) / DAY));
  budget?.charge(8 + sched.length + spec.sections.length, sched.length);
  const avail = phone ? width - 8 : width - GANTT.namesW - 8;
  const auto: Scale = (["day", "week", "month"] as Scale[]).find((s) => days * SCALES[s] <= avail) ?? "month";
  const cur = scale ?? auto;
  // no scale chosen: the whole span fills the width (up to 64 px a day); Day and Week keep their own width. Month is the zoomed-out view and
  // never draws narrower than the room: a short plan on Month used to shrink to a few dozen pixels, and its date labels ran into each other
  const fit = Math.max(SCALES.month, Math.min(64, avail / days));
  const ppd = scale === "month" ? fit : scale ? SCALES[scale] : fit;
  const timeW = Math.ceil(days * ppd);
  const rows: GRow[] = [];
  let y = GANTT.head;
  spec.sections.forEach((name, k) => {
    const g = sched.filter((s) => s.section === k);
    if (!g.length) return;
    if (name) { rows.push({ kind: "section", name, y }); y += GANTT.section; }
    for (const s of g) { rows.push({ kind: "task", s, y, cy: y + (phone ? GANTT.row - 17 : GANTT.row / 2) }); y += GANTT.row; }
  });
  const totalH = y + 6;
  const ticks = timeTicks(min, max, tz, Math.max(1, Math.floor(timeW / (cur === "day" ? 36 : 84))), budget);
  const labelUnit: TimeUnit = ticks.unit; // a label says what its tick is on: weekly ticks read "Dec 7", never "Dec 2026" twice
  const weekends: number[] = [];
  if (cur === "day" && days <= 800) {
    budget?.charge(days);
    for (let t = min; t < max; t = add(t, 1, "day", tz)) { const dw = partsOf(t, tz).dow; if (dw === 0 || dw === 6) weekends.push(t); }
  }
  const months: GanttLayout["months"] = [], weeks: GanttLayout["weeks"] = [];
  if (cur === "month") {
    // a month view: the month starts carry the names ("Nov", "Dec", "Jan 2027"); the weeks are light lines with no names. A name is drawn
    // only when its month's band (to the next month start) holds it, so two names never touch and a sliver of a month has no name.
    const marks = [min]; // the month the plan starts in is named at the left edge
    for (let t = add(startOf(min, "month", tz), 1, "month", tz); t < max && marks.length < 400; t = add(t, 1, "month", tz)) marks.push(t);
    budget?.charge(marks.length + 4, marks.length);
    const edge = (k: number) => (k + 1 < marks.length ? marks[k + 1] : max);
    const multiYear = partsOf(min, tz).y !== partsOf(max, tz).y;
    let lastEnd = -Infinity, lastLabelEnd = -Infinity;
    const spans: [number, number][] = []; // the x range of each month name drawn
    const nextMonthStart = (t: number) => add(startOf(t, "month", tz), 1, "month", tz);
    marks.forEach((t, k) => {
      const p = partsOf(t, tz), label = monthLabel(t, tz, p.mo === 1 || (k === 0 && multiYear));
      const x = xOf({ min, ppd } as GanttLayout, t), room = xOf({ min, ppd } as GanttLayout, edge(k)) - x, need = label.length * 6.8 + 10;
      const ok = room >= need && x >= lastEnd;
      if (ok) { lastEnd = x + need; spans.push([x, lastEnd]); }
      months.push({ t, label: ok ? label : null });
    });
    // the weeks: a light line each; the day of the month is written small beside it only where it fits clear of the name before it
    if (ppd * 7 >= 24) {
      for (let t = startOf(min, "week", tz); t < max && weeks.length < 600; t = add(t, 1, "week", tz)) {
        if (t <= min) continue;
        const x = xOf({ min, ppd } as GanttLayout, t), label = String(partsOf(t, tz).d), need = label.length * 6.2 + 10;
        const clear = x >= lastLabelEnd + 4 && !spans.some(([a, b]) => x < b + 4 && x + need > a) && xOf({ min, ppd } as GanttLayout, nextMonthStart(t)) - x >= need;
        if (clear) lastLabelEnd = x + need;
        weeks.push({ t, label: clear ? label : null });
      }
      budget?.charge(weeks.length + 2, weeks.length);
    }
  }
  return { phone, scale: cur, ppd, min, max, days, timeW, svgW: timeW + 8, totalH, rows, ticks: { t: ticks.t, unit: ticks.unit }, labelUnit, weekends, months, weeks };
}
