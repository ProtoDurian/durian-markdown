// Pass 19, lane e: the Replay buttons read as "play again", not as refresh (a play triangle with a bar, and the word), in the
// step animation (a one-step terminal) and in the Lottie controls; numbered citations are the default, [1], with the card on hover or tap.
import React from "react";
import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import { parse, check } from "../src/index";
import { DhDocument } from "../src/react/index";
import LottieView from "../src/parts/lottie/view";
import { UI } from "../src/ui/ui";

const html = (md: string) => renderToString(React.createElement(DhDocument, { doc: parse(md, { path: "p.dh.md" }) }));

describe("pass 19, lane e: Replay", () => {
  test("a one-step terminal: the button has an icon (not a circular arrow) and the word Replay", () => {
    const h = html("```terminal\n$ git push origin main\nchecks passed (4 of 4)\n```\n");
    expect(h).toContain("btn-replay");
    expect(h).toMatch(/<svg class="btn-replay-ico"[^>]*aria-hidden="true"/);
    expect(h).toContain("Replay</button>");
    expect(h).not.toContain("↻");
    expect(h).toContain('title="Play it again from the start"');
  });
  test("every language's Replay word is plain, with no refresh glyph", () => {
    for (const [lang, ui] of Object.entries(UI)) expect([lang, (ui as any).replay.includes("↻")]).toEqual([lang, false]);
  });
  test("the Lottie controls: the replay button shows its word and a play-from-start icon, not the circular arrow", () => {
    const d: any = { spec: { src: "x.json", title: "T", alt: "A box", height: "m", loop: true }, src: "x.json" };
    let h = "";
    try {
      h = renderToStaticMarkup(React.createElement(LottieView as any, { data: d, block: { attrs: {}, data: d }, ui: UI.en, static: undefined, stage: { width: 600, theme: "light", motion: "on", report() {} } }));
    } catch (e) { h = String(e); }
    expect(h).toContain("lt-replay");
    expect(h).toContain("<span>Replay</span>");
    expect(h).toContain('title="Play it again from the start"');
    expect(h).not.toContain('d="M5 11a7 7 0 1 1 2 5M5 5v6h6"');   // the old circular arrow
  });
});

describe("pass 19, lane e: numbered citations are the default", () => {
  const LIST = "- id: smith2020\n  author: Smith, Jane\n  title: A study of marks\n  in: Journal\n  year: 2020\n- id: lee2019\n  author: Lee, Kim\n  title: Notes\n  year: 2019";
  test("no style=: marks read [1] [2] [1] in the text, the list in order of first cite, no author-year in the text", () => {
    const md = `Marks [@smith2020, p. 12], then [@lee2019], then [@smith2020; @lee2019].\n\n\`\`\`references\n${LIST}\n\`\`\`\n`;
    const d = parse(md, { path: "p.dh.md" });
    expect(check(d).filter((p) => p.level === "error")).toEqual([]);
    const h = html(md);
    const marks = [...h.matchAll(/class="cite-mark"[^>]*>([^<]*)</g)].map((m) => m[1]);
    expect(marks).toEqual(["[1, p. 12]", "[2]", "[1]", "[2]"]);
    expect(h).not.toContain("(Smith");
    expect(h).toContain("refs-ieee");
  });
  test("an old document that names apa or chicago keeps its look", () => {
    for (const [style, want] of [["apa", "(Smith, 2020)"], ["chicago", "(Smith 2020)"]] as const) {
      const h = html(`A mark [@smith2020].\n\n\`\`\`references style=${style}\n${LIST}\n\`\`\`\n`);
      expect(h).toContain(want.slice(1, -1));
      expect(h).not.toContain("refs-ieee");
    }
  });
});
