// pass 21c r4 (checker, WebKit iPhone emulation 375 and 390 landscape, both themes): the Format page's "Animation: binary search
// tree insert", now in the stage look: the moving token "6", docked at n8 (step 1) and n3 (step 2), touched the tree edges n8 -> n10
// and n3 -> n1 (2 px of painted contact). A token sits centred on its node's foot, where a tree's edges leave; the pass that moves
// a token or state chip off lines (chipsOffWires) did not count tree edges, and kept 2 px from a line's middle, not 2 px of ink.
// Every token and state chip keeps 2 px of painted ink from every line (the line drawn up to 1.1 px either side of its middle, the
// chip's 1.2 px stroke 0.6 px), at every width and step
import { afterAll, expect, test } from "bun:test";
import { beginDocument } from "../../../src/core/stage-budget";
import { compile } from "../../../src/engine/pipeline";
import { atSizes } from "../../../src/engine/render/font";
import { CHIP_H, chipW } from "../../../src/engine/render/prims";
import { curvePoints } from "../../../src/engine/render/route";
import { frameOf } from "../../../src/engine/render/svg";
import { fencesOf } from "../parse/fixtures";
import { lineGap } from "./clear-gap";
afterAll(() => beginDocument());
const FM = "---\ntitle: p21c\nroles:\n  client: c1\n  server: c2\n  store: c3\n  job: c4\n  cache: c5\n  ops: c6\n  plain: c0\nformat: 12\n---\n\n";
// the example as the Format page has it (D repo p21c, samples/parts.dh.md)
const BST = [
  "```animation layout=graph",
  "layout: graph",
  "store t [tree]",
  "  store n8 [circle]: 8",
  "  store n3 [circle] under=\"n8\" side=\"left\": 3",
  "  store n10 [circle] under=\"n8\" side=\"right\": 10",
  "  store n1 [circle] under=\"n3\" side=\"left\": 1",
  "  store n14 [circle] under=\"n10\" side=\"right\": 14",
  "  store n6 [circle] under=\"n3\" side=\"right\": 6",
  "job k [token]: 6",
  "@step Insert 6. Start at the root\\: 6 is less than 8, so go left.",
  "show k",
  "k at n8",
  "light n8",
  "@step 6 is more than 3, so go right.",
  "k at n3",
  "light n3",
  "@step 3 has no right child\\: 6 goes there.",
  "show n6",
  "hide k",
  "tone n6 good",
  "camera n3",
  "@step The order holds\\: everything left of a node is smaller, everything right of it is bigger.",
  "camera all",
  "```",
].join("\n");
const WIDTHS = [...Array.from({ length: 161 }, (_, i) => 280 + i), ...Array.from({ length: 61 }, (_, i) => 600 + 5 * i), 1024, 1280, 1440, 1920];
export const tokenHits = (src: Parameters<typeof compile>[0]) => {
  const c = compile(src), rows: string[] = []; let seen = 0;
  for (const w of WIDTHS) { beginDocument(); const plan = c.plan(w);
    for (let k = 0; k < c.states.length; k++) { const fr = frameOf(plan, k);
      const lines = fr.flatMap((p) => (p.k === "path" && (/^(rel|tree):/.test(p.key) || !!p.arrow) ? [{ key: p.key, pts: curvePoints(p.d) }] : []));
      for (const p of fr) { if (p.k !== "chip" || !/(^|\s)eng-(token|state)(\s|$)/.test(p.cls ?? "")) continue; seen++;
        const b = { x: p.x, y: p.y, w: atSizes(plan.phone, () => chipW(p.words)), h: CHIP_H };
        for (const l of lines) { const g = lineGap(b, l.pts) - 1.1 - 0.6; if (g < 2) rows.push(`w${w} k${k} "${p.words}" ${l.key} ${g.toFixed(1)} px`); } } } }
  return { rows, seen };
};
test("binary search tree insert (stage look): the token keeps 2 px of ink off every tree edge, every width and step", () => {
  const { rows, seen } = tokenHits(fencesOf("p21c.dh.md", FM + BST + "\n")[0].src);
  expect(seen).toBeGreaterThan(400);
  expect(rows).toEqual([]);
}, 300000);
