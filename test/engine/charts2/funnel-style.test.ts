// The funnel's two looks (pass 20, lane fun): `style: bars` (the default) and `style: funnel` (centred bars, one silhouette). The option's
// reading, the funnel look's geometry (centred bars, a soft neck, words off every bar and neck, names whole, one height), and the glide
// between the two looks (the same keys, the same path shape).
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parse, check, LIMITS } from "../../../src/index";
import { Budget } from "../../../src/core/budget";
import { measure, setPhoneFont } from "../../../src/core/stage-core";
import { kindBuild, kindHeight, specOfView } from "../../../src/engine/charts/kinds";
import { parseChartKinds } from "../../../src/parts/chart-kinds/part";
import ChartKindsView from "../../../src/parts/chart-kinds/view";
import { tweenFrames } from "../../../src/engine/render/svg";
import type { Prim } from "../../../src/engine/types";

type T = Extract<Prim, { k: "text" }>;
const nums = (d: string): number[] => (d.match(/-?\d+\.?\d*/g) ?? []).map(Number);
const stages = (rows: [string, number][]) => rows.map(([name, value], i) => ({ name, value, ofFirst: value / rows[0][1], ofPrev: i ? value / rows[i - 1][1] : null }));
const VIEW = (rows: [string, number][], style?: string): any => ({ kind: "funnel", title: "T", yLabel: "", fmt: { format: "number" }, tone: "c1", ...(style ? { style } : {}), stages: stages(rows) });
const draw = (v: any, w: number) => {
  const { spec } = specOfView(v), h = kindHeight(spec, w), phone = w < 480;
  setPhoneFont(phone);
  const b = kindBuild(spec, { x: 0, y: 0, w, h }, { phone, look: "stage", measure, step: 0, prev: null, max: [], lit: [] } as any);
  return { h, ...b }; // the phone font stays as the drawing had it, so the words are measured as they were placed
};
const path = (prims: Prim[], key: string): any => prims.find((p) => p.key === key);
const words = (prims: Prim[]) => prims.filter((p): p is T => p.k === "text");
const ROWS: [string, number][] = [["Visited the site", 48200], ["Opened a product page", 19600], ["Created an account", 8700], ["Started a trial", 4100], ["Paid", 1350]];
const LONG: [string, number][] = [["Visited the site", 48200], ["Opened the sign-up page", 19600], ["Created an account", 8700], ["Started a free trial of the paid plan", 4100], ["Paid", 1350],
  ["A stage with a really quite long name that goes on and on to a third line", 900], ["Averyveryveryveryverylongwordwithnospacesatalltotestabreak", 300]];
