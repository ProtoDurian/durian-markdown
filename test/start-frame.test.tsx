// The start frame of a stepped part (format version 14, SPEC 4): when there is one, its words, what it draws (the setup, nothing of the
// first step), how long Play stays, what doccheck says, static, narration, the LLM view and the diff. No browser (test/band/player-browser.test.ts).
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToString } from "react-dom/server";
import { check, llmView, parse } from "../src/index";
import { DhDocument } from "../src/react/index";
import { frameMs, readMs, startFrame, startWords, takeStart } from "../src/core/start";
import { collectNarration } from "../src/core/narration";
import { stepTitlesOf } from "../src/diff/steps";
import { tryEngine } from "../src/engine/bridge";

const F = "---\nformat: 12\n---\n\n";
const GRAPH = (start = "@start Two boxes.\n", first = "a -> b: ping\nb is asked\ntone b good\n") => `${F}\`\`\`animation\nlayout: graph\nplain a: A\nplain b: B\na -> b\n${start}@step One: A asks.\n${first}@step Two: Then nothing.\nb is done\n\`\`\`\n`;
const SEQ = (start = "@start Two people.\n") => `\`\`\`sequence\nparticipant a "A"\nparticipant b "B"\n${start}@step A calls.\na -> b: hello there\n@step B answers.\nb --> a: ok\n\`\`\`\n`;
const STATE = (start = "@start The cart is empty.\n") => `\`\`\`state\n[start] -> cart\ncart -> paying "check out"\n${start}@step The shopper checks out.\nfire check out\n@step Again.\nat cart\n\`\`\`\n`;
const page = (md: string, extra: Record<string, unknown> = {}) => renderToString(<DhDocument doc={parse(md, { path: "p.dh.md" })} {...extra} />);
const messages = (md: string) => check(parse(md, { path: "p.dh.md" })).map((p) => `${p.level}: ${p.message}`).filter((m) => m.includes("start"));
const anim = (md: string) => (parse(md, { path: "p.dh.md" }) as any).blocks.find((b: any) => b.type === "animation");
/** the words drawn in the pictures of a page (the player's words and lists are HTML) */
const drawn = (h: string) => [...new Set([...h.matchAll(/<(?:text|tspan)\b[^>]*>([^<]+)</g)].map((m) => m[1]))].sort();

describe("the rule", () => {
  const a = { start: null, title: "Order", steps: 2, shows: true, moves: true };
  test("a setup that shows something and a first step that changes something: the start is a frame, with a neutral line from the title", () => {
    expect(startFrame(a)).toEqual({ own: true, words: "Order: the starting point.", said: false });
    expect(startWords(null)).toBe("The starting point.");
  });
  test("an empty setup, or a first step that changes nothing: that step is the start", () => {
    expect(startFrame({ ...a, shows: false }).own).toBe(false);
    expect(startFrame({ ...a, moves: false }).own).toBe(false);
  });
  test("the author's line wins, and leaves every other line its number", () => {
    const t = takeStart("one\n@start Here we are.\ntwo", 10);
    expect(t.start).toEqual({ words: "Here we are.", line: 11 }); expect(t.head.split("\n")).toEqual(["one", "", "two"]);
    expect(startFrame({ ...a, start: t.start, shows: false })).toMatchObject({ own: true, words: "Here we are.", said: true });
  });
  test("Play stays about 0.3 s a word and at least 1.7 s, counted from the words, so a movement is reading time too", () => {
    expect(readMs("Two words")).toBe(1700); expect(readMs("one two three four five six seven eight nine ten")).toBe(3000);
    expect(frameMs(600, "Two words")).toBe(1700); expect(frameMs(4000, "Two words")).toBe(4500);
    expect(readMs("これは長い文章です、とても長い文章です。")).toBeGreaterThan(1700); // no spaces: two characters read as a word
  });
});

