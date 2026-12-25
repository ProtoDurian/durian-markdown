// pass 21c r2 (checker on the site after ask 3, Chromium Android emulation 360 portrait, a 286 px plan, both themes): the Format
// page's "Animation: colour families, the way a drawing uses them", now in the stage look, step 6: "delivery" (van 1 -> post
// office) sat 64 px from its own line and 11 px from van 2's line to the office, so it read as van 2's words (pass 21b, classic
// look, at 286: own 5 px). From 280 to 366 px the phone camera framed van 1 and the post office and cut the line where it bends round
// the office: every place by it was out of view. Each pill keeps 2 px of clear ink from every card, every other line and its own
// line, and its own line is the nearest, at every phone width 280..440 and on desktop, every step (no known rows)
import { afterAll, expect, test } from "bun:test";
import { beginDocument } from "../../../src/core/stage-budget";
import { compile } from "../../../src/engine/pipeline";
import { cameraOf, frameOf, textBox } from "../../../src/engine/render/svg";
import { fencesOf } from "../parse/fixtures";
import { pillSweep } from "./clear-gap";
afterAll(() => beginDocument());
const FM = "---\ntitle: p21c\nroles:\n  client: c1\n  server: c2\n  store: c3\n  job: c4\n  cache: c5\n  ops: c6\n  plain: c0\nformat: 12\n---\n\n";
// the example as the Format page has it (D repo p21c, samples/parts.dh.md)
const COLOUR_FAMILIES = [
  "```animation layout=graph",
  "layout: graph",
  "role box c1: post boxes",
  "role sort c2: sorting centres",
  "role a c3: machine A",
  "role b c4: machine B",
  "role van c5: vans",
  "box boxes [graph box group] legacy-layout=\"column\": post boxes",
  "  box p1 [box] fill=\"none\": Hill Road",
  "  box p2 [box] fill=\"none\": Lake Street",
  "  box p3 [box] fill=\"none\": Market Square",
  "sort c1 [graph box group] legacy-layout=\"column\": north centre",
  "  a c1a [box]: machine A",
  "  b c1b [box]: machine B",
  "sort c2 [graph box group] legacy-layout=\"column\": south centre",
  "  a c2a [box]: machine A",
  "  b c2b [box]: machine B",
  "van vans [graph box group] legacy-layout=\"column\": vans",
  "  van v1 [box]: van 1",
  "  van v2 [box]: van 2",
  "van po [cylinder]: post office",
  "p1 --> c1 (box)",
  "p2 --> c1 (box)",
  "p3 --> c2 (box)",
  "c1 --> v1 (sort)",
  "c2 --> v2 (sort)",
  "v1 --> po (van)",
  "v2 --> po (van)",
  "@step Letters wait in three post boxes. The colours say what each thing is; the words stay in ink.",
  "@step A collection takes the Hill Road letters to the north centre.",
  "p1 -> c1: letters",
  "@step Machine A reads the addresses. Machine B, another family inside the same centre, stands by.",
  "light c1a",
  "dim c1b",
  "@step Machine A breaks down, and machine B takes over.",
  "set c1a down=yes",
  "dim c1b off",
  "light c1b",
  "tone c1b good",
  "@step The sorted letters go out to van 1.",
  "tone c1b off",
  "c1 -> v1: sorted",
  "@step Van 1 takes them to the post office.",
  "v1 -> po: delivery",
  "```",
].join("\n");

test("colour families (stage look, graph layout): \"delivery\" and every pill clear and by its own line, every width and step", () => {
  const c = compile(fencesOf("p21c.dh.md", FM + COLOUR_FAMILIES + "\n")[0].src);
  expect([c.model.look, c.model.layout]).toEqual(["stage", "graph"]);
  const { rows, seen } = pillSweep(c, (w) => { beginDocument(); return c.plan(w); });
  expect(seen).toBeGreaterThan(400);
  expect(rows).toEqual([]);
}, 300000);

// pass 21c r3 (picture review of the Format page, phones): the drawing no longer fit. On Chromium Android emulation 360 (a 286 px
// plan) the camera cut the post boxes column at its right edge on every step; on WebKit iPhone emulation 430 (356 px) the drawing
// that fit whole in pass 21b was the tall one, cut at the right (south centre). Leaving look=classic, the example had dropped
// size="s" on its machines (in the stage look "machine A" did not fit a small card: it wrapped, or sat on the border), and with
// default cards side by side each centre made the drawing 453 px wide on a phone. With each centre's machines in a column the whole
// drawing is in view at every width and step (a border may be cut up to 6 px, BORDER_CUT, never its words), and each machine's
// name is one line, 2 px clear of its card's border
const SHOWN = (c: ReturnType<typeof compile>, w: number) => {
  beginDocument(); const plan = c.plan(w), rows: string[] = [];
  for (let k = 0; k < c.states.length; k++) { const cam = cameraOf(c, plan, k, w), fr = frameOf(plan, k);
    for (const [id, r] of Object.entries(plan.rects(k))) {
      const cut = Math.max(cam.x - r.x, r.x + r.w - cam.x - cam.w, cam.y - r.y, r.y + r.h - cam.y - cam.h);
      if (cut > 6) rows.push(`w${w} k${k} ${id} cut ${cut.toFixed(1)} px`); }
    for (const p of fr) { if (p.k !== "box" || !p.id || !/^c[12][ab]$/.test(p.id)) continue;
      const t = fr.find((q) => q.k === "text" && q.key === `t:${p.id}:title`); if (!t || t.k !== "text") { rows.push(`w${w} k${k} ${p.id} no name`); continue; }
      const b = textBox(t, plan.phone), g = Math.min(b.x - p.rect.x, p.rect.x + p.rect.w - b.x - b.w) - 1.6;
      if (t.lines.length > 1 || g < 2) rows.push(`w${w} k${k} ${p.id} name ${t.lines.length} lines, ${g.toFixed(1)} px clear`); } }
  return rows;
};
test("colour families: the whole drawing in view and every machine's name on one line inside its card, every width and step", () => {
  const c = compile(fencesOf("p21c.dh.md", FM + COLOUR_FAMILIES + "\n")[0].src), rows: string[] = [];
  for (let w = 280; w <= 440; w++) rows.push(...SHOWN(c, w));
  for (const w of [768, 1024, 1280, 1440, 1920]) rows.push(...SHOWN(c, w));
  expect(rows).toEqual([]);
}, 300000);
