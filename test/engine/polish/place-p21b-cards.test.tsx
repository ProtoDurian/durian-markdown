// pass 21b (owner pick "Fix drop-off first"): cards inside cards' "drop-off" (line v1 -> r) sat 0.7 px under the nested
// "evening run" card (v2, inside the book van) at 390 px and wider: that card's bottom border ran into the pill. Pass 21's rule
// kept words clear only of cards that hold cards. A line's words keep at least 2 px CLEAR of EVERY card's drawn border (a
// holder, a card inside one, a plain card) and of every line they do not belong to, at every phone width and on desktop, every step.
import { afterAll, expect, test } from "bun:test";
import { beginDocument } from "../../../src/core/stage-budget";
import { compile } from "../../../src/engine/pipeline";
import type { EngineSrc } from "../../../src/engine/types";
import { allFixtureFences, fencesOf } from "../parse/fixtures";
import { besideHits, drawnAt, gapHits, lineGap, pillsAt } from "./clear-gap";
afterAll(() => beginDocument());
const WIDTHS = [...Array.from({ length: 161 }, (_, i) => 280 + i), 768, 1024, 1280, 1440, 1920];
const fixture = (id: string) => allFixtureFences().find((x) => x.id === id)!.src;
const sweep = (src: EngineSrc) => {
  const c = compile(src), rows: string[] = []; let seen = 0;
  for (const w of WIDTHS) { beginDocument(); const plan = c.plan(w);
    for (let k = 1; k < c.states.length; k++) { seen += pillsAt(c, plan, k, w); rows.push(...gapHits(c, plan, k, w)); } }
  return { rows, seen };
};

// the one place with no room (0.11.1 list): on desktop, step 1, "drop-off" (v1 -> r) goes between the readers' two cards inside r, a
// 30 px gap for a 20 px pill that needs 30.4 px for 2 px of clear ink either side: 0.8 to 1.1 px of ink from r2 (pass 21: across r1)
const NO_ROOM = /^w(768|1024|1280|1440|1920) k1 chip "drop-off" card r2 foreign gap (0\.[89]|1\.[01])$/;
test("cards inside cards: every line's words keep 2 px clear of every card's border and every other line, every width and step", () => {
  const { rows, seen } = sweep(fixture("stage/15-animation-cards-inside-cards#1"));
  expect(seen).toBeGreaterThan(500);
  expect(rows.filter((r) => !NO_ROOM.test(r))).toEqual([]);
}, 300000);

// the checker's next finds on the pass 21 build: two arrows' "12 each" on the corner shop's border (360 px, step 2); a key's
// "two wheels" across the parts shelf and the fitter (375 px, step 1); Learn's lanes example, "read" and "1 row" on the app's
// and the database's borders (375 px): those two are the ends of their own line, in a short gap with room beside it
const LEARN_LANES: EngineSrc = { body: "title: A request\nlayout: lanes\nrole app c1\nrole data c3\n## App\napp web: app\n## Store\ndata db: database\n@step Ask: The app asks for a row.\nweb -> db: read\n@step Answer: The store replies.\ndb -> web: 1 row", line0: 1, fence: {}, roles: {}, format12: false };
test("two arrows, a key, Learn's lanes: words keep 2 px clear of every card's border, every width and step", () => {
  const all: string[] = []; let pills = 0;
  for (const [name, src] of [["two arrows", fixture("stage/18-animation-two-arrows-one-label-each#1")], ["a key", fixture("stage/19-animation-a-key#1")], ["learn lanes", LEARN_LANES]] as const) {
    const { rows, seen } = sweep(src); pills += seen; all.push(...rows.map((r) => `${name} ${r}`));
  }
  expect(pills).toBeGreaterThan(1000);
  expect(all).toEqual([]);
}, 300000);

// pass 21b r2: the service mesh's "retry" (net -> e2) sat 3.4 px inside node 2's border on desktop at step 11 (1.8 px clear):
// the gap between node 2's edge and e2 has room, but the placer's grid stopped 0.2 px short of it
test("a service mesh: every pill keeps 2 px clear of every card's border and every other line, every width and step", () => {
  const { rows, seen } = sweep(fixture("format/53-animation-a-service-mesh#1"));
  expect(seen).toBeGreaterThan(1000);
  expect(rows).toEqual([]);
}, 300000);

// pass 21b r3: the Format page's "words of a step" (a parcel's trip): at step 6 the van is lit, and its ring (4 px outside the card, a
// 2 px stroke) is an outline too: "load" (hub -> van) sat 1.45 px from the ring, the same since pass 21
const FM = "---\ntitle: p21\nroles:\n  client: c1\n  server: c2\n  store: c3\n  job: c4\n  cache: c5\n  ops: c6\n  plain: c0\nformat: 12\n---\n\n";
const PARCEL = ["```animation", "title: A parcel's trip | one word at a time", "layout: graph", "role sender c1: the sender", "role depot c2: the depot", "role road c3: the road", "role door c4: the recipient",
  "sender s [person]: sender", "depot hub [box]: depot", 'depot shelf [queue] title="shelf"', 'road way [group] title="road" legacy-layout="column"', "  road van [box]: van", "  door r [person]: recipient", "sender p [token]: parcel",
  "s -> hub: drop off", "hub -> van: load", "van -> r: deliver", "hide p", "hide way", "hide van", "hide r",
  "@step show, at: The parcel appears at the sender.", "show p", "p at s", "@step at: It moves to the depot.", "p at hub", "@step in: It goes onto the shelf, a queue.", "p in shelf",
  "@step is: A word under a thing tells its state.", "hub is open", "p is sorted", "@step tone, dim: A colour for the good news; the van waits, dimmed.", "show way, van", "tone hub good", "dim van",
  "@step light, say: The van is lit, and a note stands beside it.", "dim van off", "light van: next to leave", "say van above: ready",
  "@step then: One hop after the other, in beats. The van is loaded, then the parcel is on it.", "hub -> van: load", "then", "p at van",
  "@step at: The van drives to the recipient, and the parcel arrives with it.", "show r", "van -> r: deliver", "p at r",
  "@step hide, text: The van leaves, and the depot's text changes.", "hide van", "text hub: depot | closed", "foot: Every line above is one word of a step.", "```"].join("\n");
