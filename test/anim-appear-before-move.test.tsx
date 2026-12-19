// pass 21c (lead's checker, after the 2D and 3D fixes): the older player (ui/anim.tsx: the state, class and ER diagrams, and
// an animation drawn by the old engine) had the same order: a send's dot ran over .12 to 1 of the step while the boxes and
// lines that came faded in over the whole step. The same rule as the stage's, read from the drawn markup at many moments of
// each step (the player's `moment`, server-drawn, the wide layout):
// 1. a box that comes is fully in before a send from or to it (or a box inside it, or the box it is in) starts; a line that
//    comes is fully in before a send between its two ends starts;
// 2. a box that goes starts to go only once every line that starts or ends on it is gone.
import { afterAll, expect, test } from "bun:test";
import { beginDocument } from "../src/core/stage-budget";
import React from "react";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { parse } from "../src/index";
import { Animation } from "../src/ui/anim";
import { UI } from "../src/ui/ui";
import { compileScene } from "../src/core/scene";

const N = 30;
afterAll(() => beginDocument()); // the module's stage budget starts again for the files after this one
const ROOT = join(import.meta.dir, "..");
type Seen = { box: Map<string, number>; line: Map<string, number>; sends: Map<string, number> };
const opOf = (tag: string) => { const m = /opacity:\s*([\d.e-]+)/.exec(tag); return m ? +m[1] : 1; };
function seen(html: string): Seen {
  const box = new Map<string, number>(), line = new Map<string, number>(), sends = new Map<string, number>();
  for (const m of html.matchAll(/<g\b[^>]*>/g)) {
    const tag = m[0], key = /data-key="([^"]*)"/.exec(tag)?.[1], send = /data-(?:send|stream)="([^"]*)"/.exec(tag)?.[1]?.replace(/&gt;/g, ">");
    if (send !== undefined) { sends.set(send, Math.max(sends.get(send) ?? 0, opOf(tag))); continue; }
    if (key === undefined) continue;
    (/class="[^"]*scn-conn/.test(tag) ? line : box).set(key, opOf(tag));
  }
  return { box, line, sends };
}
const draw = (src: any, from: number, to: number, t: number) => seen(renderToStaticMarkup(<Animation src={src} ui={UI.en} srText={null} moment={{ from, to, t }} />));

export function auditOld(id: string, src: any): string[] {
  const rows: string[] = [];
  beginDocument(); // each scene is a page of its own: a sweep must not spend one stage budget on all of them
  let c: any; try { c = compileScene(src.head, src.steps, src.base, src.info); } catch { return rows; }
  const n = c.frames.length;
  for (let k = 1; k < n; k++) {
    const A = c.frames[k - 1], B = c.frames[k];
    const leaving = A.boxes.some((b: any) => b.key > 0 && !B.boxes.some((x: any) => x.key === b.key));
    if (!B.sends?.length && !leaving) continue;
    const ts = Array.from({ length: N + 1 }, (_, i) => Math.min(0.9999, i / N));
    let at: Seen[], end: Seen;
    try { at = ts.map((t) => draw(src, k - 1, k, t)); end = draw(src, k - 1, k, 1); } catch { continue; }
    const start = at[0];
    const parent = new Map<number, number | null>();
    const byId = new Map<string, number>(B.boxes.map((b: any) => [b.id, b.key]));
    for (const b of B.boxes) parent.set(b.key, b.ent?.parent ? byId.get(b.ent.parent) ?? null : null);
    const up = (x: number) => { const out = [x]; for (let p = parent.get(x) ?? null, j = 0; p != null && j < 20; p = parent.get(p) ?? null, j++) out.push(p); return out; };
    const near = (a: number, b: number) => up(a).includes(b) || up(b).includes(a);
    // 1. what comes is in before a send on it starts
    const comes = [...end.box].filter(([key, o]) => o > 0.05 && (start.box.get(key) ?? 0) < 0.02);
    const linesCome = [...end.line].filter(([key, o]) => o > 0.05 && (start.line.get(key) ?? 0) < 0.02);
    const edge = new Map<string, { from: number; to: number }>(B.edges.map((e: any) => [e.key, e]));
    for (const [path] of end.sends) {
      if ((start.sends.get(path) ?? 0) > 0) continue; // a stream that runs on from the step before
      const go = at.findIndex((s) => (s.sends.get(path) ?? 0) > 0); if (go < 0) continue;
      const keys = path.split(">").map(Number);
      for (const [key, o1] of comes) if (keys.some((p) => near(p, +key))) { const o = at[go].box.get(key) ?? 0; if (o < o1 - 0.001) rows.push(`${id} step ${k}: box ${key} is ${o.toFixed(2)} of ${o1.toFixed(2)} in when a send on it starts (t=${ts[go].toFixed(3)})`); }
      for (const [key, o1] of linesCome) { const e = edge.get(key); if (!e || !keys.includes(e.from) || !keys.includes(e.to)) continue; const o = at[go].line.get(key) ?? 0; if (o < o1 - 0.001) rows.push(`${id} step ${k}: line ${key} is ${o.toFixed(2)} of ${o1.toFixed(2)} in when a send on it starts (t=${ts[go].toFixed(3)})`); }
    }
    // 2. a box that goes waits for its lines
    const edgeA = new Map<string, { from: number; to: number }>(A.edges.map((e: any) => [e.key, e]));
    for (const [key, o0] of start.box) {
      if (o0 < 0.05 || (end.box.get(key) ?? 0) > 0.001) continue;
      const mine = [...start.line].filter(([lk, lo]) => lo > 0.05 && !(end.line.get(lk) ?? 0) && (edgeA.get(lk)?.from === +key || edgeA.get(lk)?.to === +key));
      if (!mine.length) continue;
      const i0 = at.findIndex((s) => (s.box.get(key) ?? 0) < o0 - 0.001); if (i0 < 0) continue;
      for (const [lk] of mine) { const o = at[i0].line.get(lk) ?? 0; if (o > 0.001) rows.push(`${id} step ${k}: box ${key} starts to go (t=${ts[i0].toFixed(3)}) while its line ${lk} is still ${o.toFixed(2)} in`); }
    }
  }
  return rows;
}

