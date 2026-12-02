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
