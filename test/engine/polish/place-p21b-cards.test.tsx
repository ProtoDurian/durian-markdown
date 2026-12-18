// pass 21b (owner pick "Fix drop-off first"): cards inside cards' "drop-off" (line v1 -> r) sat 0.7 px under the nested
// "evening run" card (v2, inside the book van) at 390 px and wider: that card's bottom border ran into the pill. Pass 21's rule
// kept words clear only of cards that hold cards. A line's words keep at least 2 px CLEAR of EVERY card's drawn border (a
// holder, a card inside one, a plain card) and of every line they do not belong to, at every phone width and on desktop, every step.
import { afterAll, expect, test } from "bun:test";
import { beginDocument } from "../../../src/core/stage-budget";
import { compile } from "../../../src/engine/pipeline";
import type { EngineSrc } from "../../../src/engine/types";
import { allFixtureFences } from "../parse/fixtures";
import { gapHits, pillsAt } from "./clear-gap";
afterAll(() => beginDocument());
const WIDTHS = [...Array.from({ length: 161 }, (_, i) => 280 + i), 768, 1024, 1280, 1440, 1920];
const fixture = (id: string) => allFixtureFences().find((x) => x.id === id)!.src;
const sweep = (src: EngineSrc) => {
  const c = compile(src), rows: string[] = []; let seen = 0;
  for (const w of WIDTHS) { beginDocument(); const plan = c.plan(w);
    for (let k = 1; k < c.states.length; k++) { seen += pillsAt(c, plan, k, w); rows.push(...gapHits(c, plan, k, w)); } }
  return { rows, seen };
};

test("cards inside cards: every line's words keep 2 px clear of every card's border and every other line, every width and step", () => {
  const { rows, seen } = sweep(fixture("stage/15-animation-cards-inside-cards#1"));
  expect(seen).toBeGreaterThan(500);
  expect(rows).toEqual([]);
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
