// Lane render (Opus): the one 2D renderer. Draws a Plan's primitives as SVG with page tokens only (the stage look:
// thin borders, soft fills; the classes of ui/stage.css), tweens primitives with the same key between steps
// (positions, sizes, lines whose commands match), plays a Motion's events (a dot along a line, a lost message: a cross
// and a fade, a stream, speech, light), frames the auto camera (camera.ts) and lets the reader move the 2D stage
// (SPEC 6.8: drag, pinch, Ctrl + wheel, keys, Show everything, Back to the story). The player row is
// src/ui/parts.tsx Controls with the speed control; Play on step 1 stays there for one whole pause.
//
// No jitter (owner point 19): a plan is laid out once per width; a step only blends two fixed frames, so nothing is
// laid out again mid-tween. A resize lays out again at the new width and jumps to the end of the step.
// Server render: step 1, whole, fitted (owner point 25), one plan per SSR width (the stage's CSS shows the one that
// fits), so hydration draws the same markup and nothing shifts.
import React, { Suspense, useEffect, useMemo, useRef, useState } from "react"; // hydrate: Suspense
import type { Compiled, Event, Fact, Id, Plan, Prim, Rect, TextRun, Tone } from "../types";
import type { Ui } from "../../ui/ui";
import { PACE_MIN_MS, PACE_MAX_MS } from "../../core/pace";
import type { StaticProp } from "../../parts/kit/static";
import { useStatic, StaticSteps } from "../../parts/kit/static";
import { Controls } from "../../ui/parts";
import { useLinkedNotes } from "../../parts/kit/linked-notes";
import { LabelMarks } from "./note-marks";
import { useSpeed } from "../../ui/speed";
import { usePlayClock, useVoice } from "../../ui/voice";
import { frameMs, readsFirst, REST_AFTER_MS, startWords } from "../../core/start"; // the start frame and how long Play stays on a frame
import { useStepLink } from "../../ui/step-link"; // 21g: one outside row may drive this stage
import { screenPlanWidth, PRINT_W, followBy, SSR_W } from "../../ui/stage"; // eng-polish: followBy (v0.7.0 8ded128); hydrate: SSR_W no longer drawn here (ENG_SSR_W)
import { FONT, LINE_H, fontSize, poppinsW } from "../../core/stage-core"; // eng-polish: FONT, fontSize
import { atSizes, funnelTextMetrics, funnelWordBox, measureAt, poppinsAt } from "./font";
import { atomize } from "./atoms"; // 0.8.1 page weight: a paint, a font size, a stroke width is a class, not a style attribute
import { CHIP_H, chipW, stackTokens } from "./prims";
import { curvePoints } from "./route";
import { beginPart } from "../../core/stage-budget";
import { STAGE_MEMORY, STAGE_WORK } from "../../core/stage";
import { modelAt as sceneModelAt } from "../core/scenes";
import { parseMarks, plainOf, runsOfLines } from "./marks";
import { rotOf } from "../charts/rot"; // eng-stagebars: a chart word turned along a ring's radius
import { ThreeHost, threeOf, canThree, THREE_H, type ThreeApi } from "./three-host";
import { bandsOf, holdProps, type Band } from "../../ui/hold"; // pass 21k: the stage has its final height from the first paint
import { rideHeads, type RideItem } from "../../core/edge10"; // eng-polish: a container's heading rides with the view (v0.7.0 149ccb8)
import { stageView, filledFrames, restsOnWords } from "./fill"; // render2
import { aimFrame, aimMoves, aimOf, aims, SHADE, strengthOf } from "./aim"; // the writer's camera
import { marksAt } from "./line-light";
import { focusOf, paler } from "./focus";
import { heldWords, type Held } from "../core/held-words";
import { storyCamera, lerpRect, zoomAt, keepNear, union, toAspect, leastScaleOf, shrinkToFit } from "./camera"; // phonecam: leastScaleOf, shrinkToFit

// ------------------------------------------------------------------ paint: roles and tones to page tokens
type Pal = (role: string | null | undefined) => number;
const TONE_VAR: Record<Tone, string | null> = { good: "good", bad: "bad", warn: "warn", accent: "acc", off: null };
const tv = (t: Tone | null | undefined) => (t ? TONE_VAR[t] : null);
// the look's tokens (look/look.css, --lk-*) with the page's own as the fallback, so a page without the look sheet draws too
const TONE_LK: Record<Tone, string> = { good: "good", bad: "bad", warn: "warn", accent: "accent", off: "off" };
function lineOf(n: number, tone?: Tone | null): string { const t = tv(tone); if (t && tone) return `var(--lk-edge-${TONE_LK[tone]}, var(--${t}))`; return n > 0 ? `var(--c${n})` : "var(--lk-edge, var(--c0, var(--line-2)))"; }
function softOf(n: number, tone?: Tone | null, plane = false): string { const t = tv(tone); if (t && tone) return `var(--lk-tint-${TONE_LK[tone]}, var(--${t}-soft))`; return n > 0 ? (plane ? `var(--c${n}-plane, var(--c${n}-soft))` : `var(--c${n}-soft)`) : plane ? "var(--lk-fill-container, var(--c0-plane, var(--surface-2)))" : "var(--lk-fill-neutral, var(--c0-soft, var(--surface-2)))"; }
/** a role's or a tone's words, a little nearer to the page's ink where the fill under them needs it: `fill` is the role whose box they stand in
 *  (0: none, "tone": a box in a tone). How much of their own colour they keep on each fill: look/tokens.ts, --lk-keep-*; measured by
 *  test/engine/look/contrast.test.ts */
type Fill = number | "tone";
const KEEP = (fill: Fill) => (fill === "tone" ? "var(--lk-keep-tone, 94%)" : `var(--lk-keep-c${fill}, 100%)`);
const nearer = (own: string, keep: string) => `color-mix(in oklab, ${own} ${keep}, var(--lk-ink, var(--ink)))`;
function inkOf(n: number, tone?: Tone | null, fill: Fill = 0): string { const t = tv(tone); if (t) { const own = `var(--${t}-ink, var(--${t}))`; return fill ? nearer(own, KEEP(fill)) : own; } return n > 0 ? nearer(`var(--c${n}-ink)`, `var(--lk-keep-own-c${n}, 100%)`) : "var(--lk-ink, var(--ink))"; }
const wireOf = (n: number, tone?: Tone | null) => (tv(tone) || n > 0 ? lineOf(n, tone) : "var(--lk-ink-2, var(--ink-2))");
const MUTED = "var(--lk-ink-muted, var(--muted))", INK = "var(--lk-ink, var(--ink))";
const mutedOn = (fill: Fill) => (fill ? nearer(MUTED, KEEP(fill)) : MUTED);
/** a font's size and weight from the look (the phone's own sizes where the look has them) */
const PHONE_FS = new Set(["title", "body", "sub", "chip"]), FW: Record<string, string> = { body: "var(--lk-fw-body, 400)", sub: "var(--lk-fw-sub, 400)", title: "var(--lk-fw-title, 500)", lane: "var(--lk-fw-lane, 500)", chip: "var(--lk-fw-chip, 500)", big: "var(--lk-fw-big, 600)", "small-b": "600" };
const FS: Record<string, number> = { title: 13.5, body: 12.5, sub: 12, lane: 12.5, chip: 11.5, big: 21, mono: 12, "small-b": 11.5 }, PFS: Record<string, number> = { title: 12.5, body: 11.5, sub: 11, chip: 11 };
export const fontStyle = (f: string, phone: boolean, cls?: string): React.CSSProperties => {
  const fun = funnelTextMetrics(cls);
  // p21g TYPE: the funnel kind's words (kd-st-*) are the data face on the data scale in the stage too: the kind's builder measures them so (render/font.ts)
  return { fontSize: fun ? fun.size === 16 ? "var(--fs-d4, 16px)" : fun.size === 14 ? "var(--fs-d3, 14px)" : "var(--fs-d2, 13px)" : phone && PHONE_FS.has(f) ? `var(--lk-fs-phone-${f}, var(--lk-fs-${f}, ${PFS[f]}px))` : `var(--lk-fs-${f}, ${FS[f] ?? 12}px)`,
    fontWeight: fun ? fun.weight : FW[f] as any,
    fontFamily: fun ? "var(--font-data, var(--font-sans))" : f === "mono" ? "var(--lk-font-mono, var(--font-mono))" : "var(--lk-font, var(--font-sans))" };
};

// ------------------------------------------------------------------ tween
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const NUM = /-?\d*\.?\d+(?:e[-+]?\d+)?/gi;
/** blend two paths with the same commands, number by number; null when they differ in shape */
function lerpPath(a: string, b: string, t: number): string | null {
  if (a === b) return a;
  const ca = a.replace(NUM, "#"), cb = b.replace(NUM, "#");
  if (ca !== cb) return null;
  const na = a.match(NUM)!.map(Number), nb = b.match(NUM)!.map(Number);
  let i = 0;
  return ca.replace(/#/g, () => { const v = lerp(na[i], nb[i], t); i++; return String(Math.round(v * 10) / 10); });
}
const LIT_WORDS = /(^|\s)eng-lit-words(\s|$)/; // a box's words with a lit line fade over into the plain ones
/** the ground of a line lit with a word, and which of a box's rows stand on one (their words are in the page's ground colour) */
const STRONG = /(^|\s)eng-line-strong(\s|$)/, strongWords = (p: Prim): string => (p.k === "text" && p.runs ? p.runs.map((l) => (l?.some((r) => r.strong) ? "1" : "0")).join("") : "").replace(/^0+$/, "");
/** one primitive between its place in frame A and frame B */
function blend(a: Prim, b: Prim, t: number): Prim | null {
  if (a.k !== b.k) return null;
  switch (b.k) {
    case "box": case "rect": { const ra = (a as typeof b).rect; return { ...(t < 0.5 && STRONG.test(a.cls ?? "") !== STRONG.test(b.cls ?? "") ? (a as typeof b) : b), rect: lerpRect(ra, b.rect, t) }; }
    // (an annotation's label says its value too: it glides like a chip, its words change half way; a funnel word that moves fades instead, so it never crosses a moving bar)
    case "text": { const A = a as typeof b; if (LIT_WORDS.test(A.cls ?? "") !== LIT_WORDS.test(b.cls ?? "")) return null; if (A.lines.join("\n") !== b.lines.join("\n") && !b.key.startsWith("ann:")) return null; if (FUN_WORD.test(b.cls ?? "") && (Math.abs(A.x - b.x) > 0.5 || Math.abs(A.y - b.y) > 0.5 || A.anchor !== b.anchor)) return null; return { ...(t < 0.5 && strongWords(A) !== strongWords(b) ? A : b), lines: t < 0.5 ? A.lines : b.lines, x: lerp(A.x, b.x, t), y: lerp(A.y, b.y, t) }; }
    // (pass 20 ANNOT: an annotation's tag says its value, so its words change with the data: it glides, its words change half way, it never fades)
    case "chip": { const A = a as typeof b; if (A.words !== b.words && !b.key.startsWith("ann:")) return null; return { ...b, words: t < 0.5 ? A.words : b.words, x: lerp(A.x, b.x, t), y: lerp(A.y, b.y, t) }; }
    case "dot": { const A = a as typeof b; return { ...b, x: lerp(A.x, b.x, t), y: lerp(A.y, b.y, t), r: lerp(A.r, b.r, t) }; }
    case "path": { const d = lerpPath((a as typeof b).d, b.d, t); return d === null ? null : { ...b, d }; }
  }
}
/** `side`: a piece that fades out of the picture before, or into the one after; none: it is in both. `of`: for one line of a box's words,
 *  the whole words it belongs to before and after the step (the camera judges those), and whether it is their first line */
type Drawn = { p: Prim; o: number; key: string; side?: "out" | "in"; of?: { a: Prim; b: Prim; first: boolean } };
type Words = Extract<Prim, { k: "text" }>;
/** a piece's key without what a tween adds to it: `~out`, `~was`, a single line of its words (`~r2` fading, `~s2` staying), words that
 *  stay in a line that changes (`~w1`) */
const baseKey = (k: string) => k.replace(/(~(out|was))?(~[rsw]\d+)?$/, "");
/** the words of a line with the marks it is drawn in: `keep` stays to be seen, the others only take their room */
function onlyWords(p: Words, i: number, keep: (word: number) => boolean): TextRun[] {
  const out: TextRun[] = []; let word = -1, inside = false;
  for (const r of p.runs?.[i] ?? [{ text: p.lines[i] }]) for (const c of r.text) {
    const space = c === " "; if (!space && !inside) word++; inside = !space;
    const hide = !keep(Math.max(0, word)), last = out.at(-1);
    if (last && !!last.hide === hide && last.code === r.code && last.bold === r.bold && last.italic === r.italic && last.lit === r.lit && last.strong === r.strong) last.text += c; else out.push({ ...r, text: c, hide: hide || undefined });
  }
  return out;
}
/** how wide the browser draws some runs in a font */
const runsW = (runs: TextRun[], f: Words["font"], phone: boolean): number => atSizes(phone, () => runs.reduce((n, r) => { const as = r.code ? "mono" : r.bold ? "small-b" : f; return n + poppinsW(r.text, as) * (as === f ? 1 : fontSize(f) / fontSize(as)); }, 0));
/** where word `k` of line `i` starts */
function wordX(p: Words, i: number, k: number, phone: boolean): number {
  const runs = p.runs?.[i] ?? [{ text: p.lines[i] }], w = p.anchor === "start" ? 0 : runsW(runs, p.font, phone), before: TextRun[] = []; let word = -1, inside = false;
  done: for (const r of runs) { let s = ""; for (const c of r.text) { if (c !== " " && !inside) word++; inside = c !== " "; if (word === k) { before.push({ ...r, text: s }); break done; } s += c; } before.push({ ...r, text: s }); }
  return p.x - (p.anchor === "middle" ? w / 2 : p.anchor === "end" ? w : 0) + runsW(before, p.font, phone);
}
/** the words two sayings of one thing share, in order (the longest such list) */
function shared(a: string[], b: string[]): [number, number][] {
  const L = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out: [number, number][] = [];
  for (let i = 0, j = 0; i < a.length && j < b.length;) { if (a[i] === b[j]) out.push([i++, j++]); else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; }
  return out;
}
/** of the shared words, those that begin a line in both sayings, one after the other (lines that change places with each other share only
 *  what keeps its order: the rest fades, it does not fly past the others) */
function firstWords(all: [number, number][], ofA: (i: number) => [unknown, number], ofB: (j: number) => [unknown, number]): [number, number][] {
  const out: [number, number][] = [];
  for (const [i, j] of all) { const [la, ka] = ofA(i), [lb, kb] = ofB(j), last = out.at(-1); if (ka === kb && (ka === 0 || (last && last[0] === i - 1 && last[1] === j - 1 && ofA(last[0])[0] === la && ofB(last[1])[0] === lb))) out.push([i, j]); }
  return out;
}
/** what is the same before and after a step stays: only what differs fades over. A piece that is the same in every way under another key
 *  is one piece; and of a box's words, a line that says the same stays in full (gliding along with its box), while the lines that differ
 *  go and come. In a line that differs the words that are the same stay too (`flow 35` to `flow 60`: only the number changes), and glide
 *  where they stand elsewhere after the step (also on another line). What changes its look (lit: bold and in full ink) does so half way, in place */
function keepSame(out: Drawn[], t: number, phone: boolean): Drawn[] {
  const gone = out.filter((d) => d.side === "out"); if (!gone.length || !out.some((d) => d.side === "in")) return out;
  const same = (p: Prim) => JSON.stringify({ ...p, key: "" }), left = new Map<string, Drawn[]>(), drop = new Set<Drawn>();
  for (const d of gone) { const k = same(d.p); (left.get(k) ?? left.set(k, []).get(k)!).push(d); }
  for (const d of out) { if (d.side !== "in") continue; const was = left.get(same(d.p))?.shift(); if (was) { drop.add(was); d.o = 1; d.side = undefined; } }
  type Line = { d: Drawn; p: Words; i: number; y: number; words: string[]; to?: Line; stays?: Set<number> };
  /** words next to each other that stay together: from word `i` of line `a` to word `j` of line `b` */
  type Stay = { a: Line; b: Line; i: number; j: number; n: number };
  const lines = (side: "out" | "in"): Line[] => out.flatMap((d) => (d.side !== side || drop.has(d) || d.p.k !== "text" || TURNED.test(d.p.cls ?? "") ? [] : d.p.lines.map((_, i) => ({ d, p: d.p as Words, i, y: (d.p as Words).y + i * (LINE_H[(d.p as Words).font] ?? 16), words: (d.p as Words).lines[i].split(" ").filter(Boolean) }))));
  const old = lines("out"), now = lines("in"), byWords = new Map<string, Line[]>();
  for (const l of old) { const k = l.p.lines[l.i]; if (k.trim()) (byWords.get(k) ?? byWords.set(k, []).get(k)!).push(l); }
  const near = (a: Line, b: Line) => Math.abs(a.p.x - b.p.x) < 1 && Math.abs(a.y - b.y) < 1;
  const own = (a: Line, b: Line) => baseKey(a.d.key) === baseKey(b.d.key) && a.p.id === b.p.id && !FUN_WORD.test(b.p.cls ?? "");
  for (const how of [near, own]) for (const b of now) { if (b.to) continue; const a = byWords.get(b.p.lines[b.i])?.find((x) => !x.to && x.p.anchor === b.p.anchor && how(x, b)); if (a) { a.to = b; b.to = a; } }
  // the words that stay in the lines that change: the first ones of a line always; the others when at least half of all the box says stays (else it
  // is another sentence that happens to use the same small words)
  const stays = new Map<Drawn, Stay[]>();
  for (const d of new Set(now.map((l) => l.d))) {
    const p = d.p as Words, was = old.filter((l) => baseKey(l.d.key) === baseKey(d.key)), is = now.filter((l) => l.d === d), q = was[0]?.p; if (!q || [p, q].some((x) => FUN_WORD.test(x.cls ?? "") || STRUCK.test(x.cls ?? ""))) continue;
    if (p.id !== q.id) continue;
    const list = (ls: Line[]) => ls.filter((l) => !l.to).flatMap((l) => l.words.map((w, k) => ({ l, k, w }))), a = list(was), b = list(is), count = (ls: Line[]) => ls.reduce((n, l) => n + l.words.length, 0), whole = count(is.filter((l) => l.to));
    const all = shared(a.map((x) => x.w), b.map((x) => x.w)), keep = (whole + all.length) * 2 >= Math.max(count(was), count(is)) ? all : firstWords(all, (i) => [a[i].l, a[i].k], (j) => [b[j].l, b[j].k]), runs: Stay[] = [];
    for (const [i, j] of keep) {
      const x = a[i], y = b[j], last = runs.at(-1); (x.l.stays ??= new Set()).add(x.k); (y.l.stays ??= new Set()).add(y.k);
      if (last && last.a === x.l && last.b === y.l && last.i + last.n === x.k && last.j + last.n === y.k) last.n++; else runs.push({ a: x.l, b: y.l, i: x.k, j: y.k, n: 1 });
    }
    if (runs.length) stays.set(d, runs);
  }
  const cut = new Map<Drawn, Line[]>(); for (const l of [...old, ...now]) (cut.get(l.d) ?? cut.set(l.d, []).get(l.d)!).push(l);
  const one = (p: Words, i: number, x: number, y: number): Words => ({ ...p, x, y, lines: [p.lines[i]], runs: p.runs?.[i] ? [p.runs[i]] : undefined });
  return out.flatMap((d) => {
    if (drop.has(d)) return [];
    const ls = cut.get(d); if (!ls?.some((l) => l.to || l.stays)) return [d];
    const glide = (stays.get(d) ?? []).map((g, n): Drawn => {
      const look = t < 0.5 ? g.a : g.b, at = t < 0.5 ? g.i : g.j, x0 = wordX(g.a.p, g.a.i, g.i, phone), x1 = wordX(g.b.p, g.b.i, g.j, phone);
      const p = one(look.p, look.i, look.p.x + lerp(x0, x1, t) - (t < 0.5 ? x0 : x1), lerp(g.a.y, g.b.y, t));
      return { p: { ...p, runs: [onlyWords(look.p, look.i, (k) => k >= at && k < at + g.n)] }, o: 1, key: `${d.key}~w${n}`, of: { a: g.a.p, b: g.b.p, first: n === 0 && !ls.some((l) => l.to && l.i === 0) } };
    });
    return ls.flatMap((l): Drawn[] => {
      if (!l.to) {
        if (l.stays && l.stays.size >= l.words.length) return []; // every word of it stays
        const p = one(l.p, l.i, l.p.x, l.y);
        return [{ ...d, p: l.stays ? { ...p, runs: [onlyWords(l.p, l.i, (k) => !l.stays!.has(k))] } : p, key: `${d.key}~r${l.i}`, of: { a: l.p, b: l.p, first: l.i === 0 && !l.stays } }];
      }
      if (d.side === "out") return []; // it is drawn where it stands after the step
      const a = l.to, look = t < 0.5 ? a : l;
      return [{ p: one(look.p, look.i, lerp(a.p.x, l.p.x, t), lerp(a.y, l.y, t)), o: 1, key: `${d.key}~s${l.i}`, of: { a: a.p, b: l.p, first: l.i === 0 } }];
    }).concat(glide);
  });
}
const TURNED = /(^|\s)stg-rot/, STRUCK = /(^|\s)(stg-struck|g-strike)(\s|$)/;
/** the funnel's words (names, counts, shares, step words): where they move between two looks they never travel through a shape */
const FUN_WORD = /(^|\s)(kd-st-(name|val|share|drop)|kd-drop|kd-rise|kd-conv)(\s|$)/;
const numsOf = (d: string): number[] => (d.match(/-?\d*\.?\d+/g) ?? []).map(Number);
/** a funnel shape's box (a four-corner path of the funnel kind) */
function shapeBox(d: string): [number, number, number, number] { const n = numsOf(d), xs = [n[0], n[2], n[3], n[5]], ys = [n[1], n[4]]; return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; }
/** a funnel word's box, a little generous (8.2 px a letter, a line 18 px tall, the baseline 12 px down) */
function wordBox(t: Extract<Prim, { k: "text" }>, x: number, y: number): [number, number, number, number] {
  const r = funnelWordBox({ ...t, x, y }); if (r) return [r.x, r.y, r.x + r.w, r.y + r.h];
  const w = Math.max(...t.lines.map((l) => l.length)) * 8.2, x0 = t.anchor === "end" ? x - w : t.anchor === "middle" ? x - w / 2 : x;
  return [x0, y - 13, x0 + w, y + 5 + (t.lines.length - 1) * 18];
}
/** the primitives at time t between frame A (step from) and frame B (step to). pass 21c: `scene` (0 to 1, default 1) is the
 * part of the step the frame's own change takes (what comes, goes or moves, at the step's usual fades); a word that changes in
 * place keeps the whole step, as before. A step whose dots travel gives the frame the first part, so what appears is in before
 * a dot leaves (stepTiming). `body` (the stage passes it, a chart does not) names what of a frame is a thing (a card, its words):
 * when things and lines both go in one step, the lines (and every other piece) go first, then the things */
export function tweenFrames(A: Prim[], B: Prim[], t: number, scene = 1, body?: (p: Prim) => boolean, phone = false, when: (id: string) => number = () => scene / 2): Drawn[] {
  if (t >= 1 || A === B) return B.map((p) => ({ p, o: 1, key: p.key }));
  const marked = markedBoxes(A, B);
  if (marked.size) return withMarked(A, B, t, marked, when, clamp01(t / scene), (a, b) => tweenFrames(a, b, t, scene, body, phone));
  const ts = scene < 1 ? clamp01(t / scene) : t;
  const te = ease(ts), fin = ease(clamp01((ts - 0.35) / 0.65)), fout = 1 - ease(clamp01(ts / 0.5));
  // a word that changes in place (the same thing, new words) fades over the whole step, as it always did
  const winT = ease(clamp01((t - 0.35) / 0.65)), woutT = 1 - ease(clamp01(t / 0.5));
  const byKey = new Map(A.map((p) => [p.key, p]));
  const inB = new Set(B.map((p) => p.key));
  const out: Drawn[] = [], hop: Drawn[] = [];
  // what goes fades out first, under the rest (pass 21c: a card that goes waits for its lines: they go in the first half)
  const going = A.filter((p) => !inB.has(p.key)), split = !!body && going.some((p) => body(p)) && going.some((p) => !body(p));
  const foutLink = 1 - ease(clamp01(ts / 0.25)), foutBody = 1 - ease(clamp01((ts - 0.25) / 0.25));
  for (const p of going) { const d = { p, o: !split ? fout : body!(p) ? foutBody : foutLink, key: p.key + "~out", side: "out" as const }; out.push(d); if (p.k === "text" && FUN_WORD.test(p.cls ?? "")) hop.push(d); } // p21j: a funnel word that only one look has (the phone's drop-off words) is not seen over a moving shape either
  for (const p of B) {
    const a = byKey.get(p.key);
    if (!a) { const d = { p, o: fin, key: p.key, side: "in" as const }; out.push(d); if (p.k === "text" && FUN_WORD.test(p.cls ?? "")) hop.push(d); continue; }
    const m = blend(a, p, te);
    if (m) out.push({ p: m, o: 1, key: p.key });
    else {
      // the words or the shape of the line changed: the old one fades out where it was going, the new one fades in
      const moved = blend({ ...a, ...(a.k === "text" || a.k === "chip" ? {} : {}) } as Prim, a, 1);
      // a funnel word that moves between two looks does not travel: it fades out where it was (early) and in where it goes (late), the bars move in between
      if (a.k === "text" && p.k === "text" && FUN_WORD.test(p.cls ?? "")) { const was = { p: a, o: 1 - ease(clamp01(t / 0.2)), key: p.key + "~was", side: "out" as const }, now = { p, o: ease(clamp01((t - 0.8) / 0.2)), key: p.key, side: "in" as const }; out.push(was, now); hop.push(was, now); }
      else if (scene < 1 && (p.k === "text" || p.k === "chip")) out.push({ p: moved ?? a, o: woutT, key: p.key + "~was", side: "out" }, { p, o: winT, key: p.key, side: "in" });
      else out.push({ p: moved ?? a, o: fout, key: p.key + "~was", side: "out" }, { p, o: fin, key: p.key, side: "in" });
    }
  }
  // and while a funnel's shapes move, a word is not seen over one (a word that would sit over a shape at this moment is not drawn)
  const shapes = out.filter((d) => d.p.k === "path" && d.o > 0 && /^stage:\d+(:lost)?$/.test(d.p.key)).map((d) => shapeBox((d.p as Extract<Prim, { k: "path" }>).d));
  if (shapes.length) for (const d of hop) {
    if (d.p.k !== "text" || d.o <= 0) continue;
    const w = wordBox(d.p, d.p.x, d.p.y);
    if (shapes.some((b) => w[2] > b[0] + 0.5 && w[0] < b[2] - 0.5 && w[3] > b[1] + 0.5 && w[1] < b[3] - 0.5)) d.o = 0;
  }
  return strongAtOnce(keepSame(out, te, phone), te);
}
/** what a box says and how it is marked: its words, the grounds of its lit lines, their tags */
const SAID = /^t:(.+?):(?:lines|title|lit|tag)(?=[\d:]|$)/, boxSaid = (p: Prim): string | undefined => (p.k === "text" || p.k === "rect" ? SAID.exec(p.key)?.[1] : undefined);
type Pair = { a?: Rect; b?: Rect };
/** the boxes with a mark on a line that change over at one moment in this step: a strong mark comes, goes or gets other words, the words of a
 *  box with a soft mark change, or the box itself comes or goes */
function markedBoxes(A: Prim[], B: Prim[]): Map<string, Pair> {
  const out = new Map<string, Pair>(), all = new Map<string, boolean>(); for (const p of [...A, ...B]) { const id = p.k === "rect" ? boxSaid(p) : undefined; if (id !== undefined) all.set(id, all.get(id) || STRONG.test((p as { cls?: string }).cls ?? "")); }
  if (!all.size) return out;
  const at = (F: Prim[], id: string) => { const p = F.find((q) => q.key === `t:${id}` && q.k === "box"); return p?.k === "box" ? p.rect : undefined; };
  const of = (F: Prim[], id: string, box: Rect, strong: boolean) => JSON.stringify(F.flatMap((p) => (boxSaid(p) !== id ? [] : p.k === "text" ? [[p.key, p.lines, ...(strong ? [p.runs, p.x - box.x, p.y - box.y] : [])]] : strong && p.k === "rect" ? [[p.key, p.cls]] : [])));
  for (const [id, strong] of all) { const a = at(A, id), b = at(B, id); if (a && b ? of(A, id, a, strong) !== of(B, id, b, strong) : a || b) out.set(id, { a, b }); }
  return out;
}
/** A mark, its word and the words of its box change over together, at one moment (`when`): the ground never stands there without the words it is
 *  about, and its word does not tell the end before the line does. They go along with their box where that moves; in a box that comes or goes
 *  they come or go with it, all as one */
function withMarked(A: Prim[], B: Prim[], t: number, boxes: Map<string, Pair>, when: (id: string) => number, ts: number, rest: (a: Prim[], b: Prim[]) => Drawn[]): Drawn[] {
  const mine = (p: Prim) => { const id = boxSaid(p); return id !== undefined && boxes.has(id) ? id : undefined; }, out = rest(A.filter((p) => !mine(p)), B.filter((p) => !mine(p))), tags: Drawn[] = [], te = ease(ts);
  for (const [id, { a, b }] of boxes) {
    const after = !a || (!!b && t >= when(id)), F = after ? B : A, r = (after ? b : a)!, other = new Set((after ? A : B).map((p) => p.key)), dx = a && b ? lerp(a.x, b.x, te) - r.x : 0, dy = a && b ? lerp(a.y, b.y, te) - r.y : 0;
    const at = out.findIndex((d) => d.p.key === `t:${id}`), o = a && b ? 1 : out[at]?.o ?? 1; // (a box that goes waits for its lines)
    const parts = F.filter((p) => mine(p) === id).map((p): Drawn => { const q = p.k === "rect" ? { ...p, rect: { ...p.rect, x: p.rect.x + dx, y: p.rect.y + dy } } : p.k === "text" ? { ...p, x: p.x + dx, y: p.y + dy } : p; return { p: q, o, key: p.key + (after ? "" : other.has(p.key) ? "" : "~out"), ...(other.has(p.key) ? {} : { side: after ? "in" as const : "out" as const }) }; });
    const top = (d: Drawn) => /(^|\s)eng-(line-tag|tag-word)(\s|$)/.test(d.p.cls ?? ""); tags.push(...parts.filter(top)); out.splice(at + 1, 0, ...parts.filter((d) => !top(d)));
  }
  return [...out, ...tags];
}
/** the words on a strong mark's dark ground are light: they would be lost on the box while the ground fades. So the ground and its words change
 *  over at one moment, half way, where a line's look changes (keepSame) */
function strongAtOnce(out: Drawn[], t: number): Drawn[] {
  const grounds = out.filter((d) => d.side && d.p.k === "rect" && STRONG.test(d.p.cls ?? "")); if (!grounds.length && !out.some((d) => d.side && strongWords(d.p))) return out;
  const boxOf = (side: "in" | "out") => grounds.flatMap((d) => (d.side === side ? [d.p.key.split(":lit")[0] + ":"] : [])), comes = boxOf("in"), goes = boxOf("out");
  // what goes is drawn first, under the rest: under its own box too. A mark that goes is taken up again, its ground right under the box's words, its tag on top
  const isTag = (d: Drawn) => d.side === "out" && /(^|\s)eng-(line-tag|tag-word)(\s|$)/.test(d.p.cls ?? ""), low = new Set(out.filter((d) => d.side === "out" && (grounds.includes(d) || isTag(d))));
  const at = new Map<Drawn, Drawn[]>(), top: Drawn[] = [];
  for (const d of low) { const id = d.p.key.split(/:(?:lit|tag)/)[0] + ":", over = isTag(d) ? undefined : out.find((q) => !low.has(q) && q.p.k === "text" && q.p.key.startsWith(id)); if (over) (at.get(over) ?? at.set(over, []).get(over)!).push(d); else top.push(d); }
  const ordered = [...out.filter((d) => !low.has(d)).flatMap((d) => [...(at.get(d) ?? []), d]), ...top];
  return ordered.map((d) => {
    if (!d.side) return d;
    if (grounds.includes(d)) return { ...d, o: (d.side === "in") === (t >= 0.5) ? 1 : 0 };
    if (d.p.k !== "text") return d;
    if (strongWords(d.p)) return (d.side === "in") === (t >= 0.5) ? d : { ...d, o: 0 };
    // plain words that go are gone when the ground comes, and those that come wait until it is gone
    const over = d.side === "out" ? t >= 0.5 && comes.some((id) => d.p.key.startsWith(id)) : t < 0.5 && goes.some((id) => d.p.key.startsWith(id));
    return over ? { ...d, o: 0 } : d;
  });
}

// ------------------------------------------------------------------ frames, cached per plan and step
const frameCache = new WeakMap<Plan, Map<number, Prim[]>>();
export function frameOf(plan: Plan, step: number): Prim[] {
  let m = frameCache.get(plan); if (!m) { m = new Map(); frameCache.set(plan, m); }
  let f = m.get(step); if (!f) { f = oneSpot(plan, step, offWires(plan, step)); m.set(step, f); }
  return f;
}
const offCache = new WeakMap<Plan, Map<number, Prim[]>>();
/** a step's frame with its lines on their targets and its chips off the lines, judged by that step alone */
function offWires(plan: Plan, step: number): Prim[] {
  let m = offCache.get(plan); if (!m) { m = new Map(); offCache.set(plan, m); }
  let f = m.get(step); if (!f) { f = chipsOffWires(touchEnds(stackTokens(plan.frame(step)), plan.rects(step)), plan.rects(step), plan.phone, wholeOf(planIn(plan, step))); m.set(step, f); }
  return f;
}
/** the plan a step is drawn from: the nested scene's own inside a scene */
const planIn = (plan: Plan, step: number): Plan => { const id = plan.inside?.(step); return id && plan.scene ? plan.scene(id) : plan; };
type ChipBox = { x: number; y: number; w: number; h: number };
const WIRE_CLEAR = 3.8; // chipsOffWires: 2 px of ink between a chip and a line
const wiresOf = (frame: Prim[]): Pt[][] => frame.flatMap((p) => { if (p.k !== "path" || !(p.key.startsWith("rel:") || p.key.startsWith("tree:") || !!p.arrow)) return [];
  const pts = curvePoints(p.d), b = pts[pts.length - 1], a = [...pts].reverse().find((q) => b && Math.hypot(q.x - b.x, q.y - b.y) >= 6);
  if ((p.arrow !== "end" && p.arrow !== "both") || !a || !b) return [pts];
  const L = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x) / L, uy = (b.y - a.y) / L, back = (s: number) => ({ x: b.x - ux * 10 - uy * 4 * s, y: b.y - uy * 10 + ux * 4 * s }); // the head's own width too
  return [pts, [back(1), b, back(-1)]]; });
