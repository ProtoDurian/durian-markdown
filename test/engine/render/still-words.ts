// The rule for words while a step moves: a word that is the same before and after the step is never weaker on the way than in the paler
// of the two pictures at rest (what the writer dims or the camera makes pale is weaker at rest too), and never drawn twice in one place.
// One exception: the name of a box the camera leaves, which stands pale in another place of the box, fades out there and in here.
// Read from the drawn markup.
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { cameraOf, Draw, sceneOf } from "../../../src/engine/render/svg";
import type { Compiled, Plan } from "../../../src/engine/types";

/** `words`: the words a reader can see, each with its own strength (a line that changes is drawn in pieces, with the other pieces' words hidden) */
export interface Row { key: string; s: string; x: number; y: number; o: number; words: { s: string; o: number }[] }
const opOf = (tag: string) => { const m = /opacity:(calc\([^)]*\*\s*([\d.e-]+)\)|[\d.e-]+)/.exec(tag); return m ? +(m[2] ?? m[1]) : 1; };
const num = (tag: string, name: string) => Number(new RegExp(`\\s${name}="(-?[\\d.e-]+)"`).exec(tag)?.[1] ?? NaN);
/** every line of words in a drawing: its text, where it stands and how strongly it is drawn (with the groups round it) */
export function rowsOf(html: string): Row[] {
  const out: Row[] = [], stack: { name: string; o: number; hidden: boolean; key: string }[] = []; let text: { key: string; x: number; y: number; o: number } | null = null, row: Row | null = null, depth = 0, open = false;
  for (const m of html.matchAll(/<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>|([^<]+)/g)) {
    if (m[5] !== undefined) { if (row && !stack.some((x) => x.name === "title")) { const top = stack.at(-1)!, o = top.hidden ? 0 : top.o; row.s += m[5]; const glue = row.words.length > 0 && !/^\s/.test(m[5]) && !open; m[5].trim().split(/\s+/).filter(Boolean).forEach((w, i) => { const last = row!.words.at(-1); if (i === 0 && glue && last && last.o === o) last.s += w; else row!.words.push({ s: w, o }); }); open = /\s$/.test(m[5]); } continue; }
    const name = m[2], tag = m[0];
    if (m[1]) { while (stack.length && stack.pop()!.name !== name); if (name === "text") { text = null; row = null; } else if (name === "tspan") depth--; continue; }
    const o = (stack.at(-1)?.o ?? 1) * opOf(tag), hidden = !!stack.at(-1)?.hidden || /visibility[:=]"?\s*hidden/.test(tag);
    const key = /data-key="([^"]*)"/.exec(tag)?.[1] ?? stack.at(-1)?.key ?? "";
    if (name === "text") { text = { key, x: num(tag, "x"), y: num(tag, "y"), o }; row = { ...text, s: "", words: [] }; out.push(row); depth = 0; }
    if (name === "tspan" && text) { if (depth === 0) { const dy = num(tag, "dy") || 0; text.y += dy; if (row && !row.s) { row.y = text.y; } else { row = { key: text.key, s: "", x: Number.isNaN(num(tag, "x")) ? text.x : num(tag, "x"), y: text.y, o, words: [] }; out.push(row); } } if (!m[4]) depth++; }
    if (!m[4]) stack.push({ name, o, hidden, key });
  }
  return out.map((r) => { const seen = r.words.filter((w) => w.o > 0); return { ...r, s: seen.length === r.words.length ? r.s : seen.map((w) => w.s).join(" "), o: Math.max(0, ...seen.map((w) => w.o)) }; }).filter((r) => r.s.trim());
}
const draw = (c: Compiled, plan: Plan, from: number, to: number, t: number, cam = cameraOf(c, plan, to)) => rowsOf(renderToStaticMarkup(React.createElement(Draw, { c, plan, from, to, t, cam, still: false })));
/** the words of a step that are the same before and after it, with the weakest they get on the way */
export function fading(c: Compiled, plan: Plan, from: number, to: number, times = [0.1, 0.25, 0.4, 0.5, 0.65, 0.85]): { s: string; key: string; rest: number; least: number; t: number }[] {
  if (sceneOf(c, from) !== sceneOf(c, to)) return []; // another picture
  const A = draw(c, plan, from, from, 1).filter((r) => r.o > 0.02), B = draw(c, plan, to, to, 1).filter((r) => r.o > 0.02), free = new Set(B), pairs: [Row, Row][] = [];
  const near = (a: Row, b: Row) => Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1;
  for (const how of [(a: Row, b: Row) => near(a, b), (a: Row, b: Row) => a.key !== "" && a.key === b.key]) for (const a of A) { if (pairs.some((p) => p[0] === a)) continue; const b = [...free].find((x) => x.s === a.s && how(a, x)); if (b) { free.delete(b); pairs.push([a, b]); } }
  if (!pairs.length) return [];
  const at = times.map((t) => ({ t, rows: draw(c, plan, from, to, t) }));
  return pairs.flatMap(([a, b]) => {
    const rest = Math.min(a.o, b.o); let least = 1, when = 0;
    if (rest < 1 && !near(a, b) && /:title$/.test(b.key)) return []; // the exception
    for (const { t, rows } of at) { const o = Math.max(0, ...rows.filter((r) => r.s === a.s && r.x >= Math.min(a.x, b.x) - 2 && r.x <= Math.max(a.x, b.x) + 2 && r.y >= Math.min(a.y, b.y) - 2 && r.y <= Math.max(a.y, b.y) + 2).map((r) => r.o)); if (o < least) { least = o; when = t; } }
    if (least < rest - 0.02) return [{ s: a.s, key: b.key, rest, least, t: when }];
    const twice = near(a, b) ? at.find(({ rows }) => rows.filter((r) => r.s === a.s && near(r, a) && r.o > 0.02).length > Math.max(...[A, B].map((q) => q.filter((r) => r.s === a.s && near(r, a)).length))) : undefined;
    return twice ? [{ s: a.s + " (twice)", key: b.key, rest, least, t: twice.t }] : [];
  });
}

