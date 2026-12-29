// `focus a, b` (SPEC.md 6.16): the whole picture stays, the named things are as usual and the rest is quiet, until the next focus.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { compile, compilePlayer } from "../../../src/engine/pipeline";
import { llm } from "../../../src/engine/core/llm";
import { print12 } from "../../../src/engine/parse/print12";
import type { Compiled, Prim } from "../../../src/engine/types";
import { cameraOf, Draw } from "../../../src/engine/render/svg";
import { mixOklab, type RGB } from "../../stage/helpers/colour-maths";
import { LOOKS, LOOKS_DARK } from "../../../src/engine/look/tokens";
import { focusOf, QUIET, QUIET_INK, QUIET_MUTED, QUIET_ROLE, QUIET_SMALL } from "../../../src/engine/render/focus";

const src = (body: string) => ({ body, line0: 1, fence: {}, roles: { p: 2, s: 1, n: 0 }, format12: true }) as Parameters<typeof compile>[0];
const ok = (body: string): Compiled => { const r = compile(src(body)); expect(r.problems.filter((p) => !p.warn).map((p) => p.msg)).toEqual([]); return compilePlayer(r, src(body)); };
const HEAD = "phone: columns\nwords: stay\n## X\nn a: Shelf | red\np b: List | red | blue\n## Y\ns c: Reader | asks\ns d: Helper | brings\na -> c: one\na -> b: two\n";
const STORY = HEAD + "@start All of it.\n@step One: x\nfocus a, b\nlight b.1: new\n@step Two: x\nlight c\n@step Three: x\nfocus c\n@step Four: x\nfocus all";
const draw = (c: Compiled, k: number, w = 1000, from = k, t = 1) => renderToStaticMarkup(<Draw c={c} plan={c.plan(w)} from={from} to={k} t={t} still={false} cam={cameraOf(c, c.plan(w), k)} />);
/** how strongly a piece is drawn at rest */
const strong = (c: Compiled, k: number, key: string | RegExp, w = 1000) => { const f = focusOf(c, k), p = c.plan(w).frame(k).find((q) => (typeof key === "string" ? q.key === key : key.test(q.key))) as Prim; return f ? f.of(p) : 1; };

describe("focus a, b", () => {
  const c = ok(STORY);
  test("the named things are as usual, the others quiet, until the next focus; `focus all` ends it", () => {
    const seen = (k: number) => ["a", "b", "c", "d"].filter((id) => strong(c, k, `t:${id}`) === 1).join("");
    expect([1, 2, 3, 4, 5].map(seen)).toEqual(["abcd", "ab", "ab", "c", "abcd"]);
  });
  test("an arrow is in focus with both of its ends, and so are its words", () => { const f = focusOf(c, 2)!; expect([f.rel("a->b"), f.rel("a->c"), f.words("a->b"), f.words("a->c")]).toEqual([1, QUIET, 1, QUIET_MUTED[0]]);
    const words = (w: string) => c.plan(1000).frame(2).filter((p) => p.k === "text" && p.lines[0] === w).map((p) => f.of(p)); expect(words("two")).toEqual([1]); expect(words("one")[0]).toBeLessThan(1); expect(words("one")[0]).toBeGreaterThanOrEqual(QUIET_INK); });
  test("a focus of the start alone holds through the steps: a quiet arrow's words are quiet with it", () => { const s = ok(HEAD + "@start x\nfocus a\n@step One: x\nlight a\n@step Two: x\nlight b");
    for (const w of [356, 1000]) for (const k of [1, 2, 3]) { const f = focusOf(s, k)!; expect(f.rel("a->c")).toBe(QUIET); const words = s.plan(w).frame(k).filter((p) => p.k === "text" && p.lines[0] === "one"); expect(words.length).toBe(1); expect(f.of(words[0]!)).toBeLessThan(1); expect(f.of(words[0]!)).toBeGreaterThanOrEqual(QUIET_INK); } });
  test("nothing is hidden and nothing moves", () => {
    const plain = ok(STORY.replace(/^focus .*\n?/gm, "")); const bare = (f: readonly Prim[]) => JSON.stringify(f.map((p) => ({ ...p, wire: undefined })));
    for (const w of [356, 1000]) for (const k of [1, 2, 3, 4, 5]) expect(bare(c.plan(w).frame(k))).toBe(bare(plain.plan(w).frame(k)));
  });
  test("a strong mark in focus stays strong, with its word", () => { expect([strong(c, 2, "t:b:lit1"), strong(c, 2, "t:b:tag1")]).toEqual([1, 1]); });
  test("what does not change is drawn the same in every frame between two steps", () => {
    const box = (html: string, id: string) => new RegExp(`<g data-key="t:${id}"[^>]*>`).exec(html)![0];
    for (const id of ["a", "d"]) { const at = [0.1, 0.4, 0.7, 1].map((t) => box(draw(c, 3, 1000, 2, t), id)); expect(new Set(at).size).toBe(1); }
    const c1 = [0.05, 0.5, 0.95].map((t) => box(draw(c, 4, 1000, 3, t), "c")); expect(new Set(c1).size).toBe(3); // and what does change goes there smoothly
  });
  test("under @start, in a graph, with a group and what it holds", () => {
    const g = ok("layout: graph\nn a: A\np g [group]: G\n  p g1: G1\n  p g2: G2\ns z: Z\na -> g1\ng1 -> z\n@start x\nfocus g1\n@step One: x\nfocus g\n@step Two: x\nfocus all");
    const seen = (k: number) => ["a", "g", "g1", "g2", "z"].filter((id) => strong(g, k, `t:${id}`) === 1); expect([seen(1), seen(2), seen(3)]).toEqual([["g", "g1"], ["g", "g1", "g2"], ["a", "g", "g1", "g2", "z"]]);
  });
  test("written back as it was; an unknown thing is refused; one layer means what it always did", () => {
    expect(print12(compile(src(STORY)).model)).toContain("focus a, b"); expect(compile(src(HEAD + "@step One: x\nfocus a, zz")).problems.some((p) => !p.warn && /zz/.test(p.msg))).toBe(true);
    const old = compile(src("## Front\nn a: A\n## Back\np b: B\n@step One: x\nfocus front")); expect(old.problems.filter((p) => !p.warn)).toEqual([]); expect(old.states[1].focus).toBe("front"); expect(old.states[1].focusOn).toBeUndefined();
  });
  test("the LLM view says what is in focus", () => { const r = compile(src(STORY)), t = llm(r.model, r.states); expect(t).toContain("In focus: a, b (the rest is quiet)."); expect(t).toContain("Everything is in focus again."); });
});

