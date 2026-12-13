import { expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { compile } from "../../../src/engine/pipeline";
import { Draw, cameraOf, textBox } from "../../../src/engine/render/svg";
import { poppinsW, measure, fontSize } from "../../../src/core/stage-core";
import { atSizes } from "../../../src/engine/render/font";
import type { Prim, Plan } from "../../../src/engine/types";
import { CHIP_H, chipW } from "../../../src/engine/render/prims";
import { allFixtureFences } from "../parse/fixtures";

const fixtures = allFixtureFences();
const scene = (id: string) => compile(fixtures.find(f => f.id === id)!.src);
type Word = Extract<Prim, { k: "text" }>;
type Box = Extract<Prim, { k: "box" }>;
const faceWidth = (t: Word, phone: boolean) => atSizes(phone, () => Math.max(0, ...t.lines.map(s => poppinsW(s, t.font))));
function spokenPills(html: string) {
  return [...html.matchAll(/data-key="lbl:([^"]+)"[^>]*>([\s\S]*?)<\/text>/g)].flatMap(label => {
    const spans = [...label[2].matchAll(/<tspan[^>]*>([^<]*)<\/tspan>/g)].map(m => m[1]);
    const lines = spans.length ? spans : [label[2]];
    const box = [...html.matchAll(/data-key="pill:([^"]+)"[^>]*><rect x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)].find(m => m[1] === label[1]);
    return box ? [{ text: lines.join(" ").replace(/\s+/g, " ").trim(), lines, x: +box[2], y: +box[3], w: +box[4], h: +box[5] }] : [];
  });
}

test("matrix cell captions keep seven pixels inside their own backing", () => {
  const c = scene("stage/04-animation-a-swimlane-matrix#1");
  for (const width of [313, 560, 600, 624, 640, 664, 700]) {
    const plan = c.plan(width), frame = plan.frame(1);
    const words = frame.filter((p): p is Word => p.k === "text" && p.ink === "tone" && p.tone === "accent" && p.lines.some(l => /the request|leaves/.test(l)));
    expect(words.length).toBeGreaterThan(0);
    for (const t of words) {
      const backing = frame.filter((p): p is Box => p.k === "box" && /gf-soft/.test(p.cls ?? "") && t.x >= p.rect.x && t.x < p.rect.x + p.rect.w && t.y > p.rect.y && t.y <= p.rect.y + p.rect.h)
        .sort((a, b) => a.rect.w * a.rect.h - b.rect.w * b.rect.h)[0];
      expect(backing).toBeDefined();
      expect(t.x - backing.rect.x).toBeGreaterThanOrEqual(7);
      expect(t.x + faceWidth(t, plan.phone)).toBeLessThanOrEqual(backing.rect.x + backing.rect.w - 7);
    }
  }
});

test("matrix card body lines fit the real font between their eight-pixel insets", () => {
  const c = scene("stage/04-animation-a-swimlane-matrix#1");
  for (const width of [313, 560, 600, 624, 640, 664, 700]) {
    const plan = c.plan(width), frame = plan.frame(4);
    const card = frame.find((p): p is Box => p.k === "box" && p.id === "mx:u3")!;
    const words = frame.filter((p): p is Word => p.k === "text" && p.font === "sub" && p.x >= card.rect.x && p.x < card.rect.x + card.rect.w && p.y > card.rect.y && p.y <= card.rect.y + card.rect.h);
    expect(words.map(w => w.lines.join(" ")).join(" ")).toBe("thumbnail shown");
    for (const t of words) expect(t.x + faceWidth(t, plan.phone)).toBeLessThanOrEqual(card.rect.x + card.rect.w - 8);
  }
});

test("a speech bubble leaves its side padding after the face's full drawn width", () => {
  const c = scene("format/63-animation-an-array-a-map-and-a-tree-in-one-scene#1");
  for (const width of [286, 313, 664, 700]) {
    const plan = c.plan(width);
    const html = renderToStaticMarkup(<Draw c={c} plan={plan} from={0} to={1} t={1} cam={cameraOf(c, plan, 1)} still={true} />);
    const bubble = html.match(/data-key="say:ana"[^>]*><rect[^>]*width="([\d.]+)"/);
    expect(bubble).not.toBeNull();
    const actual = atSizes(plan.phone, () => poppinsW("my orders, please", "sub"));
    expect(+bubble![1]).toBeGreaterThanOrEqual(actual + 16);
  }
});

test("a bin's added count stays above its first row of items at every step", () => {
  const c = scene("stage/34-animation-bins#2");
  for (const width of [286, 313, 327, 347, 664, 700]) {
    const plan = c.plan(width);
    for (let step = 1; step < c.states.length; step++) {
      const frame = plan.frame(step);
      const deltas = frame.filter((p): p is Word => p.k === "text" && p.lines.some(l => /^\+(20|24)$/.test(l)));
      for (const t of deltas) {
        const bin = frame.filter((p): p is Box => p.k === "box" && p.id?.startsWith("bin:") === true && t.x > p.rect.x && t.x <= p.rect.x + p.rect.w && t.y > p.rect.y && t.y <= p.rect.y + p.rect.h)[0];
        expect(bin).toBeDefined();
        const units = frame.filter((p): p is Box => p.k === "box" && p.id?.startsWith("unit:") === true && p.id.endsWith("@" + bin.id!.slice(4)));
        expect(units.length).toBeGreaterThan(0);
        // Four pixels for the glyph descent, four clear pixels before the item row.
        expect(t.y + 8).toBeLessThanOrEqual(Math.min(...units.map(p => p.rect.y)));
      }
    }
  }
});

