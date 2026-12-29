// Format version 14: a step's words stand between the picture and the control row, directly above the row, in one place for short and long
// words, and the hint and the step list are under the row. Server rendering only (the geometry: player-browser.test.ts). The three players:
// the engine stage (animation), ui/anim (state, class and ER diagrams, animation with engine "old") and the sequence part.
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToString } from "react-dom/server";
import { check, parse } from "../../src/index";
import { DhDocument } from "../../src/react/index";
import { BAND_WARN_CHARS, longCaptionWarnings } from "../../src/core/band-warn";

const render = (md: string, engine?: "new" | "old") => renderToString(React.createElement(DhDocument, { doc: parse(md, { path: "t.dh.md", engine }) as any, engine } as any));
const LONG = "This caption keeps going and going, naming every service, every queue and every retry, so that no reader could mistake what this one step does, which is far more than three short lines on a phone. ".repeat(2);
const animation = (caption: string) => `---\nformat: 12\n---\n\n\`\`\`animation\nlayout: graph\nplain a: A\nplain b: B\na -> b\n@start Two boxes.\n@step One: ${caption}\nlight a\n@step Two: Next.\nlight b\n\`\`\`\n`;
const scene = (caption: string) => `\`\`\`animation\nbox a "app"\nbox b "database"\na -> b\n@start Two boxes.\n@step ${caption}\nhighlight a\n@step two\nhighlight b\n\`\`\`\n`;
const sequence = (caption: string) => `\`\`\`sequence\nparticipant a "A"\nparticipant b "B"\n@start Two boxes.\n@step ${caption}\na -> b: hi\n@step Then B answers.\nb --> a: ok\n\`\`\`\n`;
const pos = (h: string, needle: string | RegExp) => (typeof needle === "string" ? h.indexOf(needle) : h.search(needle));
const PLAYERS: [string, (c: string) => string, "new" | "old" | undefined, string | RegExp][] = [
  ["engine stage (animation)", animation, "new", 'class="stg-box-wrap'],
  ["ui/anim (state, class, ER; engine old)", scene, "old", 'class="scn-stage'],
  ["sequence", sequence, undefined, "</svg>"],
];
const WORDS = /class="[^"]*\bdh-words\b/;

for (const [name, src, engine, picture] of PLAYERS) describe(name, () => {
  for (const [length, caption] of [["short", "The client asks."], ["long", LONG]] as const)
    test(`${length} words: after the picture, directly before the control row; the step list is under the row`, () => {
      const h = render(src(caption), engine), words = pos(h, WORDS), row = pos(h, 'class="ctl is-player"');
      expect(words).toBeGreaterThan(pos(h, picture));
      expect(row).toBeGreaterThan(words);
      expect(h.slice(words, row)).not.toMatch(/scn-steps|dh-hint|scn-hint/);
      if (name !== "sequence") expect(pos(h, "scn-steps")).toBeGreaterThan(row);
      expect((h.match(new RegExp(WORDS, "g")) ?? []).length).toBe(1);
    });
  test("the first paint shows the start: its words, and the count says Start", () => {
    const h = render(src("The client asks."), engine);
    expect(h.slice(pos(h, WORDS))).toMatch(/Two boxes\./);
    expect(h).toMatch(/class="ctl-count"[^>]*><span class="ctl-play-words"><span>Start<\/span>/);
  });
  test("the words are the player's one live region; every other frame's words are there for the room, hidden from screen readers", () => {
    const h = render(src("The client asks."), engine), at = pos(h, WORDS), tag = h.slice(h.lastIndexOf("<", at), h.indexOf(">", at));
    expect(tag).toContain('aria-live="polite"');
    expect(h.slice(at, pos(h, 'class="ctl is-player"')).match(/aria-hidden="true"/g)!.length).toBeGreaterThanOrEqual(2);
  });
  test("static: the chosen frame's words, no live region, no row, and the list of all steps after them", () => {
    const h = render(src("The client asks.").replace(/^```(animation|sequence)/m, "```$1 static"), engine);
    expect(pos(h, WORDS)).toBeGreaterThan(-1);
    expect(h).not.toContain('class="ctl is-player"');
    expect(pos(h, WORDS)).toBeLessThan(pos(h, "dh-static-steps"));
  });
});

describe("long words and doccheck", () => {
  test("doccheck warns over about 90 characters, once per step, and not under it", () => {
    expect(longCaptionWarnings(["x".repeat(BAND_WARN_CHARS)], 1)).toEqual([]);
    const w = longCaptionWarnings(["short", "y".repeat(BAND_WARN_CHARS + 1)], 7);
    expect(w).toHaveLength(1);
    expect(w[0].message).toContain("step 2");
    expect(w[0].level).toBe("warn");
  });
  test("a long animation caption and a long sequence caption warn in check()", () => {
    const warnsOf = (md: string, engine?: "new") => check(parse(md, { path: "t.dh.md", engine }), { engine } as any).filter((p) => p.level === "warn" && /caption is \d+ characters/.test(p.message));
    expect(warnsOf(animation("Short."), "new")).toHaveLength(0);
    expect(warnsOf(animation(LONG), "new").length).toBe(1);
    expect(warnsOf(sequence(LONG)).length).toBe(1);
  });
});