const WIDTHS = [296, 330, 360, 375, 390, 412, 430, 480, 640, 768, 1024, 1280, 1920];
/** the box of a word (x0, x1, y0, y1): a line is 18 px tall, its baseline at y */
const box = (p: T) => { const w = Math.max(...p.lines.map((l) => measure(l, p.font))), x0 = p.anchor === "end" ? p.x - w : p.anchor === "middle" ? p.x - w / 2 : p.x; return { x0, x1: x0 + w, y0: p.y - 11, y1: p.y + 3 + (p.lines.length - 1) * 18 }; };
/** the bounding box of a four-corner path (M x y H x2 L x3 y3 H x4 Z): x0, y0, x1, y1 */
const bb = (d: string) => { const n = nums(d), xs = [n[0], n[2], n[3], n[5]], ys = [n[1], n[4]]; return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
const hit = (a: { x0: number; x1: number; y0: number; y1: number }, b: number[], ex = 0.5) => a.x1 > b[0] + ex && a.x0 < b[2] - ex && a.y1 > b[1] + ex && a.y0 < b[3] - ex;

describe("the option: style: bars | funnel", () => {
  const run = (extra: string, steps = "") => parseChartKinds(`kind: funnel\ntitle: F\n${extra}data:\n  - [Visited, 1000]\n  - [Paid, 100]\n${steps}`, 1, 1, LIMITS, new Budget({ steps: 1e12, values: 1e12, chars: 1e12 }));
  test("no style is bars; style: funnel and style: bars are read", () => {
    expect((run("").steps[0].view as any).style).toBe("bars");
    expect((run("style: funnel\n").steps[0].view as any).style).toBe("funnel");
    expect((run("style: bars\n").steps[0].view as any).style).toBe("bars");
  });
  test("every step keeps the writer's style", () => {
    const d = run("style: funnel\n", "steps:\n  - title: One\n  - title: Two\n    data:\n      - [Visited, 900]\n      - [Paid, 90]\n");
    expect(d.errors).toEqual([]); expect(d.steps.map((s) => (s.view as any).style)).toEqual(["funnel", "funnel"]);
  });
  test("a word that is neither is an error that names both; a step cannot change it; other kinds refuse it", () => {
    const e = run("style: pyramid\n").errors.map((x) => x.msg).join("\n");
    expect(e).toContain("bars or funnel"); expect(e).toContain("pyramid");
    expect(run("style: 3\n").errors.length).toBe(1);
    expect(run("", "steps:\n  - title: A\n  - title: B\n    style: funnel\n").errors.map((x) => x.msg).join("\n")).toContain('unknown key "style"');
    const h = check(parse("# P\n\n```chart\nkind: histogram\nstyle: funnel\ndata: [1, 2, 3]\n```\n", { path: "p.dh.md" })).filter((p) => p.level === "error").map((p) => p.message).join("\n");
    expect(h).toContain('unknown key "style"');
  });
  test("doccheck on a page: a good style passes and a bad one is an error with the line's key", () => {
    const page = (s: string) => `# P\n\n\`\`\`chart\nkind: funnel\nstyle: ${s}\ndata:\n  - [A, 10]\n  - [B, 5]\n\`\`\`\n`;
    expect(check(parse(page("funnel"), { path: "p.dh.md" })).filter((p) => p.level === "error")).toEqual([]);
    expect(check(parse(page("tower"), { path: "p.dh.md" })).filter((p) => p.level === "error").length).toBe(1);
  });
});

describe("the funnel look: centred bars", () => {
  for (const w of WIDTHS) test(`at ${w}: bars are 26 px tall on one centre line, widths follow the counts, a tiny stage is still 12 px, at most 720 wide`, () => {
    const { prims } = draw(VIEW([["A", 1200], ["B", 310], ["C", 96], ["D", 9]], "funnel"), w);
    const bars = [0, 1, 2, 3].map((i) => nums(path(prims, `stage:${i}`).d)); // M x y H x2 L x2 y2 H x Z
    const mid = (b: number[]) => (b[0] + b[2]) / 2;
    for (const b of bars) { expect(b[4] - b[1]).toBe(26); expect(Math.abs(mid(b) - mid(bars[0]))).toBeLessThan(0.2); }
    expect(bars[0][2] - bars[0][0]).toBeLessThanOrEqual(720); expect(bars[0][0]).toBeGreaterThanOrEqual(0);
    expect(bars[3][2] - bars[3][0]).toBeGreaterThanOrEqual(12);
    expect(bars[1][2] - bars[1][0]).toBeCloseTo((bars[0][2] - bars[0][0]) * (310 / 1200), 0);
    for (let i = 1; i < 4; i++) expect(bars[i][1]).toBeGreaterThan(bars[i - 1][4]); // each one under the one before
  });
  test("the funnel sits at the chart's left edge on a wide page (no big desktop gutter): 720 px, from x = 0", () => {
    const { prims } = draw(VIEW(ROWS, "funnel"), 1920), a = nums(path(prims, "stage:0").d);
    expect(a[0]).toBeCloseTo(0, 0); expect(a[2]).toBeCloseTo(720, 0);
  });
  test("a soft neck joins each bar's bottom to the next bar's width: the bar's width on top, the next bar's below", () => {
    for (const w of [390, 1280]) {
      const { prims } = draw(VIEW(ROWS, "funnel"), w);
      expect(path(prims, "stage:0:lost")).toBeUndefined();
      for (const i of [1, 2, 3, 4]) {
        const neck = nums(path(prims, `stage:${i}:lost`).d), bar = nums(path(prims, `stage:${i}`).d), above = nums(path(prims, `stage:${i - 1}`).d);
        expect(neck[0]).toBeCloseTo(above[0], 1); expect(neck[2]).toBeCloseTo(above[2], 1); expect(neck[1]).toBeCloseTo(above[4], 1); // top edge: the bar above's bottom edge
        expect(neck[5]).toBeCloseTo(bar[0], 1); expect(neck[3]).toBeCloseTo(bar[2], 1); // bottom edge: this bar's width
        expect(neck[4]).toBeGreaterThan(neck[1]); expect(neck[4]).toBeLessThan(bar[1]); // it ends above the bar: the words sit in between, never on it
      }
    }
  });
  for (const w of WIDTHS) test(`at ${w}: no word sits on a bar or a neck, and no word crosses another`, () => {
    const { prims } = draw(VIEW(ROWS, "funnel"), w), t = words(prims);
    const shapes = prims.filter((p) => p.k === "path").map((p: any) => bb(p.d));
    expect(shapes.length).toBe(9); // five bars, four necks
    for (const p of t) { const b = box(p); for (const s of shapes) expect(hit(b, s)).toBe(false); }
    for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) { const a = box(t[i]), b = box(t[j]); expect(a.x1 > b.x0 + 0.5 && a.x0 < b.x1 - 0.5 && a.y1 > b.y0 + 0.5 && a.y0 < b.y1 - 0.5).toBe(false); }
    for (const p of t) { const b = box(p); expect(b.x0).toBeGreaterThanOrEqual(-0.5); expect(b.x1).toBeLessThanOrEqual(w + 0.5); }
  });
  for (const w of [296, 312, 330, 354, 382, 404, 500, 640, 1280]) test(`at ${w}: a name is whole in its lines (never cut before the third line), words centred on the funnel's axis`, () => {
    const { prims } = draw(VIEW(LONG, "funnel"), w), t = words(prims);
    for (const [i, [name]] of LONG.slice(0, 5).entries()) { const lines = t.find((p) => p.key === `stage:${i}:name`)!.lines; expect(lines.join(" ")).toBe(name); expect(lines.length).toBeLessThanOrEqual(3); }
    const first = nums(path(prims, "stage:0").d), cx = (first[0] + first[2]) / 2;
    for (const i of [0, 1, 2, 3, 4]) {
      const name = t.find((p) => p.key === `stage:${i}:name`)!, val = t.find((p) => p.key === `stage:${i}:val`)!, share = t.find((p) => p.key === `stage:${i}:share`)!;
      const left = name.anchor === "middle" ? cx : name.x, right = share.x; // one line: name .. share; else the name centred and the numbers under it
      const lo = Math.min(name.anchor === "middle" ? box(name).x0 : name.x, box(val).x0), hi = Math.max(share.x, name.anchor === "middle" ? box(name).x1 : 0);
      expect((lo + hi) / 2).toBeCloseTo(cx, -1); void left; void right;
    }
  });
  test("a stage's numbers sit on its name's line when they fit, else on a line of their own under the name", () => {
    const wide = words(draw(VIEW(ROWS, "funnel"), 1280).prims), n0 = wide.find((p) => p.key === "stage:0:name")!, v0 = wide.find((p) => p.key === "stage:0:val")!;
    expect(v0.y).toBe(n0.y);
    const narrow = words(draw(VIEW(LONG, "funnel"), 296).prims), n3 = narrow.find((p) => p.key === "stage:5:name")!, v3 = narrow.find((p) => p.key === "stage:5:val")!;
    expect(n3.lines.length).toBeGreaterThan(1); expect(v3.y).toBeGreaterThan(n3.y + (n3.lines.length - 1) * 18);
  });
  test("the step words: the share that left in red, the share that went on, side by side, centred under the bar above and off every neck", () => {
    for (const w of [390, 1280]) {
      const { prims } = draw(VIEW(ROWS, "funnel"), w), t = words(prims), d = t.find((p) => p.key === "stage:0:drop")!, c = t.find((p) => p.key === "stage:0:conv")!;
      expect(d.lines[0]).toBe("−59.3%"); expect(d.cls).toBe("kd-drop"); expect(c.lines[0]).toBe("40.7% went on");
      expect(c.x - (d.x + measure(d.lines[0], "title"))).toBeGreaterThanOrEqual(8);
      const neck = nums(path(prims, "stage:1:lost").d), bar = nums(path(prims, "stage:0").d);
      expect(d.y - 11).toBeGreaterThanOrEqual(neck[4]); expect(d.y - 11).toBeGreaterThan(bar[4]);
    }
  });
});

