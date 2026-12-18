// Stage look: a card that holds nothing and shows only its name keeps it left, at the card's padding (as the lanes stage cards
// draw it), and in the middle of its height; a card that holds things (lines, values) keeps its title at the top-left.
import { describe, expect, test } from "bun:test";
import { cardPad, thingPrims } from "../../../src/engine/render/prims";
import { compile } from "../../../src/engine/pipeline";
import { textBox } from "./audit";
import type { Prim, Rect, Thing, ThingState } from "../../../src/engine/types";

const thing = (o: Partial<Thing> & { id: string }): Thing => ({
  role: null, title: o.id, lines: [], flags: [], shape: "box", layout: null, container: false, parent: null, region: null, order: 0,
  values: null, keys: {}, chart: null, src: { line: 1 }, ...o,
});
const state = (o: Partial<ThingState> = {}): ThingState => ({ visible: true, at: null, in: null, side: null, is: null, text: null, tone: null, dim: false, values: null, lifted: false, open: false, ...o });
const texts = (ps: Prim[]) => ps.filter((p): p is Extract<Prim, { k: "text" }> => p.k === "text");
const title = (ps: Prim[], id: string) => texts(ps).find((p) => p.key === `t:${id}:title`)!;

/** the gaps from the title's ink box to the card's edges (left, right, top, bottom) */
function gaps(p: Extract<Prim, { k: "text" }>, r: Rect, phone: boolean, bottom = r.y + r.h) {
  const b = textBox(p, phone);
  return { l: b.x - r.x, r: r.x + r.w - (b.x + b.w), t: b.y - r.y, b: bottom - (b.y + b.h) };
}

describe("stage look: a card with only its name: left at the padding, centred in height", () => {
  for (const phone of [false, true]) {
    test(`a one-line name sits at the left padding, in the middle of the height (${phone ? "phone" : "wide"})`, () => {
      const r: Rect = { x: 40, y: 20, w: 120, h: 50 };
      const p = title(thingPrims(thing({ id: "hub", title: "hub" }), state(), r, "stage", phone), "hub");
      expect(p.anchor).toBe("start");
      expect(p.x).toBe(r.x + cardPad(phone).px);
      const g = gaps(p, r, phone);
      expect(Math.abs(g.t - g.b)).toBeLessThanOrEqual(3);
      expect(g.l).toBeLessThan(g.r);
    });
    test(`a name that wraps to two lines is centred in height as a block (${phone ? "phone" : "wide"})`, () => {
      const r: Rect = { x: 0, y: 0, w: 74, h: 60 };
      const p = title(thingPrims(thing({ id: "s1", title: "hill station" }), state(), r, "stage", phone), "s1");
      expect(p.lines.length).toBe(2);
      expect(p.anchor).toBe("start");
      const g = gaps(p, r, phone);
      expect(Math.abs(g.t - g.b)).toBeLessThanOrEqual(3);
    });
  }
  test("a card with a meter centres its name in the height above the meter", () => {
    const r: Rect = { x: 0, y: 0, w: 80, h: 60 };
    const ps = thingPrims(thing({ id: "hub", title: "hub", keys: { level: "10" } }), state(), r, "stage", false);
    const p = title(ps, "hub"), meter = ps.find((q) => q.key === "t:hub:meter") as Extract<Prim, { k: "rect" }>;
    expect(p.anchor).toBe("start");
    const g = gaps(p, r, false, meter.rect.y);
    expect(g.t).toBeGreaterThan(8);
    expect(Math.abs(g.t - g.b)).toBeLessThanOrEqual(4);
  });
  test("a state chip on the edge does not move the name to the top", () => {
    const r: Rect = { x: 0, y: 40, w: 160, h: 60 };
    const p = title(thingPrims(thing({ id: "db", title: "db" }), state({ is: "ok" }), r, "stage", false), "db");
    expect(p.anchor).toBe("start");
    const g = gaps(p, r, false);
    expect(Math.abs(g.t - g.b)).toBeLessThanOrEqual(3);
  });
});

