// The stage measures words at the phone's sizes or the stage's own through a module flag (core/stage-core.ts setPhoneFont).
// The renderer never leaves that flag changed: every measure here says which sizes it wants and puts the flag back.
import { FONT, fontSize, measure, poppinsW, setPhoneFont, type Font } from "../../core/stage-core";

/** whether the flag is set now (the phone's title size differs from the stage's) */
export const phoneNow = (): boolean => fontSize("title") !== FONT.title.size;
/** run `f` with the phone's sizes on or off, and put the flag back after */
export function atSizes<T>(phone: boolean, f: () => T): T {
  const was = phoneNow(); if (was === phone) return f();
  setPhoneFont(phone);
  try { return f(); } finally { setPhoneFont(was); }
}
/** `measure` at the phone's sizes or the stage's own */
export const measureAt = (s: string, f: Font, phone: boolean): number => atSizes(phone, () => measure(s, f));
/** The default face's full advance, for backings that must keep their side padding. */
export const poppinsAt = (s: string, f: Font, phone: boolean): number => atSizes(phone, () => Math.max(measure(s, f), poppinsW(s, f)));

/** Funnel text keeps the page's readable sizes, including wrapped counts. Other primitives retain their own type scale. */
export function funnelTextMetrics(cls = ""): { size: number; pitch: number } | undefined {
  if (/(^|\s)kd-st-val(\s|$)/.test(cls)) return { size: 17, pitch: 26 };
  if (/(^|\s)kd-st-(name|share|drop)(\s|$)/.test(cls)) return { size: 15, pitch: 22 };
}
let widestDigit: string | undefined;
/** Tabular counts/shares reserve the widest digit; a run of ones must not be measured as proportionally narrow. */
export function funnelMeasure(s: string, cls: string): number {
  const f = funnelTextMetrics(cls)!;
  if (/(^|\s)kd-st-(val|share|drop)(\s|$)/.test(cls)) {
    widestDigit ??= [..."0123456789"].sort((a, b) => measureAt(b, "title", false) - measureAt(a, "title", false))[0];
    s = s.replace(/\d/g, widestDigit);
  }
  return measureAt(s, "title", false) * (f.size / 13.5) * 1.12;
}
/** The same font-aware box for animation clearance and annotation placement. */
export function funnelWordBox(p: { cls?: string; lines: string[]; x: number; y: number; anchor: "start" | "middle" | "end" }): { x: number; y: number; w: number; h: number } | null {
  const f = funnelTextMetrics(p.cls); if (!f) return null;
  const w = Math.max(0, ...p.lines.map(l => funnelMeasure(l, p.cls!))), x = p.anchor === "end" ? p.x - w : p.anchor === "middle" ? p.x - w / 2 : p.x;
  return { x, y: p.y - (f.size === 17 ? 18 : 16), w, h: f.pitch * p.lines.length };
}
