// 0.8.1 lane A: parse, migrate and hydrate (items 1-5). Each test was written to fail on v0.8.0 first.
import { describe, expect, test } from "bun:test";
import { migrate } from "../src/engine/parse/migrate";
import { parse, check } from "../src/document";

const anim = `\`\`\`animation
tree t
circle a "A" in t
circle b "B" in t under a left
@step One.
highlight a
@step Two.
highlight b
@step Three.
camera all
\`\`\``;
const tabsPage = (front: string) => `${front}# Cache

:::tabs
#### Shard
${anim}
#### Router
Plain words.
:::
`;
const fence = (page: string) => page.match(/^```animation[\s\S]*?^```/m)![0];
const walkBlocks = (bs: any[], out: any[] = []) => { for (const b of bs) { out.push(b); for (const it of b.items ?? []) walkBlocks(it.body ?? [], out); } return out; };

describe("item 1: migrate walks a block inside tabs once", () => {
  const alone = fence(migrate(`${anim}\n`));
  test("the block migrates exactly as it does alone (no duplicate tail)", () => {
    expect(fence(migrate(tabsPage("")))).toBe(alone);
  });
  test("an accordion too", () => {
    expect(fence(migrate(tabsPage("").replace(":::tabs", ":::accordion")))).toBe(alone);
  });
  test("two blocks, one in each tab", () => {
    const two = tabsPage("").replace("Plain words.", anim);
    const out = migrate(two).match(/^```animation[\s\S]*?^```/gm)!;
    expect(out).toEqual([alone, alone]);
  });
});

describe("item 2: a nested animation carries the root format", () => {
  const page = tabsPage("---\nformat: 12\n---\n").replace("circle a", "box a").replace("tree t\n", "").replace(" in t under a left", "").replace(" in t", "");
  const fm12 = (p: string) => walkBlocks(parse(p).blocks).filter((b) => b.type === "animation").map((b) => b.engine?.format12);
  test("inside tabs", () => {
    expect(fm12(tabsPage("---\nformat: 12\n---\n"))).toEqual([true]);
  });
  test("inside an accordion", () => {
    expect(fm12(tabsPage("---\nformat: 12\n---\n").replace(":::tabs", ":::accordion"))).toEqual([true]);
  });
  test("a top level one still does", () => {
    expect(fm12(`---\nformat: 12\n---\n${anim}\n`)).toEqual([true]);
  });
  test("an old page nested stays false", () => {
    expect(fm12(tabsPage(""))).toEqual([false]);
  });
  void page; void check;
});

// ---------- item 3: a migrated `set id label=` replaces the drawn title ----------
import { compile } from "../src/engine/pipeline";
import { fencesOf } from "./engine/parse/fixtures";
const drawn = (src: any, step: number, w = 1280) => compile(src).plan(w).frame(step).flatMap((p: any) => (p.k === "text" ? p.lines : [])).join(" | ");
const labelPage = `\`\`\`animation
box shard "Shard old"
box router "Router"
@step One.
highlight shard
@step Two.
set shard label="Shard new"
@step Three.
set shard label="Shard last"
\`\`\`
`;
describe("item 3: a label set replaces the title", () => {
  const out = migrate(labelPage);
  const fence = fencesOf("x.dh.md", out, "m")[0].src;
  test("the old title is drawn before, the new one after, never both", () => {
    expect(drawn(fence, 0)).toContain("Shard old");
    expect(drawn(fence, 2)).toContain("Shard new");
    expect(drawn(fence, 2)).not.toContain("Shard old");
    expect(drawn(fence, 3)).toContain("Shard last");
    expect(drawn(fence, 3)).not.toContain("Shard new");
    expect(drawn(fence, 3)).not.toContain("Shard old");
  });
  test("at phone width too", () => {
    expect(drawn(fence, 2, 390)).toContain("Shard new");
    expect(drawn(fence, 2, 390)).not.toContain("Shard old");
  });
});

// ---------- item 4: a table's and its rows' values are drawn ----------
const tablePage = `\`\`\`animation
box r "Router"
table rt "routing table" in r: to, port
row r1 in rt: host B, 2
row r2 in rt: host C, 1
@step Look.
highlight r1
@step A note.
set r label="Router two"
\`\`\`
`;
describe("item 4: key/value rows draw every cell", () => {
  for (const w of [1280, 390]) test(`at ${w} px: header and both rows, whole, inside their boxes`, () => {
    const src = fencesOf("x.dh.md", migrate(tablePage), "m")[0].src;
    const plan = compile(src).plan(w);
    for (const step of [0, 1, 2]) {
      const fr = plan.frame(step);
      const said = fr.flatMap((p: any) => (p.k === "text" ? p.lines : [])).join(" | ");
      for (const cell of ["to", "port", "host B", "host C"]) expect(said).toContain(cell);
      expect(said).toMatch(/host B\s+2/); expect(said).toMatch(/host C\s+1/);
      const boxes = Object.fromEntries(fr.filter((p: any) => p.k === "box").map((p: any) => [p.key, p.rect]));
      for (const id of ["r1", "r2"]) {
        const t: any = fr.find((p: any) => p.k === "text" && p.key === `t:${id}:vals`);
        expect(t).toBeTruthy();
        const r = boxes[`t:${id}`];
        expect(t.x).toBeGreaterThanOrEqual(r.x); expect(t.y).toBeGreaterThan(r.y); expect(t.y).toBeLessThanOrEqual(r.y + r.h + 1);
      }
    }
  });
  test("the same when a text line forces the fallback layout", () => {
    const src = fencesOf("x.dh.md", migrate(tablePage).replace(/```\n*$/, "text r: noted\n```\n"), "m")[0].src;
    const said = compile(src).plan(1280).frame(2).flatMap((p: any) => (p.k === "text" ? p.lines : [])).join(" | ");
    for (const cell of ["host B", "host C", "port"]) expect(said).toContain(cell);
  });
});

// item 2 again: check() and the server render read a nested block as the flat one
const fmt12Body = "layout: graph\nplain a [box]: A\nplain b [box]: B\n@step One.\na -> b: go\n@step Two.\nlight b\n";
const pageOf = (body: string, nest: boolean) => `---\nformat: 12\n---\n${nest ? ":::tabs\n#### One\n" : ""}\`\`\`animation\n${body}\`\`\`\n${nest ? "#### Two\nx\n:::\n" : ""}`;
describe("item 2: check() and the render agree for a nested block", () => {
  for (const [name, body] of [["good", fmt12Body], ["with a refusal", fmt12Body.replace("light b", "zzz b")]] as const) test(name, () => {
    const msgs = (nest: boolean) => check(pageOf(body, nest)).map((p) => p.message);
    expect(msgs(true)).toEqual(msgs(false));
    const anims = (nest: boolean) => walkBlocks(parse(pageOf(body, nest)).blocks).filter((b) => b.type === "animation");
    expect(anims(true).length).toBe(1);
    expect(anims(true)[0].engine).toEqual(anims(false)[0].engine);
  });
});