const onWire = (wires: Pt[][], b: ChipBox) => wires.some((pts) => { for (let j = 1; j < pts.length; j++) { const p = pts[j - 1], q = pts[j];
  if (Math.max(p.x, q.x) < b.x - WIRE_CLEAR || Math.min(p.x, q.x) > b.x + b.w + WIRE_CLEAR || Math.max(p.y, q.y) < b.y - WIRE_CLEAR || Math.min(p.y, q.y) > b.y + b.h + WIRE_CLEAR) continue;
  const L = Math.hypot(q.x - p.x, q.y - p.y), k = Math.max(1, Math.ceil(L)); for (let u = 0; u <= k; u++) { const x = p.x + ((q.x - p.x) * u) / k, y = p.y + ((q.y - p.y) * u) / k; if (Math.hypot(Math.max(b.x - x, 0, x - b.x - b.w), Math.max(b.y - y, 0, y - b.y - b.h)) < WIRE_CLEAR) return true; } } return false; });
const boxesMeet = (a: ChipBox, b: ChipBox) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** where a thing's state chip stands, from the thing's own box: `x` from its left or its right side (the chip's side of the same name) */
type Spot = { side: "l" | "r"; x: number; y: number };
const spotCache = new WeakMap<Plan, Map<string, Map<Id, Spot>>>();
const isState = (p: Prim): p is Extract<Prim, { k: "chip" }> => p.k === "chip" && !!p.id && /(^|\s)eng-state(\s|$)/.test(p.cls ?? "") && p.key === `t:${p.id}:is`;
/**
 * One thing keeps one place for its state chip in all steps (the owner's rule: nothing jumps). Judged by each step alone the chip stood on
 * the thing's top edge until a line came, then beside it. The place is chosen once for the story, free in every step that shows the chip:
 * off every line, every word, every other thing and chip; nearest to where the chip stands by itself. With no such place each step keeps
 * its own (a chip never sits on a line).
 */
function spotsOf(plan: Plan, where: Id | null): Map<Id, Spot> {
  const key = where ?? ""; let byScene = spotCache.get(plan); if (!byScene) { byScene = new Map(); spotCache.set(plan, byScene); }
  const hit = byScene.get(key); if (hit) return hit;
  const spots = new Map<Id, Spot>(); byScene.set(key, spots);
  const steps = Array.from({ length: plan.steps ?? 0 }, (_, k) => k).filter((k) => k > 0 && (plan.inside?.(k) ?? null) === where);
  type Seen = { r: Rect; w: number; was: ChipBox; frame: Prim[]; rects: Record<string, Rect> };
  const seen = new Map<Id, Seen[]>(), marks = new Set<Id>();
  for (const k of steps) { const frame = offWires(plan, k), rects = plan.rects(k);
    for (const p of frame) { if (!isState(p)) continue; const r = rects[p.id!]; if (!r) continue;
      if (/stg-keymark/.test(p.cls ?? "")) { marks.add(p.id!); continue; }
      const w = atSizes(plan.phone, () => chipW(p.words)); seen.set(p.id!, [...(seen.get(p.id!) ?? []), { r, w, was: { x: p.x, y: p.y, w, h: CHIP_H }, frame, rects }]); } }
  const parts = new Map<Prim[], { wires: Pt[][]; words: ChipBox[] }>();
  const partsOf = (f: Prim[]) => { let h = parts.get(f); if (!h) { h = { wires: wiresOf(f), words: f.flatMap((q) => (q.k === "text" ? [textBox(q, plan.phone)] : [])) }; parts.set(f, h); } return h; };
  const wide = wholeOf(steps.length ? planIn(plan, steps[0]) : plan);
  for (const [id, all] of seen) {
    if (marks.has(id)) continue;
    const same = (f: (s: Seen) => number) => all.every((s) => Math.abs(f(s) - f(all[0])) < 0.6);
    const box = (s: Seen, at: Spot): ChipBox => ({ x: at.side === "r" ? s.r.x + s.r.w - at.x - s.w : s.r.x + at.x, y: s.r.y + at.y, w: s.w, h: CHIP_H });
    const free = (s: Seen, b: ChipBox) => { const { wires, words } = partsOf(s.frame);
      return b.x >= wide.x + 1 && b.x + b.w <= wide.x + wide.w - 1 && b.y >= 1 && !onWire(wires, b) && !words.some((q) => boxesMeet(b, q))
        && !s.frame.some((q) => q.k === "chip" && q.key !== `t:${id}:is` && boxesMeet(b, { x: q.x, y: q.y, w: atSizes(plan.phone, () => chipW(q.words)), h: CHIP_H }))
        && !Object.entries(s.rects).some(([o, q]) => o !== id && !(q.x <= s.r.x && q.y <= s.r.y && q.x + q.w >= s.r.x + s.r.w && q.y + q.h >= s.r.y + s.r.h) && boxesMeet(b, q)); };
    const level = same((s) => s.was.y - s.r.y) && (same((s) => s.r.x + s.r.w - s.was.x - s.was.w) || same((s) => s.was.x - s.r.x));
    if (level && all.every((s) => free(s, s.was))) continue; // it stands still already, and well
    const s0 = all[0], h0 = Math.min(...all.map((s) => s.r.h)), w0 = Math.min(...all.map((s) => s.r.w)), top = Math.max(...all.map((s) => s.was.y - s.r.y).filter((y) => y <= 0), -CHIP_H);
    const cands: Spot[] = [];
    for (const y of [...new Set([top, -CHIP_H / 2, -CHIP_H + 3])]) for (let d = -24; d <= w0 - 8; d += 4) cands.push({ side: "r", x: d, y }, { side: "l", x: d, y });
    if (same((s) => s.r.h)) for (let d = -8; d <= w0 - 8; d += 4) cands.push({ side: "r", x: d, y: h0 - CHIP_H / 2 }, { side: "l", x: d, y: h0 - CHIP_H / 2 });
    for (const y of [h0 / 2 - CHIP_H / 2, 4, h0 - CHIP_H - 4]) cands.push({ side: "l", x: w0 + 4, y }, { side: "r", x: w0 + 4, y });
    const home: Spot = { side: "r", x: 8, y: -CHIP_H / 2 }, H = box(s0, home), far = (c: Spot) => { const b = box(s0, c); return Math.hypot(b.x - H.x, b.y - H.y); };
    const spot = cands.filter((c) => c.x <= w0 || same((s) => s.r.w)).sort((a, b) => far(a) - far(b)).find((c) => all.every((s) => free(s, box(s, c))));
    if (spot) spots.set(id, spot);
  }
  return spots;
}
function oneSpot(plan: Plan, step: number, frame: Prim[]): Prim[] {
  if (!plan.steps || step < 1 || !frame.some(isState)) return frame;
  const spots = spotsOf(plan, plan.inside?.(step) ?? null); if (!spots.size) return frame;
  const rects = plan.rects(step);
  return frame.map((p) => { const at = isState(p) ? spots.get(p.id!) : undefined, r = at && rects[(p as { id: string }).id]; if (!at || !r || p.k !== "chip") return p;
    return { ...p, x: at.side === "r" ? r.x + r.w - at.x - atSizes(plan.phone, () => chipW(p.words)) : r.x + at.x, y: r.y + at.y }; });
}
/** pass 20 (C2, "heads not touching their target"): a router that stops its lines a few px short of a shape (render/route.ts
 * and the graph's PORT_GAP, 3 px) left a gap between the head and the box. Each step's frame moves an arrow's tip (and, for a
 * two-headed arrow, its start) on to the outline it stopped short of, along the line's own end direction. Done on the step's
 * frame with that step's rects, before any glide: the end point moves, the path keeps its commands, so a glide between two
 * steps blends the touched ends smoothly (round 2: done at draw time against the destination's rects it snapped by 4 px
 * mid-glide) */
export function touchEnds(frame: Prim[], rects: Record<string, Rect>): Prim[] {
  const things = Object.values(rects);
  /** how far past point b, going along u, the nearest outline (not one b is inside) lies: 0.6 to 4.5 px, else 0 */
  const reach = (b: Pt, ux: number, uy: number): number => {
    let best = Infinity;
    for (const r of things) {
      if (b.x > r.x && b.x < r.x + r.w && b.y > r.y && b.y < r.y + r.h) continue; // a container the line runs inside
      let t0 = 0, t1 = 4.5, ok = true;
      for (const [d, lo, hi, o] of [[ux, r.x, r.x + r.w, b.x], [uy, r.y, r.y + r.h, b.y]] as const) {
        if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) ok = false; continue; }
        let ta = (lo - o) / d, tb = (hi - o) / d; if (ta > tb) [ta, tb] = [tb, ta];
        t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
      }
      if (ok && t0 <= t1 && t0 > 0.6 && t0 < best) best = t0;
    }
    return Number.isFinite(best) ? best - 0.4 : 0;
  };
  const NUMS = /-?\d*\.?\d+(?:e[-+]?\d+)?/gi;
  let out: Prim[] | null = null;
  frame.forEach((p, i) => {
    if (p.k !== "path" || (p.arrow !== "end" && p.arrow !== "both")) return;
    const pts = curvePoints(p.d); if (pts.length < 2) return;
    const nums = p.d.match(NUMS); if (!nums || nums.length < 4) return;
    let d = p.d;
    const b = pts[pts.length - 1], a = pts[pts.length - 2], L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L) { const ux = (b.x - a.x) / L, uy = (b.y - a.y) / L, e = reach(b, ux, uy);
      if (e > 0) { let k = 0; const n = nums.length; d = d.replace(NUMS, (m) => { k++; return k === n - 1 ? String(q2(b.x + ux * e)) : k === n ? String(q2(b.y + uy * e)) : m; }); } }
    if (p.arrow === "both") {
      const s0 = pts[0], s1 = pts[1], M = Math.hypot(s0.x - s1.x, s0.y - s1.y);
      if (M) { const ux = (s0.x - s1.x) / M, uy = (s0.y - s1.y) / M, e = reach(s0, ux, uy);
        if (e > 0) { let k = 0; d = d.replace(NUMS, (m) => { k++; return k === 1 ? String(q2(s0.x + ux * e)) : k === 2 ? String(q2(s0.y + uy * e)) : m; }); } }
    }
    if (d !== p.d) { out ??= frame.slice(); out[i] = { ...p, d }; }
  });
  return out ?? frame;
}
/** pass 20 (C3, "the chips are still on lines"): a thing's state chip (`is`, on its top edge) or a token chip that a line of the
 * frame runs through slides along its thing's top edge, then along its foot, to the nearest place 2 px clear of every line and
 * covering no word, no other chip and no other thing; with no such place it stays (the key stays the same: a glide still glides) */