test("the words of a step: every pill keeps 2 px clear of every card's border and a lit card's ring, every width and step", () => {
  const { rows, seen } = sweep(fencesOf("p21b.dh.md", FM + PARCEL + "\n")[0].src);
  expect(seen).toBeGreaterThan(500);
  expect(rows).toEqual([]);
}, 300000);

// pass 21b r4 (review of the moved drop-off section): a pill must stay readable as its own line's label. Cards inside cards has two
// "next"s (check in -> shelve, shelve -> lend); at step 3 both sat by shelve -> lend, the check in -> shelve one 27 px from its line
// (the same since pass 21): the 24 px gap between check in and shelve has no room for the pill. Each words chip sits by its own
// line (the nearest line, within 16 px), or becomes a numbered mark by it with its words in the key under the picture
test("cards inside cards: every line's words sit by their own line (or a numbered mark by it), every width and step", () => {
  const c = compile(fixture("stage/15-animation-cards-inside-cards#1")), rows: string[] = [];
  for (const w of WIDTHS) { beginDocument(); const plan = c.plan(w); for (let k = 1; k < c.states.length; k++) rows.push(...besideHits(c, plan, k, w)); }
  expect(rows).toEqual([]);
}, 300000);

// pass 21b r5 (picture review of the Layers page's "The session, set up and kept"): the red SYN-ACK and the blue ClientHello sat inside
// the laptop card 1 px above its border (4 px from its edge: with both painted strokes, 0.8 px of clear ink), and the blue pills of the
// short laptop -> router arrow sat by the red line, as its pair (their line was matched to another step's line). On a phone every pill
// keeps 2 px of clear ink from every card (its holder too) and reads as its own line's label (or is a numbered mark by it)
const PHONES = WIDTHS.filter((w) => w <= 440);
// the one row pass 21 had too (0.11.1 list): at 326 px, step 5, the second "the server's flight" sits by the red line
const KNOWN = new Set([`w326 k5 "the server's flight" by sv->hr, as another "the server's flight"`]);
test("the session, set up and kept: on a phone every pill keeps 2 px of ink off every card and reads as its own line's", () => {
  const c = compile(fixture("stage/example-layers#2")), rows: string[] = [];
  for (const w of PHONES) { beginDocument(); const plan = c.plan(w);
    for (let k = 1; k < c.states.length; k++) rows.push(...gapHits(c, plan, k, w), ...besideHits(c, plan, k, w).filter((r) => !KNOWN.has(r))); }
  expect(rows).toEqual([]);
}, 300000);

// pass 21b r6 (picture review of the moved pills): two renderer pills r1..r5 moved off their own line. The service mesh's "encrypted"
// (pxa -> e1, step 2, an 18 px line boxed in by the orders pod, the network card and node 1's edge) sat 6 px from e1 -> net on a
// phone, the line that carries "encrypted" the step after; sharding's "user 250" (router -> s2, step 1) went under the router, 17 px
// off its line, beside the router's other arrow. Each keeps 2 px of clear ink (the sweeps above) and its own line is the nearest:
// "user 250" within 16 px of it ("encrypted" has no such place: it sits in the orders pod, above the proxy its line leaves)
const ownLine = (id: string, k: number, rel: string, within: number) => {
  const c = compile(fixture(id)), rows: string[] = [];
  for (const w of WIDTHS) { beginDocument(); const plan = c.plan(w); const d = drawnAt(c, plan, k, w);
    for (const p of d.pills) { if (p.name !== `pill ${rel}`) continue;
      const ds = d.lines.map((l) => ({ id: l.id, g: lineGap(p.box, l.pts) })).sort((a, b) => a.g - b.g);
      if (ds[0]?.id !== rel || ds[0].g > within) rows.push(`w${w} ${rel} nearest ${ds[0]?.id} ${ds[0]?.g.toFixed(1)}`); } }
  return rows;
};
test("the service mesh's \"encrypted\" and sharding's \"user 250\" sit nearest their own line, every width", () => {
  expect([...ownLine("format/53-animation-a-service-mesh#1", 2, "pxa->e1", Infinity), ...ownLine("format/50-animation-sharding-then-rebalancing#1", 1, "router->s2", 16)]).toEqual([]);
  expect(sweep(fixture("format/50-animation-sharding-then-rebalancing#1")).rows.filter((r) => / k1 pill router->s2 /.test(r))).toEqual([]);
}, 300000);
