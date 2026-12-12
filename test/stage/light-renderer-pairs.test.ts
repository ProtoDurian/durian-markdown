// Light mode, what the renderer really paints (0.11.0, pass 20 item C1). An opaque swatch can pass while the mark does not: a line
// drawn at .92 opacity, a band at .6 on hover, a number on a ramp bin, an error line on the dark terminal panel, a tile with no
// border. Each test here takes the composited colour of the REAL mark (its real opacity, read from the stylesheet that sets it)
// over the REAL backgrounds it can sit on, and holds it to the floor: words 4.5:1, marks 3:1.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { heatInk } from "../../src/engine/charts/xy/others";
import { contrast, hex, mixOklab, parseHex, type RGB } from "./helpers/colour-maths";
import { DARK, TOK, num, resolve, tok } from "./helpers/light-tokens";

const ROOT = join(import.meta.dir, "../..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const over = (c: RGB, a: number, bg: RGB): RGB => [0, 1, 2].map((i) => c[i] * a + bg[i] * (1 - a)) as RGB;
const FAM = [1, 2, 3, 4, 5, 6, 7, 8].map((k) => `--c${k}`);
const PAGE_BACKS = ["--bg", "--surface", "--surface-2"];
const FILLS = [...[1, 2, 3, 4, 5, 6, 7, 8].map((k) => `--c${k}-soft`), "--acc-soft", "--good-soft", "--warn-soft", "--hot-soft", "--surface-3"];
const bad: string[] = [];
const need = (what: string, c: RGB, bg: RGB, floor: number) => { const r = contrast(c, bg); if (r < floor) bad.push(`${what}: ${hex(c)} on ${hex(bg)} ${r.toFixed(2)}:1 (needs ${floor})`); };
const check = (name: string, f: () => void) => test(name, () => { bad.length = 0; f(); expect(bad).toEqual([]); });

describe("the terminal panel is dark in both themes: an error line is 4.5:1 on it", () => {
  check("light and dark: the code widget's error line and a removed line's minus sign (--term-hot) on --term and --term-2", () => {
    for (const [T, n] of [[TOK, "light"], [DARK, "dark"]] as const) for (const b of ["--term", "--term-2"]) need(`${n} --term-hot`, tok("--term-hot", T), tok(b, T), 4.5);
  });
  test("the stylesheet draws them with --term-hot", () => {
    expect(read("src/ui/parts.css")).toContain(".cw-error { padding: 14px 16px; color: var(--term-hot);");
    expect(read("src/ui/base.css")).toContain('.ch-del::before { content: "−"; color: var(--term-hot);');
  });
  test("dark keeps its old red: --term-hot is the dark --hot", () => expect(DARK["--term-hot"]).toBe(DARK["--hot"]));
});

describe("small error words: 4.5:1 on every surface they can sit on (the bad mark colour is 3.6 to 4.4:1 on the light surfaces)", () => {
  const rule = (p: string, sel: string) => { const m = new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*\\{[^}]*\\}").exec(read(p)); if (!m) throw new Error("no rule " + sel); return m[0]; };
  const SURFACES = ["--bg", "--surface", "--surface-2", "--bad-soft"];
  check("--err-ink is 4.5:1 on the page, the surface, the stage and the bad tint", () => { for (const b of SURFACES) need("--err-ink on " + b, tok("--err-ink"), tok(b), 4.5); });
  check("the component tokens that colour error words resolve to it (--stacktrace-error, --log-error)", () => { for (const t of ["--stacktrace-error", "--log-error"]) for (const b of SURFACES) need(t + " on " + b, tok(t), tok(b), 4.5); });
  test("the data viewer, log and stack trace errors take --err-ink, never the bare mark colour", () => {
    expect(rule("src/parts/explore/style.css", ".dx-err")).toContain("color: var(--err-ink, var(--bad))");
    expect(rule("src/parts/log/style.css", ".lg-err")).toContain("color: var(--err-ink, var(--bad))");
    expect(rule("src/parts/stacktrace/style.css", ".st-err")).toContain("color: var(--err-ink, var(--bad))");
    expect(read("src/parts/stacktrace/style.css")).toContain("--stacktrace-error: var(--err-ink, var(--bad));");
    expect(read("src/parts/log/style.css")).toContain("--log-error: var(--err-ink, var(--bad));");
  });
  test("no other part sets words in the bad or hot mark colour (a new one must use --err-ink)", () => {
    const hits: string[] = [];
    for (const p of ["src/parts/explore/style.css", "src/parts/log/style.css", "src/parts/stacktrace/style.css", "src/parts/audio/style.css", "src/parts/table/style.css", "src/parts/json/style.css"]) { try { for (const m of read(p).matchAll(/([^{}]+)\{[^}]*[^-a-z]color:\s*var\(--(bad|hot)\)[^}]*\}/g)) if (!/am-flag/.test(m[1])) hits.push(p + " " + m[1].trim()); } catch { /* the part has no stylesheet */ } }
    expect(hits).toEqual([]);
  });
  test("dark keeps the mark colour for these words (--err-ink is the dark --bad)", () => expect(DARK["--err-ink"]).toBe("var(--bad)"));
});