export function chipsOffWires(frame: Prim[], rects: Record<string, Rect>, phone: boolean, canvas?: Rect): Prim[] {
  // pass 21c r4: a tree's edges are lines too (binary search tree insert, stage look: the token "6", on n8's foot where both edges
  // leave, lay on n8 -> n10), and a chip keeps 2 px of ink off a line: the line up to 1.1 px either side of its middle, the chip's
  // 1.2 px stroke 0.6 px (WIRE_CLEAR, 2 px of ink and 0.1 to spare; it kept 2 px from the middle)
  const wires = wiresOf(frame);
  if (!wires.length) return frame;
  type B = { x: number; y: number; w: number; h: number };
  const WIRE_CLEAR = 3.8;
  const hitsWire = (b: B) => wires.some((pts) => { for (let j = 1; j < pts.length; j++) { const p = pts[j - 1], q = pts[j], L = Math.hypot(q.x - p.x, q.y - p.y), k = Math.max(1, Math.ceil(L)); for (let u = 0; u <= k; u++) { const x = p.x + ((q.x - p.x) * u) / k, y = p.y + ((q.y - p.y) * u) / k; if (Math.hypot(Math.max(b.x - x, 0, x - b.x - b.w), Math.max(b.y - y, 0, y - b.y - b.h)) < WIRE_CLEAR) return true; } } return false; });
  const meets = (a: B, b: B) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const words: B[] = frame.flatMap((q) => (q.k === "text" ? [textBox(q, phone)] : []));
  const placed: B[] = frame.flatMap((q) => (q.k === "chip" ? [{ x: q.x, y: q.y, w: atSizes(phone, () => chipW(q.words)), h: CHIP_H }] : []));
  let out: Prim[] | null = null;
  frame.forEach((p, i) => {
    if (p.k !== "chip" || !p.id || !/(^|\s)eng-(state|token)(\s|$)/.test(p.cls ?? "")) return;
    const w = atSizes(phone, () => chipW(p.words)), me: B = { x: p.x, y: p.y, w, h: CHIP_H };
    if (!hitsWire(me)) return;
    const r = rects[p.id]; if (!r) return;
    const others = placed.filter((b) => !(b.x === me.x && b.y === me.y)), things = Object.entries(rects).filter(([id, q]) => id !== p.id && !(q.x <= r.x && q.y <= r.y && q.x + q.w >= r.x + r.w && q.y + q.h >= r.y + r.h)).map(([, q]) => q);
    const cands: B[] = [];
    // along the top edge, then the foot (over the thing, or hanging past it by up to its own width less 8 px when the thing is
    // narrower than the chip), then beside it
    const lo = Math.min(r.x + 4, r.x + r.w - w + 8), hi = Math.max(r.x + r.w - w - 4, r.x - 8);
    for (const y of [p.y, r.y + r.h - CHIP_H / 2]) for (let d = 0; d <= r.w + w; d += 4) for (const x of [p.x - d, p.x + d]) if (x >= lo && x <= hi) cands.push({ x, y, w, h: CHIP_H });
    for (const x of [r.x + r.w + 4, r.x - w - 4]) cands.push({ x, y: r.y + r.h / 2 - CHIP_H / 2, w, h: CHIP_H });
    cands.sort((u, v) => Math.hypot(u.x - p.x, u.y - p.y) - Math.hypot(v.x - p.x, v.y - p.y));
    const free = (c: B) => (!canvas || (c.x >= canvas.x + 1 && c.x + c.w <= canvas.x + canvas.w - 1)) && !hitsWire(c) && !words.some((b) => meets(c, b)) && !others.some((b) => meets(c, b)) && !things.some((b) => meets(c, b));
    // then over it or under it, clear of the box: a small box at the picture's edge has no place on its own edges or beside it
    const off: B[] = []; for (const y of [r.y - CHIP_H - 4, r.y + r.h + 4]) for (let d = 0; d <= r.w + w; d += 4) for (const x of [r.x + r.w / 2 - w / 2 - d, r.x + r.w / 2 - w / 2 + d]) if ((!canvas || (y >= canvas.y + 1 && y + CHIP_H <= canvas.y + canvas.h - 1)) && x + w >= r.x && x <= r.x + r.w) off.push({ x, y, w, h: CHIP_H });
    const ok = cands.find(free) ?? off.find(free);
    if (!ok) return;
    out ??= frame.slice(); out[i] = { ...p, x: ok.x, y: ok.y };
    const k = placed.findIndex((b) => b.x === me.x && b.y === me.y); if (k >= 0) placed[k] = ok;
  });
  return out ?? frame;
}
/** render2: the camera before the stage has a plan (its width not measured yet): never a place a glide starts from */
export const STAND_IN: Rect = { x: 0, y: 0, w: 1, h: 1 };
export const isStandIn = (r: Rect | null | undefined): boolean => !r || (r.w <= 1 && r.h <= 1);
/** where a step's glide starts: the view on screen, when there is one (a plan, and a camera that is not the stand-in); else
 * null, and the glide starts from the step's own frame */
export const glideFrom = (hasPlan: boolean, onScreen: Rect | null | undefined): Rect | null => (hasPlan && onScreen && !isStandIn(onScreen) ? onScreen : null);
/** the stage's canvas: at least the width the plan was laid out for, so a narrower layout is centred, never stretched
 * (its words stay their size); a wider one is shown whole, scaled down, and the camera and the reader move in it */
export const wholeOf = (plan: Plan): Rect => { const W = Math.max(1, plan.w, plan.width); return { x: -(W - Math.max(1, plan.w)) / 2, y: 0, w: W, h: Math.max(1, plan.h) }; };
/** the stage's size in scene units at natural size: as wide as the plan was laid out for (never stretched, never under
 * the least scale), as tall as the scene */
export const viewOf = (plan: Plan): { w: number; h: number } => { const W = wholeOf(plan); return { w: Math.min(W.w, Math.max(1, plan.width)), h: W.h }; };
/** The story camera of every step, worked out once per plan in story order: a step whose touched things are already
 * whole in the camera before keeps it (the stage moves only when the step needs it), so going to any step gives the
 * same frame however the reader got there. `px` (phonecam) is the stage's width on the screen (0: unknown, the plan's
 * width): a plan wider than the stage shrinks to fit down to where a step's smallest words are 11 px on the screen. */
const camCache = new WeakMap<Plan, Map<number, Rect[]>>(), aimCache = new WeakMap<Plan, Map<number, Rect[]>>();
export function cameraOf(c: Compiled, plan: Plan, step: number, px = 0): Rect {
  const base = baseCameraOf(c, plan, step, px); if (!aimOf(c, step)) return base;
  let byPx = aimCache.get(plan); if (!byPx) { byPx = new Map(); aimCache.set(plan, byPx); }
  let cams = byPx.get(px); if (!cams) { cams = []; byPx.set(px, cams); }
  return (cams[step] ??= aimFrame(c, plan, step, (k) => baseCameraOf(c, plan, k, px), wholeOf(planAt(c, plan, step)), stageView(c, plan, viewOf(plan)), (k) => frameOf(plan, k)));
}
/** the story's camera without the writer's camera word: what a still picture shows (print, reduced motion, no script) */
export function baseCameraOf(c: Compiled, plan: Plan, step: number, px = 0): Rect {
  const sx = px > 0 ? Math.round(px) : 0; // phonecam: one set of frames per stage width
  let byPx = camCache.get(plan); if (!byPx) { byPx = new Map(); camCache.set(plan, byPx); }
  let cams = byPx.get(sx);
  if (!cams) {
    cams = [];
    // the stage keeps the overview's shape; inside a scene the camera frames the scene's own plan in that shape
    const view = stageView(c, plan, viewOf(plan)), ar = view.w / view.h; // render2: a graph scene's stage keeps its shape
    // what the story frames: the part of the canvas its things use over the whole story (a plan wider than the stage with
    // empty margins is framed on its things, so nothing is cut that would fit), never smaller than the stage
    const used = new Map<Plan, Rect>(), things = new Map<Plan, Rect>(); // phonecam: things, the raw union
    const usedOf = (P: Plan): Rect => {
      const hit = used.get(P); if (hit) return hit;
      const W = wholeOf(P), rs: Rect[] = [];
      for (let k = 0; k < c.states.length; k++) if (planAt(c, plan, k) === P) rs.push(...Object.values(P.rects(k)), ...marksAt(c, P, k));
      const u = (rs.length ? union(rs) : null) ?? W, pad = 8; things.set(P, u);
      // things that fit the stage fill it (centred, the margin split); things a little wider (up to 6 px a side: less than a
      // card's padding, so only outer borders are cut, never words) are centred in it; else they keep a margin of `pad`
      const fitIn = (n: number, v: number) => (n <= v + 12 ? v : n + 2 * pad);
      const tw = Math.min(W.w, fitIn(u.w, view.w)), th = Math.min(W.h, fitIn(u.h, view.h));
      const x = Math.max(W.x, Math.min(W.x + W.w - tw, u.x + u.w / 2 - tw / 2)), y = Math.max(W.y, Math.min(W.y + W.h - th, u.y + u.h / 2 - th / 2));
      const r = { x, y, w: tw, h: th }; used.set(P, r); return r;
    };
    // phonecam: the widest view each step may have (scene units): the stage at the step's least scale (its smallest words
    // 11 px on the screen), never under natural size. A scene shrinks only when every one of its steps fits its things
    // whole that way, and then all its steps share one frame, the narrowest of theirs: a scene where some steps fit and some
    // do not keeps the natural-size window on every step (shrinking only some zoomed in and out between steps: format 55
    // at 390, 9 words moved on 3 of 6 steps)
    const stagePx = sx || view.w, maxWs: number[] = [], fitW = new Map<Plan, number>(), noFit = new Set<Plan>();
    for (let k = 0; k < c.states.length; k++) {
      const P = planAt(c, plan, k); usedOf(P);
      const mw = Math.max(view.w, stagePx / leastScaleOf(minWordPx(c, plan, k), plan.phone));
      maxWs.push(mw);
      if (things.get(P)!.w <= mw + 0.5) fitW.set(P, Math.min(fitW.get(P) ?? Infinity, mw)); else noFit.add(P);
    }
    for (let k = 0; k < c.states.length; k++) {
      const P = planAt(c, plan, k), whole = usedOf(P);
      const r = plan.rects(k), touched = k > 0 ? (c.motions[k]?.touched ?? []).map((id) => r[id]).filter(Boolean) : [];
      // phonecam: things wider than the stage, in a scene whose every step fits them at its least scale, are framed whole,
      // shrunk (the scene's shared width); a frame kept from the step before is kept only when it is no wider than this step allows
      const maxW = maxWs[k], W = wholeOf(P), u = things.get(P)!;
      const fit = !noFit.has(P) && fitW.has(P) ? shrinkToFit(u, { x: W.x, y: whole.y, w: W.w, h: whole.h }, view, fitW.get(P)!) : null;
      const prev0 = sceneOf(c, k - 1) === sceneOf(c, k) ? cams[k - 1] : undefined, prev = prev0 && prev0.w <= maxW + 0.5 ? prev0 : undefined;
      cams.push(fit ? toAspect(fit, ar) : prev && touched.length && touched.every((t) => within(prev, t)) ? prev : !touched.length && prev ? prev : toAspect(storyCamera(k, whole, view, Object.values(r), touched), ar));
    }
    cams = filledFrames(c, plan, cams, view); // render2: a graph scene fills its stage (render/fill.ts)
    if (sx) cams = cams.map((cam, k) => showWords(c, plan, k, cam)); // pass 21c r2
    byPx.set(sx, cams);
  }
  return cams[Math.max(0, Math.min(cams.length - 1, step))] ?? wholeOf(plan);
}
/** phonecam: what of a thing's edge the view may cut with no shaded edge: less than a card's padding, so never its words */
export const BORDER_CUT = 6;
/**
 * Does the reader need the camera's buttons at this layout? Yes when the page asks for them (`zoom` or `3d` on the fence) and when the
 * story's own camera cuts something in some step; a picture that is all in view has no row above it. Judged from the plan alone (not from
 * the pixels of the stage), so the server and the browser say the same.
 */
const needCache = new WeakMap<Plan, boolean>();
export function needsCamera(c: Compiled, plan: Plan): boolean {
  if ("zoom" in c.model.fence || "3d" in c.model.fence) return true;
  let hit = needCache.get(plan);
  if (hit === undefined) {
    hit = false; const n = c.model.steps.length;
    for (let k = n ? 1 : 0; k <= n && !hit; k++) { const cam = cameraOf(c, plan, k), W = wholeOf(planAt(c, plan, k)), rects = Object.values(plan.rects(k));
      hit = !(within(padR(cam, 0.5), W) || rects.length > 0 && rects.every((r) => within(padR(cam, BORDER_CUT), r))); }
    needCache.set(plan, hit);
  }
  return hit;
}
const padR = (r: Rect, m: number): Rect => ({ x: r.x - m, y: r.y - m, w: r.w + 2 * m, h: r.h + 2 * m });
/** phonecam: the smallest words a step draws, in px at natural size: its things' words and chips, its lines' words (a
 * line's own label or what a send carries) and its speech (the sizes fontStyle gives; Infinity when it draws none) */
export function minWordPx(c: Compiled, plan: Plan, k: number): number {
  const px = (f: string) => (plan.phone && PHONE_FS.has(f) ? PFS[f] : FS[f]) ?? 12;
  let m = Infinity;
  const B = frameOf(plan, k), paths = new Set<string>();
  for (const p of B) {
    if (p.k === "text" && p.lines.some((l) => l.trim())) m = Math.min(m, px(p.font));
    else if (p.k === "chip" && p.words) m = Math.min(m, px("chip"));
    else if (p.k === "path" && !has(p.cls, /(^|\s)eng-words-own/)) paths.add(p.key);
  }
  const events = c.motions[k]?.events ?? [], said = new Set<string>();
  for (const e of events) if (e.k === "send" && e.words) said.add(e.rel);
  for (const rel of Object.values(modelAt(c, k).relations)) if (paths.has(`rel:${rel.id}`) && (said.has(rel.id) || rel.label)) m = Math.min(m, px("sub"));
  if (plan.words !== "own" && events.some((e) => e.k === "say")) m = Math.min(m, px("sub"));
  return m;
}
/** the scene a step is in (null: the overview) */
export const sceneOf = (c: Compiled, k: number): Id | null => { const id = c.states[k]?.scene; return id && c.model.scenes[id] ? id : null; };
/** the plan a step draws from: a nested scene's own plan inside it (its frames and rects are already the scene's) */
export const planAt = (c: Compiled, plan: Plan, k: number): Plan => { const id = sceneOf(c, k); return id && plan.scene ? plan.scene(id) : plan; };
/** the model a step is told from: inside a scene, the scene's things, lines and roles */
export const modelAt = (c: Compiled, k: number): Compiled["model"] => sceneModelAt(c.model, c.states[k]);
const within = (o: Rect, r: Rect) => o.x <= r.x + 0.5 && o.y <= r.y + 0.5 && o.x + o.w >= r.x + r.w - 0.5 && o.y + o.h >= r.y + r.h - 0.5;

// ------------------------------------------------------------------ geometry helpers for events
type Pt = { x: number; y: number };
/** the point at fraction f along the line; `back` px of its end are left out (eng-polish: a send's dot stops short of an arrowhead) */
const r2 = (n: number) => Math.round(n * 100) / 100; // a dot's place to 0.01 px: the server and the browser disagree in the last digits of a float (a hydration warning)
export const HEAD_ROOM = 10 + 4.2 + 1;
export function polyAt(pts: Pt[], f: number, back = 0): Pt {
  if (pts.length < 2) return pts[0] ?? { x: 0, y: 0 };
  const L = pts.slice(1).map((q, i) => Math.hypot(q.x - pts[i].x, q.y - pts[i].y)), tot = L.reduce((a, b) => a + b, 0) || 1;
  let d = clamp01(f) * Math.max(tot * 0.4, tot - back);
  for (let i = 0; i < L.length; i++) { if (d <= L[i] || i === L.length - 1) { const k = L[i] ? d / L[i] : 0; return { x: r2(lerp(pts[i].x, pts[i + 1].x, k)), y: r2(lerp(pts[i].y, pts[i + 1].y, k)) }; } d -= L[i]; }
  return pts[pts.length - 1];
}
/** where a line's words sit: beside its longest leg, off the line, clear of things when a spot is free */
/** pass 21 (mesh r3): how far a say's bubble keeps off an outline, a word or a line it does not sit on */
const SAY_CLEAR = 2;
/** pass 21c: how far a pill's edge keeps from the middle of a line, its own or another: 2 px of clear ink between a send's 2.2 px
 *  line (1.1 px either side) and the pill's 1 px stroke (0.5 px), and 0.1 px to spare */
const OWN_CLEAR = 3.7;
/** pass 21c: how far a pill's edge keeps from a card's edge: 2 px of clear ink between the card's border (1.6 px) and the pill's
 *  (0.5 px), and 0.1 px to spare (the snaps took 4: 1.9 px, the checker's rows at 1.9) */
const EDGE_CLEAR = 4.2;
function labelSpot(pts: Pt[], words: string, rects: Rect[], phone: boolean, bound?: Rect, lines: Pt[][] = [pts], bold = false, open: (r: Rect) => boolean = () => true, cards: Rect[] = []): { x: number; y: number; anchor: "start" | "middle" | "end"; box: Rect; cost: number } {
  // Spoken line labels draw at weight 600. Measure that weight at the label's
  // actual size; an eight-percent allowance on regular type could still run short.
  const scale = bold ? atSizes(phone, () => fontSize("sub") / fontSize("small-b")) : 1;
  const rows = words.split("\n"), extraH = (rows.length - 1) * LINE_H.sub;
  const w = Math.max(...rows.map(s => measureAt(s, bold ? "small-b" : "sub", phone))) * scale + 6, h = 15 + extraH;
  const legs = pts.slice(1).map((q, i) => ({ a: pts[i], b: q, l: Math.hypot(q.x - pts[i].x, q.y - pts[i].y) })).sort((p, q) => q.l - p.l);
  const spots: { x: number; y: number; anchor: "start" | "middle" | "end"; box: Rect }[] = [];
  // beside the middle of the longest legs first, then points along them, then a little further off the line; the words
  // never sit on the line itself. The box counts the chip drawn round the words
  const P = 6, Q = 2;
  // pass 21c (Kirin: "line still overlays"): the pill over a level line had its bottom edge on the line's middle ("GET /" and
  // "SELECT" on desktop, the arrow along their border), the one under it 2 px off: each now keeps OWN_CLEAR off its own line
  for (const off of [0, 12, 24]) for (const at of [0.5, 0.3, 0.7, 0.15, 0.85]) for (const g of legs.slice(0, 4)) {
    if (at !== 0.5 && g.l < w + 30) continue;
    const m = { x: g.a.x + (g.b.x - g.a.x) * at, y: g.a.y + (g.b.y - g.a.y) * at }, horiz = Math.abs(g.a.y - g.b.y) < Math.abs(g.a.x - g.b.x);
    // (a leg that is not quite level, "SELECT" from the web server down to the database's middle, rises under one end of the pill: the
    // pill keeps OWN_CLEAR off it at that end too, not only at its middle)
    const lean = horiz ? (Math.abs(g.b.y - g.a.y) / Math.max(1e-6, Math.abs(g.b.x - g.a.x))) * (w / 2 + P) : (Math.abs(g.b.x - g.a.x) / Math.max(1e-6, Math.abs(g.b.y - g.a.y))) * (h / 2 + Q);
    const dy = OWN_CLEAR + lean, dx = Math.max(5, OWN_CLEAR + lean);
    if (horiz) { spots.push({ x: m.x, y: m.y - 6 - dy - off - extraH, anchor: "middle", box: { x: m.x - w / 2 - P, y: m.y - 6 - dy - off - 11 - Q - extraH, w: w + 2 * P, h: h + 2 * Q } }, { x: m.x, y: m.y + dy + 13 + off, anchor: "middle", box: { x: m.x - w / 2 - P, y: m.y + dy + off, w: w + 2 * P, h: h + 2 * Q } }); }
    // pass 20 (C2): the words sit in the middle of their pill (they had 6 px on the line's side and 12 on the other)
    else { spots.push({ x: m.x + dx + off + w / 2 + P, y: m.y + 4 - extraH / 2, anchor: "middle", box: { x: m.x + dx + off, y: m.y - 8 - Q - extraH / 2, w: w + 2 * P, h: h + 2 * Q } }, { x: m.x - dx - off - w / 2 - P, y: m.y + 4 - extraH / 2, anchor: "middle", box: { x: m.x - dx - off - w - 2 * P, y: m.y - 8 - Q - extraH / 2, w: w + 2 * P, h: h + 2 * Q } }); }
  }
  // then spots snapped just clear of a thing's edge near the middle of the longest leg (a short line between two things
  // inside a container: the words sit just under or over the two things, or beside them)
  const g0 = legs[0];
  if (g0) {
    const m = { x: (g0.a.x + g0.b.x) / 2, y: (g0.a.y + g0.b.y) / 2 }, horiz = Math.abs(g0.a.y - g0.b.y) < Math.abs(g0.a.x - g0.b.x);
    const BW = w + 2 * P, BH = h + 2 * Q, snaps: { s: (typeof spots)[number]; d: number }[] = [];
    for (const r of rects) {
      if (horiz) {
        if (r.x >= m.x + BW / 2 || r.x + r.w <= m.x - BW / 2) continue;
        for (const top of [r.y + r.h + EDGE_CLEAR, r.y - BH - EDGE_CLEAR]) /* pass 21b: off the edge (its border is drawn 1.6 px either side) */ if (Math.abs(top + BH / 2 - m.y) < 48) snaps.push({ s: { x: m.x, y: top + Q + 11, anchor: "middle", box: { x: m.x - BW / 2, y: top, w: BW, h: BH } }, d: Math.abs(top + BH / 2 - m.y) });
      } else {
        if (r.y >= m.y + BH / 2 || r.y + r.h <= m.y - BH / 2) continue;
        for (const left of [r.x + r.w + EDGE_CLEAR, r.x - BW - EDGE_CLEAR]) if (Math.abs(left + BW / 2 - m.x) < 72) snaps.push({ s: { x: left + BW / 2, y: m.y + 4 - extraH / 2, anchor: "middle", box: { x: left, y: m.y - 8 - Q - extraH / 2, w: BW, h: BH } }, d: Math.abs(left + BW / 2 - m.x) });
      }
    }
    snaps.sort((p, q) => p.d - q.d);
    for (const x of snaps) spots.push(x.s);
  }
  const out = (b: Rect) => (bound && (b.x < bound.x || b.y < bound.y || b.x + b.w > bound.x + bound.w || b.y + b.h > bound.y + bound.h) ? 5 : 0);
  // pass 21 (place): only a container (`open`) holds words that sit wholly inside it; a thing that is not one is in the way (the
  // recipient, a person whose box held the whole "deliver" pill, had the pill on its head)
  // a container the words sit wholly inside is not in the way; a thing, a word or a chip they touch is
  // a big rect (a container) the words only cross the border of costs less than words or a thing they cover
  // pass 20 (C3): a line through the pill costs more than a word it touches (a snap beside a box could land on the line
  // itself: the service mesh's "retry: 2" on its own line, once the line's last leg moved for a straight head)
  const crossed = (b: Rect) => lines.some((ln) => ln.slice(1).some((q, j) => { const a = ln[j], n = Math.max(1, Math.ceil(Math.hypot(q.x - a.x, q.y - a.y) / 2)); for (let u = 0; u <= n; u++) { const x = a.x + ((q.x - a.x) * u) / n, y = a.y + ((q.y - a.y) * u) / n; if (x > b.x + 1 && x < b.x + b.w - 1 && y > b.y + 1 && y < b.y + b.h - 1) return true; } return false; }));
  // place r3 (stepped review): a pill may rest on its own line, but another line within 3 px of it (2 px clear of the stroke)
  // touches it to the eye ("storm: every second" on the line from the hub down; "service: web" by the line to w2): as a crossing
  // pass 21c: its own line too (Kirin: "line still overlays", "GET /" with its arrow along its border), every line within OWN_CLEAR
  // of the pill's edge (sampled every 1 px)
  const mine = (ln: Pt[]) => ln.length === pts.length && ln.every((q, i) => Math.abs(q.x - pts[i].x) < 0.01 && Math.abs(q.y - pts[i].y) < 0.01);
  const others = lines.filter((ln) => !mine(ln));
  const grazed = (b: Rect) => lines.some((ln) => ln.slice(1).some((q, j) => { const a = ln[j], n = Math.max(1, Math.ceil(Math.hypot(q.x - a.x, q.y - a.y))); for (let u = 0; u <= n; u++) { const x = a.x + ((q.x - a.x) * u) / n, y = a.y + ((q.y - a.y) * u) / n; if (x > b.x - OWN_CLEAR && x < b.x + b.w + OWN_CLEAR && y > b.y - OWN_CLEAR && y < b.y + b.h + OWN_CLEAR) return true; } return false; }));
  // pass 21b: a card's border is drawn up to 1.6 px either side of its edge; words within 3.6 px of it touch it to the eye
  // (replicas' "write" sat 1 px under the app card, snapped to its foot). Less than covering it, so no crossing comes back
  const RIM = EDGE_CLEAR - 0.1; // pass 21c: 2 px of ink between the card's border (1.6 px) and the pill's (0.5 px): 4.1 (was 3.6, 1.5 px)
  const rimmed = (b: Rect) => cards.reduce((n, r) => {
    const p = { x: b.x - RIM, y: b.y - RIM, w: b.w + 2 * RIM, h: b.h + 2 * RIM };
    if (!(p.x < r.x + r.w && r.x < p.x + p.w && p.y < r.y + r.h && r.y < p.y + p.h)) return n;
    const over = b.x < r.x + r.w && r.x < b.x + b.w && b.y < r.y + r.h && r.y < b.y + b.h;
    if (over && !(within(r, b) && open(r))) return rects.includes(r) ? n : n + 0.5; // covered: counted below (a ring is not a thing: here)
    // pass 21b r2: wholly inside by the full 3.6 px (within() allows 0.5 px slack: the service mesh's "retry" sat 3.4 px inside
    // node 2's edge, 1.8 px clear of its border, at no cost)
    return p.x >= r.x && p.y >= r.y && p.x + p.w <= r.x + r.w && p.y + p.h <= r.y + r.h ? n : n + 0.5;
  }, 0);
  const hits = (b: Rect) => rimmed(b) + rects.reduce((n, r) => (b.x < r.x + r.w && r.x < b.x + b.w && b.y < r.y + r.h && r.y < b.y + b.h && !(within(r, b) && open(r)) ? n + (r.w * r.h > 6 * b.w * b.h ? 1.2 : 1) : n), 0) + out(b) + (crossed(b) || grazed(b) ? 4 : 0);
  // pass 21b r6: a spot that touches a card's border slides to the nearest place, along one axis and within 8 px, where it keeps
  // 4.2 px off every card's edge (2 px of clear ink: the card's border 1.6 px, the pill's 0.5 px). Sharding's "user 250" (router ->
  // s2): the 84 px between the router and shard 2 left the 76 px pill no room beside its line, and it went under the router, 17 px
  // off it; 12 px under its line, slid 1.4 px toward the router, it is clear
  const CLEAR = 4.2; // (4.1 is 2 px to a float: 0.1 px to spare)
  const slide = (b: Rect): Rect | null => {
    let out: Rect | null = null, bd = 8.0001;
    for (const ax of ["x", "y"] as const) {
      const lo0 = ax === "x" ? "y" : "x", len = ax === "x" ? "w" : "h", wid = ax === "x" ? "h" : "w";
      let lo = -Infinity, hi = Infinity; const blocked: [number, number][] = [];
      for (const r of cards) {
        if (!(r[lo0] - CLEAR < b[lo0] + b[wid] && b[lo0] < r[lo0] + r[wid] + CLEAR)) continue; // not beside it on this axis
        const across = r[lo0] + CLEAR <= b[lo0] && b[lo0] + b[wid] <= r[lo0] + r[wid] - CLEAR, mid = b[ax] + b[len] / 2;
        if (across && mid > r[ax] && mid < r[ax] + r[len]) { lo = Math.max(lo, r[ax] + CLEAR); hi = Math.min(hi, r[ax] + r[len] - CLEAR - b[len]); }
        else blocked.push([r[ax] - CLEAR - b[len], r[ax] + r[len] + CLEAR]);
      }
      const ok = (v: number) => v >= lo - 1e-6 && v <= hi + 1e-6 && blocked.every(([p, q]) => v <= p + 1e-6 || v >= q - 1e-6);
      if (ok(b[ax])) continue; // already clear along this axis
      for (const v of [lo, hi, ...blocked.flat()]) if (Number.isFinite(v) && ok(v) && Math.abs(v - b[ax]) < bd) { bd = Math.abs(v - b[ax]); out = { ...b, [ax]: v }; }
    }
    return out;
  };
  const along = (ln: Pt[]) => { const o: Pt[] = []; for (let j = 1; j < ln.length; j++) { const a = ln[j - 1], q = ln[j], n = Math.max(1, Math.ceil(Math.hypot(q.x - a.x, q.y - a.y) / 4)); for (let u = 0; u <= n; u++) o.push({ x: a.x + ((q.x - a.x) * u) / n, y: a.y + ((q.y - a.y) * u) / n }); } return o; };
  const ownS = along(pts), otherS = others.map(along), gapTo = (b: Rect, ln: Pt[]) => Math.min(Infinity, ...ln.map((p) => Math.hypot(Math.max(b.x - p.x, 0, p.x - b.x - b.w), Math.max(b.y - p.y, 0, p.y - b.y - b.h))));
  const foreign = (b: Rect) => { const own = gapTo(b, ownS); return otherS.some((ln) => gapTo(b, ln) < own) ? 0.4 : 0; };
  const slid = <T extends { x: number; y: number; box: Rect }>(s: T, k: number): [T, number] => {
    if (!k) return [s, k]; const v = slide(s.box); if (!v) return [s, k]; const kv = hits(v);
    return kv < k ? [{ ...s, x: s.x + v.x - s.box.x, y: s.y + v.y - s.box.y, box: v }, kv] : [s, k];
  };
  let best = spots[0], bh = Infinity;
  // pass 21c: by the line too, a spot nearer another line than its own costs 0.4, as in the wide searches below (the Layers page's "the wire",
  // a1 -> b1, a 39 px line: 3.7 px further up it sat nearer the server's b1 -> b2; colour families' v1 -> po on a phone, by v2 -> po)
  for (const s of spots) { const k = hits(s.box) + foreign(s.box); if (k < bh) { bh = k; best = s; } if (!k) break; }
  // (only when none of them is clear as it is: a clear spot as before keeps its place)
  // (and the slid spot still by its line: within 16 px of it)
  if (bh > 0) for (const s0 of spots) { const [s, k0] = slid(s0, hits(s0.box)), k = k0 + foreign(s.box); if (s !== s0 && gapTo(s.box, ownS) > 16) continue; if (k < bh) { bh = k; best = s; } if (!k) break; }
  // round 2: when no spot by the line's legs is clear, a wider ring: every spot on a 6 px grid round the line whose pill is
  // within 36 px of it (at most 900 tried); the clearest wins, then the nearest the line (pods-nodes' "GET /cart" on a phone
  // has a clean spot beside the lower turn)
  // pass 21 (mesh): then a ring 72 px wide when the 36 px one has no clear spot either (the service mesh's "encrypted" on its
  // 18 px line between the orders pod and node 1's card: the nearest clear room is past the node's edge, 60 px off; it sat on
  // the card's name)
  // pass 21b r6: from here on, far from the line, a place nearer another line than its own reads as that line's words: it costs 0.4
  // (less than touching a border, so a clear place still wins over one that touches). The service mesh's "encrypted" (pxa -> e1, an
  // 18 px line) on a phone sat 6 px from the network card's line to the network, which carries "encrypted" the step after
  // (a place on the grid that touches a border slides clear of it too, as a spot by the line does)
  for (const RING of [36, 72]) if (bh > 0 && best && pts.length > 1) {
    const BW = best.box.w, BH = best.box.h, xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const x0 = Math.min(...xs) - BW - RING, x1 = Math.max(...xs) + RING, y0 = Math.min(...ys) - BH - RING, y1 = Math.max(...ys) + RING;
    const step = Math.max(6, Math.sqrt(((x1 - x0) * (y1 - y0)) / 900));
    const samples: Pt[] = []; for (let j = 1; j < pts.length; j++) { const a = pts[j - 1], q = pts[j], n = Math.max(1, Math.ceil(Math.hypot(q.x - a.x, q.y - a.y) / 4)); for (let u = 0; u <= n; u++) samples.push({ x: a.x + ((q.x - a.x) * u) / n, y: a.y + ((q.y - a.y) * u) / n }); }
    const near = (b: Rect) => Math.min(...samples.map((p) => Math.hypot(Math.max(b.x - p.x, 0, p.x - b.x - b.w), Math.max(b.y - p.y, 0, p.y - b.y - b.h))));
    let bd = near(best.box); const start = bh;
    for (let y = y0; y <= y1; y += step) for (let x = x0; x <= x1; x += step) {
      const box0 = { x, y, w: BW, h: BH };
      const [{ box }, k0] = slid({ x: 0, y: 0, box: box0 }, hits(box0)), dd = near(box); if (dd > RING || dd < 2) continue;
      const k = k0 + foreign(box); if (k < bh || (k === bh && bh < start && dd < bd)) { bh = k; bd = dd; best = { x: box.x + BW / 2, y: box.y + Q + 11, anchor: "middle", box }; }
    }
  }
  // pass 21 (place): still no clear spot: just outside the container that holds the whole line (beside it at the line's
  // middle, then over or under it), when that is clear. "deliver" (van -> r, inside the road group) had no room between the
  // load line and the group's edge once the semibold words were measured at their real width; it crossed the border
  if (bh > 0 && best && pts.length > 1) {
    const BW = best.box.w, BH = best.box.h, mx = pts.reduce((a, p) => a + p.x, 0) / pts.length, my = pts.reduce((a, p) => a + p.y, 0) / pts.length;
    for (const c of rects) {
      if (!open(c) || !pts.every((p) => p.x >= c.x && p.x <= c.x + c.w && p.y >= c.y && p.y <= c.y + c.h)) continue;
      const tries = [{ x: c.x + c.w + EDGE_CLEAR, y: my - BH / 2 }, { x: c.x - EDGE_CLEAR - BW, y: my - BH / 2 }, { x: mx - BW / 2, y: c.y - BH - EDGE_CLEAR }, { x: mx - BW / 2, y: c.y + c.h + EDGE_CLEAR }]
        .map((q, i) => ({ q, d: i < 2 ? Math.abs(q.x + BW / 2 - mx) : 1e6 + Math.abs(q.y + BH / 2 - my) })).sort((a, b) => a.d - b.d).map((t) => t.q); // beside first (the nearer side), level with the line
      for (const q of tries) { const box = { x: q.x, y: q.y, w: BW, h: BH }, k = hits(box) + foreign(box); if (k < bh) { bh = k; best = { x: q.x + BW / 2, y: q.y + (best.y - best.box.y), anchor: "middle", box }; } if (!bh) break; }
      if (!bh) break;
    }
  }
  return best ? { ...best, cost: bh } : { x: 0, y: 0, anchor: "middle", box: { x: 0, y: 0, w: 0, h: 0 }, cost: Infinity };
}

