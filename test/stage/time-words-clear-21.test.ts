// @ts-nocheck: a stage test as the others in this folder
// pass 21, words of the Format page's time scenes that a line still touched in a browser (Chromium Android emulation and
// WebKit iPhone emulation): the phone font measures a word 8 to 18% narrower than a browser draws it.
//  1. a marker line through the end of "render", "30–45: checking" and "early range"
//  2. a short bar's name under its row met the bars' bottom edge on a phone ("queued", "rolling", "ping")
//  3. the dashed "new sheet" arrow from above ran through the tick word "third"; the word now stands beside the arrow
import { expect, test } from "bun:test";
import { join } from "node:path";
import { compile } from "../../src/engine/pipeline";
import { curvePoints } from "../../src/engine/render/route";
import { textBox } from "../../src/engine/render/svg";
import { fencesOf } from "../engine/parse/fixtures";

const FENCES = fencesOf(join(import.meta.dir, "samples/format-stages.dh.md"));
const scenes = (title: string) => FENCES.filter((f) => f.text.includes(`title: ${title}`)).map((f) => compile(f.src));
const upright = (p) => { const q = curvePoints(p.d); return q.every((z) => Math.abs(z.x - q[0].x) < .01) ? { x: q[0].x, top: Math.min(...q.map((z) => z.y)), bot: Math.max(...q.map((z) => z.y)) } : null; };

test("a marker line keeps 3 px clear of a word's end at the browser's glyph width (1.2 times measured)", () => {
  const rows: string[] = []; let seen = 0;
  for (const [title, word] of [["A studio export", /^render$|checking/], ["Two clocks", /^early range$/], ["A pipeline", /^rolling$|^queued$/]] as const)
    for (const c of scenes(title)) for (let w = 280; w <= 420; w += 2) { const plan = c.plan(w);
      for (let k = 0; k < c.states.length; k++) { const fr = plan.frame(k);
        const lines = fr.filter((p) => p.k === "path" && /:at:/.test(p.id ?? "")).map(upright).filter(Boolean);
        for (const t of fr.filter((p) => p.k === "text" && word.test(p.lines.join(" ")))) { const m = textBox(t, plan.phone), gw = m.w * 1.2;
          const l = t.anchor === "middle" ? t.x - gw / 2 - 3 : t.anchor === "end" ? t.x - gw - 3 : t.x, r = t.anchor === "middle" ? t.x + gw / 2 + 3 : t.anchor === "end" ? t.x : t.x + gw + 3;
          const top = t.y - 12 * .78, bot = t.y + 12 * .25;
          for (const ln of lines) { if (ln.top >= bot || ln.bot <= top) continue; seen++;
            if (ln.x > l && ln.x < r) rows.push(`${title} w${w} k${k}: marker at ${ln.x.toFixed(1)} (${ln.top.toFixed(0)}..${ln.bot.toFixed(0)}) through "${t.lines.join(" ")}" ${l.toFixed(1)}..${r.toFixed(1)}`); } }
      } }
  expect(seen).toBeGreaterThan(0);
  expect(rows.slice(0, 10)).toEqual([]);
});

test("on a phone a short bar's name under its row keeps 3 px under the bars (its glyph box reaches 11.2 px over the baseline)", () => {
  const rows: string[] = []; let seen = 0;
  for (const [title, word] of [["A pipeline", /^queued$|^rolling$/], ["Repeated pings", /^ping$/]] as const)
    for (const c of scenes(title)) for (const w of [300, 312, 326, 342, 360, 375]) { const plan = c.plan(w);
      for (let k = 0; k < c.states.length; k++) { const fr = plan.frame(k);
        const bars = fr.filter((p) => p.k === "rect" && /stg-seg/.test(p.cls ?? "")).map((p) => p.rect);
        for (const t of fr.filter((p) => p.k === "text" && word.test(p.lines.join(" ")))) { const half = textBox(t, plan.phone).w * .6, top = t.y - 11.2;
          for (const b of bars) { if (t.x + half <= b.x || t.x - half >= b.x + b.w || b.y + b.h > t.y || b.y + b.h < top - 12) continue; seen++;
            if (top - (b.y + b.h) < 3) rows.push(`${title} w${w} k${k}: "${t.lines.join(" ")}" glyph top ${top.toFixed(1)}, bar bottom ${(b.y + b.h).toFixed(1)}`); } }
      } }
  expect(seen).toBeGreaterThan(0);
  expect(rows.slice(0, 10)).toEqual([]);
});

test("a tick word an arrow from above passes stands 3 px clear of it at the browser's glyph width; the arrow stays whole", () => {
  const rows: string[] = []; let seen = 0;
  for (const c of scenes("A print desk")) for (const w of [520, 640, 700, 860, 1000, 1280]) { const plan = c.plan(w);
    for (let k = 0; k < c.states.length; k++) { const fr = plan.frame(k);
      const arrows = fr.filter((p) => p.k === "path" && /:arrow:/.test(p.id ?? "")).map((p) => ({ p, ln: upright(p) })).filter((a) => a.ln);
      for (const t of fr.filter((p) => p.k === "text" && p.lines.join(" ") === "third")) { const m = textBox(t, plan.phone), top = t.y - 12 * .78 - 3, bot = t.y + 12 * .25 + 3;
        const l = t.anchor === "end" ? t.x - m.w * 1.2 : t.anchor === "middle" ? t.x - m.w * .6 : t.x, r = l + m.w * 1.2;
        for (const { p, ln } of arrows) { if (ln.top >= bot || ln.bot <= top) continue; seen++; if (ln.x <= l - 3 || ln.x >= r + 3) continue;
          rows.push(`w${w} k${k}: arrow piece ${p.id} at ${ln.x.toFixed(1)} (${ln.top.toFixed(0)}..${ln.bot.toFixed(0)}) through "third" ${top.toFixed(0)}..${bot.toFixed(0)}`); }
        for (const { p, ln } of arrows) if (p.arrow && ln.bot - ln.top < 19.5) rows.push(`w${w} k${k}: head piece ${p.id} only ${(ln.bot - ln.top).toFixed(1)} px`); }
    } }
  expect(seen).toBeGreaterThan(0);
  expect(rows.slice(0, 10)).toEqual([]);
});