/** the words two sayings of one thing share, in order (the longest such list). Words at the beginning of a line always count (`at`:
 *  the line and place of each word); the others only when at least half of the longer saying stays: else it is another sentence that happens to use the same small words */
export function shared(a: string[], b: string[], atA: number[][] = a.map((_, i) => [0, i]), atB: number[][] = b.map((_, i) => [0, i])): [number, number][] {
  const L = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out: [number, number][] = []; for (let i = 0, j = 0; i < a.length && j < b.length;) { if (a[i] === b[j]) out.push([i++, j++]); else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; }
  if (out.length * 2 >= Math.max(a.length, b.length)) return out;
  const first: [number, number][] = [];
  for (const [i, j] of out) if (atA[i][1] === atB[j][1] && (atA[i][1] === 0 || first.some(([x, y]) => x === i - 1 && y === j - 1))) first.push([i, j]);
  return first;
}
/** the words that stay while the rest of their saying changes, with the weakest they get on the way (a piece of the drawing is known by its key) */
export function fadingWords(c: Compiled, plan: Plan, from: number, to: number, times = [0.1, 0.25, 0.4, 0.5, 0.65, 0.85]): { s: string; key: string; rest: number; least: number; t: number }[] {
  if (sceneOf(c, from) !== sceneOf(c, to)) return [];
  const byKey = (rows: Row[]) => { const m = new Map<string, { s: string; o: number; at: number[] }[]>(); rows.forEach((r, line) => { if (r.key) m.set(r.key, [...(m.get(r.key) ?? []), ...r.words.map((w, i) => ({ ...w, at: [line, i] })).filter((w) => w.o > 0.02)]); }); return m; };
  const A = byKey(draw(c, plan, from, from, 1)), B = byKey(draw(c, plan, to, to, 1)), pairs: { key: string; s: string; rest: number; most: number }[] = [];
  for (const [key, b] of B) {
    const a = A.get(key); if (!a || a.map((w) => w.s).join(" ") === b.map((w) => w.s).join(" ")) continue;
    for (const [i, j] of shared(a.map((w) => w.s), b.map((w) => w.s), a.map((w) => w.at), b.map((w) => w.at))) pairs.push({ key, s: a[i].s, rest: Math.min(a[i].o, b[j].o), most: Math.max(a.filter((w) => w.s === a[i].s).length, b.filter((w) => w.s === a[i].s).length) });
  }
  if (!pairs.length) return [];
  const at = times.map((t) => ({ t, m: byKey(draw(c, plan, from, to, t)) }));
  return pairs.flatMap((p) => {
    let least = 1, when = 0, twice = false;
    for (const { t, m } of at) { const seen = (m.get(p.key) ?? []).filter((w) => w.s === p.s), o = Math.max(0, ...seen.map((w) => w.o)); if (seen.length > p.most) { twice = true; when = t; } if (o < least) { least = o; when = t; } }
    return least < p.rest - 0.02 || twice ? [{ s: p.s + (least < p.rest - 0.02 ? "" : " (twice)"), key: p.key, rest: p.rest, least, t: when }] : [];
  });
}
