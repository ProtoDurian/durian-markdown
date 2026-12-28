// Rules of a drawing that hold in every step (0.13.0): a thing's state chip keeps one place, off every line and inside the frame, counted
// with its own width; the camera's buttons are there only where they are of use; three short columns stay side by side on a phone or stand
// below each other at one width; a card is as high as its words; a still picture's lines stay inside its frame.
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToString } from "react-dom/server";
import { compile, compilePlayer } from "../../../src/engine/pipeline";
import { frameOf, needsCamera, wholeOf } from "../../../src/engine/render/svg";
import { EngineStage } from "../../../src/engine/render/svg";
import { curvePoints } from "../../../src/engine/render/route";
import { UI } from "../../../src/ui/ui";
import { allFixtureFences } from "../parse/fixtures";
import { beginDocument, docBudget } from "../../../src/core/stage-budget";
import { parse } from "../../../src/index";
import { DhDocument } from "../../../src/react/index";

const src = (body: string, fence = {}) => ({ body, line0: 1, fence, roles: {}, format12: true });
const player = (body: string, fence = {}) => { const s = src(body, fence); return compilePlayer(compile(s), s); };
const THREE = (a: string, b: string, c: string) => `role now c2: yours\nrole base c1: base\nrole next c4: theirs\n## current\nnow x [box]: ${a}\n## base\nbase y [box]: ${b}\n## incoming\nnext z [box]: ${c}\nx -> y\nz -> y\n@step One: Compare.\nx -> y: look\n@step Two: And the other.\nz -> y: look`;

describe("a state chip keeps one place", () => {
  test("in every fixture at a phone's and a desktop's width: the same distance to its thing in all steps, inside the frame", () => {
    const moved = new Set<string>(), out = new Set<string>(); let chips = 0;
    for (const f of allFixtureFences()) {
      let c; try { beginDocument(); const raw = compile(f.src); if (raw.problems.some((p) => !p.warn)) continue; c = compilePlayer(raw, f.src); } catch { continue; }
      for (const w of [356, 730]) {
        beginDocument(); const plan = c.plan(w), W = wholeOf(plan), at = new Map<string, Set<string>[]>();
        for (let k = 1; k < c.states.length; k++) {
          if (plan.inside?.(k)) continue;
          const rects = plan.rects(k);
          for (const p of frameOf(plan, k)) {
            if (p.k !== "chip" || !p.id || !/eng-state/.test(p.cls ?? "") || /stg-keymark/.test(p.cls ?? "") || !rects[p.id]) continue;
            const r = rects[p.id], n = p.words.length; chips++;
            const s = at.get(p.id) ?? [new Set(), new Set(), new Set()]; at.set(p.id, s);
            s[0].add(String(Math.round(p.x - r.x))); s[1].add(`${n}:${Math.round(r.x + r.w - p.x)}`); s[2].add(String(Math.round(p.y - r.y)));
            if (p.x < W.x - 1 || p.x > W.x + W.w || p.y < W.y - 12) out.add(`${f.id} ${w} ${p.id}`);
          }
        }
        // one place: one height, and one distance from the left side, or from the right side for each length of its words
        for (const [id, [l, r, y]] of at) { const words = new Set([...r].map((v) => v.split(":")[0])); if (y.size > 1 || (l.size > 1 && r.size > words.size)) moved.add(`${f.id} ${w} ${id}`); }
      }
    }
    expect(chips).toBeGreaterThan(30);
    expect([...out]).toEqual([]);
    expect([...moved]).toEqual([]);
  }, 60000);
});

test("a part draws the same on a server that has drawn many pages before (each part has a budget of its own)", () => {
  const md = `---\nformat: 12\n---\n\n\`\`\`animation\n${THREE("mine | port 4000", "old | port 3000", "new | port 3000")}\n\`\`\`\n`;
  const page = () => renderToString(<DhDocument doc={parse(md, { path: "p.dh.md" })} />);
  beginDocument(); const fresh = page();
  beginDocument(); docBudget().charge("other pages", docBudget().left().work - 10);
  expect(page()).toBe(fresh); expect(fresh).toContain("stg-plan");
  beginDocument();
});

describe("the camera's buttons", () => {
  const small = "layout: graph\nplain a: A\nplain b: B\na -> b\n@step One: x.\nlight a\n@step Two: y.\nlight b";
  test("a picture that is all in view has none; zoom on the fence asks for them", () => {
    const c = player(small), z = player(small, { zoom: "" });
    expect(needsCamera(c, c.plan(730))).toBe(false); expect(needsCamera(z, z.plan(730))).toBe(true);
    expect(renderToString(<EngineStage compiled={z} ui={UI.en} />)).toMatch(/data-cam="[\d ]+"/);
    expect(renderToString(<EngineStage compiled={c} ui={UI.en} />)).toContain('data-cam=""');
  });
});

describe("three columns of one card on a phone", () => {
  const boxes = (body: string, w: number) => { const c = player(body), r = c.plan(w).rects(1); return ["x", "y", "z"].map((id) => r[id]); };
  test("short words: side by side on a 390 px phone, at one width and one height", () => {
    const [x, y, z] = boxes(THREE("mine | port 4000", "old | port 3000", "new | port 3000"), 356);
    expect(x.y).toBe(y.y); expect(y.y).toBe(z.y); expect(x.x + x.w).toBeLessThan(y.x); expect(y.x + y.w).toBeLessThan(z.x);
    expect(Math.abs(x.w - y.w) + Math.abs(y.w - z.w)).toBeLessThan(1);
  });
  test("long words: all three below each other, as wide as each other, never two and a wide third", () => {
    const [x, y, z] = boxes(THREE("the settings of your own project | port 4000", "the version it was made from | port 3000", "the version that comes in now | port 3000"), 326);
    expect(x.y + x.h).toBeLessThan(y.y); expect(y.y + y.h).toBeLessThan(z.y);
    expect(x.x).toBe(y.x); expect(y.x).toBe(z.x); expect(x.w).toBe(y.w); expect(y.w).toBe(z.w);
  });
});

test("a still picture (no steps) keeps its lines inside its frame on a phone", () => {
  const c = compile(src("role a c1: a\n## One\na x [box]: X\na y [box]: Y\na z [box]: Z\n## Two\na q [box]: Q\nx -> q\ny -> q\nz -> q\nq -> x: back"));
  for (const w of [326, 356, 380]) { const plan = c.plan(w), W = wholeOf(plan);
    for (const p of frameOf(plan, 0)) if (p.k === "path" && p.key.startsWith("rel:")) for (const t of curvePoints(p.d)) { expect(t.x).toBeGreaterThanOrEqual(W.x - 1); expect(t.x).toBeLessThanOrEqual(W.x + W.w + 1); } }
});
