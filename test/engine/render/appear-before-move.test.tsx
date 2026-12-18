// pass 21c (Kirin, "Animation: cards inside cards", the Desk row): on a step the dots ran along the new lines first and the
// lines and their "next" / "mended" pills faded in after them (lines faded in over t .35 to 1, the dots ran over .1 to .9).
// The rule, for every animation fixture, every step, every layout and look, measured on the drawn frames of the player
// (Draw at many moments of the step, the opacity each drawn thing has):
// 1. a thing that appears is fully in before a dot (a send, a token, a stream, a lost one) that starts or ends on it, or runs
//    along it, starts to move: a card (its box and words) before the dots from or to it (or to a card inside it, or the card
//    it is in); a line and its words or pill before the dots along that line; anything else the step's frame adds (a layout's
//    own pills and marks, which name no thing) before every dot of the step;
// 2. a line that appears on a card that appears is never more in than that card (they fade in together, or the line after);
// 3. a card that leaves starts to go only once every line that starts or ends on it is gone.
import { afterAll, beforeAll, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { compile } from "../../../src/engine/pipeline";
import { Draw, cameraOf, frameOf, modelAt } from "../../../src/engine/render/svg";
import { useAtomTable } from "../../../src/engine/render/atoms";
import { allFixtureFences, fencesOf } from "../parse/fixtures";
import { beginDocument } from "../../../src/core/stage-budget";

beforeAll(() => useAtomTable([])); // opacities in the style attribute, so they can be read
afterAll(() => { useAtomTable(null); beginDocument(); }); // (and the module's stage budget starts again for the files after this one)

const N = 40; // moments per step (and every step's own edges)
type Seen = { op: Map<string, number>; dots: Set<string> };
const unq = (s: string) => s.replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&amp;/g, "&").replace(/&quot;/g, '"');
function opOf(tag: string): number {
  const m = /opacity:(calc\([^)]*\*\s*([\d.e-]+)\)|[\d.e-]+)/.exec(tag);
  if (!m) return 1;
  return m[2] !== undefined ? +m[2] : +m[1];
}
function seen(html: string): Seen {
  const op = new Map<string, number>();
  for (const m of html.matchAll(/<(?:g|rect|text|circle|path)\b[^>]*\bdata-key="([^"]*)"[^>]*>/g)) {
    const k = unq(m[1]), o = opOf(m[0]);
    op.set(k, Math.max(op.get(k) ?? 0, o)); // a word that changes is drawn twice (the old one going): the most-in counts
  }
  // the dots on their way (by their line): a send's dot (not one at rest at its line's end), a stream's, a lost one's.
  // A dot drawn without its line's name still counts, for every line (so a dot the player draws some other way is not missed)
  const dots = new Set<string>();
  for (const m of html.matchAll(/<circle\b[^>]*class="eng-dot(?! eng-rest)[^"]*"[^>]*>/g)) if (opOf(m[0]) > 0.001) dots.add(/data-key="dot:([^"]*)"/.exec(m[0])?.[1] ? unq(/data-key="dot:([^"]*)"/.exec(m[0])![1]) : "*");
  return { op, dots };
}
const draw = (c: any, plan: any, from: number, to: number, t: number) =>
  seen(renderToStaticMarkup(<Draw c={c} plan={plan} from={from} to={to} t={t} cam={cameraOf(c, plan, to)} still={false} />));
const keysOf = (html: Seen) => new Set(html.op.keys());

export function audit(id: string, src: any, widths: number[]): string[] {
  const rows: string[] = [];
  beginDocument(); // each animation is a page of its own: a sweep must not spend one stage budget on all of them
  const c = compile(src);
  for (const w of widths) {
    const plan = c.plan(w);
    for (let k = 1; k < c.states.length; k++) {
      const A = frameOf(plan, k - 1), B = frameOf(plan, k);
      const mo = c.motions[k];
      const dots = (mo?.events ?? []).some((e: any) => e.k === "send");
      const was = keysOf(draw(c, plan, k - 1, k - 1, 1)), now = draw(c, plan, k - 1, k, 1);
      const fresh = [...now.op.keys()].filter((x) => !was.has(x) && !x.startsWith("say:") && !x.startsWith("dot:"));
      const leaving = [...was].filter((x) => !now.op.has(x));
      if (!fresh.length && !leaving.length) continue;
      if (!dots && !leaving.length && !fresh.some((x) => x.startsWith("rel:"))) continue;
      const ts = Array.from({ length: N + 1 }, (_, i) => Math.min(0.9999, i / N));
      const at = ts.map((t) => draw(c, plan, k - 1, k, t));
      const mA = modelAt(c, k - 1), mB = modelAt(c, k);
      // 1. what appears is in before a dot that starts or ends on it (or runs along it) moves
      const sends = (mo?.events ?? []).filter((e: any) => e.k === "send") as { rel: string; from: string; to: string }[];
      const line = (rel: string) => [...new Set(["*", rel])];
      const near = (a: string, b: string) => { const up = (x: string) => { const out = [x]; for (let p = mB.things[x]?.parent ?? null, n = 0; p && n < 20; p = mB.things[p]?.parent ?? null, n++) out.push(p); return out; }; return up(a).includes(b) || up(b).includes(a); };
      const dotsOf = (x: string): string[] => {
        const rel = /^(?:rel|pill|lbl):(.*)$/.exec(x)?.[1]; if (rel) return line(rel);
        const thing = /^t:([^:]+)/.exec(x)?.[1] ?? (/^box:([^:]+):/.exec(x)?.[1]);
        if (thing && mB.things[thing]) return ["*", ...sends.filter((e) => near(e.from, thing) || near(e.to, thing)).map((e) => e.rel)];
        return ["*", ...sends.map((e) => e.rel)];
      };
      for (const x of fresh) {
        const want = new Set(dotsOf(x)), go = at.findIndex((s) => [...s.dots].some((d) => want.has(d)));
        if (go < 0) continue;
        const o = at[go].op.get(x) ?? 0;
        if (o < 0.999) rows.push(`${id} w${w} step ${k}: "${x}" is ${o.toFixed(2)} in when a dot on it starts (t=${ts[go].toFixed(3)}, ${[...at[go].dots].filter((d) => want.has(d)).join(" ")})`);
      }
      // 2. a new line on a new card is never more in than the card
      const newBox = new Set(B.filter((p: any) => p.k === "box" && p.id && !A.some((q: any) => q.k === "box" && q.id === p.id)).map((p: any) => p.id as string));
      for (const p of B as any[]) {
        if (p.k !== "path" || !p.key.startsWith("rel:") || A.some((q: any) => q.key === p.key)) continue;
        const rel = mB.relations[p.id]; if (!rel) continue;
        for (const end of [rel.from, rel.to]) {
          if (!newBox.has(end)) continue;
          const bk = `t:${end}`;
          for (const [i, s] of at.entries()) { const lo = s.op.get(p.key) ?? 0, bo = s.op.get(bk) ?? 1; if (lo > bo + 0.01) { rows.push(`${id} w${w} step ${k}: line ${p.key} is ${lo.toFixed(2)} in, its new card ${end} ${bo.toFixed(2)} (t=${ts[i].toFixed(3)})`); break; } }
        }
      }
      // 3. a card that leaves goes once its lines are gone
      for (const p of A as any[]) {
        if (p.k !== "box" || !p.id || B.some((q: any) => q.k === "box" && q.id === p.id)) continue;
        const lines = (A as any[]).filter((q) => q.k === "path" && q.key.startsWith("rel:") && !B.some((r: any) => r.key === q.key) && (mA.relations[q.id]?.from === p.id || mA.relations[q.id]?.to === p.id));
        if (!lines.length) continue;
        const i0 = at.findIndex((s) => (s.op.get(p.key) ?? 0) < 0.999);
        if (i0 < 0) continue;
        for (const q of lines) { const lo = at[i0].op.get(q.key) ?? 0; if (lo > 0.001) rows.push(`${id} w${w} step ${k}: card ${p.id} starts to go (t=${ts[i0].toFixed(3)}) while its line ${q.key} is still ${lo.toFixed(2)} in`); }
      }
    }
  }
  return rows;
}

const fences = allFixtureFences().filter((f) => !f.file.startsWith("hostile/"));
const ok = (f: (typeof fences)[number]) => { try { beginDocument(); const c = compile(f.src); return c.states.length > 1; } catch { return false; } };
const steps = fences.filter(ok);

test("the Desk row (cards inside cards): the new lines and their pills are in before the dots move", () => {
  const f = steps.find((x) => x.id === "stage/15-animation-cards-inside-cards#1")!;
  expect(audit(f.id, f.src, [390, 1280])).toEqual([]);
}, 60000);

// no fixture has a card leave with its line in one step; this one does (step 2: the cache and its line go)
test("a card that leaves goes after its line (a made-up scene: the cache leaves with its line)", () => {
  const text = "---\ntitle: leave\nroles:\n  client: c1\n  server: c2\n---\n\n```animation\nclient a: browser\nserver b: api\nserver c: cache\n@step One: hello\na -> b: ping\nb -> c: look\n@step Two: the cache leaves\nhide c\n@step Three: it comes back\nshow c\nb -> c: read\n```\n";
  const f = fencesOf("leave.dh.md", text)[0];
  const c = compile(f.src), plan = c.plan(1280);
  expect(frameOf(plan, 1).some((p: any) => p.key === "rel:b->c") && !frameOf(plan, 2).some((p: any) => p.key === "rel:b->c" || p.key === "t:c")).toBe(true); // the case is there
  expect(audit("leave", f.src, [360, 390, 1280])).toEqual([]);
}, 60000);

for (const half of [0, 1, 2, 3]) {
  test(`every animation fixture, every step: what appears is in before a dot moves; a card goes after its lines (part ${half + 1} of 4, 360/390/1280)`, () => {
    const rows: string[] = [];
    for (const [i, f] of steps.entries()) if (i % 4 === half) rows.push(...audit(f.id, f.src, [360, 390, 1280]));
    expect(rows).toEqual([]);
  }, 600000);
}