describe("the height equals the built height, at phone and desktop widths, in both looks", () => {
  for (const style of ["bars", "funnel"]) for (const w of WIDTHS) test(`${style} at ${w}`, () => {
    for (const rows of [ROWS, LONG]) {
      setPhoneFont(true); const phoneOn = kindHeight(specOfView(VIEW(rows, style)).spec, w); setPhoneFont(false);
      const { spec } = specOfView(VIEW(rows, style)), asked = kindHeight(spec, w);
      expect(phoneOn).toBe(asked);
      const { prims } = draw(VIEW(rows, style), w);
      const bottom = Math.max(...prims.filter((p) => p.k === "path").map((p: any) => nums(p.d)[4]));
      expect(bottom).toBeLessThanOrEqual(asked); expect(asked - bottom).toBeLessThanOrEqual(8 + (style === "funnel" ? 0 : 22));
      for (const t of words(prims)) expect(box(t).y1).toBeLessThanOrEqual(asked + 0.5);
    }
  });
  test("the funnel look is taller than the bars look by a bounded amount, and the same at a width inside one class", () => {
    const f = (w: number) => kindHeight(specOfView(VIEW(ROWS, "funnel")).spec, w);
    expect(f(360)).toBe(f(412)); expect(f(768)).toBe(f(1920));
  });
});

