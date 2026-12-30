// The words of a drawing on every fill, light and dark: small regular words (a box's lines, an arrow's words, a tone's words) at least 7 to 1,
// the heavier ones (titles, chips, tags: 500 and up) at least 4.5 to 1. Read off the drawing's own markup, so a word whose colour does not
// follow the fill under it is found, too. The fills are the look's (soft) role and tone colours; only the words may change for this.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { contrast, mixOklab, parseHex, type RGB } from "../../stage/helpers/colour-maths";
import { LOOKS, LOOKS_DARK, LOOK_NAMES } from "../../../src/engine/look/tokens";
import { parse } from "../../../src/index";
import { engineSrcOf } from "../../../src/engine/bridge";
import { compile, compilePlayer } from "../../../src/engine/pipeline";
import { poppinsAt } from "../../../src/engine/render/font";
import { poppinsW, setPhoneFont, wrap, wrapRoom } from "../../../src/core/stage-core";
import { useAtomTable } from "../../../src/engine/render/atoms";
import { cameraOf, Draw } from "../../../src/engine/render/svg";
import type { Look } from "../../../src/engine/types";

beforeAll(() => useAtomTable([])); // raw declarations, so the paint is read off the markup
afterAll(() => useAtomTable(null));

const css = readFileSync(join(import.meta.dir, "../../../src/ui/theme.css"), "utf8");
const block = (start: string) => { const i = css.indexOf(start), j = css.indexOf("{", i); let d = 0; for (let k = j; k < css.length; k++) { if (css[k] === "{") d++; else if (css[k] === "}" && --d === 0) return css.slice(j + 1, k); } throw new Error(start); };
const decls = (b: string) => Object.fromEntries([...b.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/(--[\w-]+)\s*:\s*([^;{}]+);/g)].map((m) => [m[1], m[2].trim()]));
const LIGHT = { ...decls(block(":root {")), ...decls(css.slice(css.lastIndexOf("/* the stage's own edges"))) }, THEMES: Record<string, Record<string, string>> = { light: LIGHT, dark: { ...LIGHT, ...decls(block(':root[data-theme="dark"] {')) } };