describe("words in the accent, good and conflict tones: 4.5:1 on every surface they sit on", () => {
  const SURF = ["--bg", "--surface", "--surface-2", "--surface-3"];
  const rule = (p: string, sel: string) => { const m = new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*\\{[^}]*\\}").exec(read(p)); if (!m) throw new Error("no rule " + sel); return m[0]; };
  check("--acc-text is 4.5:1 on the page, surface, stage, the third surface and the accent tints", () => { for (const b of [...SURF, "--acc-soft", "--acc-softer"]) need("--acc-text on " + b, tok("--acc-text"), tok(b), 4.5); });
  check("--good-text is 4.5:1 on the surfaces, and the expanded stack-trace source line (--stacktrace-code) on its own backing --surface-2 (and on the page and surface)", () => {
    for (const b of SURF) need("--good-text on " + b, tok("--good-text"), tok(b), 4.5);
    for (const b of ["--surface-2", "--surface", "--bg"]) need("--stacktrace-code on " + b, tok("--stacktrace-code"), tok(b), 4.5);
  });
  check("the plus of an added line (--term-good) sits on the terminal panel: 4.5:1 on --term and --term-2, and on the added-row tint (--ch-12) composited over each; dark too", () => {
    for (const [T, n] of [[TOK, "light"], [DARK, "dark"]] as const) {
      const m = /rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\s*\)/.exec(T["--ch-12"]); expect(m).not.toBeNull();
      for (const b of ["--term", "--term-2"]) { const back = tok(b, T), tint = over([+m![1], +m![2], +m![3]] as RGB, +m![4], back); need(`${n} --term-good on ${b}`, tok("--term-good", T), back, 4.5); need(`${n} --term-good on the added row over ${b}`, tok("--term-good", T), tint, 4.5); }
    }
  });
  check("the conflict badge: --err-ink on its tint", () => need("--err-ink on --hot-soft", tok("--err-ink"), tok("--hot-soft"), 4.5));
  test("the words use the ink tokens: data-viewer link and copy, stack-trace code link, link hover, added-line plus, current 3D step, conflict badge", () => {
    expect(rule("src/parts/explore/style.css", ".dx-link")).toContain("color:var(--acc-text, var(--acc))");
    expect(rule("src/parts/explore/style.css", ".dx-copy:hover, .dx-copy:focus-visible, .dx-copy[aria-expanded=\"true\"]")).toContain("color: var(--acc-text, var(--acc))");
    expect(rule("src/parts/stacktrace/style.css", ".st-link .coderef")).toContain("color: var(--acc-text, var(--acc))");
    expect(read("src/ui/base.css")).toContain("a:hover { color: var(--acc-text, var(--acc)); }");
    expect(read("src/ui/base.css")).toContain('.ch-add::before { content: "+"; color: var(--term-good, var(--good));');
    expect(read("src/parts/stacktrace/style.css")).toContain("--stacktrace-code: var(--good-text, var(--good));");
    expect(read("src/ui/parts.css")).toContain(".scn-only3d li.is-cur { font-weight: 600; color: var(--acc-text, var(--acc)); }");
    expect(read("src/ui/parts.css")).toContain(".b-conflict { background: var(--hot-soft); color: var(--err-ink, var(--hot)); }");
  });
  test("data viewer, log and stack trace stylesheets set no words in a bare mark colour (accent, good, warn, bad, hot)", () => {
    const hits: string[] = [];
    for (const p of ["src/parts/explore/style.css", "src/parts/log/style.css", "src/parts/stacktrace/style.css"]) for (const m of read(p).matchAll(/([^{}]+)\{[^}]*[^-a-z]color:\s*var\(--(acc|good|warn|bad|hot)\)[^}]*\}/g)) hits.push(p + " " + m[1].trim());
    expect(hits).toEqual([]);
  });
  test("dark keeps the mark colours for these words (the plus stays the dark good)", () => { expect(DARK["--acc-text"]).toBe("var(--acc)"); expect(DARK["--good-text"]).toBe("var(--good)"); expect(DARK["--term-good"]).toBe("var(--good)"); });
});

