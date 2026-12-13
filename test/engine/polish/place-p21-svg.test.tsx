// pass 21, lane place (the Format page's words that the placers put on a card's border or a line):
// 1. "the words of a step": "deliver" (van -> r) sat on the recipient's head on desktop: the person's box held the whole pill,
//    and the line-words placer took any box that holds the pill for a container it may sit in. Only a container is.
// 2. the same scene on phones: the van's say "ready" stood on the road group's right border: a say's cost left out the
//    thing's own holder whole, so crossing its border was free. The holder is excused only when it holds the whole bubble.
// (3 and 4, the lanes placers: place-p21-lanes.test.tsx)
import { afterAll, expect, test } from "bun:test";
import { beginDocument } from "../../../src/core/stage-budget";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { compile } from "../../../src/engine/pipeline";
import { Draw, cameraOf, frameOf } from "../../../src/engine/render/svg";
import { fencesOf } from "../parse/fixtures";
import type { Rect } from "../../../src/engine/types";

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
// many widths in one test: each lays out on a fresh stage budget (outside a parse() the module's budget is shared), and the
// next file starts on a fresh one
afterAll(() => beginDocument());
const fence = (src: string) => fencesOf("p21.dh.md", FM + src + "\n")[0];
const meets = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (a: Rect, b: Rect) => a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.w <= b.x + b.w + 0.5 && a.y + a.h <= b.y + b.h + 0.5;
const rectsOf = (html: string, key: string) => [...html.matchAll(new RegExp(`data-key="${key}:([^"]*)"[^>]*><rect x="([-\\d.]+)" y="([-\\d.]+)" width="([-\\d.]+)" height="([-\\d.]+)"`, "g"))].map((m) => ({ id: m[1].replace(/&gt;/g, ">"), r: { x: +m[2] + 1, y: +m[3] + 1, w: +m[4] - 2, h: +m[5] - 2 } }));
// every phone width (the and360 stage width found the merged two-row fallback on the recipient), then landscape and desktop
const WIDTHS = [...Array.from({ length: 161 }, (_, i) => 280 + i), ...Array.from({ length: 61 }, (_, i) => 560 + 5 * i), 1178];

test("the words of a step: a line's words pill never sits on a thing that is not a container, nor across a container's border (deliver)", () => {
  const f = fence(PARCEL), c = compile(f.src); const rows: string[] = []; let pills = 0;
  for (const w of WIDTHS) { beginDocument(); const plan = c.plan(w);
    for (let k = 1; k < c.states.length; k++) {
      const html = renderToStaticMarkup(<Draw c={c} plan={plan} from={k - 1} to={k} t={1} cam={cameraOf(c, plan, k, w < 600 ? w : 0)} still={true} />);
      const fr = frameOf(plan, k), shown = new Set(fr.flatMap((p) => (p.k === "box" && p.id && !p.container ? [p.id] : []))), holders = fr.flatMap((p) => (p.k === "box" && p.id && p.container ? [p.id] : []));
      for (const { id, r: b } of rectsOf(html, "pill")) { pills++;
        for (const [tid, r] of Object.entries(plan.rects(k))) if (shown.has(tid) && meets(b, r)) rows.push(`w${w} k${k} ${id} on ${tid}`);
        for (const h of holders) { const r = plan.rects(k)[h]; if (r && meets(b, r) && !inside(b, r)) rows.push(`w${w} k${k} ${id} across ${h}`); }
      }
    } }
  expect(pills).toBeGreaterThan(30);
  expect(rows).toEqual([]);
}, 120000);

test("the words of a step: a say's bubble never stands across a container's border (the van's ready on the road group)", () => {
  const f = fence(PARCEL), c = compile(f.src); const rows: string[] = []; let says = 0;
  for (const w of WIDTHS) { beginDocument(); const plan = c.plan(w);
    for (let k = 1; k < c.states.length; k++) {
      const html = renderToStaticMarkup(<Draw c={c} plan={plan} from={k - 1} to={k} t={1} cam={cameraOf(c, plan, k)} still={true} />);
      const holders = frameOf(plan, k).flatMap((p) => (p.k === "box" && p.id && p.container ? [p.id] : []));
      for (const { id, r: b } of rectsOf(html, "say")) { says++;
        for (const h of holders) { const r = plan.rects(k)[h]; if (r && meets(b, r) && !inside(b, r)) rows.push(`w${w} k${k} say ${id} across ${h}`); }
      }
    } }
  expect(says).toBeGreaterThan(10);
  expect(rows).toEqual([]);
}, 120000);