// ------------------------------------------------------------------ drawing one primitive
/** a caption's or a note's words with their marks, as HTML */
const marked = (s: string | null | undefined): React.ReactNode => !s ? s : parseMarks(s).map((r, i) => r.code ? <code key={i}>{r.text}</code> : r.bold ? <strong key={i}>{r.text}</strong> : r.italic ? <em key={i}>{r.text}</em> : r.text);
/** fmt12: an author's step title is never dropped: it leads the caption in bold ("**Title.** caption"); a step written without
 *  one (`@step A sentence.`, title = caption) shows the sentence alone */
export const titleOf = (s: { title: string; caption: string } | null | undefined): string | null => (s && s.title && s.title !== s.caption ? s.title : null);
const leadOf = (s: { title: string; caption: string } | null | undefined): React.ReactNode => { const t = titleOf(s); return t ? <><strong className="eng-step-title">{marked(t)}{/[.!?:;…]$/.test(t) ? "" : "."}</strong>{" "}</> : null; };
/** fmt12: a step's name for the step control (its accessible name and tooltip): its title, else its caption's words */
export const stepName = (s: { title: string; caption: string } | undefined): string => plainOf(titleOf(s) ?? s?.caption ?? "");
/** a piece of rich words: code in the mono font, bold, italic (lines[i] stays the plain text the layout measured) */
function Run({ r }: { r: TextRun }) {
  return <tspan visibility={r.hide ? "hidden" : undefined} {...atomsOf({ fontFamily: r.code ? "var(--lk-mono, var(--mono, ui-monospace, monospace))" : undefined, fontWeight: r.bold ? (r.lit ? 600 : 650) : undefined, fill: r.strong ? "var(--surface)" : r.lit ? INK : undefined, fontStyle: r.italic ? "italic" : undefined })}>{r.text}</tspan>;
}
// Paints go out as custom properties (--ef fill, --es stroke, --ed dash, --efo/--eso opacities) that engine.css reads
// with zero specificity (:where(.eng-p)), so any class a layout or a chart puts on a primitive (the timeline's pf-/ps-/
// pi-, the charts' xy-*) wins over the renderer's paint with no list of exceptions. Widths stay inline (the stage's
// own .stg-box/.stg-line widths would win otherwise), except where a class names its own width (stg-w-N).
/** a shape's props for a style (and the classes it already has): the style's repeated declarations as classes (atoms.ts) */
const atomsOf = atomize;
const RING: React.CSSProperties = { fill: "none", stroke: "var(--lk-accent, var(--acc))", strokeWidth: 2, opacity: 0.9 }, HEAD: React.CSSProperties = { fill: "currentColor", stroke: "none" }, MORE: React.CSSProperties = { fill: "none", stroke: "var(--muted)", strokeWidth: 1.6 };
const has = (cls: string | undefined, re: RegExp) => !!cls && re.test(cls);
const OWN_W = /(^|\s)(stg-w-|xy-|eng-down|eng-meter)/;
const paint = (fill: string, stroke: string, extra: { dash?: string; fo?: number | string; so?: number | string } = {}): React.CSSProperties =>
  ({ "--ef": fill, "--es": stroke, "--ed": extra.dash ?? "none", "--efo": extra.fo ?? 1, "--eso": extra.so ?? 1 }) as React.CSSProperties;
const join = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
/** eng-polish: one straight line over each line of a struck word, in the stage's strike colour (the stage's struckSlash: baseline minus 0.32 em, the word's width plus a pixel each side) */
function StrikeLines({ p, phone, transform, op }: { p: Extract<Prim, { k: "text" }>; phone: boolean; transform?: string; op?: number }) {
  const F = FONT[p.font], size = atSizes(phone, () => fontSize(p.font)), pitch = funnelTextMetrics(p.cls)?.pitch ?? LINE_H[p.font] ?? 16;
  return <>{p.lines.map((l, i) => {
    if (!l) return null;
    const w = (measureAt(l, p.font, phone) / (F.mono || F.weight >= 500 ? 1 : 0.95)) * (size / F.size);
    const x0 = p.anchor === "middle" ? p.x - w / 2 : p.anchor === "end" ? p.x - w : p.x, y = p.y + i * pitch - size * 0.32;
    return <line key={i} x1={x0 - 1} y1={y} x2={x0 + w + 1} y2={y} transform={transform} aria-hidden="true" {...atomsOf({ stroke: "var(--stg-struck-line, var(--bad))", strokeWidth: "var(--stg-struck-w, 1.6px)", strokeLinecap: "round", opacity: op }, "eng-strike")} />;
  })}</>;
}
// eng-sweep: a drawn number is rounded to 0.01, so the server's markup and the browser's agree to the last digit (a float that differs in its 17th digit made React's hydration warn: "Prop cx did not match")
const q2 = (n: number) => Math.round(n * 100) / 100;
const rq = (r: Rect): Rect => ({ x: q2(r.x), y: q2(r.y), w: q2(r.w), h: q2(r.h) });
function Shape({ p, o, pal, lit, roleOf, fillAt, phone, tip }: { p: Prim; o: number; pal: Pal; lit: boolean; roleOf: (id?: Id) => string | null; /** the fill a thing's words stand on */ fillAt: (id?: Id) => Fill; phone: boolean; tip?: string }) {
  const op = o < 0.999 ? o : undefined;
  switch (p.k) {
    case "box": {
      const n = pal(p.role), r = rq(p.rect), hot = lit || p.lit;
      const style: React.CSSProperties = {
        ...paint(p.tone && p.tone !== "off" ? softOf(0, p.tone, p.container) : softOf(n, null, p.container), lineOf(n, p.tone), { dash: p.dashed ? "var(--lk-box-dash, 4 4)" : undefined }),
        ...(has(p.cls, OWN_W) ? {} : { strokeWidth: hot ? "var(--lk-box-hot-w, 3.2px)" : p.container ? "var(--lk-frame-w, 1.3px)" : "var(--lk-box-w, 1.3px)" }),
        filter: hot ? "drop-shadow(var(--lk-halo, 0 1px 5px rgba(15, 23, 42, .28)))" : undefined,
        opacity: p.dim ? `calc(var(--lk-dim, .38) * ${op ?? 1})` : op,
      };
      // a thing the step lights (Motion light): a ring a few px outside it, in the accent (the old stage's scn-ring)
      // eng-lanes2: a box marked eng-noring (a lanes card: its lit look is the stage's thicker border) gets no ring
      const ring = lit && !p.container && !has(p.cls, /(^|\s)eng-noring(\s|$)/) ? (p.shape === "circle"
        ? <circle cx={r.x + r.w / 2} cy={r.y + r.h / 2} r={Math.min(r.w, r.h) / 2 + 4} {...atomsOf(RING, "eng-ring")} />
        : <rect x={r.x - 4} y={r.y - 4} width={r.w + 8} height={r.h + 8} rx={p.shape === "pill" ? (r.h + 8) / 2 : 10} {...atomsOf(RING, "eng-ring")} />) : null;
      const g = (body: React.ReactNode) => <g data-key={p.key} data-id={p.id} {...atomsOf(style, join("eng-p", "stg-box", hot && "stg-hot", p.cls))}>{body}{ring}</g>;
      switch (p.shape) {
        case "text": return null;
        case "circle": return g(<circle cx={r.x + r.w / 2} cy={r.y + r.h / 2} r={Math.max(0, Math.min(r.w, r.h) / 2)} />);
        case "pill": return g(<rect x={r.x} y={r.y} width={Math.max(0, r.w)} height={Math.max(0, r.h)} rx={Math.min(r.h / 2, 18)} />);
        case "cylinder": { const ry = Math.min(8, r.h * 0.14); return g(<><path d={`M${r.x} ${r.y + ry}A${r.w / 2} ${ry} 0 0 1 ${r.x + r.w} ${r.y + ry}V${r.y + r.h - ry}A${r.w / 2} ${ry} 0 0 1 ${r.x} ${r.y + r.h - ry}Z`} /><path d={`M${r.x} ${r.y + ry}A${r.w / 2} ${ry} 0 0 0 ${r.x + r.w} ${r.y + ry}`} {...atomsOf({ fill: "none" })} /></>); }
        case "cloud": { const { x, y, w, h } = r; return g(<path d={`M${x + w * 0.22} ${y + h * 0.92}C${x - w * 0.02} ${y + h * 0.92} ${x - w * 0.02} ${y + h * 0.42} ${x + w * 0.2} ${y + h * 0.42}C${x + w * 0.22} ${y + h * 0.06} ${x + w * 0.56} ${y - h * 0.02} ${x + w * 0.64} ${y + h * 0.28}C${x + w * 0.8} ${y + h * 0.14} ${x + w * 1.02} ${y + h * 0.32} ${x + w * 0.9} ${y + h * 0.56}C${x + w * 1.04} ${y + h * 0.66} ${x + w * 0.98} ${y + h * 0.94} ${x + w * 0.8} ${y + h * 0.92}Z`} />); }
        case "diamond": { const cx = r.x + r.w / 2, cy = r.y + r.h / 2; return g(<path d={`M${cx} ${r.y}L${r.x + r.w} ${cy}L${cx} ${r.y + r.h}L${r.x} ${cy}Z`} />); }
        case "person": { const I = 22, cx = r.x + r.w / 2, hr = I * 0.24; return g(<><circle cx={cx} cy={r.y + hr + 1} r={hr} /><path d={`M${cx - I * 0.42} ${r.y + I}a${I * 0.42} ${I * 0.42} 0 0 1 ${I * 0.84} 0z`} /></>); }
        case "dot": return g(<circle cx={r.x + r.w / 2} cy={r.y + r.h / 2} r={Math.min(6, r.w / 2)} />);
        default: return g(<rect x={r.x} y={r.y} width={Math.max(0, r.w)} height={Math.max(0, r.h)} rx={p.container ? 12 : 9} />);
      }
    }
    case "rect": {
      const n = pal(p.role), tone = p.tone && p.tone !== "off" ? p.tone : null;
      // pass 21h: a bar of a chart that is a thing (xy-sb-bar) is the FULL series colour with the edge colour round it (`--cN-bar`, `--cN-mark-edge`: dark is the family's plane and colour, as before); the animation's own boxes keep the family tints
      const chartBar = n > 0 && !tone && p.fill === "role" && has(p.cls, /(^|\s)(xy|ch|kd)-/);
      const fill = p.fill === "none" ? "none" : chartBar ? `var(--c${n}-bar, ${softOf(n, null, true)})` : tone ? softOf(0, tone) : p.fill === "role" || (p.fill === "soft" && p.role) ? softOf(n, null, true) : p.fill === "band" ? "var(--lk-fill-band, var(--surface-2))" : "var(--lk-fill-faint, var(--surface-2))";
      const noEdge = !p.edge || p.edge === "none", stroke = noEdge && chartBar ? `var(--c${n}-bar-line, none)` : noEdge ? "none" : tone ? lineOf(0, tone) : p.edge === "role" ? (chartBar ? `var(--c${n}-mark-edge, ${lineOf(n)})` : lineOf(n)) : "var(--lk-hairline, var(--line))";
      return <rect data-key={p.key} x={q2(p.rect.x)} y={q2(p.rect.y)} width={Math.max(0, q2(p.rect.w))} height={Math.max(0, q2(p.rect.h))} rx={p.r ?? 10} {...atomsOf({ ...paint(fill, stroke, { fo: p.fill === "faint" ? 0.5 : 1, so: p.edge === "faint" ? 0.5 : 1 }), ...(has(p.cls, OWN_W) ? {} : { strokeWidth: noEdge && chartBar ? "var(--mark-edge-w, 0px)" : 1 }), opacity: op }, join("eng-p", p.cls))} />;
    }
    case "text": {
      const n = pal(p.role ?? roleOf(p.id)), strong = has(p.cls, /(^|\s)(stg-ink-strong|pi-strong)/) && n > 0;
      // pass 21c (STATE): a role's words on a toned thing (a group's heading) sit on the tone's tint: they are in ink (SPEC 6.10 "a thing with a tone shows the tone; its words stay in ink"; c3 on the bad tint was 4.38:1)
      const under = fillAt(p.id), fill = strong ? lineOf(n) : p.ink === "muted" ? mutedOn(under) : p.ink === "role" ? (p.tone && p.tone !== "off" ? INK : inkOf(n)) : p.ink === "tone" ? inkOf(0, p.tone, under) : INK;
      const pitch = LINE_H[p.font] ?? 16;
      const turn = has(p.cls, /(^|\s)stg-rot90/) ? `rotate(-90 ${p.x} ${p.y})` : rotOf(p.cls) ? `rotate(${rotOf(p.cls)} ${p.x} ${p.y})` : undefined;
      // eng-polish: struck words: SVG text ignores text-decoration-color, so the strike is its own line in the stage's red (--stg-struck-line)
      const strike = has(p.cls, /(^|\s)(stg-struck|g-strike)(\s|$)/) ? <StrikeLines p={p} phone={phone} transform={turn} op={op} /> : null;
      const word = <text data-key={p.key} x={p.x} y={p.y} textAnchor={p.anchor} transform={turn} {...atomsOf({ ...fontStyle(p.font, phone, p.cls), ...paint(fill, "none"), opacity: op }, join("eng-p", "stg-t", `stg-f-${p.font}`, p.cls))}>{tip && <title>{tip}</title>}{p.lines.length === 1 && !p.runs?.[0] && !tip ? p.lines[0] : p.lines.map((l, i) => <tspan key={i} x={p.x} dy={i ? pitch : 0}>{p.runs?.[i] ? p.runs[i]!.map((r, j) => <Run key={j} r={r} />) : l}</tspan>)}</text>;
      return strike ? <>{word}{strike}</> : word;
    }
    case "chip": {
      const n = pal(p.role), w = atSizes(phone, () => chipW(p.words)), tone = p.tone && p.tone !== "off" ? p.tone : null;
      return <g data-key={p.key} data-id={p.id} {...atomsOf({ opacity: op }, p.cls)}><rect x={q2(p.x)} y={q2(p.y)} width={q2(w)} height={CHIP_H} rx={6} {...atomsOf({ ...paint(tone ? softOf(0, tone) : n ? softOf(n) : "var(--lk-canvas, var(--surface))", tone ? lineOf(0, tone) : n ? lineOf(n) : "var(--lk-hairline-2, var(--line-2))"), strokeWidth: 1.2 }, "eng-p")} /><text x={p.x + w / 2} y={p.y + 13} textAnchor="middle" {...atomsOf({ ...fontStyle("chip", phone), ...paint(tone ? inkOf(0, tone, "tone") : n ? inkOf(n) : INK, "none") }, "eng-p stg-t stg-f-chip")}>{p.words}</text></g>;
    }
    case "path": {
      // the paints sit on the group (a class there wins and the line inherits it); the width on the line itself
      // pass 21h: the lines and areas of a chart that is a thing: the edge colour for a line, the full colour for a solid shape, the band colour for a soft one (dark resolves to the family colours, as before)
      const n = pal(p.role), chartP = n > 0 && has(p.cls, /(^|\s)(xy|ch|kd)-/), col = chartP ? `var(--c${n}-mark-edge, ${wireOf(n)})` : wireOf(n), sw = p.width === "thin" ? "var(--lk-line-thin-w, 1.2px)" : p.width === "hot" || lit ? "var(--lk-line-hot-w, 2.2px)" : "var(--lk-line-w, 1.6px)";
      const pfill = p.fill === "soft" ? (chartP ? `var(--c${n}-band, ${softOf(n)})` : softOf(n)) : p.fill === "role" ? (chartP ? `var(--c${n}-mark, ${lineOf(n)})` : lineOf(n)) : "none";
      const pts = p.arrow ? curvePoints(p.d) : [];
      return (
        <g data-key={p.key} data-id={p.id} {...atomsOf({ ...paint(pfill, col, { dash: p.dashed ? "var(--lk-dash, 6 4)" : undefined, so: lit || p.width === "hot" ? 1 : "var(--lk-line-quiet, .92)" }), color: col, opacity: op }, join("eng-p", "stg-edge", p.cls))}>
          <path d={p.d} {...atomsOf(has(p.cls, OWN_W) ? undefined : { strokeWidth: sw }, "stg-line")} />
          {p.arrow && pts.length >= 2 && <path d={headAt(pts[pts.length - 2], pts[pts.length - 1])} {...atomsOf(HEAD, "stg-head")} />}
          {p.arrow === "both" && pts.length >= 2 && <path d={headAt(pts[1], pts[0])} {...atomsOf(HEAD, "stg-head")} />}
        </g>
      );
    }
    case "dot": {
      const n = pal(p.role), col = lineOf(n, p.tone);
      return <circle data-key={p.key} cx={q2(p.x)} cy={q2(p.y)} r={q2(p.r)} {...atomsOf({ ...paint(p.hollow ? "var(--surface)" : col, col), strokeWidth: p.hollow ? 1.5 : 0, opacity: op }, join("eng-p", p.cls))} />;
    }
  }
}
/** an arrowhead at b, along a to b */
function headAt(a: Pt, b: Pt, s = 10): string { // eng-polish: the stage's head: 10 long, 0.6 wide (lanes/items.ts headD)
  let dx = b.x - a.x, dy = b.y - a.y; const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
  const q = 0.6, f = (n: number) => Math.round(n * 10) / 10;
  return `M${f(b.x)} ${f(b.y)}L${f(b.x - dx * s - dy * s * q)} ${f(b.y - dy * s + dx * s * q)}L${f(b.x - dx * s + dy * s * q)} ${f(b.y - dy * s - dx * s * q)}Z`;
}