describe("heatmap numbers: every number reaches 4.5:1 on every bin of every ramp", () => {
  const css = read("src/ui/chartprims.css");
  // the bins as drawn: .xy-h<k> mixes --heat-lo into --heat-hi, .xy-hp<k> --heat-mid into --heat-hi, .xy-hn<k> --heat-mid into --heat-neg
  const bins = (T: Record<string, string>) => {
    const out: { cls: string; color: RGB }[] = [];
    for (const m of css.matchAll(/\.xy-(h|hp|hn)(\d+)\{fill:color-mix\(in oklab,var\((--heat-[a-z]+)\) ([\d.]+)%,var\((--heat-[a-z]+)\) ([\d.]+)%\)\}/g)) out.push({ cls: `xy-${m[1]}${m[2]}`, color: mixOklab(tok(m[3], T), tok(m[5], T), +m[4] / 100) });
    return out;
  };
  const ink = (cls: string, T: Record<string, string>): RGB => cls.includes("xy-on-top") ? tok("--heat-num-top", T) : cls.includes("xy-on-hi") ? tok("--heat-num-mid", T) : tok("--ink", T);
  const run = (T: Record<string, string>, label: string) => {
    const B = bins(T); expect(B.length).toBe(60);
    for (const b of B) {
      const k = +/\d+$/.exec(b.cls)![0];
      // every value that lands in this bin: t from k-0.5 to k+0.5 of 19 steps
      for (let s = 0; s <= 10; s++) { const t = Math.max(0, Math.min(1, (k - 0.5 + s / 10) / 19)); if (Math.round(t * 19) !== k) continue; need(`${label} ${b.cls} at t ${t.toFixed(3)} (${heatInk({ cls: b.cls, t })})`, ink(heatInk({ cls: b.cls, t }), T), b.color, 4.5); }
    }
  };
  check("light", () => run(TOK, "light"));
  test("dark: the old rule (words flip to the pale end at t > .55) is kept, so dark does not change", () => {
    expect(DARK["--heat-num-mid"]).toBe("var(--heat-lo)"); expect(DARK["--heat-num-top"]).toBe("var(--heat-lo)");
    expect(heatInk({ cls: "xy-h19", t: 1 })).toBe("xy-on-hi xy-on-top"); expect(heatInk({ cls: "xy-h12", t: 0.6 })).toBe("xy-on-hi"); expect(heatInk({ cls: "xy-hn19", t: 1 })).toBe("xy-on-hi"); expect(heatInk({ cls: "xy-h5", t: 0.3 })).toBe("xy-on-lo");
  });
});

describe("a stage connector keeps 3:1 over what it crosses (a line drawn at less than full opacity is blended with the fill under it)", () => {
  const look = read("src/engine/look/look.css"), stage = read("src/ui/stage.css");
  const stageBlock = look.slice(look.indexOf('.eng[data-look="stage"] {'), look.indexOf('.eng[data-look="classic"] {'));
  const quiet = parseFloat(/--lk-line-quiet:\s*([\d.]+)/.exec(stageBlock)![1]);
  const off = parseFloat(/--stg-off-line:\s*([\d.]+)/.exec(stage)![1]);
  check(`every family colour at the light opacity (--lk-line-quiet ${quiet}, --stg-off-line ${off}) over the page, the stage and every family fill and tint`, () => {
    for (const a of [quiet, off]) for (const c of FAM) for (const b of [...PAGE_BACKS, ...FILLS]) need(`${c} at ${a} over ${b}`, over(tok(c), a, tok(b)), tok(b), 3);
  });
  test("dark keeps its .92 (the look sets it again in both dark blocks)", () => {
    const m = look.match(/--lk-line-quiet:\s*\.92/g) ?? []; expect(m.length).toBe(2);
    expect(stage).toContain(':root[data-theme="dark"] { --stg-off-line: .92;');
  });
});

