import { expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { compile } from "../../../src/engine/pipeline";
import { Draw, cameraOf, frameOf } from "../../../src/engine/render/svg";
import { curvePoints } from "../../../src/engine/render/route";
import { portAt, routeGeom, routePts } from "../../../src/core/route";
import { beginDocument } from "../../../src/core/stage-budget";
import { stateDiagram } from "../../../src/core/state";
import { Animation } from "../../../src/ui/anim";
import { UI } from "../../../src/ui/ui";

// Kirin's Format example, including the queue sizes reserved for both arriving items.
const BUFFERS = `layout: graph
plain app [box]: app
plain out [queue] title="send buffer"
plain rcv [queue] title="receive buffer"
plain peer [box]: reader
plain s1 [token]: seg 1
plain s2 [token]: seg 2
app -> out
out -> rcv
rcv -> peer
@step The app writes a segment. It waits in the send buffer as an item.
app -> out: seg 1
show s1
s1 in out
@step The second one joins behind it.
app -> out: seg 2
show s2
s2 in out
@step The oldest leaves first and waits in the receive buffer.
s1 at rcv
@step The reader takes it.`;
const scene = (attrs: Record<string, string> = {}) => {
  beginDocument();
  return compile({ body: BUFFERS, line0: 0, fence: { layout: "graph", look: "classic", ...attrs }, roles: {}, format12: true });
};

test("grown buffers connect through facing borders, straight on phones and desktops, including static plans", () => {
  const misses: string[] = [];
  for (const attrs of [{}, { static: "true" }] as Record<string, string>[]) {
    const c = scene(attrs);
    expect(c.problems.filter(p => !p.warn)).toEqual([]);
    for (const w of [300, 313, 330, 347, 363, 380, 390, 430, 700, 768, 1024, 1178]) {
      const plan = c.plan(w);
      for (let k = 0; k < c.states.length; k++) {
        const rects = plan.rects(k);
        for (const p of frameOf(plan, k)) {
          if (p.k !== "path" || !p.key.startsWith("rel:")) continue;
          const rel = c.model.relations[p.id!], a = rects[rel.from], b = rects[rel.to];
          const pts = curvePoints(p.d), start = pts[0], end = pts.at(-1)!;
          const down = b.y >= a.y + a.h, right = b.x >= a.x + a.w;
          const vertical = down && Math.min(a.x + a.w, b.x + b.w) > Math.max(a.x, b.x);
          const horizontal = right && Math.min(a.y + a.h, b.y + b.h) > Math.max(a.y, b.y);
          const clean = vertical ? pts.every(q => Math.abs(q.x - start.x) < 0.05) && Math.abs(start.y - a.y - a.h - 3) < 0.1 && Math.abs(end.y - b.y + 0.4) < 0.1
            : horizontal ? pts.every(q => Math.abs(q.y - start.y) < 0.05) && Math.abs(start.x - a.x - a.w - 3) < 0.1 && Math.abs(end.x - b.x + 0.4) < 0.1 : false;
          if (!clean) misses.push(`${"static" in attrs ? "static" : "live"} w${w} step${k} ${p.key}: ${p.d}`);
        }
      }
    }
  }
  expect(misses).toEqual([]);
});

test("a few pixels of port drift snap onto the span shared by facing sides in both directions", () => {
  for (const [sa, sb, b] of [
    ["b", "t", { x: 3, y: 140, w: 60, h: 40 }],
    ["t", "b", { x: -3, y: -140, w: 60, h: 40 }],
    ["r", "l", { x: 140, y: 3, w: 60, h: 40 }],
    ["l", "r", { x: -140, y: -3, w: 60, h: 40 }],
  ] as const) {
    const pts = routePts({ x: 0, y: 0, w: 60, h: 40 }, b, { sa, sb, oa: 0, ob: 0, m: 0.5 });
    expect(pts.length).toBe(2);
    expect(Math.min(Math.abs(pts[1].x - pts[0].x), Math.abs(pts[1].y - pts[0].y))).toBeLessThan(0.001);
  }
});

test("a small jog without a shared port span stays orthogonal instead of cutting diagonally", () => {
  const g = routeGeom({ x: 0, y: 0, w: 20, h: 40 }, { x: 22, y: 140, w: 20, h: 40 }, { sa: "b", sb: "t", oa: 0, ob: 0, m: 0.5 });
  expect(g.segs?.length).toBeGreaterThan(1);
  expect(g.c1.x).toBe(g.P.x);
  expect(g.c2.x).toBe(g.Q.x);
});

test("explicit tree diagonals keep their course instead of snapping their endpoints", () => {
  const pts = routePts({ x: 0, y: 0, w: 60, h: 40 }, { x: 3, y: 140, w: 60, h: 40 }, { sa: "b", sb: "t", oa: 0, ob: 0, m: 0.5, line: true });
  expect(pts).toEqual([{ x: 30, y: 43 }, { x: 33, y: 137 }]);
});

test("snapping a diamond's port follows its sloping outline", () => {
  const a = { x: 0, y: 0, w: 60, h: 60, kind: "diamond" }, b = { x: 3, y: 160, w: 60, h: 60, kind: "diamond" };
  const pts = routePts(a, b, { sa: "b", sb: "t", oa: 0, ob: 0, m: 0.5 });
  expect(pts[0]).toEqual(portAt(a, "b", 1.5));
  expect(pts[1]).toEqual(portAt(b, "t", -1.5));
});

test("the dot is a travelling send token, and leaves the completed buffer arrow, including reduced-motion stills", () => {
  const c = scene(), plan = c.plan(330);
  for (const still of [false, true]) {
    const resting = renderToStaticMarkup(<Draw c={c} plan={plan} from={0} to={1} t={1} cam={cameraOf(c, plan, 1)} still={still} />);
    expect(resting).not.toContain("eng-rest");
    expect(resting).toContain("seg 1");
  }
  const moving = renderToStaticMarkup(<Draw c={c} plan={plan} from={0} to={1} t={0.65} cam={cameraOf(c, plan, 1)} still={false} />);
  expect(moving).toContain("dot:app-&gt;out");
});

test("a completed state transition keeps its arrow and clears its travelling dot in static output", () => {
  beginDocument();
  const diagram = stateDiagram({ name: "state", attrs: {}, bodyLine: 1, head: '[start] -> a\na -> b "go"', steps: [{ title: "Wait", raw: "at a", line: 5 }, { title: "Go", raw: "fire go", line: 7 }] });
  expect(diagram.errors).toEqual([]);
  const html = renderToStaticMarkup(<Animation src={diagram.src} ui={UI.en} static="2" srText={null} />);
  expect(html).toContain("scn-arrow-head");
  expect(html).not.toContain("scn-send-dot");
});
