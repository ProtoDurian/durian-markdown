// The chart part's painter: primitives (types.ts Prim) as SVG with page tokens only, and the tween that glides the primitives of
// one set of numbers to those of the next by key (a bar, a slice, a radar corner, a line with the same commands). Classes
// (xy-*, ch-*, kd-*) add what a role cannot say; their sheet is src/ui/chartprims.css (built by ./gen.ts).
import { rotOf } from "./rot";
import React, { useEffect, useRef, useState } from "react";
import type { Prim, Font } from "../types";
import { FONT, LINE_H } from "../../core/stage-core";
import { funnelTextMetrics } from "../render/font";
import { DATA_PX, DATA_WEIGHT, DATA_FAMILY, dataMeasure } from "./data-type";
import { tweenFrames } from "../render/svg";

const NAMED: Record<string, string> = { accent: "acc", acc: "acc", muted: "faint", good: "good", bad: "bad", warn: "warn" };
// a role "c5>c2" is c5 in dark and c2 in light (xy/model.ts apartLines): the `-x` tokens are set in light only, so dark reads the fallback, the base family
const altOf = (r: string | null | undefined): string | null => { const m = r ? /^c[1-8]>(c[1-8])$/.exec(r) : null; return m ? m[1] : null; };
const fam = (r: string | null | undefined): string | null => (r ? (/^c[1-8]$/.test(r) ? r : /^c[1-8]>c[1-8]$/.test(r) ? r.slice(0, 2) : NAMED[r] ?? null) : null);
// a chart mark in a family colour reads the family's mark token (`--cN-mark`, the family colour unless the theme brightens it: light turquoise and amber, jaeda's decision of 20 Dec 2026), its soft fill and ink the family's own
const col = (r: string | null | undefined, part = ""): string | null => { const f = fam(r); return f ? (part === "" && /^c[1-8]$/.test(f) ? (altOf(r) ? `var(--${altOf(r)}-mark-x, var(--${f}-mark, var(--${f})))` : `var(--${f}-mark, var(--${f}))`) : `var(--${f}${part})`) : null; };
// pass 21h: the line round a solid mark and the colour of a thin line or a small dot: the family's `--cN-mark-edge` (a deeper same-hue colour that is 3:1 on the white card; dark: the mark itself, so nothing changes there)
const edgeOf = (r: string | null | undefined): string | null => { const f = fam(r); return f && /^c[1-8]$/.test(f) ? `${altOf(r) ? `var(--${altOf(r)}-mark-edge-x, ` : ""}var(--${f}-mark-edge, var(--${f}-mark, var(--${f})))${altOf(r) ? ")" : ""}` : col(r); };
// a stacked band, a radar area and an area's key: the series colour at the soft opacity (`--cN-band`: the mark in light, the family's soft fill in dark)
const band = (r: string | null | undefined): string => { const f = fam(r); return f && /^c[1-8]$/.test(f) ? `${altOf(r) ? `var(--${altOf(r)}-band-x, ` : ""}var(--${f}-band, var(--${f}-soft))${altOf(r) ? ")" : ""}` : soft(r); };
const SLICE = /(^| )(ch-slice|kd-arc)( |$)/;
const soft = (r: string | null | undefined): string => col(r, "-soft") ?? "var(--surface-2)";
const inkOf = (r: string | null | undefined): string => col(r, "-ink") ?? col(r) ?? "var(--ink)";
const f1 = (n: number) => Math.round(n * 100) / 100;
/** a chart word's size: the data scale (data-type.ts), the same on a phone and on a desktop (p21g TYPE; the phone's 11 px sizes are gone) */
export const fontPx = (f: Font, _phone: boolean): number => DATA_PX[f];

export type Drawn = { p: Prim; o: number; key: string };
function El({ p, o, phone, lit }: { p: Prim; o: number; phone: boolean; lit?: boolean }) {
  const op = o < 0.999 ? o : undefined, cls = [p.cls, lit && "is-lit"].filter(Boolean).join(" ") || undefined, gid = "ag" + React.useId().replace(/[^a-zA-Z0-9]/g, "");
  switch (p.k) {
    case "rect": {
      const tone = p.tone && p.tone !== "off" ? p.tone : null, r = tone ?? p.role;
      const keyArea = /(^| )(xy-key-area|xy-ann-fill)( |$)/.test(p.cls ?? ""), fill = p.fill === "none" ? "none" : p.fill === "role" ? col(r) ?? "var(--surface-2)" : p.fill === "soft" ? (keyArea ? band(r) : soft(r)) : "var(--surface-2)";
      // pass 21h: a solid mark in a family colour (a bar, a column, a legend swatch) has the 1 px line round it in the edge colour (width 0 in dark); a heat ramp is not a series colour
      const solid = p.fill === "role" && (!p.edge || p.edge === "none") && fam(r) !== null && /^c[1-8]$/.test(fam(r)!) && !/(^| )(xy-heat|xy-gap|kd-ibox)( |$)/.test(p.cls ?? "");
      const stroke = solid ? `var(--${fam(r)}-bar-line, none)` : !p.edge || p.edge === "none" ? "none" : p.edge === "role" ? (keyArea ? col(r) : edgeOf(r)) ?? "var(--line)" : "var(--line)";
      return <rect data-key={p.key} className={cls} x={f1(p.rect.x)} y={f1(p.rect.y)} width={f1(Math.max(0, p.rect.w))} height={f1(Math.max(0, p.rect.h))} rx={p.r ?? 0} fill={fill} stroke={stroke} strokeWidth={solid ? "var(--mark-edge-w, 0px)" : 1.2} opacity={op} strokeOpacity={p.edge === "faint" ? 0.5 : undefined} />;
    }
    case "box": {
      const r = p.tone && p.tone !== "off" ? p.tone : p.role, { x, y, w, h } = p.rect;
      if (p.shape === "diamond") return <path data-key={p.key} className={cls} d={`M${f1(x + w / 2)} ${f1(y)}L${f1(x + w)} ${f1(y + h / 2)}L${f1(x + w / 2)} ${f1(y + h)}L${f1(x)} ${f1(y + h / 2)}Z`} fill={col(r) ?? "var(--ink-2)"} stroke="var(--surface)" opacity={op} />;
      return <rect data-key={p.key} className={cls} x={f1(x)} y={f1(y)} width={f1(Math.max(0, w))} height={f1(Math.max(0, h))} rx={1} fill={col(r) ?? "var(--ink-2)"} stroke="var(--surface)" opacity={op} />;
    }
    case "path": {
      const sw = p.width === "thin" ? 1 : p.width === "hot" ? 3.5 : p.width === "line" ? 2.5 : 2, c = col(p.role), slice = p.fill === "role" && SLICE.test(p.cls ?? ""), line = slice ? `var(--slice-line, ${c ?? "var(--line)"})` : /(^| )(xy-ann|xy-stack|xy-band-line)( |$)/.test(p.cls ?? "") ? c : edgeOf(p.role); // an annotation's dashed line and the edge of a stacked band / range are the fill colour (Chart.js has no darker edge for a band; the band is faint, so no olive line)
      // pass 21g: the fill of a lone area fades down from its line (a soft vertical gradient in the series colour); a stacked band and every other closed shape keep the flat soft fill (the key's swatch is the same, and dark is as before)
      const grad = p.fill === "soft" && c !== null && /(^| )xy-area( |$)/.test(p.cls ?? "") && !/(^| )xy-stack( |$)/.test(p.cls ?? "");
      const fill = grad ? `url(#${gid})` : p.fill === "soft" ? band(p.role) : p.fill === "role" ? c ?? "var(--surface-2)" : "none";
      const path = <path data-key={p.key} className={cls} d={p.d} fill={fill} fillOpacity={p.fill === "soft" && !grad ? "var(--band-o, 0.5)" : undefined} stroke={line ?? "var(--line)"} strokeWidth={slice ? "var(--slice-gap, 2px)" : sw} strokeDasharray={p.dashed ? "6 4" : undefined} strokeLinejoin="round" opacity={op} />;
      return grad ? <><defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0" style={{ stopColor: c!, stopOpacity: 0.3 }} /><stop offset="1" style={{ stopColor: c!, stopOpacity: 0.03 }} /></linearGradient></defs>{path}</> : path;
    }
    case "dot": {
      const c0 = col(p.tone && p.tone !== "off" ? p.tone : p.role) ?? "var(--ink-2)", c = p.r < 5 ? edgeOf(p.tone && p.tone !== "off" ? p.tone : p.role) ?? c0 : c0; // a small dot is drawn in the edge colour (3:1 on white)
      return <circle data-key={p.key} className={cls} cx={f1(p.x)} cy={f1(p.y)} r={Math.max(0, f1(p.r))} fill={p.hollow ? "var(--surface)" : c} stroke={p.hollow ? c : "var(--surface)"} strokeWidth={p.hollow ? 1.5 : 1} opacity={op} />;
    }
    case "text": {
      const onSlice = p.key.startsWith("pct:"), fill = onSlice ? (fam(p.role) ? `var(--${fam(p.role)}-on, var(--surface))` : "var(--surface)") : p.ink === "muted" ? "var(--muted)" : p.ink === "role" ? inkOf(p.role) : p.ink === "tone" ? inkOf(p.tone) : "var(--ink)", size = fontPx(p.font, phone), pitch = funnelTextMetrics(p.cls)?.pitch ?? LINE_H[p.font] ?? 16;
      return <text data-key={p.key} className={cls} x={f1(p.x)} y={f1(p.y)} transform={rotOf(p.cls) ? `rotate(${rotOf(p.cls)} ${f1(p.x)} ${f1(p.y)})` : undefined} textAnchor={p.anchor} fill={fill} fontSize={size} fontWeight={DATA_WEIGHT[p.font]} fontFamily={FONT[p.font].mono ? "var(--font-mono)" : DATA_FAMILY} opacity={op}>{p.lines.length === 1 ? p.lines[0] : p.lines.map((l, i) => <tspan key={i} x={f1(p.x)} dy={i ? pitch : 0}>{l}</tspan>)}</text>;
    }
    case "chip": {
      const w = Math.ceil(dataMeasure(p.words, "chip")) + 14, c = edgeOf(p.tone && p.tone !== "off" ? p.tone : p.role);
      return <g data-key={p.key} className={cls} opacity={op}><rect x={f1(p.x - w / 2)} y={f1(p.y - 13)} width={w} height={18} rx={9} fill="var(--surface)" stroke={c ?? "var(--line-2)"} strokeWidth={1.2} /><text x={f1(p.x)} y={f1(p.y)} textAnchor="middle" fill="var(--ink)" fontSize={fontPx("chip", phone)} fontWeight={DATA_WEIGHT.chip} fontFamily={DATA_FAMILY}>{p.words}</text></g>;
    }
  }
}
/** the drawn primitives of one chart (SVG children; the caller owns the <svg>) */
export function Prims({ drawn, phone, lit }: { drawn: Drawn[]; phone: boolean; lit?: Set<string> }) {
  return <>{drawn.map((d) => <El key={d.key} p={d.p} o={d.o} phone={phone} lit={lit?.has(d.key)} />)}</>;
}

/** The primitives to draw now: the ones given, glided from the ones before when the numbers changed (same key = same mark).
 *  `animate` false (reduced motion, static, print, the first draw): always the ones given. A new set while a glide runs starts
 *  from what is on screen. `room`: the drawing's width and measure (round 6 ANNOT): when it changes (the browser's first layout after
 *  the server's, fonts in, a turned phone) the chart is drawn again in place, never glided: a glide from the server's 640 px layout ran the
 *  axis title in from off the right edge on a phone (a picture taken then had no "day"). */
export function useGlide(prims: Prim[], animate: boolean, ms = 520, room?: string): Drawn[] {
  const roomWas = useRef(room), moved = roomWas.current !== room; roomWas.current = room;
  const [prog, setProg] = useState<{ f: Prim[]; t: number }>({ f: prims, t: 1 });
  const from = useRef<Prim[]>(prims), to = useRef<Prim[]>(prims), shown = useRef<Prim[]>(prims), raf = useRef(0);
  if (to.current !== prims) { from.current = moved ? prims : shown.current; to.current = prims; }
  useEffect(() => {
    cancelAnimationFrame(raf.current);
    if (!animate || from.current === prims) { from.current = prims; shown.current = prims; setProg({ f: prims, t: 1 }); return; }
    const t0 = performance.now();
    setProg({ f: prims, t: 0 });
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / ms);
      setProg({ f: prims, t: k });
      if (k < 1) raf.current = requestAnimationFrame(tick); else from.current = prims;
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [prims, animate]);
  const t = prog.f === prims ? prog.t : 0, same = !animate || from.current === prims || t >= 1;
  const drawn = same ? prims.map((p) => ({ p, o: 1, key: p.key })) : tweenFrames(from.current, prims, t);
  shown.current = same ? prims : drawn.filter((d) => d.o > 0.5).map((d) => d.p);
  return drawn;
}