/** where each line's words sit at step `to` seen through `cam` (Draw's pills; cameraOf asks it too): the lines' own words and
 *  what this step's sends carry, each off its line, clear of the things, the words and the pills placed before it */
function placeWords(c: Compiled, plan: Plan, to: number, cam: Rect): Map<string, { s: ReturnType<typeof labelSpot>; rows: string[]; hot: boolean }> {
  const m = modelAt(c, to), P = planAt(c, plan, to), B = frameOf(plan, to), events: Event[] = c.motions[to]?.events ?? [];
  const lit = new Set<string>(); for (const e of events) if (e.k === "light") for (const id of e.ids) lit.add(id);
  const rects = plan.rects(to), things = Object.values(rects);
  const holds = new Set(Object.entries(rects).flatMap(([id, r]) => (m.things[id]?.container || (!m.things[id] && m.things[id.split(".")[0]]?.container) ? [r] : []))), open = (r: Rect) => holds.has(r);
  const paths = new Map<string, Prim & { k: "path" }>(); for (const p of B) if (p.k === "path") paths.set(p.key, p);
  const wordBoxes = B.flatMap((q) => q.k === "text" ? [textBox(q, plan.phone)] : q.k === "chip" ? [{ x: q.x, y: q.y, w: atSizes(plan.phone, () => chipW(q.words)), h: CHIP_H }] : []);
  const rings = B.flatMap((q) => (q.k === "box" && q.id && lit.has(q.id) && !q.container && !has(q.cls, /(^|\s)eng-noring(\s|$)/) ? [{ x: q.rect.x - 4, y: q.rect.y - 4, w: q.rect.w + 8, h: q.rect.h + 8 }] : []));
  const drawnLines = [...paths.values()].filter((q) => q.k === "path" && !has(q.cls, /(^|\s)eng-shared(\s|$)/)).map((q) => curvePoints((q as { d: string }).d));
  const W0 = wholeOf(P), bound = { x: Math.max(W0.x, cam.x), y: Math.max(W0.y, cam.y), w: Math.min(W0.x + W0.w, cam.x + cam.w) - Math.max(W0.x, cam.x), h: Math.min(W0.y + W0.h, cam.y + cam.h) - Math.max(W0.y, cam.y) };
  const said = new Map<string, string>(); for (const e of events) if (e.k === "send" && e.words) said.set(e.rel, e.words);
  const held = heldAt(c, to), placedLabels: Rect[] = [], out = new Map<string, { s: ReturnType<typeof labelSpot>; rows: string[]; hot: boolean }>();
  for (const rel of Object.values(m.relations)) {
    const p = paths.get(`rel:${rel.id}`); if (!p || has(p.cls, /(^|\s)eng-(words-own|inside-closed)(\s|$)/)) continue;
    const words = wordsAt(held, said, rel); if (!words) continue;
    const hot = said.has(rel.id) && held?.said.has(rel.id) !== false, obstacles = [...things, ...wordBoxes, ...placedLabels], points = curvePoints(p.d);
    let rows = [words], s = labelSpot(points, words, obstacles, plan.phone, bound, drawnLines, hot, open, [...things, ...rings]);
    // Keep a clear one-line label as it was. If the semibold words cannot fit
    // beside their line, try two lines before accepting an overlap with a node.
    if (hot && s.cost > 0) {
      const parts = words.split(/\s+/);
      for (const split of new Set([Math.floor(parts.length / 2), Math.ceil(parts.length / 2)])) {
        if (!split || split === parts.length) continue;
        const ls = [parts.slice(0, split).join(" "), parts.slice(split).join(" ")];
        const q = labelSpot(points, ls.join("\n"), obstacles, plan.phone, bound, drawnLines, hot, open, [...things, ...rings]);
        if (q.cost < s.cost) { s = q; rows = ls; }
        if (s.cost === 0) break;
      }
    }
    placedLabels.push(s.box); out.set(rel.id, { s, rows, hot });
  }
  return out;
}
/** "words: stay": what each arrow says at a step (core/held-words.ts) */
const heldCache = new WeakMap<Compiled, Held[]>();
function heldAt(c: Compiled, k: number): Held | null {
  if (c.model.fence.words !== "stay") return null;
  let all = heldCache.get(c); if (!all) heldCache.set(c, all = heldWords(c.model, c.states));
  return all[k] ?? null;
}
/** what an arrow says at rest: under "words: stay" only what the step's lines leave it with; else this step's words, or its own */
const wordsAt = (held: Held | null, said: ReadonlyMap<string, string>, rel: { id: string; label?: string | null }) => (held ? held.rest.get(rel.id) : said.get(rel.id) ?? rel.label) || null;
/** the words of a step as they stand at rest in `cam` (one of the step's own frames, held by its plan), worked out once */
const restCache = new WeakMap<Rect, Map<number, ReturnType<typeof placeWords>>>();
function placedAt(c: Compiled, plan: Plan, to: number, cam: Rect): ReturnType<typeof placeWords> {
  const per = restCache.get(cam) ?? new Map<number, ReturnType<typeof placeWords>>(); restCache.set(cam, per);
  const hit = per.get(to) ?? placeWords(c, plan, to, cam); per.set(to, hit); return hit;
}
/** pass 21c r2: on a phone, a step whose send's words find no clear place by their own line inside the camera, but do in the
 *  scene, has its camera moved (same size) just far enough to show that place, its things still in view. Format's colour families,
 *  step 6, 280 to 366 px: the camera framed van 1 and the post office and cut "delivery"'s line where it bends round the office;
 *  every place by that line was out of view, and the words sat by van 2's line, 64 px from their own */
function showWords(c: Compiled, plan: Plan, k: number, cam: Rect): Rect {
  if (!plan.phone || k < 1 || !(c.motions[k]?.events ?? []).some((e) => e.k === "send" && e.words)) return cam;
  const hotCost = (pl: ReturnType<typeof placeWords>) => [...pl.values()].reduce((n, x) => n + (x.hot ? x.s.cost : 0), 0);
  const now = placeWords(c, plan, k, cam), was = hotCost(now); if (was === 0) return cam;
  const P = planAt(c, plan, k), W = wholeOf(P), r = plan.rects(k), keep = (c.motions[k]?.touched ?? []).map((id) => r[id]).filter(Boolean);
  const free = placeWords(c, plan, k, W);
  let best = cam, bestCost = was;
  for (const [id, x] of free) {
    if (!x.hot || x.s.cost > 0 || within(cam, x.s.box)) continue;
    const need = [...keep, { x: x.s.box.x - 4, y: x.s.box.y - 4, w: x.s.box.w + 8, h: x.s.box.h + 8 }], u = union(need)!;
    if (u.w > cam.w + 0.5 || u.h > cam.h + 0.5) continue;
    const cx = Math.max(W.x, Math.min(W.x + W.w - cam.w, Math.min(u.x, Math.max(cam.x, u.x + u.w - cam.w))));
    const cy = Math.max(W.y, Math.min(W.y + W.h - cam.h, Math.min(u.y, Math.max(cam.y, u.y + u.h - cam.h))));
    const moved = { ...cam, x: cx, y: cy }; if (!need.every((q) => within(moved, q))) continue;
    const pl = placeWords(c, plan, k, moved), n = hotCost(pl); if (n < bestCost && pl.get(id)!.s.cost === 0) { best = moved; bestCost = n; }
  }
  return best;
}
// ------------------------------------------------------------------ the drawing of one plan at one moment
/** what the writer's camera shows of a piece at one moment: its place (a pale name at the edge stands elsewhere), its strength, and
 *  how it stands to the edge of a view at rest: `rest` is inView there (a word may rest near the edge), and `cut` how far it may be seen
 *  although the edge cuts it (1 where a frame at rest cuts it too, 0 where only a glide does) */
type AimBit = { p: Prim | null; o: number; rest: number; cut: number };
/** the drawing on screen in the middle of a glide: a step asked for now goes on from here (as the camera goes on from its place) */
export type AimShown = { bits: Map<string, AimBit[]>; rels: Map<string, number>; /** how far `focus` alone makes a line quiet, and its words */ quiet?: Map<string, { line: number; words: number }> };
/** how whole words are in a moving view, 1 to 0: they fade before the edge reaches them. A side of the view that is the end of the
 *  picture cuts nothing */