/** the parts of a list, split at commas or spaces outside brackets */
const split = (s: string, at: string) => { const out = [""]; let d = 0; for (const c of s) { if (c === "(") d++; if (c === ")") d--; if (c === at && !d) out.push(""); else out[out.length - 1] += c; } return out.map((x) => x.trim()).filter(Boolean); };
const vars = (look: Look, theme: string) => ({ ...THEMES[theme], ...LOOKS[look], ...(theme === "dark" ? LOOKS_DARK[look] : {}) }) as Record<string, string>;
/** a value with its var()s followed */
const value = (v: string, own: Record<string, string>, depth = 0): string => { if (depth > 25) throw new Error(`loop at ${v}`); const m = /^var\((.*)\)$/s.exec(v.trim()); if (!m) return v.trim(); const [name, ...rest] = split(m[1], ","); const got = own[name] ?? rest.join(","); if (!got) throw new Error(`unset ${name}`); return value(got, own, depth + 1); };
function colour(v: string, own: Record<string, string>): RGB {
  const x = value(v, own), m = /^color-mix\(in (oklab|srgb),(.*)\)$/s.exec(x); if (/^#[0-9a-f]{6}$/i.test(x)) return parseHex(x); if (!m) throw new Error(`not a colour: ${x}`);
  const [a, b] = split(m[2], ","), [ca, share] = split(a, " "), p = parseFloat(value(share, own)) / 100, A = colour(ca, own), B = colour(b, own);
  return m[1] === "oklab" ? mixOklab(A, B, p) : (A.map((q, i) => q * p + B[i] * (1 - p)) as RGB);
}

const ROLES = Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => [`r${i}`, i])), all = Object.values(ROLES);
const story = (tone: string) => `layout: graph\n${all.map((i) => `r${i} a${i}: Thing ${i} | small line`).join("\n")}\n${all.slice(1).map((i) => `a${i - 1} -> a${i}: said ${i}`).join("\n")}\n@step One: x\n${all.map((i) => `a${i} is busy${tone ? `\ntone a${i} ${tone}` : ""}`).join("\n")}\na1 -> a3: sent\n@step Two: x\n${all.map((i) => `light a${i}.1`).join("\n")}\n@step Three: x\n${all.map((i) => `light a${i}.1: new`).join("\n")}`;
type Word = { words: string; weight: number; fill: string; ground: string };
const styleOf = (tag: string) => Object.fromEntries([.../style="([^"]*)"/.exec(tag)?.[1].replaceAll("&#x27;", "'").split(";").map((d) => [d.slice(0, d.indexOf(":")), d.slice(d.indexOf(":") + 1)]) ?? []]) as Record<string, string>;
/** every word of a drawing with its paint and the fill of the box it belongs to */
function words(body: string, w: number): Word[] {
  const src = { body, line0: 1, fence: {}, roles: ROLES, format12: true } as Parameters<typeof compile>[0], r = compile(src); expect(r.problems.filter((p) => !p.warn).map((p) => p.msg)).toEqual([]);
  const c = compilePlayer(r, src), plan = c.plan(w), out: Word[] = [];
  for (let k = 1; k <= 4; k++) { const html = renderToStaticMarkup(React.createElement(Draw, { c, plan, from: k, to: k, t: 1, still: false, cam: cameraOf(c, plan, k) })); const boxes = new Map<string, string>(); let last = "";
    for (const m of html.matchAll(/<(rect|text|g|path)\b([^>]*)>([^<]*)/g)) { const st = styleOf(m[2]), key = /data-key="([^"]*)"/.exec(m[2])?.[1] ?? "", cls = /class="([^"]*)"/.exec(m[2])?.[1] ?? ""; const thing = /^t:(a\d)(?::|$)/.exec(key)?.[1];
      if (m[1] !== "text") { if (st["--ef"] && st["--ef"] !== "none") { last = st["--ef"]; if (thing && !/:lit|:tag/.test(key) && !boxes.has(thing)) boxes.set(thing, last); } continue; }
      const paint = st["--ef"] ?? st.fill; if (/eng-tag-word|eng-line-strong/.test(cls) || !paint) continue; // the strong mark's own pair: focus.test.tsx and directions.test.tsx
      const said = m[3] || /^<tspan[^>]*>([^<]*)/.exec(html.slice(m.index! + m[0].length))?.[1] || "", weight = Number(value(st["font-weight"] ?? "400", LOOKS.stage));
      out.push({ words: said, weight, fill: paint, ground: !key ? last : thing ? boxes.get(thing) ?? "var(--surface)" : "var(--surface)" }); } }
  return out;
}

