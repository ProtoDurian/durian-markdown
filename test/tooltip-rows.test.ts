// p21g TIPS (Kirin: "ALL tooltips look very ugly"): a chart's card lists each series as a row (colour dot, name left, value right) and a line or
// area chart's hover has a guide line at the hovered x. The marks carry `rows` and `guide`; the one stylesheet draws them.
import { describe, expect, test } from "bun:test";
import { chartFrom } from "../src/engine/charts/legacy";
import { buildChart } from "../src/engine/charts/build";
import { rowsOfLines } from "../src/engine/charts/xy/shared";
import { cardRows } from "../src/engine/charts/card-rows";
import { measure, setPhoneFont } from "../src/core/stage-core";
import { buildCss } from "../scripts/build-css";

const built = (src: string, w = 800) => {
  const lg = chartFrom(Bun.YAML.parse(src) as any);
  if (!lg || lg.error) throw new Error(`no chart: ${lg?.error}`);
  const phone = w < 480; setPhoneFont(phone);
  return buildChart(lg.spec, lg.values, { x: 0, y: 0, w, h: 320 }, { phone, look: "stage", measure });
};
const LINES = `kind: line
x: { label: month, values: [Jan, Feb, Mar, Apr] }
series:
  - { name: This year, data: [820, 860, 910, 990] }
  - { name: Last year, data: [760, 790, 840, 900] }
`;
describe("the card of a category lists each series as a row", () => {
  const cats = built(LINES).marks.filter((m) => m.key.startsWith("cat:"));
  test("one row per series: name, value, a colour role (a line's dot is its edge colour, pass 21h)", () => {
    expect(cats.length).toBe(4);
    expect(cats[1].rows).toEqual([{ label: "This year", value: "860", role: "var(--c1-mark-edge)" }, { label: "Last year", value: "790", role: "var(--c2-mark-edge)" }]);
  });
  test("the text stays (the accessible words and the table)", () => { expect(cats[1].text).toBe("This year: 860\nLast year: 790"); });
  test("a line chart has a guide at the category's x, a bar chart has none", () => {
    for (const m of cats) { expect(m.guide).toBeGreaterThan(m.rect.x - 1); expect(m.guide).toBeLessThan(m.rect.x + m.rect.w + 1); }
    const bars = built(LINES.replace("kind: line", "kind: bar")).marks.filter((m) => m.key.startsWith("cat:"));
    for (const m of bars) { expect(m.guide).toBeUndefined(); expect(m.rows?.length).toBe(2); }
  });
  test("an area chart has a guide too", () => {
    for (const m of built(LINES.replace("kind: line", "kind: area")).marks.filter((q) => q.key.startsWith("cat:"))) expect(m.guide).toBeDefined();
  });
});
describe("rowsOfLines", () => {
  test("splits on the series name, so a name with a colon survives", () => {
    expect(rowsOfLines([{ s: 0, v: "Time: p95: 12 ms" }], [{ i: 0, name: "Time: p95", role: "c3" }])).toEqual([{ label: "Time: p95", value: "12 ms", role: "c3" }]);
  });
  test("a plain string (a candle's word) is a row with no dot", () => { expect(rowsOfLines(["open: 5"], [])).toEqual([{ label: "open", value: "5" }]); });
  test("words that are not name: value leave the card's text as it is", () => { expect(rowsOfLines(["just words"], [])).toBeUndefined(); expect(rowsOfLines([], [])).toBeUndefined(); });
});
describe("review 1, finding 7: the dot is the series' own, by its index", () => {
  const TWO = `kind: bar
x: { label: q, values: [Q1, Q2] }
series:
  - { name: Revenue, tone: good, data: [5, 6] }
  - { name: Revenue, tone: bad, data: [3, 4] }
`;
  test("two series with one name keep their two tones", () => {
    const m = built(TWO).marks.filter((q) => q.key.startsWith("cat:"));
    expect(m[0].rows?.map((r) => r.role)).toEqual(["good", "bad"]);
    expect(m[0].rows?.map((r) => r.value)).toEqual(["5", "3"]);
  });
  test("the old-syntax candle chart keeps its rows too", () => {
    const m = built("kind: candlestick\nx: { values: [Mon, Tue] }\nseries:\n  - { name: Price, data: [[10, 12, 9, 11], [11, 13, 10, 12]] }\n").marks.find((q) => q.key.startsWith("cat:"))!;
    expect(m.rows?.map((r) => r.label)).toContain("Open"); // the chart's own word, capitalised as the card always showed it
  });
});
describe("review 1, finding 8: no guide for a layer a step turned off", () => {
  const LAYERS = `x: [Q1, Q2, Q3]
layers:
  - kind: bar
    name: Revenue
    data: [120, 150, 90]
  - kind: line
    name: Margin
    axis: y2
    data: [12, 18, 9]
steps:
  - title: both
  - title: bars only
    off: [2]
`;
  const at = (k: number) => { const lg = chartFrom(Bun.YAML.parse(LAYERS) as any, undefined, k)!; setPhoneFont(false); return buildChart(lg.spec, lg.values, { x: 0, y: 0, w: 800, h: 320 }, { phone: false, look: "stage", measure }).marks.filter((q) => q.key.startsWith("cat:")); };
  test("with the line on, every category has a guide; with it off, none", () => {
    expect(at(0).length).toBe(3); for (const m of at(0)) expect(m.guide).toBeDefined();
    expect(at(1).length).toBeGreaterThan(0); for (const m of at(1)) expect(m.guide).toBeUndefined();
  });
});
describe("a slice's card: the name as the muted title, a Value row and a Share row in its own colour", () => {
  const PIE = `kind: pie\nx: { values: [A, B, C] }\nseries:\n  - { name: Hours, data: [50, 30, 20] }\n`;
  test("the pie slice mark carries two rows", () => {
    const m = built(PIE).marks.find((q) => q.kind === "slice")!;
    expect(m.title).toBe("A"); expect(m.rows?.map((r) => r.label)).toEqual(["Hours", "Share"]); expect(m.rows?.[0].value).toBe("50"); expect(m.rows?.[1].value).toBe("50%"); expect(m.rows?.[0].role).toMatch(/^c\d$/);
  });
  test("the card's share is the key's own whole percent (they add up to 100): 8.5, 7.9, 7.9 are 35, 33, 32 in both, not 35, 32, 32", () => {
    const b = built(`kind: pie\nx: { values: [A, B, C] }\nseries:\n  - { name: Hours, data: [8.5, 7.9, 7.9] }\n`);
    const shares = b.marks.filter((q) => q.kind === "slice").map((q) => q.rows![1].value);
    expect(shares.reduce((a, s) => a + parseInt(s), 0)).toBe(100);
    const key = b.prims.filter((p: any) => p.k === "text" && /^key:/.test(p.key)).map((p: any) => String(p.lines.join(" "))).join(" | ");
    for (const s of shares) expect(key).toContain(s);
  });
});
describe("review 2: other kinds read back into rows (card-rows.ts)", () => {
  test("a funnel stage, a tree node, a calendar day, a histogram bin, a box, a waterfall step", () => {
    expect(cardRows({ kind: "stage", title: "Opened", meta: "19,600 · 40.7% of the first", text: "40.7% of the stage before; 59.3% dropped out." }).rows!.map((r) => r.label + "=" + r.value))
      .toEqual(["Count=19,600", "Of the first=40.7%", "Of the stage before=40.7%", "Dropped out=59.3%"]);
    const t = cardRows({ kind: "tile", title: "Photos", meta: "173.2 GiB · 17.5% of the whole", text: "In Media. 28.1% of Media. 3 inside; click to open." });
    expect(t.rows!.map((r) => r.label + "=" + r.value)).toEqual(["Size=173.2 GiB", "Of the whole=17.5%", "In=Media", "Of Media=28.1%", "Inside=3"]); expect(t.hint).toBe("Click to open");
    expect(cardRows({ kind: "day", title: "Tuesday", meta: "commits: 10" }).rows).toEqual([{ label: "Commits", value: "10" }]);
    expect(cardRows({ kind: "bin", title: "1 to 2", meta: "35 of 400 values · 8.8%" }).rows!.map((r) => r.value)).toEqual(["35 of 400", "8.8%"]);
    expect(cardRows({ kind: "box", title: "A", meta: "40 values", text: "min 1 · p25 2 · median 3 · p75 4 · max 5 · 2 outliers" }).rows!.map((r) => r.label)).toEqual(["Values", "Min", "p25", "Median", "p75", "Max", "Outliers"]);
    expect(cardRows({ kind: "bar", title: "Q2", meta: "+3 → 8", text: "Running total goes from 5 to 8." }).rows!.map((r) => r.label)).toEqual(["Change", "From", "Running total"]);
    expect(cardRows({ kind: "stage", title: "x", meta: "words that do not match" })).toEqual({});
  });
});
describe("the stylesheet", () => {
  const css = buildCss().replace(/\s+/g, " ");
  test("rows, dot and value are drawn; the card is compact (13 px, 8 px radius, as wide as its words)", () => {
    for (const s of [".dh-pop-rows", ".dh-pop-row", ".dh-pop-dot", ".dh-pop-val", ".chart-mark-guide::after"]) expect(css).toContain(s);
    expect(css).toContain("--tip-fs: .8125rem"); expect(css).toContain("--tip-radius: 8px"); expect(css).toMatch(/\.dh-pop \{[^}]*width: max-content/);
  });
  test("values use tabular numbers and sit on the right", () => { expect(css).toMatch(/\.dh-pop-val \{[^}]*tabular-nums/); expect(css).toMatch(/\.dh-pop-val \{[^}]*text-align: right/); });
  test("no hex colours in the new rules (theme tokens only)", () => { expect(css.match(/\.dh-pop-(rows|row|dot|val|lbl) \{[^}]*#[0-9a-fA-F]{3,6}/)).toBeNull(); });
});

describe("round 3: the dot is the colour of the thing pointed at", () => {
  test("a candle's four numbers take its up or down colour (good, bad), in both builders", () => {
    // Mon closes up (10 to 11), Tue closes down (13 to 12)
    const marks = built("kind: candlestick\nx: { values: [Mon, Tue] }\nseries:\n  - { name: Price, data: [[10, 12, 9, 11], [13, 14, 11, 12]] }\n").marks.filter((q) => q.key.startsWith("cat:"));
    expect(marks[0].rows!.slice(0, 4).map((r) => r.role)).toEqual(["good", "good", "good", "good"]);
    expect(marks[1].rows!.slice(0, 4).map((r) => r.role)).toEqual(["bad", "bad", "bad", "bad"]);
  });
  test("card-rows gives every row the mark's colour when it is asked to", () => {
    const r = cardRows({ kind: "bin", title: "1 to 2", meta: "35 of 400 values · 8.8%" }, "c3").rows!;
    expect(r.map((x) => x.role)).toEqual(["c3", "c3"]);
  });
});
