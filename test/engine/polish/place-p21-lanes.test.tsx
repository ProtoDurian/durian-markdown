// pass 21, lane place: the lanes placers (see place-p21-svg.test.tsx for the renderer's two)
// 3. cards inside cards: the line v1 -> r's words "drop-off" sat across the outline of a card that holds cards (book van,
//    readers): the lanes placer kept them off a holder's heading only. They keep off its outline too.
// 4. a composed stage on a narrow phone: "about 2,000 sessions" (a lane's more words) stayed one line while two lines came
//    down through its ends; it now wraps (or slides) to where no line runs through it.
import { afterAll, expect, test } from "bun:test";
import { beginDocument } from "../../../src/core/stage-budget";
import { compile } from "../../../src/engine/pipeline";
import { frameOf, textBox } from "../../../src/engine/render/svg";
import { allFixtureFences, fencesOf } from "../parse/fixtures";
import { through, pathPts } from "../lines-chips";
import type { Rect } from "../../../src/engine/types";

const FM = "---\ntitle: p21\nroles:\n  client: c1\n  server: c2\n  store: c3\n  job: c4\n  cache: c5\n  ops: c6\n  plain: c0\nformat: 12\n---\n\n";
const ORDERS = ["```animation", "title: Orders | one request, end to end", "layout: lanes", '## Browsers ["more=about 2,000 sessions"]', "client b1: laptop | sends GET /orders", "client b2: phone | sends GET /orders", "client b3: tablet | sends GET /orders", "client b4: kiosk | sends GET /orders",
  "## Servers", 'server s0 badges="[{%22b%22:%22a%22,%22s%22:%22worker a%22},{%22b%22:%22b%22,%22s%22:%22worker b%22}]": api 0 | answers in JSON', 'server s1 badges="[{%22b%22:%22a%22,%22s%22:%22worker a%22},{%22b%22:%22b%22,%22s%22:%22worker b%22}]": api 1 | answers in JSON',
  "## Storage", "store db: orders database | primary | region east", "## _ [under Servers..Storage id=row4]", "ops cfg: config service | pushes routes and limits",
  "@step Ask: Each browser asks one server.", "b1, b3 --> s0: GET", "b2, b4 --> s1: GET", "b1, b3 is to api 0", "b2, b4 is to api 1", "light s0, s1",
  "@step Read: The servers read from the database.", "s0, s1 --> db (store): SELECT", "say db: one primary", "light db",
  "@step Config: The config service is off the data path.", "cfg -> s1, db: polled", "light cfg",
  "@step In short: Browsers pull from servers; servers read one database.", "key client: GET  browser to server", "key store: SELECT  server to database", "```"].join("\n");
// many widths in one test: each lays out on a fresh stage budget (outside a parse() the module's budget is shared), and the
// next file starts on a fresh one
afterAll(() => beginDocument());
const fence = (src: string) => fencesOf("p21.dh.md", FM + src + "\n")[0];
const meets = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (a: Rect, b: Rect) => a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.w <= b.x + b.w + 0.5 && a.y + a.h <= b.y + b.h + 0.5;
test("cards inside cards: a line's words chip never sits across the outline of a card that holds cards (drop-off)", () => {
  const f = allFixtureFences().find((x) => x.id === "stage/15-animation-cards-inside-cards#1")!, c = compile(f.src);
  const holders = new Set(Object.values(c.model.things).flatMap((t) => (t.parent ? [t.parent] : [])));
  const rows: string[] = []; let chips = 0;
  for (const w of [300, 313, 327, 330, 347, 363, 380, 663, 700, 1178]) { beginDocument(); const plan = c.plan(w);
    for (let k = 1; k < c.states.length; k++) { const fr = frameOf(plan, k), rects = plan.rects(k);
      const shown = new Set(fr.flatMap((p) => (p.k === "box" && p.id ? [p.id] : [])));
      for (const p of fr) { if (p.k !== "rect" || !/(^|\s)stg-chip(\s|$)/.test(p.cls ?? "") || !/(^|\s)eng-top(\s|$)/.test(p.cls ?? "")) continue; chips++;
        for (const h of holders) { const r = rects[h]; if (r && shown.has(h) && meets(p.rect, r) && !inside(p.rect, r)) rows.push(`w${w} k${k} ${p.key} across ${h}`); }
      }
    } }
  expect(chips).toBeGreaterThan(10);
  expect(rows).toEqual([]);
}, 120000);

test("a composed stage: no line runs through a lane's more words at any phone width (about 2,000 sessions)", () => {
  const f = fence(ORDERS), c = compile(f.src); const rows: string[] = []; let seen = 0;
  for (let w = 280; w <= 440; w++) { beginDocument(); const plan = c.plan(w);
    for (let k = 1; k < c.states.length; k++) { const fr = frameOf(plan, k);
      for (const t of fr) { if (t.k !== "text" || !/about|sessions/.test(t.lines.join(" "))) continue; seen++;
        const b = textBox(t, plan.phone);
        for (const p of fr) if (p.k === "path" && through(pathPts(p.d), b, 0.5)) rows.push(`w${w} k${k} "${t.lines.join("/")}" x ${p.key}`);
        for (const p of fr) if (p.k === "rect" && /(^|\s)stg-chip(\s|$)/.test(p.cls ?? "") && meets(b, p.rect)) rows.push(`w${w} k${k} "${t.lines.join("/")}" under chip ${p.key}`);
      }
    } }
  expect(seen).toBeGreaterThan(300);
  expect(rows).toEqual([]);
}, 120000);