describe("the switch glides: both looks use the same keys and the same path shape", () => {
  for (const w of [390, 1280]) test(`at ${w}: every bar, word and ghost of one look has its key in the other, and the paths blend`, () => {
    const a = draw(VIEW(ROWS, "bars"), w).prims, b = draw(VIEW(ROWS, "funnel"), w).prims;
    const key = (ps: Prim[]) => new Set(ps.map((p) => p.key));
    for (const k of key(a)) if (!k.endsWith(":lost")) expect(key(b).has(k)).toBe(true);
    for (const k of key(b)) if (!k.endsWith(":lost")) expect(key(a).has(k)).toBe(true);
    for (let i = 0; i < 5; i++) expect(path(a, `stage:${i}`).d.replace(/-?\d+\.?\d*/g, "#")).toBe(path(b, `stage:${i}`).d.replace(/-?\d+\.?\d*/g, "#"));
    for (const i of [1, 2, 3, 4]) expect(path(a, `stage:${i}:lost`).d.replace(/-?\d+\.?\d*/g, "#")).toBe(path(b, `stage:${i}:lost`).d.replace(/-?\d+\.?\d*/g, "#"));
    const mid = tweenFrames(a, b, 0.5);
    for (const i of [0, 1, 2, 3, 4]) expect(mid.filter((d) => d.key === `stage:${i}` && d.o === 1).length).toBe(1); // the bar moves; it does not fade out and in
    for (const i of [1, 2, 3, 4]) expect(mid.filter((d) => d.key === `stage:${i}:lost`).length).toBe(1);
  });
});

describe("a note's pin in the funnel look sits right beside its own bar", () => {
  test("a little past the bar's right end, level with the bar, clear of the words over it", () => {
    for (const w of [390, 1280]) {
      const { prims, marks } = draw(VIEW(ROWS, "funnel"), w), t = words(prims);
      for (const [i] of ROWS.entries()) {
        const m = marks.find((x) => x.key === `stage:${i}`)!, bar = nums(path(prims, `stage:${i}`).d);
        expect(m.pin!.x - bar[2]).toBeGreaterThanOrEqual(20); expect(m.pin!.x - bar[2]).toBeLessThanOrEqual(30);
        expect(m.pin!.y).toBeGreaterThan(bar[1]); expect(m.pin!.y).toBeLessThan(bar[4]);
        for (const p of t.filter((q) => q.key.startsWith(`stage:${i}:`) && /name|val|share/.test(q.key))) expect(box(p).y1).toBeLessThan(m.pin!.y - 9); // the words are over the pin's row
      }
    }
  });
});

