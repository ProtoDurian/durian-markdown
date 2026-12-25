import React from "react";
import type { Prim, Rect } from "../types";
import { chipW, CHIP_H } from "./prims";
import { atSizes } from "./font";

/** Read the number actually painted in a fallback label, including a card's tag.
 * The drawing stays decorative; the overlay gives its number a real HTML button. */
export function labelMarks(prims: Prim[], entries: { n: number; s: string }[], cam: Rect, phone = false) {
  return prims.flatMap((p) => {
    if (!(p.k === "rect" || p.k === "chip") || !/(^|\s)stg-keymark(\s|$)/.test(p.cls ?? "")) return [];
    const r = p.k === "rect" ? p.rect : { x: p.x, y: p.y, w: atSizes(phone, () => chipW(p.words)), h: CHIP_H };
    const number = p.k === "chip" ? p.words : prims.find((t) => t.k === "text" && Math.abs(t.x - r.x - r.w / 2) < 1 && Math.abs(t.y - r.y - 13) < 2);
    const n = Number(typeof number === "string" ? number : number?.k === "text" ? number.lines[0] : NaN);
    const entry = entries.find((e) => e.n === n);
    const x = r.x + r.w / 2, y = r.y + r.h / 2;
    if (!entry || x < cam.x || x > cam.x + cam.w || y < cam.y || y > cam.y + cam.h) return [];
    return [{ ...entry, x: (x - cam.x) / cam.w * 100, y: (y - cam.y) / cam.h * 100, w: r.w / cam.w * 100, h: r.h / cam.h * 100 }];
  });
}

export function LabelMarks({ prims, entries, cam, phone }: { prims: Prim[]; entries: { n: number; s: string }[]; cam: Rect; phone?: boolean }) {
  const marks = labelMarks(prims, entries, cam, phone);
  return marks.length ? <div className="eng-note-marks">{marks.map((m) => <button key={m.n} type="button" className="eng-note-mark" data-note-id={`label:${m.n}`} data-note-mark="" data-note-words={m.s} aria-label={`Label ${m.n}: ${m.s}`} style={{ left: `${m.x}%`, top: `${m.y}%`, width: `${m.w}%`, height: `${m.h}%` }} />)}</div> : null;
}