describe("Sankey bands: a hovered band keeps 3:1; an idle band is never fainter than 0.10.0's (translucent bands need no 3:1: they keep the 0.10.0 look)", () => {
  const sk = read("src/parts/sankey/style.css"), lightRule = /:root \{([^}]*)\}/.exec(sk)![1];
  const get = (n: string) => parseFloat(new RegExp(`--sankey-${n}:\\s*([\\d.]+)`).exec(lightRule)![1]);
  const lit = get("band-lit"), idle = get("band-opacity");
  // 0.10.0's light colours and idle opacity (.35), the same eight families plus the status tones a flow can take
  const OLD_TONES: Record<string, string> = { "--c1": "#4D42FB", "--c2": "#324F44", "--c3": "#7E7361", "--c4": "#6919A3", "--c5": "#821E00", "--c6": "#016C9F", "--c7": "#A61972", "--c8": "#007716",
    "--acc": "#555FFF", "--info": "#555FFF", "--good": "#1CAA53", "--warn": "#FF760D", "--bad": "#F91974", "--hot": "#F91974", "--faint": "#56627C", "--muted": "#3A4560" };
  check(`hovered or lit: every family colour at --sankey-band-lit ${lit} on the page, the surface and the stage is 3:1`, () => { for (const c of FAM) for (const b of PAGE_BACKS) need(`${c} at ${lit} on ${b}`, over(tok(c), lit, tok(b)), tok(b), 3); });
  check(`idle (the default state on desktop and on touch, where nothing hovers): every tone at --sankey-band-opacity ${idle} is at least as strong as 0.10.0's at .35, on the page, the surface and the stage`, () => {
    for (const [t, o] of Object.entries(OLD_TONES)) for (const b of PAGE_BACKS) { const was = contrast(over(parseHex(o), 0.35, tok(b)), tok(b)), now = contrast(over(tok(t), idle, tok(b)), tok(b)); if (now < was) bad.push(`${t} idle on ${b}: ${now.toFixed(2)}:1, was ${was.toFixed(2)}:1`); }
  });
  test("the idle band is the one rule every flow gets (no hover or lit class needed) and dark keeps its values", () => {
    expect(sk).toContain(".sk-band { opacity: var(--sankey-band-opacity);");
    expect(sk).toContain(':root[data-theme="dark"] { --sankey-band-opacity: .62; --sankey-band-lit: .9; --sankey-band-dim: .12;');
  });
});