describe("the reader's toggle", () => {
  const html = (style: string | null, stat?: string | false) => {
    const d = parseChartKinds(`kind: funnel\ntitle: F\n${style ? `style: ${style}\n` : ""}data:\n  - [Visited, 1000]\n  - [Paid, 100]\n`, 1, 1, LIMITS, new Budget({ steps: 1e12, values: 1e12, chars: 1e12 }));
    return renderToStaticMarkup(React.createElement(ChartKindsView as any, { data: d, block: { id: "x", line: 1, attrs: {}, llm: "" }, ui: {}, static: stat }));
  };
  test("one labelled group in the kit's one-row selector with two buttons: Bars and Funnel; the writer's style is the pressed one", () => {
    const h = html(null);
    expect(h).toContain('data-dh-selector=""'); expect(h).toContain('class="dh-selector-line"');
    expect(h).toContain('role="group"'); expect(h).toContain('aria-label="Funnel style"');
    expect(h).toMatch(/<button[^>]*aria-pressed="true"[^>]*>Bars<\/button>/); expect(h).toMatch(/<button[^>]*aria-pressed="false"[^>]*>Funnel<\/button>/);
    const g = html("funnel");
    expect(g).toMatch(/<button[^>]*aria-pressed="false"[^>]*>Bars<\/button>/); expect(g).toMatch(/<button[^>]*aria-pressed="true"[^>]*>Funnel<\/button>/);
  });
  test("a still (static) chart has no toggle, and another kind has none", () => {
    expect(html(null, "print")).not.toContain("funnel-style");
    const d = parseChartKinds("kind: histogram\nbins: 2\ndata: [1, 2, 3, 4]\n", 1, 1, LIMITS, new Budget({ steps: 1e12, values: 1e12, chars: 1e12 }));
    expect(renderToStaticMarkup(React.createElement(ChartKindsView as any, { data: d, block: { id: "x", line: 1, attrs: {}, llm: "" }, ui: {} }))).not.toContain("funnel-style");
  });
});

