// The log view's time display (pass 19, B10): how a line's time is shown, and in which zone. Pure: no DOM, no network.
// A reader or an author picks a mode (as written, time only, date and time, from the first line) and a zone (the reader's own,
// UTC, or a named zone such as Europe/Paris). Zones come from Intl, which every browser and Bun carry; nothing is loaded.

export const TIME_MODES = ["as-written", "time", "datetime", "relative"] as const;
export type TimeMode = (typeof TIME_MODES)[number];
export const MODE_NAMES: Record<TimeMode, string> = { "as-written": "As written", time: "Time only", datetime: "Date and time", relative: "From the first line" };
/** `local` is the reader's own zone, `utc` is UTC, anything else is an IANA zone name (checked by validZone) */
export const DEFAULT_ZONE = "local";

/** A time the log wrote: a full stamp (date and clock, maybe a zone), a bare epoch number, or a clock with no date. */
export type Stamp = { kind: "full" | "clock"; ms: number; frac: number };

const FULL_RE = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})(?:[.,](\d+))?(Z|[+-]\d{2}:?\d{2})?$/;
const CLOCK_RE = /^(\d{2}):(\d{2}):(\d{2})(?:[.,](\d+))?$/;
const EPOCH_RE = /^\d{9,13}$/;

/**
 * Read a time the way a log writes it. A stamp with no zone mark is read as UTC (a log has no way to say otherwise), so a
 * page shows the same text in every browser and the build and the reader agree. A bare clock ("10:09:03") has no date: it can
 * be written as it is, or counted from the first line, but not moved to another zone.
 */
export function readStamp(t: string | null): Stamp | null {
  if (!t) return null;
  if (EPOCH_RE.test(t)) { const ms = t.length > 10 ? +t : +t * 1000; return Number.isFinite(ms) ? { kind: "full", ms, frac: t.length > 10 ? 3 : 0 } : null; }
  const m = t.match(FULL_RE);
  if (m) {
    const [, y, mo, d, h, mi, s, fr = "", z = ""] = m;
    const frac = Math.min(3, fr.length), msPart = fr ? +(fr + "00").slice(0, 3) : 0;
    let ms = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s, msPart);
    if (z && z !== "Z") { const sign = z[0] === "-" ? -1 : 1, hh = +z.slice(1, 3), mm = +z.slice(-2); ms -= sign * (hh * 60 + mm) * 60000; }
    return Number.isFinite(ms) ? { kind: "full", ms, frac } : null;
  }
  const c = t.match(CLOCK_RE);
  if (c) { const fr = c[4] ?? ""; return { kind: "clock", ms: ((+c[1] * 60 + +c[2]) * 60 + +c[3]) * 1000 + (fr ? +(fr + "00").slice(0, 3) : 0), frac: Math.min(3, fr.length) }; }
  return null;
}

/** is this zone word one a log may use: local, utc (any case) or a name Intl knows */
export function validZone(z: string): boolean {
  if (z === "local" || z.toLowerCase() === "utc") return true;
  if (!/^[A-Za-z][A-Za-z0-9_+\-/]{1,63}$/.test(z)) return false;
  try { new Intl.DateTimeFormat("en", { timeZone: z }); return true; } catch { return false; }
}
export const normZone = (z: string) => (z.toLowerCase() === "utc" ? "utc" : z);

/** the reader's own zone name, or UTC where the browser will not say (and on the server) */
export function readerZone(): string {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch { return "UTC"; }
}
/** the zone words a reader can pick from: the whole list where the browser has it */
export function allZones(): string[] {
  try { const f = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf; return f ? f("timeZone") : []; } catch { return []; }
}
/** the zone to draw in: `local` becomes the reader's zone (`utc` until the page has met the reader) */
export const resolveZone = (zone: string, reader: string) => (zone === "local" ? reader : zone);

const fmts = new Map<string, Intl.DateTimeFormat>();
function fmt(zone: string): Intl.DateTimeFormat {
  const tz = zone.toLowerCase() === "utc" ? "UTC" : zone;
  let f = fmts.get(tz);
  if (!f) { f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }); fmts.set(tz, f); }
  return f;
}
const pad = (n: number, w = 2) => String(n).padStart(w, "0");

/** One line's time as drawn. `t0` is the first line's stamp (for the from-the-first-line mode); `zone` is already resolved. */
export function showTime(raw: string, mode: TimeMode, zone: string, t0: Stamp | null): string {
  const s = readStamp(raw);
  if (mode === "as-written" || !s) return raw;
  if (mode === "relative") {
    if (!t0 || s.kind !== t0.kind) return raw;
    const dt = s.ms - t0.ms;
    return `${dt < 0 ? "-" : "+"}${(Math.abs(dt) / 1000).toFixed(Math.abs(dt) < 10000 ? 2 : 1)}s`;
  }
  if (s.kind === "clock") return raw;                       // no date, so no zone to move it to
  let parts: Record<string, string>;
  try { parts = Object.fromEntries(fmt(zone).formatToParts(new Date(s.ms)).map((p) => [p.type, p.value])); } catch { return raw; }
  const clock = `${parts.hour}:${parts.minute}:${parts.second}${s.frac ? `.${pad(s.ms % 1000, 3).slice(0, s.frac)}` : ""}`;
  return mode === "time" ? clock : `${parts.year}-${parts.month}-${parts.day} ${clock}`;
}

/** can a log's times be moved to a zone (does any line carry a date), and can they be counted from the first line */
export function timeFacts(times: (string | null)[]): { dated: boolean; counted: boolean } {
  let dated = false, counted = false;
  for (const t of times) { const s = readStamp(t); if (s) { counted = true; if (s.kind === "full") dated = true; } }
  return { dated, counted };
}
export const firstStamp = (times: (string | null)[]): Stamp | null => { for (const t of times) { const s = readStamp(t); if (s) return s; } return null; };

/** the words that say which zone the times are in, for the menu and the count line */
export function zoneName(zone: string, reader: string): string {
  const z = resolveZone(zone, reader);
  return z.toLowerCase() === "utc" ? "UTC" : z;
}
