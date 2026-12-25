// pass 21, place round 2: the hash table's "find o-3380" (o-1042 -> o-3380, step 5) lay across a bucket at and360 after pass
// 21's placer changes (the checker: 43 px on the bucket; pass 20: 0). A line's words pill never covers a bucket or a key.
import { afterAll, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beginDocument } from "../../../src/core/stage-budget";
import { compile } from "../../../src/engine/pipeline";
import { Draw, cameraOf, frameOf } from "../../../src/engine/render/svg";
import { fencesOf } from "../parse/fixtures";
import type { Rect } from "../../../src/engine/types";

const FM = "---\ntitle: p21\nroles:\n  plain: c0\nformat: 12\n---\n\n";
const HASH = ["```animation layout=graph look=classic", "layout: graph", 'plain h [map box buckets] buckets="5" title="hash table"', 'plain o-1042 [pill] parent="h.2": o-1042', 'plain o-2217 [pill] parent="h.4": o-2217', 'plain o-3380 [pill] parent="h.2": o-3380',
  '@step hash("o-1042") mod 5 is 2, so o-1042 goes in bucket 2.', "show o-1042", "light h.2", '@step hash("o-2217") mod 5 is 4; bucket 4 is empty.', "show o-2217",
  '@step hash("o-3380") mod 5 is also 2\\: a collision.', "show o-3380", "light o-1042, o-3380", "tone o-1042, o-3380 warn", "say h.2: two keys, one bucket",
  "@step The bucket keeps a chain. Finding o-3380 starts at bucket 2, which leads to o-1042.", "tone o-1042, o-3380 off", "h.2 -> o-1042: find o-3380", "camera h.2 close",
  "@step o-1042 is not o-3380, so the search follows the chain one more link, to o-3380.", "hide h.2->o-1042", "o-1042 -> o-3380: find o-3380", "```"].join("\n");
const meets = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (a: Rect, b: Rect) => a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.w <= b.x + b.w + 0.5 && a.y + a.h <= b.y + b.h + 0.5;
afterAll(() => beginDocument());

test("hash table: the 'find o-3380' pill covers no bucket and no key at any width (and360 had it across a bucket)", () => {
  const c = compile(fencesOf("p21.dh.md", FM + HASH + "\n")[0].src); const rows: string[] = []; let pills = 0;
  for (const w of [...Array.from({ length: 161 }, (_, i) => 280 + i), ...Array.from({ length: 61 }, (_, i) => 560 + 5 * i), 1178]) { beginDocument(); const plan = c.plan(w);
    for (let k = 1; k < c.states.length; k++) {
      const html = renderToStaticMarkup(<Draw c={c} plan={plan} from={k - 1} to={k} t={1} cam={cameraOf(c, plan, k, w < 600 ? w : 0)} still={true} />);
      const fr = frameOf(plan, k), shown = new Map(fr.flatMap((p) => (p.k === "box" && p.id ? [[p.id, !!p.container] as const] : [])));
      for (const m of html.matchAll(/data-key="pill:([^"]*)"[^>]*><rect x="([-\d.]+)" y="([-\d.]+)" width="([-\d.]+)" height="([-\d.]+)"/g)) { pills++;
        const b = { x: +m[2] + 1, y: +m[3] + 1, w: +m[4] - 2, h: +m[5] - 2 };
        for (const [id, r] of Object.entries(plan.rects(k))) if (!c.model.things[id] && /^h\.b?\d$/.test(id) && meets(b, r) && !inside(b, r)) rows.push(`w${w} k${k} ${m[1].replace(/&gt;/g, ">")} across bucket ${id}`);
        for (const [id, r] of Object.entries(plan.rects(k))) { if (!shown.has(id) || !meets(b, r)) continue; if (shown.get(id) && inside(b, r)) continue; rows.push(`w${w} k${k} ${m[1].replace(/&gt;/g, ">")} on ${id}${shown.get(id) ? " (border)" : ""}`); }
      }
    } }
  expect(pills).toBeGreaterThan(100);
  expect(rows).toEqual([]);
}, 300000);