export function inView(b: Rect, view: Rect, whole: Rect): number {
  const far = view.w * SHADE;
  const side = (room: number, beyond: number) => (beyond <= 0.5 ? 1 : clamp01(room / Math.min(far, beyond)));
  return Math.min(side(b.x - view.x, view.x - whole.x), side(view.x + view.w - b.x - b.w, whole.x + whole.w - view.x - view.w),
    side(b.y - view.y, view.y - whole.y), side(view.y + view.h - b.y - b.h, whole.y + whole.h - view.y - view.h));
}
type DrawProps = { shown?: { from: AimShown | null; now: AimShown | null }; c: Compiled; plan: Plan; from: number; to: number; t: number; cam: Rect; still: boolean; camA?: Rect; camB?: Rect; active?: boolean; svgRef?: React.Ref<SVGSVGElement>; handlers?: Record<string, unknown> };
export function Draw({ c, plan, from, to, t, cam, still, camA, camB, active, svgRef, handlers, shown }: DrawProps) {
  const m = modelAt(c, to), P = planAt(c, plan, to);
  const pal: Pal = (role) => (role ? m.roles[role]?.colour ?? (/^c[0-8](>c[1-8])?$/.test(role) ? +role.slice(1, 2) : 0) : 0);
  const roleOf = (id?: Id) => (id && m.things[id] ? m.things[id].role : null);
  const grounds = new Map<Id, Fill>(frameOf(plan, to).flatMap((p): [Id, Fill][] => (p.k === "box" && p.id && p.shape !== "text" ? [[p.id, p.tone && p.tone !== "off" ? "tone" : pal(p.role)]] : [])));
  /** the fill a thing's words stand on: its own box, else the box that holds it */
  const fillAt = (id?: Id): Fill => { for (let x = id && (m.things[id] ? id : id.split(".")[0]), i = 0; x && i < 32; x = m.things[x]?.parent ?? undefined, i++) { const g = grounds.get(x); if (g !== undefined) return g; } return 0; };
  const A = sceneOf(c, from) === sceneOf(c, to) ? frameOf(plan, from) : [], B = frameOf(plan, to);
  const mo = c.motions[to], forward = to === from + 1 && !still;
  // pass 21c: a step whose dots travel while its frame changes: the frame first (what appears is in), then the dots
  const sc = forward ? stepTiming(c, plan, from, to).scene : 1, tScene = sc < 1 ? clamp01(t / sc) : t, tMove = sc < 1 ? clamp01((t - sc) / (1 - sc)) : t;
  const mFrom = modelAt(c, from), drawn = tweenFrames(A, B, still ? 1 : t, sc, (p) => p.k !== "path" && "id" in p && !!p.id && !!mFrom.things[p.id as string], plan.phone, (id) => (forward ? marksWhen(c, to, id, sc) : 0.5));
  // the writer's camera: what the step does not talk about is pale, and comes back as the camera leaves
  const boxOf = (p: Prim): Rect | null => (p.k === "text" ? textBox(p, plan.phone) : p.k === "chip" ? { x: p.x, y: p.y, w: atSizes(plan.phone, () => chipW(p.words)), h: CHIP_H } : null);
  const onA = t >= 1 || from === to ? null : focusOf(c, from), onB = focusOf(c, to); // what is in focus (`focus a, b`)
  const aimA = paler(still || t >= 1 || from === to ? null : strengthOf(c, plan, from, camA ?? cam, wholeOf(planAt(c, plan, from)), A, boxOf), onA), aimB = paler(still ? null : strengthOf(c, plan, to, camB ?? cam, wholeOf(P), B, boxOf), onB);
  const mix = (a: number, b: number) => lerp(a, b, t >= 1 ? 1 : ease(clamp01(t / sc)));
  const gliding = !still && t < 1 && from !== to, was = gliding ? shown?.from ?? null : null, aiming = !!(aimA || aimB || was);
  const now: AimShown | null = aiming && gliding ? { bits: new Map(), rels: new Map() } : null; if (shown) shown.now = now;
  const wholeA = wholeOf(planAt(c, plan, from)), wholeB = wholeOf(P);
  // words the frame at rest cuts too (a box larger than the stage) stay as they were there; only the glide's own cuts fade
  const standing = (p: Prim, o: number, view: Rect, W: Rect) => { const b = boxOf(p), v = b ? inView(b, view, W) : 1; return v > 0.05 ? { rest: v, cut: 0 } : { rest: 1, cut: o > 0.05 ? 1 : 0 }; };
  const leave = 1 - clamp01(t * 4), arrive = clamp01(t * 4 - 3);
  if (aiming) for (let i = drawn.length - 1; i >= 0; i--) {
    const d = drawn[i], plain = baseKey(d.key);
    const pA = d.of?.a ?? d.p, pB = d.of?.b ?? d.p, later = d.of?.first === false; // a pale name is drawn once, for the first of its lines
    let nameA = aimA?.name(pA) ?? null, nameB = aimB?.name(pB) ?? null, oA = aimA?.of(pA) ?? 1, oB = aimB?.of(pB) ?? 1;
    if (later && nameA) { nameA = null; oA = 0; } if (later && nameB) { nameB = null; oB = 0; }
    const end = gliding ? standing(nameB ?? d.p, oB, camB ?? cam, wholeB) : { rest: 1, cut: 1 }, fresh = d.side === "in"; // a piece that comes in this step was nowhere before
    const before: AimBit[] = !gliding ? [] : fresh ? [{ p: nameB, o: oB, rest: end.rest, cut: 0 }] : was?.bits.get(d.key) ?? was?.bits.get(plain) ?? [{ p: nameA, o: oA, ...standing(nameA ?? d.p, oA, camA ?? cam, wholeA) }];
    // the same words in the same place go from strength to strength; a name that stands elsewhere fades out there and in here
    const same = (p: Prim | null) => (!p && !nameB) || (!!p && !!nameB && p.k === "text" && nameB.k === "text" && p.lines.join() === nameB.lines.join() && Math.abs(p.x - nameB.x) < 0.5 && Math.abs(p.y - nameB.y) < 0.5);
    const at = before.findIndex((b) => same(b.p)), bits: AimBit[] = before.map((b, j) => ({ p: j === at ? nameB : b.p, o: mix(b.o, j === at ? oB : 0), rest: j === at ? lerp(b.rest, end.rest, clamp01(t)) : b.rest, cut: Math.max(b.cut * leave, j === at ? end.cut * arrive : 0) }));
    if (at < 0) bits.push({ p: nameB, o: mix(0, oB), rest: end.rest, cut: end.cut * arrive });
    if (!gliding) bits[bits.length - 1].o = oB;
    const seen = bits.map((b) => ({ ...b, o: b.o * d.o })); // as seen: a piece that was still coming in goes on from there
    now?.bits.set(d.key, seen); if (d.side !== "out" && (plain === d.key || !now?.bits.has(plain))) now?.bits.set(plain, seen); // (the next glide knows a box's words by their own key)
    const main = at < 0 ? bits.length - 1 : at;
    drawn.splice(i, 1, ...bits.map((b, j) => {
      const p = b.p ?? d.p, box = gliding ? boxOf(p) : null;
      return { p, o: d.o * b.o * (box ? Math.max(b.cut, clamp01(inView(box, cam, wholeB) / b.rest)) : 1), key: j === main ? d.key : `${d.key}~aim${j}` };
    }));
  }
  const rels = new Map<string, number>(); // how strongly each line is drawn
  if (aiming) for (const id of Object.keys(m.relations)) rels.set(id, gliding ? mix(was?.rels.get(id) ?? aimA?.rel(id) ?? 1, aimB?.rel(id) ?? 1) : aimB?.rel(id) ?? 1);
  const quiet = new Map<string, { line: number; words: number }>();
  if (onA || onB || was?.quiet?.size) for (const id of Object.keys(m.relations)) { const b = { line: onB?.rel(id) ?? 1, words: onB?.words(id) ?? 1 }, a = was?.quiet?.get(id) ?? (gliding ? { line: onA?.rel(id) ?? 1, words: onA?.words(id) ?? 1 } : b); quiet.set(id, gliding ? { line: mix(a.line, b.line), words: mix(a.words, b.words) } : b); }
  if (now) { now.rels = rels; if (quiet.size) now.quiet = quiet; }
  const relO = (id: string) => rels.get(id) ?? 1;
  const drawnO = new Map(drawn.map((d) => [d.key, d.o]));
  const events: Event[] = mo?.events ?? [];
  const lit = new Set<string>(); for (const e of events) if (e.k === "light") for (const id of e.ids) lit.add(id);
  // a title cut with an ellipsis keeps its whole words as a tip (the model holds them)
  const tipOf = (p: Prim): string | undefined => { if (p.k !== "text" || !p.id || !p.key.endsWith(":title") || !/…$/.test(p.lines[p.lines.length - 1] ?? "")) return undefined; return m.things[p.id]?.title || undefined; };
  const rects = plan.rects(to);
  const things = Object.values(rects);
  // pass 21 (place): the containers (a group, a card that holds cards): words may sit wholly inside one; any other thing is in the way
  // place r2: so may a container's own parts (a hash table's buckets h.2 / h.b2: rects of the table, not things), as before
  // pass 21 (the hash table's "find o-3380" on and360 straddled two buckets once the bucket it sat in counted as a thing)
  const holds = new Set(Object.entries(rects).flatMap(([id, r]) => (m.things[id]?.container || (!m.things[id] && m.things[id.split(".")[0]]?.container) ? [r] : []))), open = (r: Rect) => holds.has(r);
  const beats = Math.max(1, mo?.beats ?? 1);
  const local = (beat: number) => clamp01(tMove * beats - beat);
  const paths = new Map<string, Prim & { k: "path" }>(); for (const p of B) if (p.k === "path") paths.set(p.key, p);

  // the lines' own words (setup labels) and this step's words on its lines, off the lines
  const labels: React.ReactNode[] = [];
  const wordBoxes = B.flatMap((q) => q.k === "text" ? [textBox(q, plan.phone)] : q.k === "chip" ? [{ x: q.x, y: q.y, w: atSizes(plan.phone, () => chipW(q.words)), h: CHIP_H }] : []);
  const placedLabels: Rect[] = [];
  // pass 21b r3: a lit card's ring (Shape: 4 px outside it, a 2 px stroke) is an outline the words keep clear of too (the parcel's
  // "load" sat 1.45 px from the lit van's ring)
  const rings = B.flatMap((q) => (q.k === "box" && q.id && lit.has(q.id) && !q.container && !has(q.cls, /(^|\s)eng-noring(\s|$)/) ? [{ x: q.rect.x - 4, y: q.rect.y - 4, w: q.rect.w + 8, h: q.rect.h + 8 }] : []));
  // what the reader sees: the camera's view within the scene (words placed outside it are cut on a phone)
  const placed = placeWords(c, plan, to, cam);
  // while the writer's camera glides, what a step says stands where it will rest (the view comes to it), not at a place by the moving edge
  const rested = now && camB ? placedAt(c, plan, to, camB) : null;
  const W0 = wholeOf(P), bound = { x: Math.max(W0.x, cam.x), y: Math.max(W0.y, cam.y), w: Math.min(W0.x + W0.w, cam.x + cam.w) - Math.max(W0.x, cam.x), h: Math.min(W0.y + W0.h, cam.y + cam.h) - Math.max(W0.y, cam.y) };
  const held = heldAt(c, to), heldWas = heldAt(c, from), said = new Map<string, string>(), saidRole = new Map<string, string | null>(), hush = new Set(events.flatMap((e) => (e.k === "send" && e.quiet ? [e.rel] : [])));
  const saidBeat = new Map<string, number>();
  for (const e of events) if (e.k === "send" && e.words) { said.set(e.rel, e.words); saidRole.set(e.rel, e.role ?? null); saidBeat.set(e.rel, Math.min(saidBeat.get(e.rel) ?? Infinity, e.beat)); }
  for (const rel of Object.values(m.relations)) {
    const p = paths.get(`rel:${rel.id}`); if (!p || has(p.cls, /(^|\s)eng-(words-own|inside-closed)(\s|$)/)) continue;
    const words = wordsAt(held, said, rel); if (!words) continue;
    const hot = said.has(rel.id) && held?.said.has(rel.id) !== false && !hush.has(rel.id), { s, rows } = (hot ? rested?.get(rel.id) : null) ?? placed.get(rel.id)!;
    placedLabels.push(s.box);
    // (pass 21c: a line's words are never more in than their line: a new line's words fade in with it; in a step whose frame
    // goes first, what its sends say is in with the frame, before the dots)
    // (and on a line that was there, what the send says is in before its dot leaves: the dot starts at .1 of its beat)
    const were = c.motions[from]?.events.find((q) => q.k === "send" && q.rel === rel.id && q.words), stays = A.length > 0 && A.some((q) => q.key === p.key) && words === (heldWas ? heldWas.rest.get(rel.id) : (were?.k === "send" && were.words) || mFrom.relations[rel.id]?.label);
    const o = Math.min(hot && forward && !stays ? (sc < 1 ? ease(clamp01((tScene - 0.35) / 0.65)) : ease(clamp01(local(saidBeat.get(rel.id) ?? 0) / 0.1))) : 1, drawnO.get(p.key) ?? 1, relO(rel.id) * (!now ? 1 : hot && camB ? clamp01(inView(s.box, cam, W0) / Math.max(0.05, inView(s.box, camB, W0))) : inView(s.box, cam, W0)));
    const at = quiet.get(rel.id), hush1 = at && at.words < 1 ? at : null; // in focus's quiet the chip goes as pale as its line, its words only as far as they can be read
    const text = <text key={`lbl:${rel.id}`} data-key={`lbl:${rel.id}`} x={s.x} y={s.y} textAnchor={s.anchor} {...atomsOf({ ...fontStyle("sub", plan.phone), fill: hot ? INK : MUTED, ...(hot ? { fontWeight: 600 } : {}), opacity: hush1 ? Math.min(1, (o / hush1.line) * hush1.words) : o < 1 && !hot ? o : undefined }, `stg-t stg-f-sub${hot ? " eng-said" : ""}`)}>{rows.length === 1 ? words : rows.map((row, i) => <tspan key={i} x={s.x} dy={i ? LINE_H.sub : 0}>{row}{i < rows.length - 1 ? " " : ""}</tspan>)}</text>;
    // a line's words sit in a chip beside it (the old stage's rounded label); what a send carries this step is in the
    // send's colour (the old stage's message chip)
    const n = hot ? pal((saidRole.get(rel.id) ?? rel.role) || null) : 0, b = s.box;
    const fill = !hot ? "var(--lk-surface, var(--surface))" : n > 0 ? softOf(n) : "var(--lk-tint-acc, var(--acc-softer, var(--acc-soft)))";
    const edge = !hot ? "var(--lk-hairline-2, var(--line))" : n > 0 ? lineOf(n) : "color-mix(in srgb, var(--acc) 45%, var(--line))";
    labels.push(<g key={`pill:${rel.id}`} data-key={`pill:${rel.id}`} {...atomsOf({ opacity: !hush1 && o < 1 ? o : undefined }, hot ? "eng-msg" : "eng-lbl")}>
      <rect x={q2(b.x)} y={q2(b.y)} width={q2(b.w)} height={q2(b.h)} rx={q2(b.h / 2)} {...atomsOf({ fill, stroke: edge, strokeWidth: 1, ...(hush1 ? { opacity: o } : {}) })} />
      {text}
    </g>);
  }
  // events in motion: a dot along the line, a lost one (a cross, a fade), a stream; speech
  const fx: React.ReactNode[] = [];
  const speechBoxes: Rect[] = [];
  const whole = wholeOf(P), blockers = things;
  const words = [...wordBoxes, ...placedLabels];
  // pass 19: the lines of this frame as points, so a say's bubble can keep off them (it is opaque: a line under it looks cut)
  const wires: Pt[][] = []; for (const p of paths.values()) if (p.key.startsWith("rel:")) wires.push(curvePoints(p.d));
  type Round = { blockers: Rect[]; open: (r: Rect) => boolean; words: Rect[]; wires: Pt[][]; bound: Rect };
  /** what stands round the bubbles of another step at rest */
  const round = (k: number, view: Rect): Round => {
    const mk = modelAt(c, k), R = plan.rects(k), F = frameOf(plan, k), W = wholeOf(planAt(c, plan, k)), x = Math.max(W.x, view.x), y = Math.max(W.y, view.y);
    const inside = new Set(Object.entries(R).flatMap(([id, r]) => (mk.things[id]?.container || (!mk.things[id] && mk.things[id.split(".")[0]]?.container) ? [r] : [])));
    return { blockers: Object.values(R), open: (r) => inside.has(r), words: [...F.flatMap((q) => boxOf(q) ?? []), ...[...(view === camA ? placedAt : placeWords)(c, plan, k, view).values()].map((q) => q.s.box)],
      wires: F.flatMap((q) => (q.k === "path" && q.key.startsWith("rel:") ? [curvePoints(q.d)] : [])), bound: { x, y, w: Math.min(W.x + W.w, view.x + view.w) - x, h: Math.min(W.y + W.h, view.y + view.h) - y } };
  };
  const sayPlace = (e: Extract<Event, { k: "say" }>, r: Rect, { blockers, open, words, wires, bound }: Round): Rect & { lines: string[] } => {
    const wiresThrough = (b: { x: number; y: number; w: number; h: number }) => wires.reduce((n, pts) => {
      for (let j = 1; j < pts.length; j++) { const { x: x0, y: y0 } = pts[j - 1], { x: x1, y: y1 } = pts[j], L = Math.hypot(x1 - x0, y1 - y0), k = Math.max(1, Math.ceil(L / 4)); for (let u = 0; u <= k; u++) { const x = x0 + ((x1 - x0) * u) / k, y = y0 + ((y1 - y0) * u) / k; if (x > b.x - 2 && x < b.x + b.w + 2 && y > b.y - 2 && y < b.y + b.h + 2) return n + 1; } }
      return n;
    }, 0);
    // the words on one line (two when long), else wrapped narrower when that finds a free spot the wide one does not
    const said = plainOf(e.words), forms = [said.length > 34 ? splitWords(said, 30) : [said]];
    if (said.length > 12) forms.push(splitWords(said, Math.ceil(said.length / 2) + 2));
    // pass 21 (mesh): and in three lines, narrower still (a phone's "retries twice on failure" fits past node 1's edge only so)
    if (said.length > 20) forms.push(splitWords(said, Math.ceil(said.length / 3) + 2));
    // (round 3: and as narrow as its longest word, for a phone whose view leaves a gap only just wider than that)
    const longest = Math.max(...said.split(" ").map((x) => x.length));
    if (said.length > 20 && longest < Math.ceil(said.length / 3) + 2) forms.push(splitWords(said, longest));
    let lines = forms[0], w = 0, h = 0, bx = 0, by = 0, bestAll = Infinity;
    for (const ls of forms) {
    w = Math.ceil(Math.max(...ls.map((l) => poppinsAt(l, "sub", plan.phone)))) + 18; h = ls.length * LINE_H.sub + 10;
    // the side the author asked for first, then above, right, below, left; above and below may slide along the thing; the
    // first that covers no thing and no word (else the one that covers least)
    const spot = (sd: string) => { const [side, sh] = sd.split(":"), dx = (+sh || 0) * w; return side === "right" ? { x: r.x + r.w + 10, y: r.y + r.h / 2 - h / 2 } : side === "left" ? { x: r.x - 10 - w, y: r.y + r.h / 2 - h / 2 } : side === "below" ? { x: r.x + r.w / 2 - w / 2 + dx, y: r.y + r.h + 10 } : { x: r.x + r.w / 2 - w / 2 + dx, y: r.y - h - 10 }; };
    const base = ["above", "right", "below", "left"], first = e.side ? [e.side] : [];
    const sides = [...first, ...base.filter((x) => x !== e.side), ...[0.15, -0.15, 0.3, -0.3, 0.45, -0.45].flatMap((d) => [`above:${d}`, `below:${d}`])];
    // pass 21 (place): a container is excused only when it holds the whole bubble; its border crossed (the van's "ready" on the
    // road group's edge: the thing's own holder was left out whole) costs as any big thing's does
    // (round 3: the bubble keeps SAY_CLEAR px off every outline and word: flush against the node's border it read as touching it)
    const cost = (q: { x: number; y: number }) => { const b = { x: q.x - SAY_CLEAR, y: q.y - SAY_CLEAR, w: w + 2 * SAY_CLEAR, h: h + 2 * SAY_CLEAR }; return (q.y < bound.y || q.x < bound.x || q.x + w > bound.x + bound.w || q.y + h > bound.y + bound.h ? 50 : 0) + blockers.reduce((n, x) => (x !== r && !(within(x, b) && open(x)) && overlapR(b, x) ? n + (x.w * x.h > 6 * w * h ? 0.4 : 1) : n), 0) + words.filter((x) => overlapR(b, x)).length * 3 + wiresThrough(b) * 2; };
    let best = spot(sides[0]), bc = cost(best);
    for (const sd of sides.slice(1)) { if (bc === 0) break; const q = spot(sd), k2 = cost(q); if (k2 < bc) { bc = k2; best = q; } }
    // pass 21 (place): then just outside each container that holds the thing (over, under, beside it): on a desktop the road
    // group's van had a line under it and the group's border on every other side
    for (const x of blockers) { if (bc === 0) break; if (x === r || !within(x, r) || !open(x)) continue;
      for (const q of [{ x: r.x + r.w / 2 - w / 2, y: x.y - h - 6 }, { x: r.x + r.w / 2 - w / 2, y: x.y + x.h + 6 }, { x: x.x + x.w + 8, y: r.y + r.h / 2 - h / 2 }, { x: x.x - 8 - w, y: r.y + r.h / 2 - h / 2 }]) { const k2 = cost(q); if (k2 < bc) { bc = k2; best = q; } } }
    // pass 21 (mesh): when no side is clear, a wider ring: every spot on a 6 px grid whose bubble is within 60 px of the thing;
    // the clearest wins, then the nearest. On a phone a say by a thing deep in a pod in a node had no clear side (the pod's
    // and the node's borders all round it) though the room just past the node was free
    if (bc > 0) {
      const gap = (q: { x: number; y: number }) => Math.hypot(Math.max(r.x - (q.x + w), 0, q.x - (r.x + r.w)), Math.max(r.y - (q.y + h), 0, q.y - (r.y + r.h)));
      let bd = gap(best);
      // (round 2: and every spot flush against an outline or the view's edge: a 6 px grid stepped over a gap one bubble wide,
      // 66 px beside node 1 for a 65 px bubble on a 327 px phone)
      const grid = (lo: number, hi: number, size: number, edges: number[]) => [...new Set([...Array.from({ length: Math.floor((hi - lo) / 6) + 1 }, (_, i) => lo + i * 6), ...edges.flatMap((v) => [v + SAY_CLEAR + 1, v - size - SAY_CLEAR - 1]).filter((v) => v >= lo && v <= hi)])];
      const ys = grid(r.y - h - 60, r.y + r.h + 60, h, [bound.y - 2, bound.y + bound.h + 2, ...blockers.flatMap((o) => [o.y, o.y + o.h])]);
      const xs = grid(r.x - w - 60, r.x + r.w + 60, w, [bound.x - 2, bound.x + bound.w + 2, ...blockers.flatMap((o) => [o.x, o.x + o.w])]);
      for (const y of ys) for (const x of xs) {
        const q = { x, y }, d = gap(q); if (d > 60 || d < 4) continue;
        const k2 = cost(q); if (k2 < bc - 0.05 || (Math.abs(k2 - bc) <= 0.05 && d < bd)) { bc = k2; best = q; bd = d; }
      }
    }
    // (pass 21: a clear spot always beats one that is not, however small the difference in cost)
    if (bc < bestAll - 0.5 || (bc === 0 && bestAll > 0)) { bestAll = bc; lines = ls; bx = best.x; by = best.y; }
    if (bestAll === 0) break;
    }
    w = Math.ceil(Math.max(...lines.map((l) => poppinsAt(l, "sub", plan.phone)))) + 18; h = lines.length * LINE_H.sub + 10;
    return { lines, x: bx, y: by, w, h };
  };
  for (const [i, e] of events.entries()) {
    if (e.k === "send") {
      if (e.quiet) continue; // a quiet line carries no dot
      const p = paths.get(`rel:${e.rel}`); if (!p) continue;
      let pts = curvePoints(p.d); const rel = m.relations[e.rel];
      const back = p.arrow === "both" || (p.arrow === "end" && !(rel && e.from === rel.to && e.from !== rel.from)) ? HEAD_ROOM : 0; // eng-polish: the end that has a head
      if (rel && e.from === rel.to && e.from !== rel.from) pts = [...pts].reverse();
      const col = wireOf(pal(e.role ?? rel?.role ?? null));
      // A travelling dot is the send token, not an endpoint marker. Once it arrives, a headed connector stands on
      // its own (including reduced-motion stills); a headless token send may rest in the clear, away from words.
      const atRest = !forward || t >= 1;
      if (atRest && e.style !== "lost") { if (e.style === "token" && !back) { const q = polyAt(pts, 1); if (restsOnWords(q, wordBoxes, placedLabels, B)) continue; fx.push(<circle key={`fx${i}`} cx={q.x} cy={q.y} r={4.2} {...atomsOf({ fill: col }, "eng-dot eng-rest")} />); } continue; }
      const tb = atRest ? 1 : local(e.beat);
      if (e.style === "stream") {
        for (let j = 0; j < 3; j++) { const ph = (tb * 1.6 + j / 3) % 1; const q = polyAt(pts, ph, back); fx.push(<circle key={`fx${i}.${j}`} data-key={`dot:${e.rel}`} cx={q.x} cy={q.y} r={3.4} {...atomsOf({ fill: col, opacity: tb > 0 && tb < 1 ? 0.9 : 0 }, "eng-dot")} />); }
      } else if (e.style === "lost") {
        const stop = 0.6, run = clamp01(tb / 0.6), q = polyAt(pts, run * stop), gone = clamp01((tb - 0.6) / 0.4);
        fx.push(<circle key={`fx${i}`} data-key={`dot:${e.rel}`} cx={q.x} cy={q.y + gone * 6} r={4.2} {...atomsOf({ fill: gone ? "var(--bad)" : col, opacity: tb > 0 ? 1 - gone : 0 }, "eng-dot")} />);
        if (gone > 0) fx.push(<path key={`fx${i}x`} d={`M${q.x - 6} ${q.y - 6}L${q.x + 6} ${q.y + 6}M${q.x + 6} ${q.y - 6}L${q.x - 6} ${q.y + 6}`} {...atomsOf({ stroke: "var(--bad)", strokeWidth: 2.4, strokeLinecap: "round", fill: "none", opacity: 1 - gone * 0.6 }, "eng-lost")} />);
      } else {
        const run = clamp01((tb - 0.1) / 0.8), q = polyAt(pts, ease(run), back);
        fx.push(<circle key={`fx${i}`} data-key={`dot:${e.rel}`} cx={q.x} cy={q.y} r={4.2} {...atomsOf({ fill: col, opacity: run > 0 && run < 1 ? 1 : 0 }, "eng-dot")} />);
      }
    } else if (e.k === "say") {
      const r = rects[e.id]; if (!r || plan.words === "own") continue; // the stage's layout draws its says itself
      const at = sayPlace(e, r, { blockers, open, words, wires, bound }), { lines, w, h } = at; let { x: bx, y: by } = at;
      // the same words said by the same thing in the step before: the bubble stays (and glides where its place changed)
      const stays = forward && A.length > 0 && (c.motions[from]?.events ?? []).some((q) => q.k === "say" && q.id === e.id && q.words === e.words);
      if (stays) { const r0 = plan.rects(from)[e.id], q = r0 && sayPlace(e, r0, round(from, camA ?? cam)); if (q) { bx = lerp(q.x, bx, ease(tScene)); by = lerp(q.y, by, ease(tScene)); } }
      const runs = runsOfLines(e.words, lines);
      const o = forward && !stays ? ease(clamp01((local(e.beat) - 0.2) / 0.5)) : 1, n = pal(e.role ?? roleOf(e.id));
      // pass 21c (STATE): a say by a toned thing is edged in its tone, as its thing is ("hit" by a cache marked good is green, not the cache's red-orange)
      const toned = B.find((q): q is Extract<Prim, { k: "box" }> => q.k === "box" && q.id === e.id)?.tone, sayTone = toned && toned !== "off" ? toned : null;
      speechBoxes.push({ x: bx, y: by, w, h });
      fx.push(
        <g key={`say${i}`} data-key={`say:${e.id}`} {...atomsOf({ opacity: o < 1 ? o : undefined }, "eng-say")}>
          <rect x={q2(bx)} y={q2(by)} width={q2(w)} height={q2(h)} rx={8} {...atomsOf({ fill: "var(--surface)", stroke: sayTone ? lineOf(0, sayTone) : n ? lineOf(n) : "var(--line-2)", strokeWidth: 1.2 })} />
          <text x={bx + 8} y={by + 5 + LINE_H.sub - 4} {...atomsOf({ ...fontStyle("sub", plan.phone), fill: INK }, "stg-t stg-f-sub")}>{lines.map((l, k) => <tspan key={k} x={bx + 8} dy={k ? LINE_H.sub : 0}>{runs[k].map((r, j) => <Run key={j} r={r} />)}</tspan>)}</text>
        </g>,
      );
    }
  }
  const view = stageView(c, plan, viewOf(plan)), fitted = cam.x <= whole.x + 0.5 && cam.y <= whole.y + 0.5 && cam.x + cam.w >= whole.x + whole.w - 0.5 && cam.y + cam.h >= whole.y + whole.h - 0.5 || Object.values(rects).every((r) => within(cam, r) || within(padR(cam, BORDER_CUT), r)); // every thing in view: no shaded edge
  // phonecam: nor when the view cuts only a thing's outer border (BORDER_CUT a side: the story frames things up to that much
  // wider than the stage centred, cutting borders, never words: format 55's cards, 358 on a 356 stage, were shaded over)
  const f = (n: number) => Math.round(n * 100) / 100;
  // each edge with more of the scene beyond it is shaded, with a small arrow (SPEC 6.8)
  const gid = "eng-sh-" + plan.width, sw = cam.w * 0.045, more = { l: cam.x > whole.x + 2, r: cam.x + cam.w < whole.x + whole.w - 2, t: cam.y > whole.y + 2, b: cam.y + cam.h < whole.y + whole.h - 2 };
  const hintWords: Rect[] = [];
  if (!fitted && (more.l || more.r)) {
    hintWords.push(...placedLabels, ...speechBoxes);
    for (const d of drawn) if (d.o > .02) {
      if (d.p.k === "text") {
        const p = d.p, b = textBox(p, plan.phone), w = Math.max(b.w, ...p.lines.map(l => poppinsAt(l, p.font, plan.phone)));
        hintWords.push({ ...b, x: p.anchor === "middle" ? p.x - w / 2 : p.anchor === "end" ? p.x - w : p.x, w });
      } else if (d.p.k === "chip") {
        const p = d.p;
        hintWords.push({ x: p.x, y: p.y, w: atSizes(plan.phone, () => chipW(p.words)), h: CHIP_H });
      }
    }
  }
  const ms = aimB && cam.w < view.w ? cam.w / view.w : 1; // the arrow keeps its size on the screen in a close view
  const leftX = cam.x + sw * .55, rightX = cam.x + cam.w - sw * .55;
  const leftY = !fitted && more.l ? edgeHintY(cam, leftX - 6, leftX, hintWords) : null;
  const rightY = !fitted && more.r ? edgeHintY(cam, rightX, rightX + 6, hintWords) : null;
  const shade = fitted ? null : (
    <g aria-hidden="true" {...atomsOf({ pointerEvents: "none" }, "eng-edges")}>
      <defs>{(["l", "r", "t", "b"] as const).map((s) => <linearGradient key={s} id={`${gid}-${s}`} x1={s === "r" ? 1 : 0} x2={s === "l" ? 1 : 0} y1={s === "b" ? 1 : 0} y2={s === "t" ? 1 : 0}><stop offset="0" {...atomsOf({ stopColor: "var(--lk-canvas, var(--surface))", stopOpacity: 0.95 })} /><stop offset="1" {...atomsOf({ stopColor: "var(--lk-canvas, var(--surface))", stopOpacity: 0 })} /></linearGradient>)}</defs>
      {more.l && <rect x={cam.x} y={cam.y} width={sw} height={cam.h} fill={`url(#${gid}-l)`} />}
      {more.r && <rect x={cam.x + cam.w - sw} y={cam.y} width={sw} height={cam.h} fill={`url(#${gid}-r)`} />}
      {more.t && <rect x={cam.x} y={cam.y} width={cam.w} height={sw} fill={`url(#${gid}-t)`} />}
      {more.b && <rect x={cam.x} y={cam.y + cam.h - sw} width={cam.w} height={sw} fill={`url(#${gid}-b)`} />}
      {leftY !== null && <path d={`M${leftX} ${leftY - 6 * ms}l${-6 * ms} ${6 * ms} ${6 * ms} ${6 * ms}`} {...atomsOf(MORE)} />}
      {rightY !== null && <path d={`M${rightX} ${rightY - 6 * ms}l${6 * ms} ${6 * ms}${-6 * ms} ${6 * ms}`} {...atomsOf(MORE)} />}
    </g>
  );
  // eng-polish (v0.7.0 149ccb8): a container whose heading the view cuts keeps it just inside the view's edge, in its container, off every word and thing
  // eng-sweep: the rides are worked out for the view they are asked for; while the story's camera glides they are blended from the view the step started in to the one it ends in
  // (a heading that rides in one view and sits at home in the next used to fly across and back inside one step: "node 1" 190 px, format 53)
  const ridesAt = (cam: Rect, on: boolean): Map<string, { dx: number; dy: number }> => {
  const rides = new Map<string, { dx: number; dy: number }>();
  if (on) {
    const items: RideItem[] = [], heads = new Set<string>(), avoid: { key: number | null; r: Rect }[] = [];
    const keyOf = new Map<string, number>(); let kn = 1; const keyFor = (id: string) => { let q = keyOf.get(id); if (!q) keyOf.set(id, (q = kn++)); return q; };
    const depthOf = (id: string) => { let d = 0; for (let p = m.things[id]?.parent; p && d < 20; p = m.things[p]?.parent) d++; return d; };
    for (const d of drawn) if (d.p.k === "text" && d.p.id && d.p.key === `t:${d.p.id}:title` && m.things[d.p.id]?.container && rects[d.p.id] && d.o > 0.02) {
      heads.add(d.p.key); items.push({ key: keyFor(d.p.id), depth: depthOf(d.p.id), r: rects[d.p.id], head: textBox(d.p, plan.phone) });
    }
    for (const d of drawn) {
      if (d.p.k === "text" && !heads.has(d.p.key)) avoid.push({ key: null, r: textBox(d.p, plan.phone) });
      else if (d.p.k === "text") avoid.push({ key: keyFor(d.p.id!), r: textBox(d.p, plan.phone) });
    }
    for (const [id, r] of Object.entries(rects)) if (!m.things[id]?.container) avoid.push({ key: keyFor(id), r });
    for (const [key, v] of rideHeads(items, avoid, cam, view.w / cam.w)) { const id = [...keyOf].find(([, q]) => q === key)?.[0]; if (id) rides.set(`t:${id}:title`, v); }
  }
  return rides;
  };
  const rides = camA && camB && !still && t < 1
    ? (() => {
      const a = ridesAt(camA, camA.w > 0 && camA.h > 0), b = ridesAt(camB, camB.w > 0 && camB.h > 0), te = glide(c, plan, from, to, t), out = new Map<string, { dx: number; dy: number }>();
      for (const k of new Set([...a.keys(), ...b.keys()])) { const p = a.get(k) ?? { dx: 0, dy: 0 }, q = b.get(k) ?? { dx: 0, dy: 0 }; out.set(k, { dx: lerp(p.dx, q.dx, te), dy: lerp(p.dy, q.dy, te) }); }
      return out;
    })()
    : ridesAt(cam, !still && cam.w > 0 && cam.h > 0 || still && !fitted);
  // eng-polish (v0.7.0 8ded128): accent words this step brings (not in the step before) count as lit for the phone's step scroll
  const before = new Set(A.map((q) => q.key));
  const fresh = (p: Prim) => A.length > 0 && p.k === "text" && p.ink === "tone" && p.tone === "accent" && !before.has(p.key);
  const rode = (p: Prim): Prim => { const v = p.k === "text" ? rides.get(p.key) : undefined; const q = v && p.k === "text" ? { ...p, x: p.x + v.dx, y: p.y + v.dy, cls: join(p.cls, "eng-ride") } : p; return fresh(q) ? { ...q, cls: join((q as { cls?: string }).cls, "eng-fresh") } as Prim : q; };
  return (
    <svg ref={svgRef} className={plan.phone ? "stg-svg stg-phone eng-svg" : "stg-svg eng-svg"} viewBox={`${f(cam.x)} ${f(cam.y)} ${f(cam.w)} ${f(cam.h)}`} width={view.w} height={view.h} role="img" aria-hidden="true" data-step={to}
      style={{ width: `max(100%, min(${Math.ceil(view.w)}px, 100% + 4px))`, maxWidth: "none", marginLeft: `calc((100% - max(100%, min(${Math.ceil(view.w)}px, 100% + 4px))) / 2)`, aspectRatio: `${view.w} / ${view.h}`, overflow: fitted ? "visible" : "hidden", outline: active ? "2px solid var(--acc)" : undefined, outlineOffset: active ? 2 : undefined, borderRadius: 6, cursor: still ? undefined : "grab", touchAction: active ? "none" : "auto" }} {...(handlers as object)}>
      {drawn.map((d) => <Shape key={d.key} p={rode(d.p)} o={d.o} pal={pal} roleOf={roleOf} fillAt={fillAt} phone={plan.phone} tip={tipOf(d.p)} lit={!!d.p.k && "id" in d.p && !!d.p.id && lit.has(d.p.id as string)} />)}
      {labels}
      {fx}
      {shade}
    </svg>
  );
}
const overlapR = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
/** the box a text primitive's words take (measured: the stage's own widths) */
export function textBox(q: Prim & { k: "text" }, phone: boolean): Rect {
  const fun = funnelWordBox(q); if (fun) return fun;
  const w = Math.max(0, ...q.lines.map((l) => measureAt(l, q.font, phone))), pitch = LINE_H[q.font] ?? 16, top = q.y - pitch + 4;
  return { x: q.anchor === "middle" ? q.x - w / 2 : q.anchor === "end" ? q.x - w : q.x, y: top, w, h: q.lines.length * pitch };
}
/** Keep the viewport's hint at the middle unless words occupy that edge. Search
 * the free vertical gaps; if none fits, the edge fade still signals more content. */