describe("quiet words stay readable", () => {
  const css = readFileSync(new URL("../../../src/ui/theme.css", import.meta.url), "utf8"), dark = css.indexOf("prefers-color-scheme: dark");
  const vars = (part: string) => { const m: Record<string, string> = {}; for (const x of part.matchAll(/--([\w-]+):\s*(#[0-9A-Fa-f]{6})/g)) m[x[1]] ??= x[2]; return m; };
  const light = vars(css.slice(0, dark)), night = { ...light, ...vars(css.slice(dark)) };
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), over = (a: number[], b: number[], o: number) => a.map((v, i) => v * o + b[i] * (1 - o));
  const lum = (c: number[]) => { const [r, g, b] = c.map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }, ratio = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const share = (v: string) => Number(v.replace("%", "")) / 100;
  for (const [name, t] of [["light", light], ["dark", night]] as const) test(`${name}: small words keep 7 to 1 and titles 4.5 to 1, on a quiet box and in one that stays strong`, () => {
    const keep = { ...LOOKS.stage, ...(name === "dark" ? LOOKS_DARK.stage : {}) } as Record<string, string>, near = (ink: string, k: string) => mixOklab(rgb(t[ink]) as RGB, rgb(t.ink) as RGB, share(keep[k] ?? "100%")); const weak: string[] = [];
    for (let r = 0; r <= 8; r++) for (const on of [0, 1] as const) { const fill = rgb(r ? t[`c${r}-soft`] : t["c0-fill"] ?? t.surface), ground = on ? fill : over(fill, rgb(t.surface), QUIET), all = r ? `--lk-keep-c${r}` : "";
      for (const [ink, c, o, need] of [["title", rgb(t.ink), QUIET_INK, 4.5], ["small ink", rgb(t.ink), QUIET_SMALL[on], 7], ["muted", near("muted", all), QUIET_MUTED[on], 7], ...(r ? [["role", near(`c${r}-ink`, `--lk-keep-own-c${r}`), QUIET_ROLE[on], 7]] : []), ...["good", "warn", "bad", "acc"].map((n) => [n, near(`${n}-ink`, all), QUIET_ROLE[on], 7])] as [string, number[], number, number][]) { const k = ratio(over(c, ground, o), ground); if (k < need) weak.push(`${on ? "strong" : "quiet"} c${r} ${ink} ${k.toFixed(2)}`); } }
    expect(weak).toEqual([]);
  });
});