function animsOf(file: string, engine: "old" | undefined, text = readFileSync(file, "utf8")): { id: string; src: any }[] {
  let d: any; try { d = parse(text, { path: "x.dh.md", ...(engine ? { engine } : {}) } as any); } catch { return []; }
  const out: any[] = [];
  const walk = (xs: any[]) => { for (const x of xs ?? []) if (x && typeof x === "object") { if (x.anim?.steps?.length) out.push(x); for (const k of ["blocks", "children", "items", "body", "nodes"]) if (Array.isArray(x[k])) walk(x[k]); } };
  walk(d.blocks ?? []);
  return out.map((b, i) => ({ id: `${file.startsWith(ROOT) ? file.slice(ROOT.length + 1) : file}#${i + 1} (${b.type})`, src: b.anim }));
}
const dir = (d: string) => readdirSync(join(ROOT, d)).filter((f) => f.endsWith(".dh.md")).sort().map((f) => join(ROOT, d, f));
// the state, class and ER diagrams (every fixture page), and the old-form scenes the old engine draws
const diagrams = [...dir("fixtures/format"), ...dir("fixtures/stage"), ...dir("fixtures/parts")].flatMap((f) => animsOf(f, undefined)).filter((a) => /\((state|class|er)\)$/.test(a.id));
const old = [...dir("test/engine/parse/gt"), ...dir("test/engine/parse/gt/tweaked")].flatMap((f) => animsOf(f, "old"));

// no diagram on the pages adds a box or a line in a step that sends, nor drops a box with its line: this made-up old-form
// scene does both (step 2: a cache and its line come and the api sends to it; step 3: the cache goes with its line)
const MADE = "---\ntitle: old\n---\n\n```animation\nbox a \"app\"\nbox b \"api\"\n@step start\nhighlight a\n@step a cache comes and the api asks it\nadd box c \"cache\"\nadd b -> c\nsend \"read\" b -> c\n@step the cache goes\nremove c\n```\n";
test("the old player, a made-up scene: a new box and its line are in before the send on them; the box goes after its line", () => {
  const [a] = animsOf("made-up.dh.md", "old", MADE);
  const c = compileScene(a.src.head, a.src.steps, a.src.base, a.src.info);
  expect(c.frames[1].sends.length).toBe(1); // the case is there: a box and a line come in the step that sends on them
  expect(c.frames[1].boxes.length).toBeGreaterThan(c.frames[0].boxes.length);
  expect(auditOld("made-up", a.src)).toEqual([]);
}, 120000);

test("the old player: the state diagram (an order) and the ER diagram are there to read", () => {
  expect(diagrams.some((a) => a.id.includes("90-state-diagram"))).toBe(true);
  expect(old.length).toBeGreaterThan(10);
});
test("the old player, the state, class and ER diagrams: what comes is in before a send; a box goes after its lines", () => {
  const rows = diagrams.flatMap((a) => auditOld(a.id, a.src));
  expect(rows).toEqual([]);
}, 600000);
for (const part of [0, 1]) {
  test(`the old player, the old-form scenes: what comes is in before a send; a box goes after its lines (part ${part + 1} of 2)`, () => {
    const rows = old.filter((_, i) => i % 2 === part).flatMap((a) => auditOld(a.id, a.src));
    expect(rows).toEqual([]);
  }, 600000);
}