test("a spoken line's pill is measured at its drawn semibold weight", () => {
  const c = scene("format/56-animation-streams-meters-and-colours#1");
  for (const width of [286, 313, 327, 664, 700]) {
    const plan = c.plan(width);
    const html = renderToStaticMarkup(<Draw c={c} plan={plan} from={1} to={2} t={1} cam={cameraOf(c, plan, 2)} still={true} />);
    const label = spokenPills(html).find(p => p.text === "storm: every second");
    expect(label).toBeDefined();
    const bold = atSizes(plan.phone, () => Math.max(...label!.lines.map(s => measure(s, "small-b"))) * fontSize("sub") / fontSize("small-b"));
    expect(label!.w).toBeGreaterThanOrEqual(bold + 12);
  }
});

test("a long spoken label fits beside a phone node without covering its meter", () => {
  const c = scene("format/56-animation-streams-meters-and-colours#1");
  for (const width of [286, 300, 312, 326, 664, 700]) {
    const plan = c.plan(width), html = renderToStaticMarkup(<Draw c={c} plan={plan} from={1} to={2} t={1} cam={cameraOf(c, plan, 2)} still={true} />);
    const label = spokenPills(html).find(p => p.text === "storm: every second");
    expect(label).toBeDefined();
    for (const p of plan.frame(2)) if ((p.k === "box" && !p.container) || (p.k === "rect" && p.cls === "eng-meter")) {
      const b = p.rect, a = label!;
      expect(a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y).toBe(false);
    }
  }
});

test("viewport edge chevrons keep clear of the words drawn at the edge", () => {
  const c = scene("format/52-animation-pods-nodes-a-service#1");
  let hints = 0;
  for (const width of [286, 300, 312, 326, 664]) {
    const plan = c.plan(width);
    for (let step = 1; step < c.states.length; step++) {
      const html = renderToStaticMarkup(<Draw c={c} plan={plan} from={step - 1} to={step} t={1} cam={cameraOf(c, plan, step)} still={true} />);
      const edge = html.match(/class="eng-edges[^"]*"[^>]*>([\s\S]*?)<\/g>/)?.[1] ?? "";
      const words = plan.frame(step).filter((p): p is Word => p.k === "text").map(p => {
        const b = textBox(p, plan.phone), w = faceWidth(p, plan.phone);
        return { ...b, x: p.anchor === "middle" ? p.x - w / 2 : p.anchor === "end" ? p.x - w : p.x, w };
      });
      for (const path of edge.matchAll(/<path d="([^"]+)"/g)) {
        hints++;
        const [x, y, dx, dy, ex, ey] = path[1].match(/-?\d+(?:\.\d+)?/g)!.map(Number);
        const pts = [{ x, y }, { x: x + dx, y: y + dy }, { x: x + dx + ex, y: y + dy + ey }];
        for (let i = 1; i < pts.length; i++) for (let u = 0; u <= 20; u++) {
          const q = { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * u / 20, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * u / 20 };
          expect(words.some(b => q.x > b.x - 2 && q.x < b.x + b.w + 2 && q.y > b.y - 2 && q.y < b.y + b.h + 2)).toBe(false);
        }
      }
    }
  }
  expect(hints).toBeGreaterThan(0);
});

test("viewport hints also avoid a token's words and backing", () => {
  const c = scene("format/52-animation-pods-nodes-a-service#1"), base = c.plan(286), cam = cameraOf(c, base, 1);
  const draw = (plan: Plan) => renderToStaticMarkup(<Draw c={c} plan={plan} from={0} to={1} t={1} cam={cam} still={true} />);
  const paths = (html: string) => [...(html.match(/class="eng-edges[^"]*"[^>]*>([\s\S]*?)<\/g>/)?.[1] ?? "").matchAll(/<path d="([^"]+)"/g)].map(m => m[1]);
  const original = paths(draw(base));
  expect(original.length).toBeGreaterThan(0);
  const [x, y] = original[0].match(/-?\d+(?:\.\d+)?/g)!.map(Number);
  // A custom layout may put a token where the viewport's decorative hint was.
  const chip: Extract<Prim, { k: "chip" }> = { k: "chip", key: "test-token", x: x - 6, y: y - 3, words: "T42", role: "svc" };
  const plan: Plan = { ...base, frame: k => [...base.frame(k), chip] };
  const w = atSizes(base.phone, () => chipW(chip.words));
  for (const path of paths(draw(plan))) {
    const [a, b, dx, dy, ex, ey] = path.match(/-?\d+(?:\.\d+)?/g)!.map(Number);
    const points = [{ x: a, y: b }, { x: a + dx, y: b + dy }, { x: a + dx + ex, y: b + dy + ey }];
    for (let i = 1; i < points.length; i++) for (let u = 0; u <= 20; u++) {
      const q = { x: points[i - 1].x + (points[i].x - points[i - 1].x) * u / 20, y: points[i - 1].y + (points[i].y - points[i - 1].y) * u / 20 };
      expect(q.x > chip.x - 1 && q.x < chip.x + w + 1 && q.y > chip.y - 1 && q.y < chip.y + CHIP_H + 1).toBe(false);
    }
  }
});
