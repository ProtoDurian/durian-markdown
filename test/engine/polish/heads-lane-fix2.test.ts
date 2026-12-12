// pass 20, lane heads (Kirin: "arrow heads are bent too early").
// 1. The Format page's "a sent token becomes an item": app -> send buffer is a straight slanted line, but the graph layout moves
//    its ends out to the drawn (grown) borders, and the control points moved with them: the line became an S and its head sat
//    tilted on the curve (every view). A straight line now stays straight between its moved ends.
import { expect, test } from "bun:test";
import { compile } from "../../../src/engine/pipeline";
import { frameOf } from "../../../src/engine/render/svg";
import { headOf } from "../heads-scan";

const SENT = ["layout: graph", "plain app [box]: app", 'plain out [queue] title="send buffer"', 'plain rcv [queue] title="receive buffer"', "plain peer [box]: reader",
  "plain s1 [token]: seg 1", "plain s2 [token]: seg 2", "app -> out", "out -> rcv", "rcv -> peer",
  "@step The app writes a segment. It waits in the send buffer as an item.", "app -> out: seg 1", "show s1", "s1 in out",
  "@step The second one joins behind it.", "app -> out: seg 2", "show s2", "s2 in out",
  "@step The oldest leaves first and waits in the receive buffer.", "s1 at rcv", "@step The reader takes it."].join("\n");

test("the sent token's app -> send buffer is straight to its head at every width (it was an S, the head tilted on it)", () => {
  const c = compile({ body: SENT, line0: 0, fence: { layout: "graph", look: "classic" }, roles: {}, format12: true } as never);
  const rows: string[] = []; let seen = 0;
  for (const w of [300, 313, 327, 330, 347, 363, 380, 663, 674, 700, 1178]) { const plan = c.plan(w);
    for (let k = 1; k < c.states.length; k++) for (const p of frameOf(plan, k)) {
      if (p.k !== "path" || !p.arrow || p.key !== "rel:app->out") continue; seen++;
      const h = headOf(p.d)!; if (h.run < 12 || h.tilt > 2) rows.push(`w${w} k${k}: run ${h.run.toFixed(1)} tilt ${h.tilt.toFixed(1)}`);
    } }
  expect(seen).toBeGreaterThan(20);
  expect(rows).toEqual([]);
});

// 2. Cards inside cards: v1 -> r kept its last jog 8 px over the card on phones: its own words' text ("drop-off", inside the
//    line's word chip, moved off the line afterwards) counted as in the way of moving the jog up. The chip's words are the
//    line's own now, like the chip; and the line's words still end up off the line.
import { allFixtureFences } from "../parse/fixtures";
import { chipsOnLines } from "../lines-chips";
test("cards inside cards: v1 -> r ends straight for 20 px on phones, and no words sit on its line", () => {
  const c = compile(allFixtureFences().find((f) => f.id === "stage/15-animation-cards-inside-cards#1")!.src);
  const rows: string[] = []; let seen = 0;
  for (const w of [300, 313, 327, 330, 347, 363, 380, 700]) { const plan = c.plan(w);
    for (let k = 1; k < c.states.length; k++) { const fr = plan.frame(k);
      for (const p of fr) { if (p.k !== "path" || p.key !== "rel:v1->r") continue; seen++; const h = headOf(p.d)!; if (h.run < 19.5) rows.push(`w${w} k${k}: run ${h.run.toFixed(1)}`); }
      for (const h of chipsOnLines(fr)) rows.push(`w${w} k${k}: ${h}`);
    } }
  expect(seen).toBeGreaterThan(5);
  expect(rows).toEqual([]);
});