describe("stage look: a card that holds things keeps its title top-left", () => {
  test("a card with lines", () => {
    const r: Rect = { x: 0, y: 0, w: 160, h: 90 };
    const ps = thingPrims(thing({ id: "a", title: "Orders", lines: ["one", "two"] }), state(), r, "stage", false);
    const p = title(ps, "a");
    expect(p.anchor).toBe("start");
    expect(gaps(p, r, false).t).toBeLessThan(14);
    expect(texts(ps).find((q) => q.key === "t:a:lines")!.anchor).toBe("start");
  });
  test("a card with values", () => {
    const ps = thingPrims(thing({ id: "a", title: "row", values: ["1", "2"] }), state(), { x: 0, y: 0, w: 160, h: 70 }, "stage", false);
    expect(title(ps, "a").anchor).toBe("start");
    expect(gaps(title(ps, "a"), { x: 0, y: 0, w: 160, h: 70 }, false).t).toBeLessThan(14);
  });
  test("a card whose step gives it lines", () => {
    const ps = thingPrims(thing({ id: "a", title: "cache" }), state({ text: ["hit"] }), { x: 0, y: 0, w: 160, h: 70 }, "stage", false);
    expect(title(ps, "a").anchor).toBe("start");
    expect(gaps(title(ps, "a"), { x: 0, y: 0, w: 160, h: 70 }, false).t).toBeLessThan(14);
  });
  test("a group still heads at its top-left", () => {
    const ps = thingPrims(thing({ id: "g", title: "stations", container: true }), state(), { x: 0, y: 0, w: 260, h: 100 }, "stage", false);
    expect(title(ps, "g").anchor).toBe("start");
  });
});

// the Format page's 'streams, meters and colours' (pass 21c: these cards went top-left when the fence left look=classic)
const STREAMS = `layout: graph
role store c3: the store
role st c1: stations
role hub c2: the hub
st field [graph box group] legacy-layout="column": stations
  st s1 [box]: hill station
  st s2 [box]: lake station
  st s3 [box]: city station
hub hub [box] level="10" note="keeps readings until it has a full batch": hub
store db [cylinder] level="20" note="its meter: how full it is": readings store
s1 -> hub
s2 -> hub
s3 -> hub
hub -> db
@step Three stations send a reading every few seconds. The hub keeps them in a buffer.
s1 ~> hub
set hub level=45`;

describe("a real fence: the stations and the hub: names left, centred in height", () => {
  for (const width of [1280, 390]) test(`streams, meters and colours at ${width}`, () => {
    const c = compile({ body: STREAMS, line0: 1, fence: { layout: "graph" }, roles: {}, format12: true });
    expect(c.problems.filter((q) => !q.warn).map((q) => q.msg)).toEqual([]);
    const plan = c.plan(width), frame = plan.frame(0), rects = plan.rects(0), phone = width < 480;
    for (const id of ["s1", "s2", "s3", "hub"]) {
      const p = title(frame, id), r = rects[id];
      expect(p.anchor).toBe("start");
      // the padding is the card's (it may tighten to fit the words: prims/fit.ts); the bottom is the meter's top when it has one
      const meter = frame.find((q) => q.key === `t:${id}:meter`) as Extract<Prim, { k: "rect" }> | undefined;
      const g = gaps(p, r, phone, meter ? meter.rect.y : r.y + r.h);
      expect(p.x - r.x).toBeGreaterThanOrEqual(4);
      expect(p.x - r.x).toBeLessThanOrEqual(cardPad(phone).px);
      expect(Math.abs(g.t - g.b)).toBeLessThanOrEqual(3);
    }
    expect(title(frame, "field").anchor).toBe("start");
  });
});

// the reference: a lanes stage card is sized to its words, which keep to its top; its one-line name must not move
const LANES = `title: A market morning | crates in, crates out
layout: lanes
## Farms
job a: hill farm | apples
## Market
store m: market hall | one floor
## Shops
client s: corner shop
client t: station kiosk
@step Arrive: The farm brings a load.
a -> m: 30 crates
@step Share: The hall sends some on.
m -> s, t: 12 each`;

describe("the lanes stage cards keep their words where the lanes measured them", () => {
  test("wordsTop keeps a name-only card's title at the top padding", () => {
    const r: Rect = { x: 0, y: 0, w: 140, h: 60 };
    const p = title(thingPrims(thing({ id: "s", title: "corner shop" }), state(), r, "stage", false, true), "s");
    expect(p.anchor).toBe("start");
    expect(gaps(p, r, false).t).toBeLessThan(14);
  });
  for (const width of [1280, 390]) test(`a lanes drawing's name-only cards: title as high as a card with lines (${width})`, () => {
    const c = compile({ body: LANES, line0: 1, fence: {}, roles: { job: 1, store: 2, client: 3 }, format12: true });
    expect(c.problems.filter((q) => !q.warn).map((q) => q.msg)).toEqual([]);
    const phone = width < 480, plan = c.plan(width), frame = plan.frame(0), rects = plan.rects(0);
    for (const id of ["s", "t"]) {
      const p = title(frame, id), r = rects[id];
      expect(p.anchor).toBe("start");
      expect(p.font).toBe(title(frame, "m").font);
      expect(p.y - r.y).toBeCloseTo(title(frame, "m").y - rects.m.y, 5); // as high as the card with lines (market hall | one floor)
    }
  });
});
