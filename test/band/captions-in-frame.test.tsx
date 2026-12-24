// Pass 21g, item 11a: the step's caption sits in a band at the foot of the picture, inside the frame, not under the control row.
// Server rendering only (the geometry is in captions-in-frame-browser.test.ts). The three wave-1 players: the engine stage (animation),
// ui/anim (state, class and ER diagrams, animation with engine "old") and the sequence part.
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToString } from "react-dom/server";
import { check, parse } from "../../src/index";
import { DhDocument } from "../../src/react/index";
import { bandTooLong, bandTooLongBy } from "../../src/ui/band";
import { BAND_WARN_CHARS, longCaptionWarnings } from "../../src/core/band-warn";

const render = (md: string, engine?: "new" | "old") => renderToString(React.createElement(DhDocument, { doc: parse(md, { path: "t.dh.md", engine }) as any, engine } as any));
const LONG = "This caption keeps going and going, naming every service, every queue and every retry, so that no reader could mistake what this one step does, which is far more than three short lines on a phone. ".repeat(2);
const engine = (caption: string) => `---\nformat: 12\n---\n\n\`\`\`animation\nlayout: graph\nplain a: A\nplain b: B\na -> b\n@step One: ${caption}\nlight a\n@step Two: Next.\nlight b\n\`\`\`\n`;
const pos = (h: string, needle: string | RegExp) => (typeof needle === "string" ? h.indexOf(needle) : h.search(needle));

describe("engine stage (animation)", () => {
  const h = render(engine("The client asks."), "new");
  test("the caption is inside the frame, after the picture and before the control row", () => {
    const band = pos(h, 'class="stg-capbox stg-band"');
    expect(band).toBeGreaterThan(pos(h, 'class="stg-box-wrap'));
    expect(band).toBeLessThan(pos(h, 'class="stg-foot"'));
    expect(band).toBeLessThan(pos(h, 'class="ctl'));
  });
  test("it is one live region, the hidden copies are aria-hidden, and the frame keeps the old place empty", () => {
    expect(/<div[^>]*(stg-band|scn-band|dh-band)[^>]*aria-live="polite"|<div[^>]*aria-live="polite"[^>]*(stg-band|scn-band|dh-band)/.test(h)).toBe(true); // the band is the caption's one live region
    expect((h.match(/stg-cap stg-cap-room" aria-hidden="true"/g) ?? []).length).toBe(2);
    const foot = h.slice(pos(h, 'class="stg-foot"'));
    expect(foot.slice(0, foot.indexOf("scn-steps"))).not.toContain("stg-cap");
  });
  test("a caption over 3 lines keeps its old place under the control row (words are never cut)", () => {
    const l = render(engine(LONG), "new");
    expect(l).not.toContain("stg-band");
    expect(pos(l, 'class="stg-capbox"')).toBeGreaterThan(pos(l, 'class="stg-foot"'));
  });
  test("static: the chosen caption is in the band and 'All steps' stays under it", () => {
    const s = render(engine("The client asks.").replace("```animation", "```animation static"), "new");
    expect(s).toContain("stg-band");
    expect(s).not.toContain('aria-live="polite"');
    expect(pos(s, "stg-band")).toBeLessThan(pos(s, "dh-static-steps"));
  });
});

describe("ui/anim (state, class, ER; engine old)", () => {
  const md = "---\ntitle: T\n---\n\n```animation\nbox a \"app\"\nbox b \"database\"\na -> b\n@step one\nhighlight a\n@step two\nhighlight b\n```\n";
  const h = render(md, "old");
  test("the caption band is right under the stage, before the hint line and the control row", () => {
    const band = pos(h, 'class="scn-caps scn-band"');
    expect(band).toBeGreaterThan(pos(h, 'class="scn-stage'));
    expect(band).toBeLessThan(pos(h, 'class="ctl'));
    expect(/<div[^>]*(stg-band|scn-band|dh-band)[^>]*aria-live="polite"|<div[^>]*aria-live="polite"[^>]*(stg-band|scn-band|dh-band)/.test(h)).toBe(true); // the band is the caption's one live region
  });
  test("a caption over 3 lines keeps its old place (after the stage and before the control row, as before)", () => {
    const l = render(md.replace("@step one", "@step " + LONG), "old");
    expect(l).not.toContain("scn-band");
    expect(pos(l, 'class="scn-caps"')).toBeGreaterThan(pos(l, 'class="scn-stage'));
  });
  test("static: the chosen caption only, in the band", () => {
    const s = render(md.replace("```animation", "```animation static"), "old");
    expect(s).toContain("scn-band");
    expect((s.match(/class="scn-cap[ "]/g) ?? []).length).toBe(1);
  });
});

describe("sequence", () => {
  const seq = (t: string) => `\`\`\`sequence\nparticipant a "A"\nparticipant b "B"\n@step ${t}\na -> b: hi\n@step Then B answers.\nb --> a: ok\n\`\`\`\n`;
  test("the caption is after the picture and before the control row", () => {
    const h = render(seq("A calls B."));
    expect(pos(h, "dh-band")).toBeGreaterThan(pos(h, "</svg>"));
    expect(pos(h, "dh-band")).toBeLessThan(pos(h, 'class="ctl'));
    expect(/<div[^>]*(stg-band|scn-band|dh-band)[^>]*aria-live="polite"|<div[^>]*aria-live="polite"[^>]*(stg-band|scn-band|dh-band)/.test(h)).toBe(true); // the band is the caption's one live region
  });
  test("a caption over 3 lines stays under the control row's place", () => {
    const l = render(seq(LONG));
    expect(l).not.toContain("dh-band");
  });
  test("static: the chosen caption in the band, the list of all steps after it", () => {
    const s = render(seq("A calls B.").replace("```sequence", "```sequence static"));
    expect(s).toContain("dh-band");
    expect(pos(s, "dh-band")).toBeLessThan(pos(s, "dh-static-steps"));
  });
});

describe("the 3-line limit and doccheck", () => {
  test("where a caption sits is a pure function of its length: over BAND_LONG_CHARS (100) it sits below, at every width", () => {
    expect(bandTooLong(["short"])).toBe(false);
    expect(bandTooLong(["x".repeat(100)])).toBe(false);
    expect(bandTooLong(["x".repeat(101)])).toBe(true);
    expect(bandTooLongBy([100, 12])).toBe(false); expect(bandTooLongBy([12, 101])).toBe(true);
  });
  test("doccheck warns over about 90 characters, once per step, and not under it", () => {
    expect(longCaptionWarnings(["x".repeat(BAND_WARN_CHARS)], 1)).toEqual([]);
    const w = longCaptionWarnings(["short", "y".repeat(BAND_WARN_CHARS + 1)], 7);
    expect(w).toHaveLength(1);
    expect(w[0].message).toContain("step 2");
    expect(w[0].level).toBe("warn");
  });
  test("a long animation caption and a long sequence caption warn in check()", () => {
    const warnsOf = (md: string, engine?: "new") => check(parse(md, { path: "t.dh.md", engine }), { engine } as any).filter((p) => p.level === "warn" && /caption is \d+ characters/.test(p.message));
    expect(warnsOf(engine("Short."), "new")).toHaveLength(0);
    expect(warnsOf(engine(LONG), "new").length).toBe(1);
    expect(warnsOf(`\`\`\`sequence\nparticipant a "A"\nparticipant b "B"\n@step ${LONG}\na -> b: hi\n\`\`\`\n`).length).toBe(1);
  });
});