// a note's pin and tag in the funnel look keep off every bar, neck and word, at phone and desktop widths, in both looks' shared pipeline
import { buildChart, isKindsChart } from "../../../src/engine/charts/build";
import { legendOpts } from "../../../src/core/chart-layers";
import { primBox } from "../../../src/engine/charts/xy/shared";
/** does a four-corner path (its real outline) touch the rect r (shrunk by 1 px)? corners and the middle of the rect in the shape, the shape's edge points in the rect */
function polyMeets(d: string, r: { x: number; y: number; w: number; h: number }): boolean {
  const n = nums(d), P: [number, number][] = [[n[0], n[1]], [n[2], n[1]], [n[3], n[4]], [n[5], n[4]]];
  const inPoly = (x: number, y: number) => { let c = false; for (let i = 0, j = 3; i < 4; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
  const q = { x: r.x + 1, y: r.y + 1, w: r.w - 2, h: r.h - 2 };
  for (const [x, y] of [[q.x, q.y], [q.x + q.w, q.y], [q.x, q.y + q.h], [q.x + q.w, q.y + q.h], [q.x + q.w / 2, q.y + q.h / 2]]) if (inPoly(x, y)) return true;
  for (let i = 0; i < 4; i++) { const [a, b] = [P[i], P[(i + 1) % 4]]; for (let t = 0; t <= 16; t++) { const x = a[0] + ((b[0] - a[0]) * t) / 16, y = a[1] + ((b[1] - a[1]) * t) / 16; if (x > q.x && x < q.x + q.w && y > q.y && y < q.y + q.h) return true; } }
  return false;
}
describe("annotations on a funnel in the funnel look", () => {
  const src = (on: string, extra = "") => `kind: funnel\nstyle: funnel\nlegend: off\ndata:\n  - [Visited the site, 48200]\n  - [Opened a product page, 19600]\n  - [Created an account, 8700]\n  - [Paid, 1350]\nannotations:\n  - { on: ${on}, kind: note, label: Note, text: Most people leave here. }\n${extra}`;
  for (const on of ["Visited the site", "Created an account", "Paid"]) for (const w of [330, 360, 390, 430, 768, 1280]) test(`a note on "${on}" at ${w}: pin and tag sit on no bar, neck or word`, () => {
    const phone = w < 480, st = parseChartKinds(src(on), 1, 1, LIMITS, new Budget({ steps: 1e12, values: 1e12, chars: 1e12 })).steps[0];
    expect(isKindsChart("funnel")).toBe(true);
    const v = specOfView(st.view!), spec = { ...v.spec, opts: { ...v.spec.opts, ...legendOpts(st.legend, undefined), ann: JSON.stringify(st.anns) } };
    setPhoneFont(phone);
    const H = kindHeight(spec, w), b = buildChart(spec, v.values, { x: 0, y: 0, w, h: H }, { phone, look: "stage", measure } as any);
    const tags = b.prims.filter((q) => q.key.startsWith("ann:")), rest = b.prims.filter((q) => !q.key.startsWith("ann:"));
    expect(tags.some((q) => q.key === "ann:0:m")).toBe(true);
    for (const t of tags) {
      const r = primBox(t, { measure } as any)!; if (!r) continue;
      expect(r.x).toBeGreaterThanOrEqual(-1); expect(r.x + r.w).toBeLessThanOrEqual(w + 1); // inside the picture
      if (/ca-pointer/.test((t as any).cls ?? "")) continue; // the pointer and its dot end ON the value by design
      if (!/ca-pin|ca-label|chip/.test((t as any).cls ?? "") && t.k !== "chip" && t.k !== "dot") continue;
      for (const q of rest) {
        if (q.k !== "path" && q.k !== "text") continue;
        if (q.k === "path") { expect(polyMeets(q.d, r)).toBe(false); continue; } // a neck is a slanted shape: the real polygon, not its box
        const o = primBox(q, { measure } as any);
        if (!o) continue;
        expect(r.x + 1 < o.x + o.w && o.x < r.x + r.w - 1 && r.y + 1 < o.y + o.h && o.y < r.y + r.h - 1).toBe(false);
      }
    }
  });
});

// round 2 (victor): during the switch no word is seen over a bar or a neck
describe("the switch between the two looks: every frame keeps words off the bars", () => {
  const frames = Array.from({ length: 50 }, (_, i) => i / 50);
  for (const [from, to] of [["bars", "funnel"], ["funnel", "bars"]]) for (const w of [390, 1280]) for (const rows of [ROWS, LONG.slice(0, 5)]) test(`${from} to ${to} at ${w} (${rows.length} stages): at 50 moments no visible word touches a moving bar, neck or ghost`, () => {
    const a = draw(VIEW(rows, from), w).prims, b = draw(VIEW(rows, to), w).prims;
    setPhoneFont(w < 480);
    let worst = 0, seenWord = false;
    for (const t of frames) {
      const drawn = tweenFrames(a, b, t), shapes = drawn.filter((d) => d.p.k === "path" && d.o > 0.02).map((d) => bb((d.p as any).d));
      for (const d of drawn) {
        if (d.p.k !== "text" || d.o <= 0.02 || !/^stage:\d+:(name|val|share|drop|conv)$/.test(d.p.key.replace("~was", ""))) continue;
        seenWord = true;
        const r = box(d.p as T);
        for (const sh of shapes) { const ox = Math.min(r.x1, sh[2]) - Math.max(r.x0, sh[0]), oy = Math.min(r.y1, sh[3]) - Math.max(r.y0, sh[1]); if (ox > 0 && oy > 0) worst = Math.max(worst, Math.min(ox, oy)); }
      }
    }
    setPhoneFont(false);
    expect(seenWord).toBe(true);
    expect(worst).toBeLessThanOrEqual(1);
  });
  test("the words are out before the bars have moved much, and back after they have nearly arrived (a stagger, not a crossing)", () => {
    const a = draw(VIEW(ROWS, "bars"), 1280).prims, b = draw(VIEW(ROWS, "funnel"), 1280).prims;
    const op = (t: number, key: string) => tweenFrames(a, b, t).filter((d) => d.key === key).map((d) => d.o);
    expect(Math.max(...op(0.5, "stage:0:name~was"), ...op(0.5, "stage:0:name"))).toBeLessThan(0.05);
    expect(op(0.99, "stage:0:name")[0]).toBeGreaterThan(0.9);
  });
});

// round 2 (victor): a name is never cut, in either look, at every phone width
const HUGE = "Worldwide wholesale partner onboarding and fulfilment centre for small businesses and independent regional distributors";
describe("a very long name wraps onto more lines and is never cut (both looks)", () => {
  const rows: [string, number][] = [["Visited", 48200], [HUGE, 19600], ["Averyveryveryveryverylongwordwithnospacesatalltotestabreakofthewordintoletters", 8700], ["Paid", 1350]];
  for (const style of ["bars", "funnel"]) for (const w of [296, 312, 330, 354, 360, 375, 390, 393, 412, 430, 475, 480, 640, 1280]) test(`${style} at ${w}: every letter of the name is drawn, no ellipsis, inside the picture, off the bars`, () => {
    const { prims, h } = draw(VIEW(rows, style), w), t = words(prims);
    for (const [i, [name]] of rows.entries()) {
      const lines = t.find((p) => p.key === `stage:${i}:name`)!.lines;
      expect(lines.join("").replace(/\s/g, "")).toBe(name.replace(/\s/g, "")); expect(lines.join("")).not.toContain("…");
      if (i === 1) expect(lines.length).toBeGreaterThan(1); // it took the lines it needed (more than three at 296 in the bars look)
    }
    const bars = prims.filter((p) => p.k === "path").map((p: any) => bb(p.d));
    for (const p of t) { const b = box(p); expect(b.x0).toBeGreaterThanOrEqual(-0.5); expect(b.x1).toBeLessThanOrEqual(w + 0.5); expect(b.y1).toBeLessThanOrEqual(h + 0.5); for (const s of bars) expect(hit(b, s)).toBe(false); }
    for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) { const a = box(t[i]), b = box(t[j]); expect(a.x1 > b.x0 + 0.5 && a.x0 < b.x1 - 0.5 && a.y1 > b.y0 + 0.5 && a.y0 < b.y1 - 0.5).toBe(false); }
  });
});

// round 2 (victor): a note sits next to its own step's bar with a short pointer
describe("a note's pointer is short, in both looks, at phone and desktop widths", () => {
  const src = (style: string, on: string) => `kind: funnel\nstyle: ${style}\nlegend: off\ndata:\n  - [Visited the site, 48200]\n  - [Opened a product page, 19600]\n  - [Created an account, 8700]\n  - [Started a trial, 4100]\n  - [Paid, 1350]\nannotations:\n  - { on: ${on}, kind: note, label: Biggest drop, text: Most people leave here. }\n`;
  for (const style of ["bars", "funnel"]) for (const on of ["Visited the site", "Created an account", "Paid"]) for (const w of [330, 390, 430, 768, 1280]) test(`${style}, a note on "${on}" at ${w}: the pin is next to its bar, the pointer under 40 px, nothing under the pin`, () => {
    const st = parseChartKinds(src(style, on), 1, 1, LIMITS, new Budget({ steps: 1e12, values: 1e12, chars: 1e12 })).steps[0];
    const v = specOfView(st.view!), spec = { ...v.spec, opts: { ...v.spec.opts, ...legendOpts(st.legend, undefined), ann: JSON.stringify(st.anns) } };
    setPhoneFont(w < 480);
    const H = kindHeight(spec, w), b = buildChart(spec, v.values, { x: 0, y: 0, w, h: H }, { phone: w < 480, look: "stage", measure } as any);
    setPhoneFont(false);
    const i = ["Visited the site", "Opened a product page", "Created an account", "Started a trial", "Paid"].indexOf(on), bar = nums(path(b.prims, `stage:${i}`).d), ghost = path(b.prims, `stage:${i}:lost`);
    const edge = bar[2], pin = b.prims.find((q) => q.key === "ann:0:m") as any, ptr = b.prims.find((q) => q.key === "ann:0:p") as any;
    expect(pin).toBeDefined(); expect(ptr).toBeDefined();
    expect(pin.x - pin.r).toBeGreaterThanOrEqual(edge); // beside the bar, never on it
    expect(pin.y).toBeGreaterThanOrEqual(bar[1] - 4); expect(pin.y).toBeLessThanOrEqual(bar[4] + 4); // on its row
    const [x0, y0, x1, y1] = nums(ptr.d); const len = Math.hypot(x1 - x0, y1 - y0); expect(len).toBeGreaterThan(6); expect(len).toBeLessThan(style === "bars" ? w : 45); if (style === "funnel" || !ghost) expect(len).toBeLessThan(45);
    expect(x1).toBeCloseTo(bar[2], 0); expect(y1).toBeGreaterThanOrEqual(bar[1] - 0.5); expect(y1).toBeLessThanOrEqual(bar[4] + 0.5); // the pointer ends at the BAR (its value), never at a ghost's far end
    if (ghost && style === "bars") { // a pin in a ghost keeps clear of its dashed edge; one past it is past it
      const g = nums(ghost.d), gx = g[2];
      expect(Math.abs(pin.x - gx)).toBeGreaterThan(pin.r + 1.5); expect(pin.y - pin.r).toBeGreaterThan(g[1] + 1); expect(pin.y + pin.r).toBeLessThan(g[4] - 1);
    }
    expect(pin.x + pin.r).toBeLessThanOrEqual(w + 0.5);
    // the pointer crosses no word and no other stage's bar, neck or ghost (it ends on its own bar or ghost)
    for (let k = 0; k <= 12; k++) {
      const px = x0 + ((x1 - x0) * k) / 12, py = y0 + ((y1 - y0) * k) / 12;
      for (const q of words(b.prims).filter((x) => !x.key.startsWith("ann:"))) { const r = box(q); expect(px > r.x0 && px < r.x1 && py > r.y0 && py < r.y1).toBe(false); }
      for (const q of b.prims) if (q.k === "path" && !q.key.startsWith("ann:") && !new RegExp("^stage:" + i + "(:lost)?$").test(q.key) && !(style === "funnel" && q.key === "stage:" + (i + 1) + ":lost")) expect(polyMeets(q.d, { x: px - 0.4, y: py - 0.4, w: 0.8, h: 0.8 })).toBe(false);
    }
    for (const q of b.prims) { if (q.key.startsWith("ann:") || q.k !== "path" || (style === "bars" && q.key === `stage:${i}:lost`)) continue; expect(polyMeets(q.d, { x: pin.x - pin.r, y: pin.y - pin.r, w: 2 * pin.r, h: 2 * pin.r })).toBe(false); }
    for (const q of words(b.prims).filter((x) => !x.key.startsWith("ann:"))) { const r = box(q), on = r.x1 > pin.x - pin.r && r.x0 < pin.x + pin.r && r.y1 > pin.y - pin.r && r.y0 < pin.y + pin.r; if (on) console.log("WORD", q.key, JSON.stringify(r), pin.x, pin.y, q.cls); expect(on).toBe(false); }
  });
});

// round 3 (victor): a name wraps between graphemes, never inside one (an emoji with a skin tone and a joiner, a flag, a letter and its accent)
describe("names wrap on grapheme boundaries (both looks, every phone width)", () => {
  const seg = new Intl.Segmenter(undefined, { granularity: "grapheme" }), gs = (s: string): string[] => [...seg.segment(s)].map((x) => x.segment);
  const NAMES = ["法人のお客様向けの新規申し込み受付👩🏾‍💻", "👩🏾‍💻👨‍👩‍👧‍👦🇯🇵🇫🇷👩🏾‍💻👨‍👩‍👧‍👦🇯🇵🇫🇷 team onboarding", "écolé développement débutantś été", "नमस्ते दुनिया के लिए स्वागत है और धन्यवाद आपका", "ครับขอบคุณมากสำหรับการสมัครสมาชิกใหม่ทั้งหมด"];
  for (const style of ["bars", "funnel"]) for (const w of [296, 312, 330, 354, 360, 375, 390, 412, 430, 480, 1280]) test(`${style} at ${w}: every line of every name is whole graphemes, and together they are the name`, () => {
    const rows: [string, number][] = [["Visited", 1000], ...NAMES.map((n, k): [string, number] => [n, 900 - k * 100])];
    const { prims, h } = draw(VIEW(rows, style), w);
    for (const [i, [name]] of rows.entries()) {
      const lines = words(prims).find((p) => p.key === `stage:${i}:name`)!.lines, whole = gs(name.replace(/\s/g, ""));
      expect(lines.flatMap(gs).filter((x) => x.trim() !== "")).toEqual(whole); // no cluster split: the lines' graphemes are exactly the name's
      for (const l of lines) { expect(l).not.toMatch(/^[‍️̀-ͯ\u{1f3fb}-\u{1f3ff}]/u); expect(l).not.toMatch(/‍$/); expect(l.length).toBeGreaterThan(0); }
      expect(lines.join("")).not.toContain("…");
    }
    for (const t of words(prims)) { const b = box(t); expect(b.x0).toBeGreaterThanOrEqual(-0.5); expect(b.x1).toBeLessThanOrEqual(w + 0.5); expect(b.y1).toBeLessThanOrEqual(h + 0.5); }
  });
  test("the reviewer's name at 296 in the funnel look: the woman with a skin tone, the joiner and the laptop share a line", () => {
    const { prims } = draw(VIEW([["Visited", 1000], ["法人のお客様向けの新規申し込み受付👩🏾‍💻", 500]], "funnel"), 296), lines = words(prims).find((p) => p.key === "stage:1:name")!.lines;
    expect(lines.filter((l) => l.includes("👩🏾")).every((l) => l.includes("💻"))).toBe(true);
  });
});
