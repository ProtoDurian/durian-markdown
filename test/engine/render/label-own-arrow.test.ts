// The words of an arrow stand nearer to it than to any other arrow (format 12, the columns layout): a number on a short arrow between two
// boxes of a phone's row once stood beside the arrow under the row, and read as a second name of that one.
import { describe, expect, test } from "bun:test";
import { compile } from "../../../src/engine/pipeline";
import { chipsOffLines } from "../../../src/engine/layouts/lanes/chips";
import type { Item } from "../../../src/core/stage-core";
import { curvePoints } from "../../../src/engine/render/route";

const BODY = `title: An order
## Orders
s shop: Shop | the website
s api: API | the desk | bookings
## Workers
w poll: poller | starts search
w hold: holder | holds seats
w buy: buyer | buys tickets
## Seats
d count: Counter | counts seats
d rail: Railway | the company | sells seats
## _ under Orders..Seats
d store: Store | messages and lists | carries 2, 5 and 6
shop -> api: 1
api -> poll: 2
poll -> count: 3
count -> rail: 4
count -> hold: 5
hold -> buy: 6
buy -> rail: 7
`;
const c = compile({ body: BODY, line0: 1, fence: {}, roles: { s: 1, w: 3, d: 4 }, format12: true });
for (const w of [320, 328, 338, 344, 356, 390, 730]) test(`${w} px: each number is by its own arrow`, () => {
  const frame = c.plan(w).frame(0), far: string[] = [];
  const lines = frame.flatMap((p) => (p.k === "path" && p.key.startsWith("rel:") ? [{ id: p.key.slice(4), pts: curvePoints(p.d) }] : [])); expect(lines.length).toBe(7);
  const gap = (x: number, y: number, pts: { x: number; y: number }[]) => Math.min(...pts.slice(1).flatMap((q, i) => Array.from({ length: 41 }, (_, u) => { // to the pill round the number: 28 x 20
    const px = pts[i].x + ((q.x - pts[i].x) * u) / 40, py = pts[i].y + ((q.y - pts[i].y) * u) / 40; return Math.hypot(Math.max(0, Math.abs(px - x) - 14), Math.max(0, Math.abs(py - y) - 10)); })));
  for (const rel of Object.values(c.model.relations)) {
    const word = frame.find((p) => p.k === "text" && p.lines.join() === rel.label) as { x: number; y: number } | undefined; expect(word).toBeDefined();
    const near = lines.map((l) => ({ id: l.id, d: gap(word!.x, word!.y - 4, l.pts) })), own = near.find((n) => n.id === rel.id)!.d;
    for (const n of near) if (n.id !== rel.id && n.d < own - 1) far.push(`${rel.label}: ${Math.round(own)} px from its arrow, ${Math.round(n.d)} px from ${n.id}`);
  }
  expect(far).toEqual([]);
});

// a probe on made-up items: arrow 6 runs under a card that fills the room over it, arrow 7 is 25 px below it, and the number 6 lies on 7
describe("with no clear place by its own arrow", () => {
  const model = compile({ body: "p a: A\np b: B\np c: C\np d: D\np card: Card\na -> b: 6\nc -> d: 7\n", line0: 1, fence: {}, roles: { p: 1 }, format12: true }).model;
  const wire = (id: string, y: number) => ({ k: "path", id, pts: [[60, y], [220, y]], curve: "line", ink: "ink", arrow: true }) as unknown as Item;
  const place = (y: number, card: boolean) => {
    const chip = { k: "box", x: 120, y, w: 28, h: 20, cls: "stg-chip", bar: { "edge-label": "6" } } as unknown as Item;
    const over = { k: "box", id: "card", x: 0, y: 0, w: 280, h: 96, cls: "stg-card" } as unknown as Item;
    const out = chipsOffLines([wire("a>b", 80), wire("c>d", 105), chip, ...(card ? [over] : [])], model, 1, 280, 160)[2] as { x: number; y: number };
    return { x: out.x, y: out.y };
  };
  test("a label that lies on the other arrow still gets off it", () => {
    const p = place(96, true), on = (y: number) => p.y < y + 2 && p.y + 20 > y - 2 && p.x < 222 && p.x + 28 > 58;
    expect(p).not.toEqual({ x: 120, y: 96 }); expect([80, 105].filter(on)).toEqual([]); expect(p.y).toBeGreaterThan(96); // off both arrows and off the card
  });
  test("with room it goes to its own arrow", () => { const p = place(96, false); expect(p.y + 20).toBeLessThan(80); });
  test("a label that only stands nearer to the other one stays where it was", () => expect(place(112, true)).toEqual({ x: 120, y: 112 }));
});