describe("the words of a drawing are strong enough on every fill", () => {
  for (const tone of ["", "good", "warn", "bad", "accent"]) test(`every role, ${tone ? `tone ${tone}` : "no tone"}`, () => {
    for (const w of [356, 1000]) { const found = words(story(tone), w); expect(found.filter((x) => x.words === "small line").length).toBeGreaterThanOrEqual(9); expect(found.filter((x) => /^(said|sent)/.test(x.words)).every((x) => x.weight >= 400)).toBe(true); expect(found.some((x) => /^said/.test(x.words))).toBe(true);
      const weak = new Set<string>(); for (const look of LOOK_NAMES) for (const theme of ["light", "dark"]) { const own = vars(look, theme); for (const x of found) { const k = contrast(colour(x.fill, own), colour(x.ground, own)), need = x.weight < 500 || /^(said|sent)/.test(x.words) ? 7 : 4.5; if (k < need) weak.add(`${look} ${theme}: "${x.words}" ${k.toFixed(2)} on ${x.ground}`); } }
      expect([...weak]).toEqual([]); } });
  test("a tone's words and muted words keep 7 to 1 on every role's fill, a role's words on their own", () => { const weak: string[] = [];
    for (const look of LOOK_NAMES) for (const theme of ["light", "dark"]) { const own = vars(look, theme), least = (fill: string, paint: string, keep: string) => { const k = contrast(colour(`color-mix(in oklab, var(${paint}) var(${keep}), var(--ink))`, own), colour(`var(${fill})`, own)); if (k < 7) weak.push(`${look} ${theme}: ${paint} on ${fill} ${k.toFixed(2)}`); };
      for (let i = 1; i <= 8; i++) { for (const p of ["--muted", "--good-ink", "--warn-ink", "--bad-ink", "--acc-ink"]) least(`--c${i}-soft`, p, `--lk-keep-c${i}`); least(`--c${i}-soft`, `--c${i}-ink`, `--lk-keep-own-c${i}`); least("--surface", `--c${i}-ink`, `--lk-keep-own-c${i}`); } for (const t of ["good", "warn", "bad", "acc"]) { least(`--${t}-soft`, "--muted", "--lk-keep-tone"); least(`--${t}-soft`, `--${t}-ink`, "--lk-keep-tone"); } }
    expect(weak).toEqual([]); });
  test("a line that no longer fits takes one line more, and no word leaves its box", () => {
    const line = "Queue the messages before sending them"; expect(wrapRoom(line, 128, "sub").length).toBe(3); // (two lines with the light letters)
    for (let w = 90; w <= 240; w += 2) for (const l of wrapRoom(line, w, "sub")) expect(poppinsW(l, "sub")).toBeLessThanOrEqual(w);
    const src = { body: `## A\nr1 a: Sender | ${line} | short\n## B\nr2 b: Receiver | ${line}, one after the other\n@step One: x\na -> b: sent`, line0: 1, fence: {}, roles: ROLES, format12: true } as Parameters<typeof compile>[0], c = compilePlayer(compile(src), src);
    for (let w = 300; w <= 760; w += 10) { const plan = c.plan(w), f = plan.frame(2), box = plan.rects(2); let n = 0; for (const p of f) { const id = /^t:([ab]):/.exec(p.key)?.[1]; if (p.k !== "text" || !id) continue; n++; const b = box[id], pitch = 16; for (const l of p.lines) expect(p.x + poppinsAt(l, p.font, plan.phone)).toBeLessThanOrEqual(b.x + b.w); expect(p.y + (p.lines.length - 1) * pitch).toBeLessThan(b.y + b.h); } expect(n).toBeGreaterThanOrEqual(4); }
  });
  test("a text that breaks again loses no word, also when a word stands in it twice", () => {
    setPhoneFont(true); try {
      const said = "blocks messages server the reader reader the"; expect(wrapRoom(said, 96, "body").join(" ")).toBe(said);
      let seed = 7; const next = (n: number) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n, some = ["the", "reader", "server", "messages", "blocks", "a", "queue", "sends"], lost: string[] = [];
      for (const f of ["sub", "body"] as const) for (let i = 0; i < 4000; i++) { const text = Array.from({ length: 2 + next(8) }, () => some[next(some.length)]).join(" "), w = 60 + next(140); if (wrap(text, w, f, 4).join(" ") === text && wrapRoom(text, w, f).join(" ") !== text) lost.push(`${f} ${w} ${text}`); }
      expect(lost).toEqual([]);
    } finally { setPhoneFont(false); }
  });
  test("a text that is cut at its last line stays cut: three boxes stand side by side only where their words fit", () => {
    setPhoneFont(true); try { const long = "one signal after the other goes along the wire, and each of them stands for some bits of the frame"; expect(wrapRoom(long, 90, "sub", 4).length).toBe(4); expect(wrapRoom(long, 90, "sub", 4).at(-1)).toEndWith("…"); } finally { setPhoneFont(false); }
    const find = (n: unknown, out: object[] = []): object[] => { if (Array.isArray(n)) n.forEach((x) => find(x, out)); else if (n && typeof n === "object") { if ("anim" in n && n.anim) out.push(n); for (const v of Object.values(n)) if (v && typeof v === "object") find(v, out); } return out; };
    const src = engineSrcOf(find(parse(readFileSync(new URL("../../../fixtures/stage/example-layers.dh.md", import.meta.url), "utf8")))[3] as Parameters<typeof engineSrcOf>[0]), c = compilePlayer(compile(src), src), row = (w: number) => new Set(["Copper", "Fibre", "Radio"].map((t) => c.plan(w).frame(1).flatMap((p) => (p.k === "text" && p.lines[0] === t ? [p.y] : []))[0])).size === 1;
    for (const w of [308, 312, 337, 365, 375, 380, 383, 390]) expect([w, row(w)]).toEqual([w, false]); for (const w of [395, 400, 420]) expect([w, row(w)]).toEqual([w, true]);
  });
  test("the small words are regular, not light", () => { for (const look of LOOK_NAMES) expect([LOOKS[look]["--lk-fw-body"], LOOKS[look]["--lk-fw-sub"]]).toEqual(["400", "400"]); });
});