describe("treemap tiles and sunburst rings (fills with no border of their own)", () => {
  const css = read("src/ui/chartprims.css");
  // the 0.11.0 preview's light colours (families c1 to c8): a group header must not be fainter against the page than it was
  const OLD = ["#4D42FB", "#324F44", "#7E7361", "#6919A3", "#821E00", "#016C9F", "#A61972", "#007716"].map(parseHex);
  const TONES = [...FAM, "--acc", "--good", "--warn", "--bad", "--faint"];
  const surface = tok("--surface"), k = num("--kd-k"), kh = num("--kd-kh"), kr = num("--kd-kr");
  const rules = (sel: RegExp, kk: number) => [...css.matchAll(sel)].map((m) => ({ name: m[1], pct: Math.min(100, +m[2] * kk) / 100, raw: +m[2] / 100 }));
  const tiles = rules(/\.kd-tile\.kd-(l\d)\{fill:color-mix\(in oklab,var\(--kd-tone\) calc\(([\d.]+)% \* var\(--kd-k,1\)\)/g, k);
  const head = rules(/\.kd-tile\.kd-(head)\{fill:color-mix\(in oklab,var\(--kd-tone\) calc\(([\d.]+)% \* var\(--kd-kh,1\)\)/g, kh);
  const rings = rules(/\.kd-arc\.kd-(r\d)\{fill:color-mix\(in oklab,var\(--kd-tone\) calc\(([\d.]+)% \* var\(--kd-kr,1\)\)/g, kr);
  test("the rules are read (5 tile steps, 1 header, 5 ring steps)", () => { expect(tiles.length).toBe(5); expect(head.length).toBe(1); expect(rings.length).toBe(5); });
  check("words on every tile: the name (page ink) and the value (--kd-value-ink) are 4.5:1 on every tone at every depth, and on the group header", () => {
    const vi = tok("--kd-value-ink"), ni = tok("--ink");
    for (const t of [...tiles, ...head]) for (const c of TONES) { const f = mixOklab(tok(c), surface, t.pct); need(`name on ${c} ${t.name}`, ni, f, 4.5); need(`value on ${c} ${t.name}`, vi, f, 4.5); }
  });
  check("a group header is at least as strong against the page as the preview's was, for every family", () => {
    for (const t of head) FAM.forEach((c, i) => { const was = contrast(mixOklab(OLD[i], surface, t.raw), surface), now = contrast(mixOklab(tok(c), surface, t.pct), surface); if (now < was) bad.push(`${c} header: ${now.toFixed(2)}:1, was ${was.toFixed(2)}:1`); });
  });
  check("a ring is within 3% of the preview's strength against the page", () => {
    for (const t of rings) FAM.forEach((c, i) => { const was = contrast(mixOklab(OLD[i], surface, t.raw), surface), now = contrast(mixOklab(tok(c), surface, t.pct), surface); if (now < was * 0.97) bad.push(`${c} ${t.name}: ${now.toFixed(2)}:1, was ${was.toFixed(2)}:1`); });
  });
  check("a tile has a border in its tone (3:1 on the page, the surface and the stage), so neighbours are told apart by an edge, not by fill alone", () => {
    expect(TOK["--kd-edge"]).toBe("100%"); expect(css).toContain("stroke:color-mix(in oklab,var(--kd-tone) var(--kd-edge,0%),transparent)!important");
    for (const c of TONES) for (const b of PAGE_BACKS) need(`${c} tile edge on ${b}`, tok(c), tok(b), 3);
  });
  check("sunburst: neighbours of one family share a fill, so the line between them is 3:1 against it, for every tone at every ring (ring 1 stays white)", () => {
    const TONES2 = [...TONES, "--faint"];
    for (const t of rings) { const n = +t.name.slice(1); for (const c of TONES2) { const fill = mixOklab(tok(c), surface, t.pct); const sep = n === 1 ? surface : tok(`--kd-sep${n}`); need(`ring ${n} separator vs ${c} fill`, sep, fill, 3); } }
  });
  const darkTheme = read("src/ui/theme.css").slice(read("src/ui/theme.css").indexOf("@media (prefers-color-scheme: dark)"));
  test("the rings 2 to 5 are stroked with their separator, and dark sets them back to the page colour (its old stroke, in both dark blocks)", () => {
    for (const n of [2, 3, 4, 5]) { expect(css).toContain(`stroke:var(--kd-sep${n},var(--surface))!important`); expect(darkTheme.split(`--kd-sep${n}: var(--surface);`).length - 1).toBe(2); expect(DARK[`--kd-sep${n}`]).toBe("var(--surface)"); }
  });
  test("dark is unchanged: strength 1, no edge, value words stay --muted", () => {
    for (const n of ["--kd-k", "--kd-kh", "--kd-kr"]) expect(DARK[n]).toBe("1"); expect(DARK["--kd-edge"]).toBe("0%"); expect(DARK["--kd-value-ink"]).toBe("var(--muted)");
    expect(css).toContain(".kd-tv{fill:var(--kd-value-ink,var(--muted))!important");
  });
});

describe("map value bands (light): the ends of the ramp are 3:1 on the sea and the land and told apart by 2.3:1; dark is untouched", () => {
  check("the low and high ends against the sea (--map-ocean), the land (--map-land) and each other", () => {
    const lo = tok("--map-heat-lo"), hi = tok("--map-heat-hi");
    for (const [n, c] of [["lo", lo], ["hi", hi]] as const) for (const b of ["--map-ocean", "--map-land"]) need(`map ${n} on ${b}`, c, tok(b), 3);
    need("map lo vs hi", lo, hi, 2.3);
  });
  test("the dark ramp ends are set in the dark blocks of the stylesheet, as before", () => {
    const css = read("src/parts/map/style.css");
    expect(css.split("--map-heat-lo:color-mix(in oklab,var(--c5) 62%,var(--surface)); --map-heat-hi:var(--c3);").length - 1).toBe(2);
  });
});