function edgeHintY(cam: Rect, left: number, right: number, words: Rect[]): number | null {
  const lo = cam.y + 10, hi = cam.y + cam.h - 10, middle = (lo + hi) / 2;
  if (hi < lo) return null;
  // Six pixels around words, seven for the chevron's half height and stroke.
  const intervals = words.filter(b => left - 7 < b.x + b.w && right + 7 > b.x)
    .map(b => [Math.max(lo, b.y - 13), Math.min(hi, b.y + b.h + 13)])
    .filter(([a, b]) => a <= b).sort((a, b) => a[0] - b[0]);
  let start = lo, best: number | null = null, distance = Infinity;
  const gap = (a: number, b: number) => {
    if (a > b) return;
    const y = Math.max(a, Math.min(middle, b)), d = Math.abs(y - middle);
    if (d < distance) { distance = d; best = y; }
  };
  for (const [a, b] of intervals) { gap(start, a - 1); start = Math.max(start, b + 1); }
  gap(start, hi);
  return best;
}
function splitWords(s: string, n: number): string[] { const out: string[] = []; let cur = ""; for (const w of s.split(" ")) { if (cur && (cur + " " + w).length > n) { out.push(cur); cur = w; } else cur = cur ? cur + " " + w : w; } if (cur) out.push(cur); return out; }

// ------------------------------------------------------------------ timing
const PACE: Record<string, number> = { slow: 1.8, normal: 1, fast: 0.55 };
/** a step's motion length at speed 1: longer with a send or a move, each beat that long again */
export function stepMs(c: Compiled, k: number): number {
  const mo = c.motions[k]; if (!mo) return 850;
  if (mo.ms != null) return Math.max(PACE_MIN_MS, Math.min(PACE_MAX_MS, mo.ms)); // the writer's own time (pace 1.5s): the step's whole length
  const busy = mo.events.some((e) => e.k === "send") || mo.move.length > 0 || mo.values.length > 0;
  const fence = c.model.fence.pace && c.model.fence.pace !== "normal" ? c.model.fence.pace : null;
  return (busy ? 1500 : 850) * Math.max(1, mo.beats) * (PACE[mo.pace !== "normal" ? mo.pace : fence ?? "normal"] ?? 1);
}
/** pass 21c: how long the frame's own change takes first in a step whose dots travel (ms at speed 1, scaled by pace) */
export const SCENE_FIRST_MS = 700;
const geomOf = (p: Prim): string => p.k === "box" || p.k === "rect" ? JSON.stringify(p.rect) : p.k === "path" ? p.d : p.k === "text" || p.k === "chip" || p.k === "dot" ? `${p.x},${p.y}` : "";
/** pass 21c: a step's whole length (ms at speed 1) and the part of it its frame takes first. A step from k-1 to k whose dots
 * travel (a send, a token, a stream, a lost one) while its frame changes (a thing or a line comes or goes, or moves) gives the
 * frame SCENE_FIRST_MS first, then the dots run their usual time: what appears is in before a dot leaves (Kirin, the Desk row of
 * "cards inside cards": the dots ran on lines that faded in after them). The writer's own time (`pace 1.5s`) stays the whole
 * step, the frame takes at most .35 of it. Any other step: scene 1, stepMs, as before */
export function stepTiming(c: Compiled, plan: Plan | null, from: number, to: number): { ms: number; scene: number } {
  const base = stepMs(c, to), mo = c.motions[to];
  if (!plan || !mo || to !== from + 1 || !mo.events.some((e) => e.k === "send")) return { ms: base, scene: 1 };
  const A = sceneOf(c, from) === sceneOf(c, to) ? frameOf(plan, from) : [], B = frameOf(plan, to);
  const was = new Map(A.map((p) => [p.key, p]));
  const changes = A.length !== B.length || B.some((p) => { const a = was.get(p.key); return !a || a.k !== p.k || geomOf(a) !== geomOf(p); }) || aimMoves(c, from, to); // the writer's camera arrives before a dot leaves
  if (!changes) return { ms: base, scene: 1 };
  if (mo.ms != null) { const first = Math.min(SCENE_FIRST_MS, base * 0.35); return { ms: base, scene: first / base }; }
  const fence = c.model.fence.pace && c.model.fence.pace !== "normal" ? c.model.fence.pace : null;
  const first = SCENE_FIRST_MS * (PACE[mo.pace !== "normal" ? mo.pace : fence ?? "normal"] ?? 1);
  return { ms: base + first, scene: first / (base + first) };
}
/** when in a step (0 to 1) a box's strong marks and its words change over: at the `then` after which they are written; written before any `then`,
 *  half way through what the frame does first */
export function marksWhen(c: Compiled, to: number, id: Id, scene: number): number {
  const beats = Math.max(1, c.motions[to]?.beats ?? 1), first = scene < 1 ? scene : 0; let beat = 0, at = 0;
  // (a new title is a word of the layout: `title a: words`, in the graph, grid and layers layouts `set a label=words`)
  const named = (f: Fact) => f.k === "layout" && (f.word === "title" ? f.arg.split(": ")[0].trim() === id : f.word === "set" && f.arg.startsWith(id + " ") && f.arg.includes(" label="));
  for (const f of c.model.steps[to - 1]?.facts ?? []) { if (f.k === "then") beat++; else if ((f.k === "text" && f.id === id) || (f.k === "light" && f.ids.some((x) => x.startsWith(id + "."))) || named(f)) at = beat; }
  return at ? first + ((1 - first) * at) / beats : scene < 1 ? scene / 2 : 0.5 / beats;
}
/** how far the camera is on its way at time t: the whole step, or the part before the dots when the writer moved it */
const glide = (c: Compiled, plan: Plan, from: number, to: number, t: number) => ease(aimMoves(c, from, to) ? clamp01(t / stepTiming(c, plan, from, to).scene) : t);
// the reader moving the page (wheel, touch, scroll keys, a scroll the page did not make): a step's scroll waits for it
const USER_SCROLL_MS = 800;
let userScrollAt = -1e9, ownScrollUntil = 0, userScrollHooked = false;
function hookUserScroll() {
  if (userScrollHooked || typeof window === "undefined") return; userScrollHooked = true;
  const mark = () => { userScrollAt = performance.now(); }, opt = { passive: true, capture: true } as const;
  addEventListener("wheel", mark, opt); addEventListener("touchmove", mark, opt);
  addEventListener("keydown", (e: KeyboardEvent) => { if (["PageUp", "PageDown", "Home", "End", " ", "ArrowUp", "ArrowDown"].includes(e.key)) mark(); }, opt);
  addEventListener("scroll", () => { if (performance.now() > ownScrollUntil) mark(); }, opt);
}
const reduced = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// hydrate: the server's plans (ENG_SSR_W and PRINT_W), drawn on the server only. In the browser this throws a promise that never
// settles, so its Suspense boundary stays dehydrated: React keeps the server's HTML as it is and the browser never lays
// those plans out again (each stage used to lay out and hydrate 15: 87 stages took minutes on a slow phone). The
// stage puts its live plan in their place once it has measured its width. No HTML-string sink (the strict entry).
const NEVER: Promise<never> = new Promise<never>(() => {});
function ServerPlans({ c, k, held }: { c: Compiled; k: number; held: false | "" | " dh-rm" }) {
  if (typeof window !== "undefined") throw NEVER;
  return <>{ssrPlans(c, k, held)}</>;
}
/** pass 21k: the key row under the picture before the plan comes (server only, as ServerPlans). Which plan the browser draws at a box
 *  width is screenPlanWidth's choice among the 14 SSR_W, and whether that plan has a key row (and which words) differs from plan to
 *  plan, so the server writes one row per distinct key and engine.css shows the one of the plan the browser will pick at the box's
 *  width (ck-<W>, the same thresholds; the row is as wide as the box): the live ChipKey then draws the same words at the same width. */
function ServerKeys({ c, k }: { c: Compiled; k: number }) {
  if (typeof window !== "undefined") throw NEVER;
  const n = c.model.steps.length, groups: { ws: number[]; p: ReturnType<Compiled["plan"]>; sig: string }[] = [];
  for (const W of SSR_W) {
    const p = c.plan(W), sig = p.key ? JSON.stringify(Array.from({ length: Math.max(1, n) }, (_, i) => p.key!(i + 1))) : "";
    const g = groups.find((x) => x.sig === sig); if (g) g.ws.push(W); else groups.push({ ws: [W], p, sig });
  }
  if (!groups.some((g) => g.sig && g.sig !== "[[]]" && /"s"/.test(g.sig))) return null;
  return <div className="eng-ck-ssrs">{groups.map((g, i) => <div key={i} className={["eng-ck-ssr", ...g.ws.map((W) => "ck-" + W)].join(" ")}><ChipKey plan={g.p} k={k} n={n} /></div>)}</div>;
}
/** hydrate: the screen widths the server draws a stage at: the plans the client picks (screenPlanWidth) for a 320, 375, 390
 *  and 414 to 430 px phone, a 768 px tablet and a desktop page (box 286, 341, 356, 380, 730, 1178), 6 of the 14 SSR_W; between
 *  them the CSS shows the nearest narrower one (engine.css, data-ew), until the live plan comes. Each stage drew 15 plans: 19 MB of
 *  HTML on the 87-stage sample page. */
/** an element's inner width as the CSS reads it in a container query: fractional (clientWidth rounds), when it has no border or padding to take off */
export function exactWidth(el: HTMLElement): number { const r = el.getBoundingClientRect().width; return Math.abs(r - el.clientWidth) < 1 ? r : el.clientWidth; }
export const ENG_SSR_W = [286, 341, 356, 380, 730, 1178] as const;
/** pass 21k: the stage's height from the first paint. The box (.stg-box-wrap) is as tall as the plan the client will lay out at the
 *  box's width: width * view.h / view.w of plan(screenPlanWidth(width)), the same aspect ratio EngineStage gives its live box
 *  (boxAspect). That is b on each band of the ladder (a is 0); the plan switches (SSR_W thresholds) are on the ladder (test/hold.test.ts).
 *  A scene that opens in 3D (a fence's `3d`, on a browser with WebGL) is as tall as the 3D box instead (THREE_H, the viewport's).
 *  The server draws only ENG_SSR_W's plans (the page's size), so the one it shows sits inside the held box (engine.css, letterboxed). */
export function boxAspect(c: Compiled, plan: Plan): number { const v = stageView(c, plan, viewOf(plan)); return v.h / v.w; }
export const HOLD_STATIC = false;
export function stageBands(c: Compiled, opts: { animation3d?: "available"; static?: boolean } = {}): Band[] {
  if (threeOf(c, opts.animation3d).auto && !opts.static) return [{ from: 0, a: THREE_H, b: 0 }];
  // the drawing is max(w, min(W, w + 4)) wide (its style: a plan of width W is never scaled down by less than 4 px) and as tall as that times
  // b: so a + b * w with a = 4b below W - 4 (4 px wider than the box), a = W * b and no slope from W - 4 to W (W wide), a = 0 from W on
  return bandsOf((w) => { const W = screenPlanWidth(w), b = Math.round(boxAspect(c, c.plan(W)) * 1e5) / 1e5; return w < W - 4 ? { a: 4 * b, b } : w < W ? { a: W * b, b: 0 } : { a: 0, b }; });
}
/** the box's style on the server: its bands; a stage whose plan has no usable height keeps the height it has (nothing is held, nothing breaks) */
export function heldStyle(c: Compiled, opts: { animation3d?: "available"; static?: boolean }): { style: React.CSSProperties; rm: boolean } | undefined {
  try {
    // a scene that opens in 3D holds the 3D box; with reduced motion the browser never opens it in 3D (canThree), so there it holds the flat plan's height
    const rm = threeOf(c, opts.animation3d).auto && !opts.static && !threeOf(c, opts.animation3d).only;
    const p = holdProps(stageBands(c, opts), "var", rm ? stageBands(c, { ...opts, static: true }) : undefined);
    return { style: p.style, rm };
  } catch { return undefined; }
}
/** pass 21k: the class of the flat plan's box when a scene that opens in 3D is drawn flat (no WebGL, a failed 3D start): it keeps the server's held height
 *  (dh-hold, the 3D box's) with the plan at its top; "" when the box takes the plan's own height as any 2D stage does. A scene that may only be 3D (`3d only`)
 *  has no reduced-motion bands (dh-rm), a scene that opens in 3D has: reduced motion holds the flat height there. */
export function flatInThreeBox(s: { auto: boolean; only: boolean; probed: boolean; ok: boolean; still: boolean; mode3: boolean; plan: boolean }): string {
  return s.auto && s.probed && !s.ok && !s.still && !s.mode3 && s.plan ? `stg-plan stg-plan-h3 dh-hold dh-var${s.only ? "" : " dh-rm"}` : "";
}
const ssrPlans = (c: Compiled, k: number, held: false | "" | " dh-rm" = false) => [...ENG_SSR_W, PRINT_W].map((x, i) => { const p = c.plan(x); return <div key={i} className={held !== false && i < ENG_SSR_W.length ? `stg-plan stg-plan-ssr eng-plan-ssr dh-var${held}` : "stg-plan stg-plan-ssr eng-plan-ssr"} data-ew={ENG_SSR_W[i] ?? PRINT_W} data-print={i === ENG_SSR_W.length || undefined}><Draw c={c} plan={p} from={k} to={k} t={1} cam={baseCameraOf(c, p, k)} still={true} />{i === ENG_SSR_W.length && <ChipKey plan={p} k={k} n={c.model.steps.length} />}</div>; });
/** B1 finish (router pass): the numbered key under the picture. A line's words that had no free spot by their line are drawn there
 *  as a small number (in the picture, which is aria-hidden); here they are real text, in number order, for the current step. The
 *  keys of every step are laid in one cell, hidden, so the tallest keeps its room and stepping never moves the page. */
export function ChipKey({ plan, k, n, label }: { plan: Plan; k: number; n: number; label?: string }) {
  if (!plan.key) return null;
  const all = Array.from({ length: Math.max(1, n) }, (_, i) => plan.key!(i + 1));
  if (!all.some((x) => x.length)) return null;
  const row = (e: { n: number; s: string }, interactive = true) => <li key={e.n}>{interactive ? <button type="button" className="eng-chipkey-line" data-note-id={`label:${e.n}`} data-note-words={e.s} aria-label={`Label ${e.n}: ${e.s}`}><span className="eng-chipkey-n">{e.n}</span>{" "}<span>{e.s}</span></button> : <><span className="eng-chipkey-n">{e.n}</span>{" "}<span>{e.s}</span></>}</li>;
  const cur = plan.key(k);
  return (
    <div className="eng-chipkey-box">
      <strong className="eng-chipkey-lead" style={cur.length ? undefined : { visibility: "hidden" }}>Labels:</strong>
      <ol className="eng-chipkey" aria-label={label ?? "Words on the lines"}>{cur.map((e) => row(e))}</ol>
      {all.map((x, i) => (x.length ? <ol key={i} className="eng-chipkey eng-chipkey-room" aria-hidden="true">{x.map((e) => row(e, false))}</ol> : null))}
    </div>
  );
}

