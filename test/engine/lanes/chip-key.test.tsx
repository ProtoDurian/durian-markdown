// B1 finish (pass 19, router lane, owner pick A469): "labels, chips and captions never sit on top of lines or arrows".
// 1. A say's bubble (gt 11's "6 copies of one query", "5 requests wait") is opaque: no line runs under it (saysOffLines).
// 2. A line's words chip with no free spot by its line: on a phone, a small number beside the line and a numbered key under
//    the picture (chipsToKey, Plan.key, svg.tsx ChipKey); a wider stage first looks further and keeps its words inline.
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { compile } from "../../../src/engine/pipeline";
import { ChipKey } from "../../../src/engine/render/svg";
import { allFixtureFences, gtFences } from "../parse/fixtures";
import { pathPts, through } from "../lines-chips";
import { chipW, CHIP_H } from "../../../src/engine/render/prims";
import { atSizes } from "../../../src/engine/render/font";

const WIDTHS = [1178, 700, 356];
const scenes = [...allFixtureFences(), ...gtFences()].flatMap((f) => { try { const c = compile(f.src); return c.model.layout === "lanes" && !c.problems.some((p) => !p.warn) ? [{ id: f.id, c }] : []; } catch { return []; } });
const scene = (id: string) => scenes.find((s) => s.id === id)!.c;
type P = { k: string; key: string; cls?: string; d?: string; rect?: { x: number; y: number; w: number; h: number }; lines?: string[]; x?: number; y?: number; words?: string; id?: string };
/** a card's tag (its state chip on the card's top edge) as drawn: its width at the plan's own type sizes (a phone's are smaller) */
const tags = (fr: P[], phone: boolean) => fr.filter((p) => p.k === "chip" && /(^|\s)eng-state(\s|$)/.test(p.cls ?? "")).map((p) => ({ ...p, rect: { x: p.x!, y: p.y!, w: atSizes(phone, () => chipW(p.words!)), h: CHIP_H } }));
const wires = (fr: P[]) => fr.filter((p) => p.k === "path" && p.key.startsWith("rel:") && !/eng-shared/.test(p.cls ?? ""));
const chips = (fr: P[]) => fr.filter((p) => p.k === "rect" && /(^|\s)stg-chip(\s|$)/.test(p.cls ?? "") && /eng-top/.test(p.cls ?? ""));
const meets = (a: NonNullable<P["rect"]>, b: NonNullable<P["rect"]>) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1;

describe("says and a line's words keep off the lines", () => {
  test("the cache stampede: no line under \"6 copies of one query\" or \"5 requests wait\" (2 px counts), at 700 and 356", () => {
    for (const id of ["gt/11-cache-stampede#1", "gt/tweaked/11-cache-stampede#1"]) {
      const c = scene(id);
      for (const w of [700, 356]) for (const k of [3, 4]) {
        const fr = c.plan(w).frame(k) as P[];
        const hits = chips(fr).flatMap((ch) => wires(fr).filter((l) => through(pathPts(l.d!), ch.rect!, -2)).map((l) => `${id} w${w} k${k} ${ch.key} x ${l.key}`));
        expect(hits).toEqual([]);
      }
    }
  }, 60000);
  test("every lanes frame: no chip within 2 px of a line, and no chip on another chip", () => {
    const rows: string[] = [];
    for (const s of scenes) for (const w of WIDTHS) { const plan = s.c.plan(w); for (let k = 1; k < s.c.states.length; k++) {
      const fr = plan.frame(k) as P[], cs = chips(fr), ls = wires(fr);
      for (const ch of cs) for (const l of ls) if (through(pathPts(l.d!), ch.rect!, -2)) rows.push(`${s.id} w${w} k${k}: ${ch.key} x ${l.key}`);
      for (let a = 0; a < cs.length; a++) for (let b = a + 1; b < cs.length; b++) if (meets(cs[a].rect!, cs[b].rect!)) rows.push(`${s.id} w${w} k${k}: ${cs[a].key} on ${cs[b].key}`);
    } }
    expect(rows).toEqual([]);
  }, 120000);
});

