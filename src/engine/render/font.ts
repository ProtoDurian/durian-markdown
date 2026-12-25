// The stage measures words at the phone's sizes or the stage's own through a module flag (core/stage-core.ts setPhoneFont).
// The renderer never leaves that flag changed: every measure here says which sizes it wants and puts the flag back.
import { FONT, fontSize, measure, poppinsW, setPhoneFont, type Font } from "../../core/stage-core";
import { dataW } from "../../core/data-face";
import { DATA_SLACK, getFaceScale } from "../charts/data-type";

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

/** Funnel text is set in the data face on the data scale (charts/data-type.ts): names 14 px, counts 16 px, shares and drop-offs 13 px (p21g TYPE; it was 15 and 17 px Poppins). The stage draws the funnel kind with these same rules (the kind's classes carry them). */
export function funnelTextMetrics(cls = ""): { size: number; pitch: number; weight: number } | undefined {
  if (/(^|\s)kd-st-val(\s|$)/.test(cls)) return { size: 16, pitch: 24, weight: 600 };
  if (/(^|\s)kd-st-name(\s|$)/.test(cls)) return { size: 14, pitch: 20, weight: /(^|\s)kd-st-band-name(\s|$)/.test(cls) ? 600 : 500 };
  if (/(^|\s)kd-st-(share|drop)(\s|$)/.test(cls)) return { size: 13, pitch: 20, weight: 500 };
}
/** The width of a funnel word in the data face at its size and weight (tabular figures: every digit is as wide as the widest, the table is built that way). */
export function funnelMeasure(s: string, cls: string): number {
  const f = funnelTextMetrics(cls)!;
  return dataW(s, f.size, f.weight) * DATA_SLACK * getFaceScale(); // (a host that has not loaded the data face: the page's probe widens it)
}
/** The same font-aware box for animation clearance and annotation placement. */
export function funnelWordBox(p: { cls?: string; lines: string[]; x: number; y: number; anchor: "start" | "middle" | "end" }): { x: number; y: number; w: number; h: number } | null {
  const f = funnelTextMetrics(p.cls); if (!f) return null;
  const w = Math.max(0, ...p.lines.map(l => funnelMeasure(l, p.cls!))), x = p.anchor === "end" ? p.x - w : p.anchor === "middle" ? p.x - w / 2 : p.x;
  return { x, y: p.y - Math.round(f.size * 1.05), w, h: f.pitch * p.lines.length };
}
