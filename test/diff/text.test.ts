// The mark text (src/diff/text.ts): what marks index, the same walk for the engine and the view.
import { describe, expect, test } from "bun:test";
import { parse } from "../../src";
import { textOfBlock, textOfInlines, markSegments, CHIP } from "../../src/diff";
import type { MarkdownBlock } from "../../src/types";

const md = (s: string) => (parse(s).blocks[0] as MarkdownBlock).md;
describe("mark text", () => {
  test("inlines: styles add no characters, a line break is one, a chip is one", () => {
    const [p] = md("Some **bold** and `code`, a [link](https://example.com) and :kbd[Ctrl+K]  \nnext");
    if (p.t !== "p") throw new Error("p");
    expect(textOfInlines(p.c)).toBe(`Some bold and code, a link and ${CHIP}\nnext`);
  });
  test("blocks: quote and callout join their children with one newline; a list its items", () => {
    expect(textOfBlock(md("> **Tip:** one\n>\n> two")[0])).toBe("one\ntwo");
    expect(textOfBlock(md("- a\n- b\n  - c")[0])).toBe("a\nb\nc");
    expect(textOfBlock(md("| A | B |\n|---|---|\n| 1 | 2 |")[0])).toBe("A\tB\n1\t2");
    expect(textOfBlock(md("---")[0])).toBe("");
  });
  test("markSegments cuts a run at the marks, by the block's offsets", () => {
    expect(markSegments("hello world", 0, [[6, 11]])).toEqual([{ text: "hello ", marked: false }, { text: "world", marked: true }]);
    // a run that starts at offset 10 of its block: a mark from 8 to 12 covers its first two characters
    expect(markSegments("abcdef", 10, [[8, 12], [14, 30]])).toEqual([{ text: "ab", marked: true }, { text: "cd", marked: false }, { text: "ef", marked: true }]);
    expect(markSegments("", 3, [[0, 9]])).toEqual([]);
    expect(markSegments("xyz", 0, [])).toEqual([{ text: "xyz", marked: false }]);
  });
});
