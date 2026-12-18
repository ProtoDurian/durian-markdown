// pass 21c (lane STATE): a thing's state shows in its fill, in the stage look too. The Format examples that moved from
// look=classic to the stage look ("the engine": the cache's hit and the sorted array; "binary search tree insert": the new
// node 6) lost their end state: a thing with a role kept its role's tint and only its border took the tone (thin), and the
// "hit" note kept the cache role's red-orange border, which reads like a miss. A toned thing (good, warn, bad, accent) is
// tinted with the tone whatever its role, as classic did; `tone x off` gives the role's tint back; a say by a toned thing
// is edged in that tone.
import { afterAll, beforeAll, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { compile } from "../../../src/engine/pipeline";
import { Draw, cameraOf } from "../../../src/engine/render/svg";
import { useAtomTable } from "../../../src/engine/render/atoms";
import { beginDocument } from "../../../src/core/stage-budget";
import { fencesOf } from "../parse/fixtures";

beforeAll(() => useAtomTable([])); // raw declarations, so the paint is read off the markup
afterAll(() => useAtomTable(null));

const PAGE = "---\ntitle: tones\nroles:\n  client: c1\n  store: c3\n  cache: c5\nformat: 12\n---\n\n";
const FENCE = "`".repeat(3);
const src = (body: string) => fencesOf("tone-fill.dh.md", `${PAGE}${FENCE}animation layout=graph\n${body}\n${FENCE}\n`)[0].src;
const CACHE = `layout: graph
client page [box]: shop page
cache cache [box]: cache
store store [cylinder]: orders store
page <-> cache
cache <-> store
@step The shop page asks the cache for order 1042.
page -> cache: get order 1042
@step The cache has no copy\\: a miss.
say cache: miss
tone cache warn
@step The cache reads order 1042 from the orders store.
tone cache off
cache -> store: read order 1042
@step The next ask is a hit.
hide cache->store
page -> cache: get order 1042
say cache: hit
tone cache good`;
const ARRAY = `layout: graph
store a [array]: 5 2 8 1
@step Sorted.
a = 1 2 5 8
tone a.0 good
tone a.1 good`;
const TREE = `layout: graph
store t [tree]
  store n8 [circle]: 8
  store n3 [circle] under="n8" side="left": 3
  store n6 [circle] under="n3" side="right": 6
@step 6 goes there.
tone n6 good`;

function drawn(body: string, k: number, w = 1280): string {
  beginDocument();
  const c = compile(src(body)), plan = c.plan(w);
  expect(c.problems.filter((p) => !p.warn)).toEqual([]);
  return renderToStaticMarkup(<Draw c={c} plan={plan} from={k - 1} to={k} t={1} cam={cameraOf(c, plan, k)} still={true} />);
}
/** the fill and border a thing's shape is painted with (the g's --ef / --es) */
function paintOf(html: string, id: string): { fill: string; edge: string } {
  const g = new RegExp(`<g data-key="[^"]*" data-id="${id.replace(/\./g, "\\.")}" class="[^"]*stg-box[^"]*" style="([^"]*)"`).exec(html);
  if (!g) throw new Error(`no shape for ${id}`);
  const st = g[1].replace(/&quot;/g, '"');
  return { fill: /--ef:([^;]*)/.exec(st)?.[1].trim() ?? "", edge: /--es:([^;]*)/.exec(st)?.[1].trim() ?? "" };
}
const sayEdge = (html: string, id: string) => {
  const m = new RegExp(`data-key="say:${id}"[^>]*><rect[^>]*style="([^"]*)"`).exec(html);
  return m ? (/(?:^|;)\s*stroke:([^;]*)/.exec(m[1].replace(/&quot;/g, '"'))?.[1].trim() ?? "") : null;
};

for (const w of [1280, 390]) {
  test(`a role's thing with a tone is tinted in the tone, not its role (the cache's hit and miss), at ${w}`, () => {
    const miss = drawn(CACHE, 2, w), off = drawn(CACHE, 3, w), hit = drawn(CACHE, 4, w);
    expect(paintOf(miss, "cache").fill).toContain("--lk-tint-warn");
    expect(paintOf(hit, "cache").fill).toContain("--lk-tint-good");
    expect(paintOf(hit, "cache").edge).toContain("--lk-edge-good");
    expect(paintOf(off, "cache").fill).toMatch(/^var\(--c\d-soft\)$/); // tone off: the role's own tint again
    expect(paintOf(hit, "page").fill).toMatch(/^var\(--c\d-soft\)$/); // an untoned thing keeps its role's tint
  });
  test(`a say by a toned thing is edged in its tone (the "hit" note is green, not the cache's red-orange), at ${w}`, () => {
    expect(sayEdge(drawn(CACHE, 4, w), "cache")).toContain("--lk-edge-good");
    expect(sayEdge(drawn(CACHE, 2, w), "cache")).toContain("--lk-edge-warn");
  });
  test(`an array's cells and a tree's node marked good are tinted good, at ${w}`, () => {
    const a = drawn(ARRAY, 1, w);
    expect(paintOf(a, "a.0").fill).toContain("--lk-tint-good");
    expect(paintOf(a, "a.1").fill).toContain("--lk-tint-good");
    expect(paintOf(a, "a.2").fill).not.toContain("--lk-tint-good");
    expect(paintOf(drawn(TREE, 1, w), "n6").fill).toContain("--lk-tint-good");
    expect(paintOf(drawn(TREE, 1, w), "n3").fill).not.toContain("--lk-tint-good");
  });
}

const GROUP = `layout: graph
store g [group]: shard two
  store x [box]: users
@step Shard two is down.
tone g bad`;
test("a toned group of a role is tinted in the tone, and its heading is in ink, as SPEC 6.10 says (gold words on the bad tint were 4.38:1)", () => {
  for (const w of [1280, 390]) {
    const html = drawn(GROUP, 1, w);
    expect(paintOf(html, "g").fill).toContain("--lk-tint-bad");
    const head = /<text data-key="t:g:title"[^>]*style="([^"]*)"/.exec(html)?.[1].replace(/&quot;/g, '"') ?? "";
    expect(/--ef:([^;]*)/.exec(head)?.[1]).toContain("--lk-ink");
    expect(paintOf(drawn(GROUP, 1, w), "x").fill).not.toContain("--lk-tint-bad"); // the thing inside keeps its own paint
  }
});