// lead's follow-up: a card's tag never sits on a line or an arrow (gt 11: request 3 ran 6 px over the cache card, behind "expired").
// 0.11.0 before this: 24 of 564 frames. The router keeps a level off a tag's strip; a tag slides along its card's top edge; with no
// spot (a line leaves its own card through the tag) the tag takes a number and its words go to the key
describe("a card's tag keeps off the lines", () => {
  test("the cache stampede: no line behind \"expired\" or \"fresh\", at 1178, 700 and 356, every step", () => {
    const c = scene("gt/11-cache-stampede#1"), rows: string[] = [];
    for (const w of WIDTHS) for (let k = 1; k < c.states.length; k++) { const fr = c.plan(w).frame(k) as P[]; for (const t of tags(fr, c.plan(w).phone)) for (const l of wires(fr)) if (through(pathPts(l.d!), t.rect, -2)) rows.push(`w${w} k${k} ${t.words} x ${l.key}`); }
    expect(rows).toEqual([]);
  });
  test("every lanes frame: no line within 2 px of a tag, and no tag on a line's words or a say", () => {
    const rows: string[] = [];
    for (const s of scenes) for (const w of WIDTHS) { const plan = s.c.plan(w); for (let k = 1; k < s.c.states.length; k++) {
      const fr = plan.frame(k) as P[], ts = tags(fr, plan.phone), cs = chips(fr), ls = wires(fr);
      for (const t of ts) { for (const l of ls) if (through(pathPts(l.d!), t.rect, -2)) rows.push(`${s.id} w${w} k${k}: ${t.words} x ${l.key}`); for (const ch of cs) if (meets(t.rect, ch.rect!)) rows.push(`${s.id} w${w} k${k}: ${t.words} on ${ch.key}`); }
    } }
    expect(rows).toEqual([]);
  }, 120000);
  test("a tag a line leaves its own card through (the pass's plates on a phone) is a number on the edge and a line of the key", () => {
    const c = scene("gt/08-restaurant-order#1");
    for (const w of [356]) {
      const plan = c.plan(w), fr = plan.frame(5) as P[];
      expect(plan.key!(5)).toContainEqual({ n: 1, s: "the pass: 3 of 3 plates" });
      const t = tags(fr, plan.phone).find((p) => p.id === "ps")!;
      expect(t.words).toBe("1"); expect(t.cls).toContain("stg-keymark");
      expect(plan.key!(4)).toEqual([{ n: 1, s: "the pass: 3 of 3 plates" }]); // one form in every step it shows (0.13.0): nothing jumps when the line comes
    }
  });
});

describe("a numbered key for words with no spot by their line", () => {
  test("the refund on a phone: its request's words are the number 1 by its line, and the key of step 1 says them", () => {
    const c = scene("gt/10-payment-refund#1"), plan = c.plan(356), words = "POST /refunds, 49.00, key r-5521";
    expect(plan.key!(1)).toEqual([{ n: 1, s: words }]);
    expect(plan.key!(2)).toEqual([]);
    const fr = plan.frame(1) as P[];
    const mark = fr.find((p) => p.k === "rect" && /stg-keymark/.test(p.cls ?? ""))!;
    expect(mark).toBeDefined();
    expect(mark.rect!.w).toBe(18);
    // its number is drawn in it, and the chip's words are not drawn in the picture
    const num = fr.find((p) => p.k === "text" && p.lines?.[0] === "1" && Math.abs(p.x! - (mark.rect!.x + 9)) < 0.5);
    expect(num).toBeDefined();
    expect(fr.some((p) => p.k === "text" && p.lines?.join(" ") === words)).toBe(false);
    // beside its line, never on it, and 2 px off every card
    for (const l of wires(fr)) expect(through(pathPts(l.d!), mark.rect!, -2)).toBe(false);
    for (const r of Object.values(plan.rects(1))) expect(meets({ x: mark.rect!.x - 2, y: mark.rect!.y - 2, w: 22, h: 22 }, r)).toBe(false);
  }, 60000);
  test("a wide stage keeps its words inline: no key at 1178 in any lanes scene", () => {
    for (const s of scenes) { const plan = s.c.plan(1178); for (let k = 1; k < s.c.states.length; k++) expect(plan.key?.(k) ?? []).toEqual([]); }
  }, 120000);
  test("the same number in the picture and in the key, numbered in the order they first show", () => {
    for (const s of scenes) for (const w of [700, 356]) {
      const plan = s.c.plan(w);
      for (let k = 1; k < s.c.states.length; k++) {
        const key = plan.key!(k), fr = plan.frame(k) as P[];
        const marks = fr.filter((p) => (p.k === "rect" || p.k === "chip") && /stg-keymark/.test(p.cls ?? ""));
        expect(marks.length).toBe(key.length);
        for (const e of key) expect(fr.some((p) => (p.k === "text" && p.lines?.[0] === String(e.n)) || (p.k === "chip" && p.words === String(e.n)))).toBe(true);
        expect(key.map((e) => e.n)).toEqual([...key.map((e) => e.n)].sort((a, b) => a - b));
      }
    }
  }, 120000);
  test("the key is real text in number order, and keeps the room of the tallest step's key", () => {
    const c = scene("gt/03-oauth-login#1"), plan = c.plan(356);
    const html = renderToStaticMarkup(<ChipKey plan={plan} k={5} n={c.model.steps.length} />);
    const live = /<ol class="eng-chipkey" aria-label="Words on the lines">(.*?)<\/ol>/.exec(html)![1];
    expect(live.replace(/<[^>]+>/g, "")).toBe("1 200, 12 photos2 GET /photos + token");
    expect(html).toContain('class="eng-chipkey eng-chipkey-room" aria-hidden="true"');
    // a step with no key keeps the room (an empty live list, the hidden one still there)
    const h1 = renderToStaticMarkup(<ChipKey plan={plan} k={1} n={c.model.steps.length} />);
    expect(h1).toContain('<ol class="eng-chipkey" aria-label="Words on the lines"></ol>');
    expect(h1).toContain("eng-chipkey-room");
    // no key at all: nothing is drawn
    const d = scene("gt/12-monthly-budget#1").plan(1178);
    expect(renderToStaticMarkup(<ChipKey plan={d} k={1} n={4} />)).toBe("");
  }, 60000);
});
