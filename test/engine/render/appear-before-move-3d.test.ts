// pass 21c (lead's checker, after the 2D fix): the 3D stage (render/three.ts viewAt, its own clock in mount3d) had the same
// order: its packets ran over local .12 to 1 of the step while the things and lines that came faded in over the whole step
// (3D: the stateless replay system in layers; the seven network layers). The same rule as the 2D stage's, read from the 3D
// view at many moments of each step (viewAt is pure: no WebGL):
// 1. a thing (a cube, a group) that comes is fully in before a packet from or to it (or a thing inside it, or the thing it is
//    in) starts; a line that comes is fully in before a packet between its two ends starts;
// 2. a thing that goes starts to go only once every line that starts or ends on it is gone.
import { afterAll, expect, test } from "bun:test";
import { beginDocument } from "../../../src/core/stage-budget";
import { compile } from "../../../src/engine/pipeline";
import { viewAt, stepMs3, tweenMs } from "../../../src/engine/render/three";
import { allFixtureFences } from "../parse/fixtures";

const N = 24;
type V = ReturnType<typeof viewAt>;
export function audit3(id: string, src: any, widths: number[]): string[] {
  const rows: string[] = [];
  beginDocument(); // each animation is a page of its own: a sweep must not spend one stage budget on all of them
  let c: any; try { c = compile(src); } catch { return rows; }
  for (const w of widths) {
    let plan: any; try { plan = c.plan(w); } catch { continue; } // (a fixture over the page's work budget draws no stage)
    for (let k = 1; k < c.states.length; k++) {
      let at: V[], end: V, start: V;
      try {
        end = viewAt(c, plan, k, { from: k - 1, t: 0.9999, quiet: true }); start = viewAt(c, plan, k, { from: k - 1, t: 0, quiet: true });
        // (nothing to read: no packet, nothing that goes)
        if (!end.sends.length && !start.items.some((i) => i.o > 0.05 && !(end.items.find((x) => x.key === i.key)?.o))) continue;
        at = Array.from({ length: N + 1 }, (_, i) => viewAt(c, plan, k, { from: k - 1, t: Math.min(0.9999, i / N), quiet: true }));
      } catch { continue; }
      const ts = Array.from({ length: N + 1 }, (_, i) => Math.min(0.9999, i / N));
      const o0 = new Map(start.items.map((i) => [i.key, i.o])), e0 = new Map(start.edges.map((e) => [e.key, e.o]));
      const parent = new Map(end.items.map((i) => [i.key, i.parent]));
      const up = (x: number) => { const out = [x]; for (let p = parent.get(x) ?? null, n = 0; p != null && n < 20; p = parent.get(p) ?? null, n++) out.push(p); return out; };
      const near = (a: number, b: number) => up(a).includes(b) || up(b).includes(a);
      // 1. what comes is in before a packet on it moves
      const comes = end.items.filter((i) => i.o > 0.05 && (o0.get(i.key) ?? 0) < 0.02 && !String(i.id).endsWith("~slot"));
      const linesCome = end.edges.filter((e) => e.o > 0.05 && (e0.get(e.key) ?? 0) < 0.02);
      for (const [si, s] of end.sends.entries()) {
        const go = at.findIndex((v) => (v.sends[si]?.p ?? 0) > 0.0001); if (go < 0) continue;
        for (const i of comes) if (s.path.some((p) => near(p, i.key))) { const o = at[go].items.find((x) => x.key === i.key)?.o ?? 0; if (o < i.o - 0.001) rows.push(`${id} w${w} step ${k}: ${i.id} is ${o.toFixed(2)} of ${i.o.toFixed(2)} in when a packet on it starts (t=${ts[go].toFixed(3)})`); }
        for (const e of linesCome) if (s.path.includes(e.from) && s.path.includes(e.to)) { const o = at[go].edges.find((x) => x.key === e.key)?.o ?? 0; if (o < e.o - 0.001) rows.push(`${id} w${w} step ${k}: line ${e.key} is ${o.toFixed(2)} in when a packet on it starts (t=${ts[go].toFixed(3)})`); }
      }
      // 2. a thing that goes waits for its lines
      const goes = start.items.filter((i) => i.o > 0.05 && !(end.items.find((x) => x.key === i.key)?.o));
      const linesGo = start.edges.filter((e) => e.o > 0.05 && !(end.edges.find((x) => x.key === e.key)?.o));
      for (const i of goes) {
        const mine = linesGo.filter((e) => e.from === i.key || e.to === i.key); if (!mine.length) continue;
        const i0 = at.findIndex((v) => (v.items.find((x) => x.key === i.key)?.o ?? 0) < i.o - 0.001); if (i0 < 0) continue;
        for (const e of mine) { const o = at[i0].edges.find((x) => x.key === e.key)?.o ?? 0; if (o > 0.001) rows.push(`${id} w${w} step ${k}: ${i.id} starts to go (t=${ts[i0].toFixed(3)}) while its line ${e.key} is still ${o.toFixed(2)} in`); }
      }
    }
  }
  return rows;
}

afterAll(() => beginDocument()); // the module's stage budget starts again for the files after this one
const fences = allFixtureFences().filter((f) => !f.file.startsWith("hostile/"));

test("3D: the stateless replay system in layers and the seven network layers: what comes is in before a packet leaves", () => {
  const rows: string[] = [];
  for (const f of fences.filter((x) => /64-3d-the-stateless-replay|69-3d-the-seven-network/.test(x.id))) rows.push(...audit3(f.id, f.src, [390, 1280]));
  expect(rows).toEqual([]);
}, 120000);

test("3D: a cube that goes waits for its line (a made-up scene: the cache leaves with its line)", () => {
  const { fencesOf } = require("../parse/fixtures");
  const text = "---\ntitle: leave\nroles:\n  client: c1\n  server: c2\n---\n\n```animation\nclient a: browser\nserver b: api\nserver c: cache\n@step One: hello\na -> b: ping\nb -> c: look\n@step Two: the cache leaves\nhide c\n@step Three: it comes back\nshow c\nb -> c: read\n```\n";
  const f = fencesOf("leave.dh.md", text)[0];
  expect(audit3("leave", f.src, [390, 1280])).toEqual([]);
}, 60000);

test("3D: a step with no packet keeps its length; one whose things come first is longer by the things' part", () => {
  const f = fences.find((x) => x.id === "stage/15-animation-cards-inside-cards#1")!, c = compile(f.src), plan = c.plan(1280);
  expect(stepMs3(c, plan, 1, 2)).toBe(tweenMs(1, c.motions[2])); // Evening: no send
  expect(stepMs3(c, plan, 2, 3)).toBeCloseTo(tweenMs(1, c.motions[3]) + 500, 5); // Desk: sends on new lines
}, 60000);

for (const part of [0, 1]) {
  test(`3D, every animation fixture, every step: what comes is in before a packet; a thing goes after its lines (part ${part + 1} of 2, 390/1280)`, () => {
    const rows: string[] = [];
    for (const [i, f] of fences.entries()) if (i % 2 === part) rows.push(...audit3(f.id, f.src, [390, 1280]));
    expect(rows).toEqual([]);
  }, 600000);
}