// ------------------------------------------------------------------ the part
export function EngineStage({ compiled: c, ui, static: stp, srText, animation3d, pageStatic }: { compiled: Compiled; ui: Ui; static?: StaticProp; srText?: string; animation3d?: "available"; pageStatic?: boolean }) {
  beginPart(STAGE_WORK, STAGE_MEMORY); // each part draws on a budget of its own, on the server and in the browser
  const m = c.model, n = Math.max(0, c.states.length - 1), first = c.start;
  // the player's frames (core/start.ts): the start is step 1 of this story (pipeline.ts compilePlayer), then one step per movement; frame f shows step lo + f
  const lo = n ? 1 : 0, frames = n, lead = c.lead ?? 0;
  const startSays = lead && !first.said ? startWords(m.title ?? m.fence.title, ui.startPoint) : null; // the neutral words, in the reader's language
  const capAt = (k: number): { title: string; caption: string } | null => (!n ? null : k === 1 && startSays ? { title: startSays, caption: startSays } : m.steps[k - 1] ?? null);
  const caps = Array.from({ length: frames }, (_, f) => capAt(lo + f)!), titles = caps.map((s) => s.title);
  // a story that moves its camera is told step by step: with reduced motion it keeps its player, and each step is there at once (no glide)
  const st = useStatic(stp === undefined && aims(c) ? false : stp, frames, titles, lead);
  const [kLive, setK] = useState(lo);
  const [from, setFrom] = useState(lo);
  const [t, setT] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [speed, cycleSpeed] = useSpeed();
  const [w, setW] = useState(0), [spx, setSpx] = useState(0); // phonecam: spx, the stage's width on the screen
  const [user, setUser] = useState<Rect | null>(null);
  const [active, setActive] = useState(false);
  const [hintGone, setHintGone] = useState(false); // the line that says how to move the picture: gone at the first step, Play or move, for this visit
  // 3D (`3d`, `3d only` on the fence): the server and a browser with no WebGL draw 2D; with WebGL the stage switches to render/three.ts
  const { want: want3, only: only3, auto: auto3 } = threeOf(c, animation3d), [ok3, setOk3] = useState(false), [probed, setProbed] = useState(false), [mode, setMode] = useState<"2d" | "3d">("2d"), api3 = useRef<ThreeApi | null>(null);
  useEffect(() => {
    // Available means no WebGL probe or import before a reader asks, even on a page with many scenes.
    const ok = want3 && (!auto3 || canThree(only3)); setOk3(ok); setProbed(true); setMode(ok && auto3 ? "3d" : "2d");
  }, [c, animation3d]);
  const switchMode = () => {
    if (mode === "3d") { setMode("2d"); return; }
    if (canThree(true)) setMode("3d"); else setOk3(false);
  };
  const mode3 = mode === "3d" && !st.on;
  const box = useRef<HTMLDivElement>(null), root = useRef<HTMLDivElement>(null), svg = useRef<SVGSVGElement>(null);
  // pass 21k: the server writes the box's height for every width (stageBands); the browser keeps the server's HTML as it is
  // (a stage on a page that is static as a whole (front matter `static`, print) holds nothing unless HOLD_STATIC: nothing wakes there, and holding it
  //  takes 14 layouts, twice a print page's server time (test/engine/gate2/print.test.tsx, 5 s). A static fence on a live page is held as any part is)
  const held = typeof window === "undefined" && (HOLD_STATIC || !(st.on && pageStatic)) ? heldStyle(c, { animation3d, static: st.on }) : undefined;
  // 21g: on the diff page one shared row drives this stage (step-link.ts). The link counts frames from 0, as this stage does from lo.
  const goRef = useRef<(k: number) => void>(() => {}), msRef = useRef<(k: number) => number>(() => 0);
  const link = useStepLink(frames, titles, (f) => goRef.current(lo + f), (f) => msRef.current(lo + f));
  // 21g 11b: narration made at build time (SPEC 4.2): the speaker button, the line under the caption; no player (static, a linked diff) no audio
  const voice = useVoice(kLive - lo, speed, frames > 1 && !st.on && !link.linked);
  const raf = useRef(0);
  const shown = useRef<{ from: AimShown | null; now: AimShown | null }>({ from: null, now: null }); // the writer's camera: how strongly each piece was drawn when a glide was cut short
  const camFrom = useRef<Rect | null>(null); // eng-sweep: where the camera was when the last step was asked for
  const k = st.on ? (n ? lo + st.i : 0) : kLive; // a still scene has no step 1: static draws its state 0

  // the plan's width: the box's, snapped to the stage's plan widths (as ui/stage.tsx), so the server's plan is kept
  useEffect(() => {
    const el = box.current; if (!el) return;
    // hydrate: a stage with no width on its first measure (hidden) draws the server's plans itself, as before, so no boundary stays dehydrated
    // (pass 21k: the exact width, not clientWidth: that rounds, and a framed box 311.9 px wide took the 312 plan while the CSS (container queries, the
    // held height) read it as under 312: 26 px shorter once live)
    const set = () => { const cw = exactWidth(el); if (cw <= 0) setOwnSsr(true); if (cw > 0 && !window.matchMedia?.("print").matches) { const nw = screenPlanWidth(cw); setSpx(cw); setW((old) => { if (old && old !== nw) { cancelAnimationFrame(raf.current); wantFollow.current = false; setT(1); setUser(null); } return nw; }); } };
    set();
    let ro: ResizeObserver | null = null;
    try { ro = new ResizeObserver(() => requestAnimationFrame(set)); ro.observe(el); } catch { addEventListener("resize", set); }
    return () => { ro?.disconnect(); removeEventListener("resize", set); };
  }, []);
  const plan = useMemo(() => (w ? c.plan(w) : null), [c, w]);
  // hydrate: the server's plans stay the server's (ServerPlans); one element for the stage's life, so an update before the
  // first measure is no update to the dehydrated boundary (React would drop the server's HTML and draw the empty fallback)
  const [ownSsr, setOwnSsr] = useState(false);
  const serverPlans = useMemo(() => <Suspense fallback={null}><ServerPlans c={c} k={k} held={held ? (held.rm ? " dh-rm" : "") : false} /></Suspense>, [c]);
  const serverKeys = useMemo(() => <Suspense fallback={null}><ServerKeys c={c} k={k} /></Suspense>, [c]);
  const ssr = useMemo(() => (w || !ownSsr ? null : ssrPlans(c, k)), [c, w, ownSsr]);

  // stepping: blend from the step shown to the next; the camera glides with it
  const go = (to0: number, fromPlay = false, at = kLive) => { // at: the frame the movement leaves from (Replay leaves from the start)
    const to = Math.max(lo, Math.min(n, to0));
    if (to === kLive && at === kLive) return;
    setHintGone(true);
    if (!fromPlay) { setPlaying(false); wantFollow.current = true; } else wantFollow.current = false; // 0.8.1: Play never follows
    cancelAnimationFrame(raf.current);
    if (mode3 && !fromPlay) api3.current?.back(); // eng-sweep: a step the reader asks for goes back to the story's camera in 3D too, as the old stage did (a zoomed-in 3D view stayed put and the step's action ran off the screen)
    // eng-sweep: the glide starts from the view on screen (a reader's zoom, a step cut short), never from a jump back to the story
    // camera. render2: before the stage has measured its width there is no plan and no view on screen, only the 1 x 1
    // stand-in (the stage grew from a point: cards inside cards at 390); then it starts from the step's own frame (camA)
    camFrom.current = at === kLive ? glideFrom(!!plan, camRef.current) : null;
    shown.current.from = at === kLive ? shown.current.now : null;
    setFrom(at); setK(to); setUser(null);
    if (reduced()) { setT(1); return; }
    setT(0);
    const start = performance.now(), d = (mode3 ? stepMs(c, to) : stepTiming(c, plan, at, to).ms) / speed; // pass 21c: the frame first, then the dots (2D)
    link.report(d);
    const tick = (now: number) => { const p = clamp01((now - start) / d); setT(p); if (p < 1) raf.current = requestAnimationFrame(tick); };
    raf.current = requestAnimationFrame(tick);
  };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  // After a reader's step has finished, follow what the compiled motion changed (including text, tone and show),
  // inside the visual viewport and above sticky controls. Never on load, Play, or just after the reader scrolls.
  const wantFollow = useRef(false);
  useEffect(() => { hookUserScroll(); }, []);
  useEffect(() => {
    if (!wantFollow.current || t < 1 || st.on || link.noFollow || typeof window === "undefined") return; // 21g: two linked stages never fight over the page's scroll
    const frame = requestAnimationFrame(() => {
      wantFollow.current = false;
      if (performance.now() - userScrollAt < USER_SCROLL_MS) return;
      const el = root.current, foot = el?.querySelector(".stg-foot"); if (!el || !foot) return;
      const ids = new Set([...(c.motions[kLive]?.touched ?? []), ...(aimOf(c, kLive)?.ids ?? [])]); // and the boxes the writer's camera names
      const hot = [...el.querySelectorAll(".stg-plan [data-id], .stg-plan .eng-fresh")]
        .filter((e) => ids.has(e.getAttribute("data-id") ?? "") || e.classList.contains("eng-fresh"))
        .map((e) => e.getBoundingClientRect()).filter((b) => b.width > 0 && b.height > 0);
      if (!hot.length) return;
      const vv = window.visualViewport, top = (vv?.offsetTop ?? 0) + 72, bottom = (vv?.offsetTop ?? 0) + (vv?.height ?? window.innerHeight);
      const footTop = foot.getBoundingClientRect().top;
      const ft = footTop > top + 24 ? Math.min(bottom, footTop) : bottom;
      const stage = el.getBoundingClientRect();
      const by = Math.max(Math.min(0, stage.top - top), Math.min(Math.max(0, stage.bottom - bottom + 8), followBy(hot, ft, top)));
      if (Math.abs(by) < 1) return;
      ownScrollUntil = performance.now() + 1200;
      scrollBy({ top: by, behavior: reduced() ? "auto" : "smooth" });
    });
    return () => cancelAnimationFrame(frame);
  }, [kLive, t, st.on]);
  // narration: Play stays on a step until its line has been heard (+400 ms), when the line is longer than the motion
  // without a voice: until its movement is over and its words are read (core/start.ts frameMs), from the moment the words appeared
  const motion = from === kLive || kLive <= lo ? 0 : mode3 ? stepMs(c, kLive) : stepTiming(c, plan, from, kLive).ms, cap = capAt(kLive);
  const reads0 = readsFirst(first, plainOf(capAt(lo)?.caption ?? "")); // Play reads the first frame's words before it moves (core/start.ts)
  const dwell = voice?.says(kLive - lo) ? Math.max((motion ? motion + REST_AFTER_MS : 0) / speed, voice.hold(kLive - lo)) : kLive <= lo && !reads0 ? 0 : frameMs(motion, cap ? `${titleOf(cap) ?? ""} ${plainOf(cap.caption ?? "")}` : "") / speed;
  // (at the last frame Play is over when its movement is, and its line)
  usePlayClock(playing && !st.on, kLive, kLive >= n ? motion / speed : dwell, voice, () => { if (kLive >= n) setPlaying(false); else go(kLive + 1, true); }, kLive === lo && reads0);
  const toStart = () => { cancelAnimationFrame(raf.current); setFrom(lo); setK(lo); setT(1); setUser(null); };
  const onPlay = () => {
    wantFollow.current = false; // 0.8.1: pressing Play (or Pause) drops a pending reader-step follow
    if (playing) { setPlaying(false); voice?.stop(); return; }
    // two rules (the owner). A first frame with words of its author is read first (and heard, with the voice on), then the story moves: the
    // clock does that. From every other frame the next movement starts now. Replay does the same from the start
    if (kLive >= n) { if (reads0) toStart(); else { go(lo + 1, true, lo); if (kLive === lo + 1) voice?.speak(); } }
    else if (kLive === lo && reads0) voice?.speak();
    else go(kLive + 1, true);
    setPlaying(true); setHintGone(true);
  };
  // the Voice button: voice on, and the player plays, from the line of the frame shown (the start's line at the start); at the end, from the
  // beginning. Pressed again: voice off, and playing goes on
  const onVoice = () => {
    if (!voice) return;
    if (voice.on) { voice.toggle(); return; }
    wantFollow.current = false; setHintGone(true);
    const end = kLive >= n; voice.toggle(end);
    if (end) toStart();
    setPlaying(true);
  };

  // a press outside lets the stage go
  useEffect(() => {
    if (!active) return;
    const out = (e: PointerEvent) => { if (root.current && !root.current.contains(e.target as Node)) setActive(false); };
    document.addEventListener("pointerdown", out, true);
    return () => document.removeEventListener("pointerdown", out, true);
  }, [active]);

  const whole: Rect = plan ? wholeOf(planAt(c, plan, k)) : STAND_IN, view = plan ? stageView(c, plan, viewOf(plan)) : { w: 1, h: 1 }; // render2: stageView
  const all = toAspect(whole, view.w / view.h);
  const camA = plan ? cameraOf(c, plan, from, spx) : whole, camB = plan ? cameraOf(c, plan, k, spx) : whole;
  const story = st.on ? (plan ? baseCameraOf(c, plan, k, spx) : whole) : t >= 1 ? camB : lerpRect(camFrom.current ?? camA, camB, plan ? glide(c, plan, from, k, t) : ease(t)); // eng-sweep
  const cam = user ?? story;
  useEffect(() => { if (user) setHintGone(true); }, [user]);
  const camRef = useRef(cam); camRef.current = cam;
  const activeRef = useRef(active); activeRef.current = active;
  const wholeRef = useRef(whole); wholeRef.current = whole;
  const natRef = useRef(view.w); natRef.current = view.w; // eng-sweep: the stage's natural width, the zoom's limit is 4x of it

  // Ctrl or Cmd + wheel (a trackpad pinch too) zooms at the pointer; a plain wheel moves the view once the stage is taken
  useEffect(() => {
    const el = svg.current; if (!el || st.on) return;
    const wheel = (e: WheelEvent) => {
      const u = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1, r = el.getBoundingClientRect(), v = camRef.current;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const p = { x: v.x + ((e.clientX - r.left) / r.width) * v.w, y: v.y + ((e.clientY - r.top) / r.height) * v.h };
        setUser(zoomAt(v, Math.exp(-e.deltaY * u * 0.01), p, wholeRef.current, natRef.current));
        return;
      }
      if (!activeRef.current) return;
      e.preventDefault();
      const s = v.w / r.width, dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX, dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY;
      setUser(keepNear({ ...v, x: v.x + dx * u * s, y: v.y + dy * u * s }, wholeRef.current));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [plan, st.on]);

  // drag moves the view, two fingers pinch; a tap takes the stage
  const ptrs = useRef(new Map<number, Pt>());
  const drag = useRef<{ x: number; y: number; cam: Rect; moved: boolean; dist?: number; mid?: Pt } | null>(null);
  const handlers = st.on || !plan ? undefined : {
    onPointerDown: (e: React.PointerEvent<SVGSVGElement>) => {
      if (e.pointerType === "touch" && !activeRef.current) return; // one finger scrolls the page until the stage is taken
      ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
      const ps = [...ptrs.current.values()];
      drag.current = { x: e.clientX, y: e.clientY, cam: camRef.current, moved: false, ...(ps.length === 2 ? { dist: Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y), mid: { x: (ps[0].x + ps[1].x) / 2, y: (ps[0].y + ps[1].y) / 2 } } : {}) };
    },
    onPointerMove: (e: React.PointerEvent<SVGSVGElement>) => {
      const d = drag.current; if (!d || !ptrs.current.has(e.pointerId)) return;
      ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const r = e.currentTarget.getBoundingClientRect(), s = d.cam.w / r.width, ps = [...ptrs.current.values()];
      if (ps.length === 2 && d.dist && d.mid) {
        const dist = Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y), p = { x: d.cam.x + ((d.mid.x - r.left) / r.width) * d.cam.w, y: d.cam.y + ((d.mid.y - r.top) / r.height) * d.cam.h };
        setUser(zoomAt(d.cam, dist / d.dist, p, wholeRef.current, natRef.current)); d.moved = true; return;
      }
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (!d.moved && Math.hypot(dx, dy) < 5) return;
      d.moved = true;
      setUser(keepNear({ ...d.cam, x: d.cam.x - dx * s, y: d.cam.y - dy * s }, wholeRef.current));
    },
    onPointerUp: (e: React.PointerEvent<SVGSVGElement>) => {
      const d = drag.current; ptrs.current.delete(e.pointerId);
      if (!ptrs.current.size) drag.current = null;
      if (d && !d.moved) setActive(true);
    },
    onPointerCancel: (e: React.PointerEvent<SVGSVGElement>) => { ptrs.current.delete(e.pointerId); drag.current = null; },
    onClick: () => setActive(true),
  };
  // eng-sweep: the 3D stage's zoom is a distance factor (below 1 = closer, as the old stage's buttons call it); f here is 2D's (above 1 = closer). "+" used to zoom out in 3D
  const zoomBy = (f: number) => { if (mode3) { api3.current?.zoom(1 / f); return; } const v = camRef.current; setUser(zoomAt(v, f, { x: v.x + v.w / 2, y: v.y + v.h / 2 }, whole, view.w)); };
  const onKey = (e: React.KeyboardEvent) => {
    if (st.on || !n || (e.target as HTMLElement).closest("input,select,textarea")) return;
    const v = camRef.current;
    if (e.key === "PageDown") { go(k + 1); e.preventDefault(); return; }
    if (e.key === "PageUp") { go(k - 1); e.preventDefault(); return; }
    if (e.key === "+" || e.key === "=") { zoomBy(1.25); e.preventDefault(); return; }
    if (e.key === "-") { zoomBy(0.8); e.preventDefault(); return; }
    if (e.key === "0" || e.key === "Escape") { if (mode3) api3.current?.fit(); else setUser(null); return; }
    if (active && e.key.startsWith("Arrow")) {
      const dx = e.key === "ArrowLeft" ? -0.1 : e.key === "ArrowRight" ? 0.1 : 0, dy = e.key === "ArrowUp" ? -0.1 : e.key === "ArrowDown" ? 0.1 : 0;
      if (mode3) api3.current?.pan(dx * 400, dy * 400); else setUser(keepNear({ ...v, x: v.x + dx * v.w, y: v.y + dy * v.h }, whole)); e.preventDefault(); return;
    }
    if ((e.target as HTMLElement).closest("button")) return;
    if (e.key === "ArrowRight") { go(k + 1); e.preventDefault(); }
    if (e.key === "ArrowLeft") { go(k - 1); e.preventDefault(); }
  };

  const step = capAt(k);
  // the colour legend (SPEC 6.10): a swatch and the words of each role that has a label
  const legend = Object.entries(m.roles).filter(([, r]) => r.label);
  // pass 21h: a role a chart (a thing with `[chart ...]`) is painted in has a key that matches its bars: the full colour and its edge (`--cN-bar`, `--cN-mark-edge`; dark: the plane and the family colour, as before)
  const chartRoles = new Set(Object.values(m.things).filter((t) => t.chart && t.role).map((t) => t.role as string));
  const keyPaint = (id: string, n: number) => chartRoles.has(id) && n > 0 ? { fill: `var(--c${n}-bar, ${softOf(n)})`, line: `var(--c${n}-mark-edge, ${lineOf(n)})` } : { fill: softOf(n), line: lineOf(n) };
  // fmt12: each key entry shows its role as its boxes look (soft fill, 2 px edge) and as its lines look (a short stroke in the
  // line colour): in light the yellow role's lines are a dark amber-grey (the palette keeps them apart from green for colour-blind
  // readers), so a key of the fill alone read yellow beside lines that are not
  // a step inside a scene of its own (SPEC 6.12): a chip in the bar names it
  const inside = sceneOf(c, k);
  // pass 21k: before the plan, the caption carries the step's notes; a plan that draws them itself (words "own": a sheet in its narrow
  // wrap, a grid, lanes) drops them, so the caption would shrink once live. The server writes the widths whose plan owns them
  // (data-own, of the 14 SSR_W screenPlanWidth picks from) and engine.css hides the server's notes there
  // the layouts whose picture needs the camera's buttons, for the bar before the plan comes (engine.css; the same thresholds)
  const camSsr0 = typeof window === "undefined" && !plan && !st.on && !want3 ? SSR_W.filter((x) => needsCamera(c, c.plan(x))).join(" ") : undefined;
  const camRow = mode3 || want3 || !plan || needsCamera(c, plan); // in the bar; else the buttons come over the picture's corner once the reader has moved it (nothing jumps)
  const ownSsr0 = typeof window === "undefined" && !plan ? SSR_W.filter((x) => c.plan(x).words === "own").join(" ") || undefined : undefined;
  const notes = plan?.words === "own" ? [] : (c.motions[k]?.events ?? []).filter((e): e is Extract<Event, { k: "note" | "foot" }> => e.k === "note" || e.k === "foot");
  goRef.current = (k) => go(k); msRef.current = (k) => (mode3 ? stepMs(c, k) : stepTiming(c, plan, Math.max(lo, k - 1), k).ms) / speed;
  const phone = !!plan?.phone;
  // the words of the frame shown (format version 14): between the picture and the control row, directly above the row, the same place for
  // short and long ones. Every frame's words lie hidden in the same cell, so the height never changes
  // a start without words: its caption keeps its room, but hides nothing of a tall picture that scrolls under it (stage.css)
  const quiet = k === lo && !!startSays && !notes.length && !(plan?.caption(k) ?? []).length;
  const words = n > 0 && <div className="stg-capbox dh-words" data-band="row" aria-live={st.on ? undefined : "polite"} data-own={ownSsr0} suppressHydrationWarning>
    <p className="stg-cap" data-bar-caption="">{leadOf(step)}{marked([k === lo && startSays && !st.on ? "" : step?.caption, ...(plan?.caption(k) ?? [])].filter(Boolean).join(" "))}{notes.map((x, i) => <span key={i} className={`eng-note eng-${x.k}${plan ? "" : " eng-note-ssr"}`}>{" "}{marked(x.words)}</span>)}</p>
    {caps.map((s, i) => <p key={i} className="stg-cap stg-cap-room" aria-hidden="true">{leadOf(s)}{marked(s.caption)}</p>)}
  </div>;
  const hint3 = (active ? (ui as any).hintOn3d : (ui as any).hintOff3d) ?? "Drag to turn, right-drag or Shift + drag to move · wheel or pinch: zoom";
  // pass 21k: a scene that opens in 3D holds the 3D box's height; where the browser cannot draw 3D (no WebGL, a failed start) the flat plan is drawn
  // inside that same height, at the top, instead of shrinking the box to the flat plan's own height (reduced motion: the dh-rm bands hold the flat height)
  // (pass 21k: a scene that opens in 3D keeps its held 3D box until the 3D check has run too: drawn flat at its own aspect for that frame it
  // stood up to 400 px taller)
  const hold3cls = flatInThreeBox({ auto: auto3, only: only3, probed: true, ok: probed && ok3, still: st.on, mode3, plan: !!plan }), hold3 = !!hold3cls;
  // the same scene's rows around the box keep their height too: the 3D button stays as an empty place, and the 3D hint (three lines on a phone) keeps its room
  // under the flat hint, so nothing in the part moves when the browser says it has no 3D
  const gone3 = auto3 && probed && !ok3 && !st.on;
  const pre3 = !probed && auto3 && !st.on; // pass 21k: a scene that opens in 3D draws its 3D hint (and its 3D button) from the server, as the box is the 3D box's size
  const hint = mode3 ? hint3 : phone ? ui.hintShort ?? ui.hintOff : active ? ui.hintOn : ui.hintOff;
  const noteTip = useLinkedNotes(root, `${k}:${w}:${cam.x}:${cam.y}:${cam.w}:${cam.h}`, !st.on && !mode3);
  const fitted = cam.x <= whole.x + 0.5 && cam.y <= whole.y + 0.5 && cam.x + cam.w >= whole.x + whole.w - 0.5 && cam.y + cam.h >= whole.y + whole.h - 0.5;
  const hintLine = <p className="eng-hint dh-hint" data-gone={hintGone || undefined} aria-hidden={hintGone || undefined}>{gone3 && plan ? <span style={{ display: "grid" }}><span style={{ gridArea: "1 / 1" }}>{hint}</span><span aria-hidden="true" style={{ gridArea: "1 / 1", visibility: "hidden" }}>{(ui as any).hintOff3d ?? "Drag to turn, right-drag or Shift + drag to move · wheel or pinch: zoom"}</span></span> : pre3 && !mode3 ? hint3 : plan || mode3 ? hint : <><span className="eng-hint-wide">{ui.hintOff}</span><span className="eng-hint-phone">{ui.hintShort ?? ui.hintOff}</span></>}</p>;
  const cameraButtons = (over = false) => (
    <span className={over ? "stg-ctl eng-cam-over" : "stg-ctl"} role="group" aria-label={ui.camera}>
      {/* pass 21k: the zoom buttons look live from the first paint (the server has no plan; a press before it is live is replayed, turn.tsx) */}
      <button type="button" className="stg-btn" onClick={() => plan && zoomBy(0.8)} aria-label={ui.zoomOut} title={ui.zoomOut}>−</button>
      <button type="button" className="stg-btn" onClick={() => plan && zoomBy(1.25)} aria-label={ui.zoomIn} title={ui.zoomIn}>+</button>
      <button type="button" className="stg-btn" onClick={() => plan && (mode3 ? api3.current?.fit() : setUser({ ...all }))} disabled={!!plan && !mode3 && fitted}>{ui.fitAll}</button>
      {user && !mode3 && <button type="button" className="stg-btn" onClick={() => setUser(null)}>{ui.backToStory}</button>}
    </span>
  );
  return (
    <div ref={root} {...noteTip.bind} className={`stg eng eng-stage${st.on ? " stg-static" : ""}`} data-look={m.look} data-origin={m.origin} data-dh-slot="stage" data-engine="12" data-steps={Math.max(0, n - 1)} data-step={k - lo} data-bar-steps={n || 1}
      tabIndex={n && !st.on ? 0 : undefined} aria-label={m.title || undefined} onKeyDown={onKey}>
      <div className="eng-barq" data-cam={camSsr0} suppressHydrationWarning><div className="stg-bar">
        {m.title && <span className="stg-title"><b>{m.title}</b>{m.note && <code className="stg-note">{m.note}</code>}</span>}
        {inside && <span className="eng-inside" style={{ fontSize: 12, padding: "2px 8px", borderRadius: 999, border: "1px solid var(--lk-hairline-2, var(--line-2))", color: "var(--lk-ink-2, var(--ink-2))" }}>{ui.inScene ?? "Inside"} · {m.scenes[inside]?.title || inside}</span>}
        {legend.length > 0 && <span className="eng-legend" style={{ display: "inline-flex", flexWrap: "wrap", gap: "4px 12px", fontSize: 12, color: "var(--lk-ink-2, var(--ink-2))" }}>{legend.map(([id, r]) => <span key={id} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><span aria-hidden="true" className="eng-key-box" style={{ width: 12, height: 12, borderRadius: 3, background: keyPaint(id, r.colour).fill, border: `2px solid ${keyPaint(id, r.colour).line}`, boxSizing: "border-box" }} /><span aria-hidden="true" className="eng-key-line" style={{ width: 12, height: 2.5, borderRadius: 2, marginLeft: -3, background: keyPaint(id, r.colour).line }} />{r.label}</span>)}</span>}
        {gone3 && !only3 && <button type="button" className="scn-mode" disabled tabIndex={-1} aria-hidden="true" style={{ visibility: "hidden" }}>3D</button>}
        {(probed ? ok3 : want3) && !only3 && !st.on && <button type="button" className="scn-mode" onClick={switchMode} aria-pressed={mode3} aria-label={mode3 ? ((ui as any).show2d ?? "Show flat (2D)") : ((ui as any).show3d ?? "Show in 3D")}>{mode3 ? "2D" : "3D"}</button>}
        {/* hydrate: the server draws the camera buttons too (off until the live plan), so the bar does not grow a row when the stage hydrates */}
        {!st.on && camRow && cameraButtons()}
      </div></div>
      <div className={plan && !mode3 && !hold3 ? "stg-box-wrap stg-ratio" : "stg-box-wrap"} ref={box} data-bar-stage="" onPointerMove={mode3 && !hintGone ? (e) => { if (e.buttons) setHintGone(true); } : undefined} style={plan && !mode3 && !hold3 ? { aspectRatio: `${view.w} / ${view.h}` } : held?.style} suppressHydrationWarning>
        {mode3 && plan ? <ThreeHost c={c} k={k} from={from} speed={speed} apiRef={api3} onFail={() => { setOk3(false); setMode("2d"); }} loading={(ui as any).loading3d} />
        : plan ? <div className={hold3 ? hold3cls : "stg-plan"}><Draw shown={shown.current} c={c} plan={plan} from={st.on ? k : from} to={k} t={st.on ? 1 : t} cam={cam} camA={user || st.on || t >= 1 ? undefined : camFrom.current ?? camA} camB={user || st.on || t >= 1 ? undefined : camB} still={st.on} active={active} svgRef={svg} handlers={handlers} />{!st.on && t >= 1 && <LabelMarks phone={plan.phone} prims={frameOf(plan, k)} entries={plan.key?.(k) ?? []} cam={cam} />}</div>
          : ssr ?? serverPlans /* hydrate */}
        {plan && user && !camRow && !st.on && cameraButtons(true)}
      </div>
      {plan && !mode3 && <ChipKey plan={plan} k={k} n={n} label={(ui as any).lineWords} />}
      {!plan && !auto3 && serverKeys /* hydrate: the key row the browser's plan will have (ServerKeys) */}
      {st.on && words}
      {noteTip.node}
      {/* hydrate: before the stage has its plan (the server, the first render) both hints are drawn and engine.css shows the phone's
          short one where the plan will be a phone plan, so the line does not change length when the stage hydrates */}
      {srText && <p className="sr-only">{srText}</p>}
      {n > 0 && !st.on && (
        <>
          <div className="stg-foot" data-quiet={quiet ? "" : undefined}>
            {words}
            {!link.linked && frames > 1 && <Controls ui={ui} i={k - lo} n={frames} start stepNames={caps.map((s, i) => (i === 0 && startSays ? "" : stepName(s)))} onGo={(f) => go(lo + f)} playing={playing} onPlay={onPlay} speed={speed} onSpeed={cycleSpeed} dwell={dwell} voice={voice} onVoice={onVoice} />}
          </div>
          <div className="dh-under">
            {frames > 1 && <details className="scn-steps">
              <summary>{ui.allSteps ?? "All steps"} ({frames - 1})</summary>
              <ol start={0}>{caps.map((s, f) => <li key={f} className={f ? undefined : "is-start"} data-start={f || startSays ? undefined : ui.start ?? "Start"}><button type="button" className={k === lo + f ? "is-cur" : undefined} aria-current={k === lo + f ? "step" : undefined} onClick={() => go(lo + f)}>{!f && startSays ? ui.start ?? "Start" : marked(s.caption === s.title ? s.title : `${s.title}: ${s.caption}`)}</button></li>)}</ol>
            </details>}
            {hintLine}
          </div>
        </>
      )}
      {/* (a drawing of one step has said its sentence above: no list of one) */}
      {st.on && frames > (lead && !first.said ? 2 : 1) && <StaticSteps titles={caps.map((s) => plainOf(s.caption === s.title ? s.title : `${s.title}: ${s.caption}`))} i={k - lo} label={ui.allSteps} print={st.print} start={ui.start ?? "Start"} />}
    </div>
  );
}
export { union };