describe("the start frame is the setup", () => {
  test("animation: its frame holds what the setup says and nothing of the first step", () => {
    const t = tryEngine(anim(GRAPH())) as any;
    expect(t.c.lead).toBe(1); expect(t.c.model.steps.length).toBe(3); expect(t.raw.model.steps.length).toBe(2);
    const h = page(GRAPH(), { static: "start" }), one = page(GRAPH(), { static: "1" });
    expect(drawn(h)).toEqual(["A", "B"]);
    expect(drawn(one)).toEqual(expect.arrayContaining(["A", "B", "ping", "asked"]));
  });
  test("sequence: the people, and no message", () => {
    expect(drawn(page(SEQ(), { static: "start" })).join(" ")).not.toContain("hello there");
    expect(drawn(page(SEQ(), { static: "1" })).join(" ")).toContain("hello there");
  });
  for (const [name, md, words] of [["animation", GRAPH(), "Two boxes."], ["sequence", SEQ(), "Two people."], ["state", STATE(), "The cart is empty."]] as const) test(`${name}: static=start, the list of steps, narration, the LLM view and the diff all know it`, () => {
    const h = page(md, { static: "start" });
    expect(h).toContain(words); expect(h).toContain("dh-static-steps");
    const doc = parse(md, { path: "p.dh.md" }) as any, block = doc.blocks.find((b: any) => b.type === name);
    expect(stepTitlesOf(block)![0]).toBe(words); expect(stepTitlesOf(block)).toHaveLength(3);
    expect(collectNarration(doc, { all: true }).map((i) => i.text)[0]).toBe(words);
    expect(llmView(doc)).toContain(`Start: ${words}`);
    expect(llmView(parse(md.replace(/^@start .*\n/m, ""), { path: "p.dh.md" }))).not.toContain("Start:"); // an old page's view is as it was
  });
});

describe("a start nobody wrote words for", () => {
  for (const [name, md] of [["animation", GRAPH("")], ["state", STATE("")]] as const) test(`${name}: the list of steps says only "Start", and the words' line is empty`, () => {
    const h = page(md), li = /<li[^>]*class="is-start"[^>]*>[\s\S]*?<\/li>/.exec(h)![0];
    expect(li.replace(/<[^>]+>/g, "")).toBe("Start"); expect(li).not.toContain("data-start"); // (the stylesheet writes "Start:" before the author's words)
    expect(/class="stg-cap" data-bar-caption="">([^<]*)<|scn-cap is-active"[^>]*><span>([^<]*)</.exec(h)!.slice(1).join("")).toBe("");
  });
  test("with the author's words the list says them", () => { expect(/<li[^>]*class="is-start"[^>]*>[\s\S]*?<\/li>/.exec(page(GRAPH()))![0]).toMatch(/data-start="Start"[\s\S]*Two boxes\./); });
});

describe("doccheck", () => {
  test("a stepped part with no @start is asked for one; with one it is clean", () => {
    for (const md of [GRAPH(""), SEQ(""), STATE("")]) { const m = messages(md); expect(m).toHaveLength(1); expect(m[0]).toMatch(/^warn: .*@start </); }
    for (const md of [GRAPH(), SEQ(), STATE()]) expect(messages(md)).toEqual([]);
  });
  test("refused: a second @start, one with no words, one after the first step, one with no steps, one before a step that changes nothing", () => {
    const err = (md: string, re: RegExp) => expect(messages(md).filter((m) => m.startsWith("error")).join("\n")).toMatch(re);
    err(GRAPH("@start One.\n@start Two.\n"), /a second @start/); err(GRAPH("@start\n"), /needs words/);
    err(GRAPH("", "@start Late.\na -> b: ping\n"), /before the first @step/);
    err("```sequence\nparticipant a \"A\"\nparticipant b \"B\"\n@start Here.\na -> b: hi\n```\n", /nothing moves here/);
    err(GRAPH("@start Two boxes.\n", ""), /the first @step changes nothing/);
  });
});
