// The globe's colour contrast (pass 21d, Kirin: "globe color contrast is bad on both dark and light").
// What is measured: the colours the globe really shows. They are worked out from the page's own tokens (theme.css and the map's style.css,
// light and dark, resolved the way the browser resolves var() and color-mix()) and from the globe's own light (globe.ts: GLOBE_LIGHT), which
// scales every colour by a share between globeShadeRange().min and .max across the sphere. So a pair is checked at the dimmest, the middle and the
// brightest share. Rules: land against ocean at least 3:1; every data colour (the globe's own --map-globe-heat-* ramp) against the land at
// least 3:1; a pin or an arc is a mark with an outline (its casing) and must be seen against the land and the ocean: the mark against its casing at
// least 3:1, and the mark or the casing against the ground at least 3:1; the limb line of the sphere against the stage behind it at least 3:1;
// every word at least 4.5:1 against what is behind it.
// The globe paints and shows its legend with its own --map-globe-heat-* ramp (checked in the source); the flat map keeps exactly its 0.11.0 base
// ramp --map-heat-* (checked here, token by token against commit 64b7059).
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import * as G from "./globe";

type RGBA = [number, number, number, number]; // 0..255, alpha 0..1
const here = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
const THEME = here("../../ui/theme.css"), STYLE = here("./style.css");

// ---- a small CSS: the declarations of one rule, var(), hex, color-mix() in oklab and srgb ----
function ruleBody(css: string, selector: string, nth = 0): string {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(^|[\\s}])${esc}\\s*\\{`, "g"); let m: RegExpExecArray | null, k = 0;
  while ((m = re.exec(css))) { if (k++ < nth) continue; let i = m.index + m[0].length, d = 1; const s = i; for (; i < css.length && d; i++) { if (css[i] === "{") d++; else if (css[i] === "}") d--; } return css.slice(s, i - 1); }
  throw new Error(`no rule ${selector}`);
}
function decls(body: string): Map<string, string> {
  const out = new Map<string, string>(); body = body.replace(/\/\*[\s\S]*?\*\//g, "");
  let d = 0, cur = ""; const parts: string[] = [];
  for (const ch of body) { if (ch === "(") d++; if (ch === ")") d--; if (ch === ";" && d === 0) { parts.push(cur); cur = ""; } else cur += ch; }
  parts.push(cur);
  for (const p of parts) { const i = p.indexOf(":"); if (i < 0) continue; const n = p.slice(0, i).trim(); if (n.startsWith("--")) out.set(n, p.slice(i + 1).trim()); }
  return out;
}
const lin = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const enc = (v: number) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const toOk = (c: number[]) => { const [r, g, b] = c.map(lin); const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b); return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]; };
const fromOk = (o: number[]) => { const l = (o[0] + 0.3963377774 * o[1] + 0.2158037573 * o[2]) ** 3, m = (o[0] - 0.1055613458 * o[1] - 0.0638541728 * o[2]) ** 3, s = (o[0] - 0.0894841775 * o[1] - 1.291485548 * o[2]) ** 3; return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map((v) => enc(Math.max(0, Math.min(1, v)))); };
const NAMED: Record<string, RGBA> = { white: [255, 255, 255, 1], black: [0, 0, 0, 1], transparent: [0, 0, 0, 0] };
function splitTop(s: string): string[] { const out: string[] = []; let d = 0, cur = ""; for (const ch of s) { if (ch === "(") d++; if (ch === ")") d--; if (ch === "," && d === 0) { out.push(cur.trim()); cur = ""; } else cur += ch; } out.push(cur.trim()); return out; }
function ev(value: string, vars: Map<string, string>, depth = 0): RGBA {
  if (depth > 20) throw new Error("var loop " + value);
  const v = value.trim();
  if (NAMED[v]) return [...NAMED[v]] as RGBA;
  let m = v.match(/^#([0-9a-f]{3,8})$/i);
  if (m) { let h = m[1]; if (h.length <= 4) h = [...h].map((c) => c + c).join(""); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1]; }
  m = v.match(/^var\(\s*(--[\w-]+)\s*(?:,(.*))?\)$/s);
  if (m) { const got = vars.get(m[1]); if (got !== undefined) return ev(got, vars, depth + 1); if (m[2] !== undefined) return ev(m[2], vars, depth + 1); throw new Error("undefined " + m[1]); }
  m = v.match(/^rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/);
  if (m) return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
  m = v.match(/^color-mix\((.*)\)$/s);
  if (m) {
    const [space, a, b] = splitTop(m[1]); const sp = space.replace(/^in\s+/, "");
    const side = (s: string) => { const q = s.match(/^(.*?)\s+([\d.]+)%$/s); return { c: ev(q ? q[1] : s, vars, depth + 1), p: q ? +q[2] / 100 : null }; };
    const A = side(a), B = side(b); let pa = A.p, pb = B.p; if (pa === null && pb === null) { pa = pb = 0.5; } else if (pa === null) pa = 1 - pb!; else if (pb === null) pb = 1 - pa;
    const sum = pa + pb!; const wa = pa / sum, wb = pb! / sum; const alpha = A.c[3] * wa + B.c[3] * wb;
    const aw = alpha === 0 ? 0 : (A.c[3] * wa) / alpha, bw = alpha === 0 ? 0 : (B.c[3] * wb) / alpha; // premultiplied weights
    let rgb: number[];
    if (sp === "oklab") { const x = toOk(A.c), y = toOk(B.c); rgb = fromOk(x.map((t, i) => t * aw + y[i] * bw)); }
    else if (sp === "srgb") rgb = [0, 1, 2].map((i) => A.c[i] * aw + B.c[i] * bw);
    else throw new Error("colour space " + sp);
    return [rgb[0], rgb[1], rgb[2], alpha * (wa + wb)];
  }
  throw new Error("cannot read colour: " + v);
}
const over = (top: RGBA, bottom: RGBA): RGBA => { const a = top[3] + bottom[3] * (1 - top[3]); if (!a) return [0, 0, 0, 0]; return [0, 1, 2].map((i) => (top[i] * top[3] + bottom[i] * bottom[3] * (1 - top[3])) / a).concat(a) as RGBA; };
const rl = (c: RGBA) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
const cr = (a: RGBA, b: RGBA) => { const x = rl(a), y = rl(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/** a colour under the globe's light: its linear light scaled by the share */
const lit = (c: RGBA, f: number): RGBA => [enc(lin(c[0]) * f), enc(lin(c[1]) * f), enc(lin(c[2]) * f), 1];

// ---- the tokens, per scheme ----
// light = theme.css :root + style.css :root; dark = light overlaid by both dark blocks (theme.css and style.css use the same one)
const lightVars = () => new Map([...decls(ruleBody(THEME, ":root")), ...decls(ruleBody(STYLE, ":root"))]);
const darkVars = () => { const v = lightVars(); for (const [k, x] of decls(ruleBody(THEME, ':root[data-theme="dark"]'))) v.set(k, x); for (const [k, x] of decls(ruleBody(STYLE, ':root[data-theme="dark"]'))) v.set(k, x); return v; };
// the docs site paints light with its own colour roles (D repo, site/src/theme.css): the globe must pass on that palette too
const SITE_LIGHT: Record<string, string> = {
  "--acc": "#555FFF",
  "--c1": "#4D42FB", "--c1-soft": "#BAD3FE", "--c1-ink": "#2955A6", "--c2": "#324F44", "--c2-soft": "#91E9D4", "--c2-ink": "#006A5A",
  "--c3": "#7E7361", "--c3-soft": "#FCDC77", "--c3-ink": "#755E00", "--c4": "#6919A3", "--c4-soft": "#DCACFC", "--c4-ink": "#5B348C",
  "--c5": "#821E00", "--c5-soft": "#FFCEBC", "--c5-ink": "#A03F13", "--c6": "#016C9F", "--c6-soft": "#DCF5FF", "--c6-ink": "#007694",
  "--c7": "#A61972", "--c7-soft": "#FFA4BC", "--c7-ink": "#852456", "--c8": "#007716", "--c8-soft": "#85D28B", "--c8-ink": "#12561F",
};
const siteLightVars = () => { const v = lightVars(); for (const [k, x] of Object.entries(SITE_LIGHT)) v.set(k, x); return v; };
const SCHEMES: { name: string; vars: () => Map<string, string> }[] = [
  { name: "light (package theme)", vars: lightVars },
  { name: "light (docs site palette)", vars: siteLightVars },
  { name: "dark", vars: darkVars },
];
const tok = (vars: Map<string, string>, name: string): RGBA => ev(`var(${name})`, vars);
const SHADE = G.globeShadeRange();
const SHARES = [SHADE.min, (SHADE.min + SHADE.max) / 2, SHADE.max];
/** the worst contrast of a pair over the shares of light (both lit alike: they are neighbours) */
const worst = (a: RGBA, b: RGBA) => Math.min(...SHARES.map((f) => cr(lit(a, f), lit(b, f))));
const table: string[] = [];
const note = (scheme: string, what: string, v: number) => table.push(`${scheme} | ${what} | ${v.toFixed(2)}`);

// the colours a value can have: the same strings the map and the globe use (geo.ts mixCss): a/b/pct; the globe reads its own ramp (--map-globe-heat-*), the flat map --map-heat-*
const heatSteps = (vars: Map<string, string>, ramp: "heat" | "globe-heat" = "globe-heat") => {
  const out: { name: string; c: RGBA }[] = [];
  const css = (a: string, pct: number, b: string) => ev(`color-mix(in oklab, var(--map-${ramp}-${a}) ${pct}%, var(--map-${ramp}-${b}))`, vars);
  for (const p of [14, 35, 57, 78, 100]) out.push({ name: `heat ${p}%`, c: css("hi", p, "lo") });
  for (const p of [10, 55, 100]) { out.push({ name: `diverging up ${p}%`, c: css("hi", p, "mid") }); out.push({ name: `diverging down ${p}%`, c: css("neg", p, "mid") }); }
  return out;
};

describe("the globe's light", () => {
  test("is gentle: the sphere is shaded by at most about 6%, so a colour looks like its token", () => {
    expect(SHADE.min).toBeGreaterThanOrEqual(0.94);
    expect(SHADE.max).toBeLessThanOrEqual(1.001);
  });
});

for (const sc of SCHEMES) {
  describe(`globe contrast, ${sc.name}`, () => {
    const vars = sc.vars();
    const ocean = tok(vars, "--map-globe-ocean"), land = tok(vars, "--map-globe-land");
    test("land against ocean is at least 3:1 (centre to limb)", () => {
      const r = worst(land, ocean); note(sc.name, "land vs ocean", r); expect(r).toBeGreaterThanOrEqual(3);
    });
    for (const h of heatSteps(vars)) {
      test(`data colour ${h.name} against the land is at least 3:1`, () => {
        const r = worst(h.c, land); note(sc.name, `${h.name} vs land`, r); expect(r).toBeGreaterThanOrEqual(3);
      });
    }
    test("the edge of the sphere (its limb line) against the stage behind it is at least 3:1", () => {
      const limb = tok(vars, "--map-globe-limb"), s2 = tok(vars, "--surface-2"), mix = ev("color-mix(in oklab, var(--acc) 5%, var(--surface-2))", vars); // the stage's radial backdrop runs from the second to the first
      for (const [n, back] of [["surface-2", s2], ["accent tint", mix]] as const) { const r = cr(limb, back); note(sc.name, `limb line vs ${n}`, r); expect(r).toBeGreaterThanOrEqual(3); }
    });
    // coasts (round 2): a region's edge on the ocean is seen when its fill, or the outline the globe draws round a filled region
    // (the casing colour), is at least 3:1 against the ocean. (Fill against ocean cannot be 3:1 for the whole ramp in light: the fills must stay
    // darker than L 0.30 to be 3:1 on white land, and so must the ocean to be 3:1 under white land, so the outline carries the coast.)
    for (const h of heatSteps(vars)) {
      test(`coast: a region coloured ${h.name} is seen against the ocean (its fill or its outline, at least 3:1)`, () => {
        const casing = tok(vars, "--map-globe-casing"); const r = Math.max(worst(h.c, ocean), worst(casing, ocean)); note(sc.name, `coast ${h.name} vs ocean`, r); expect(r).toBeGreaterThanOrEqual(3);
      });
    }
    test("the value ramp runs the same way as the scheme (dark: lighter is more; light: darker is more) and its ends are clearly apart", () => {
      const lo = tok(vars, "--map-globe-heat-lo"), hi = tok(vars, "--map-globe-heat-hi"); const dark = sc.name === "dark";
      const steps = [14, 35, 57, 78, 100].map((p) => ev(`color-mix(in oklab, var(--map-globe-heat-hi) ${p}%, var(--map-globe-heat-lo))`, vars)).map(rl);
      for (let i = 1; i < steps.length; i++) expect(dark ? steps[i] > steps[i - 1] : steps[i] < steps[i - 1]).toBe(true);
      const ends = cr(lo, hi); note(sc.name, "ramp ends lo vs hi", ends);
      // light: the ends are 2.5:1 apart in lightness. Dark (round 4, Kirin's lead: the near-white top "looks like snow, not data"): on a navy sea the
      // land must be about L 0.14, so every band needs about L 0.53 and lightness alone cannot hold the ends far apart without a near-white top.
      // So in dark the ends are told apart by colour: the low end a pale sand, the high end a saturated amber (chroma up by 0.07 or more, and
      // 0.1 or more apart in oklab), still a little lighter at the top so the order low to high is the same.
      if (!dark) { expect(ends).toBeGreaterThanOrEqual(2.5); return; }
      const [ol, oh] = [toOk(lo), toOk(hi)], chroma = (o: number[]) => Math.hypot(o[1], o[2]);
      note(sc.name, "ramp low end chroma (x100)", chroma(ol) * 100); note(sc.name, "ramp top end chroma (x100)", chroma(oh) * 100); note(sc.name, "ramp ends oklab distance (x100)", 100 * Math.hypot(oh[0] - ol[0], oh[1] - ol[1], oh[2] - ol[2]));
      expect(ends).toBeGreaterThan(1);
      expect(chroma(oh) - chroma(ol)).toBeGreaterThanOrEqual(0.07);
      expect(Math.hypot(oh[0] - ol[0], oh[1] - ol[1], oh[2] - ol[2])).toBeGreaterThanOrEqual(0.1);
    });
    if (sc.name === "dark") {
      // round 4 (Kirin's lead looked at the live dark globe at 1378): a pure black sea is harsh inside the navy card; the top value is a near-white cream
      const hue = (o: number[]) => ((Math.atan2(o[2], o[1]) * 180) / Math.PI + 360) % 360, chroma = (o: number[]) => Math.hypot(o[1], o[2]);
      test("dark: the sea is a deep navy from the theme, not black (blue hue, a little lightness)", () => {
        const o = toOk(ocean); note(sc.name, "sea oklab L (x100)", o[0] * 100); note(sc.name, "sea hue (deg)", hue(o));
        expect(o[0]).toBeGreaterThanOrEqual(0.15); expect(o[0]).toBeLessThanOrEqual(0.3);
        expect(chroma(o)).toBeGreaterThanOrEqual(0.03); expect(hue(o)).toBeGreaterThanOrEqual(240); expect(hue(o)).toBeLessThanOrEqual(300);
      });
      test("dark: the top value is a saturated amber / orange, not a near-white cream", () => {
        const o = toOk(tok(vars, "--map-globe-heat-hi")); note(sc.name, "top value chroma (x100)", chroma(o) * 100); note(sc.name, "top value hue (deg)", hue(o));
        expect(chroma(o)).toBeGreaterThanOrEqual(0.13); expect(hue(o)).toBeGreaterThanOrEqual(45); expect(hue(o)).toBeLessThanOrEqual(90);
      });
      test("dark: the low value is a pale sand / gold (a warm hue, little chroma), not grey and not the top colour", () => {
        const o = toOk(tok(vars, "--map-globe-heat-lo")); note(sc.name, "low value chroma (x100)", chroma(o) * 100); note(sc.name, "low value hue (deg)", hue(o));
        expect(chroma(o)).toBeGreaterThanOrEqual(0.03); expect(chroma(o)).toBeLessThanOrEqual(0.09); expect(hue(o)).toBeGreaterThanOrEqual(60); expect(hue(o)).toBeLessThanOrEqual(110);
      });
    }
    // marks: the pin ring (a colour role) with its casing; the arc line (at the globe's arc opacity) with its casing
    const casing = tok(vars, "--map-globe-casing");
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) {
      test(`mark c${n} (pin ring, arc line) is seen on the land and on the ocean`, () => {
        const mark = tok(vars, `--c${n}`);
        const own = worst(mark, casing); note(sc.name, `c${n} vs its casing`, own); expect(own).toBeGreaterThanOrEqual(3);
        for (const [gname, ground] of [["land", land], ["ocean", ocean]] as const) {
          const seen = Math.max(worst(mark, ground), worst(casing, ground)); note(sc.name, `c${n} or casing vs ${gname}`, seen);
          expect(seen).toBeGreaterThanOrEqual(3);
        }
      });
      test(`the letter in a c${n} pin: its ink on its soft fill is at least 4.5:1`, () => {
        const r = cr(tok(vars, `--c${n}-ink`), tok(vars, `--c${n}-soft`)); note(sc.name, `pin c${n} ink on soft`, r); expect(r).toBeGreaterThanOrEqual(4.5);
      });
    }
    test("a pin's label (ink on 88% surface) is at least 4.5:1 over the land and the ocean", () => {
      const bg = ev("color-mix(in srgb, var(--surface) 88%, transparent)", vars);
      for (const [gname, ground] of [["land", land], ["ocean", ocean]] as const) for (const f of SHARES) {
        const behind = over(bg, lit(ground, f)); const r = cr(tok(vars, "--ink"), behind); note(sc.name, `label on ${gname}`, r); expect(r).toBeGreaterThanOrEqual(4.5);
      }
    });
    test("the buttons and the card are tokens on --surface: ink on surface and ink-2 / muted on surface at least 4.5:1", () => {
      for (const n of ["--ink", "--ink-2", "--muted"]) { const r = cr(tok(vars, n), tok(vars, "--surface")); note(sc.name, `${n} on surface`, r); expect(r).toBeGreaterThanOrEqual(4.5); }
    });
  });
}

describe("the globe uses its own ramp and the rest of the map's palette", () => {
  const globeSrc = here("./map-globe.tsx"), view = here("./view.tsx");
  test("the texture is painted from tokens and the map's own colour strings, no colour of its own; its value colours are the globe ramp", () => {
    expect(globeSrc).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(globeSrc).not.toMatch(/rgba?\(/);
    expect(globeSrc).toMatch(/colours\.get\(f\.code\) \?\? "var\(--map-globe-heat-hi\)"/);
    expect(globeSrc).not.toContain("--map-heat-");
    for (const t of ["--map-globe-ocean", "--map-globe-land", "--map-globe-border", "--map-globe-graticule"]) expect(globeSrc).toContain(t);
  });
  test("the flat regions are coloured from the flat ramp and the globe from the globe ramp (one colour map each), and one arc and pin drawing serves both", () => {
    expect(view.match(/colours=\{colours\}/g)?.length).toBe(1);
    expect(view.match(/colours=\{globeColours\}/g)?.length).toBe(1);
    expect(view).toMatch(/globeColours = useMemo\(\(\) => fillColours\(spec\.fills, range, spec, true\)/);
    expect(view).toMatch(/<ScaleLegend [^>]*globe=\{mode === "globe"\}/);
    expect(view.match(/<ArcDraw/g)?.length).toBeGreaterThanOrEqual(2);
  });
  test("the marks carry their outline: pin ring, arc casing, solid arc line and the limb line are set in the style sheet and the globe", () => {
    expect(STYLE).toMatch(/\.map-globe-wrap \.map-dot \{ box-shadow: 0 0 0 2px var\(--map-globe-casing\)/);
    expect(STYLE).toMatch(/\.map-globe-wrap \.map-arc-casing \{ stroke: var\(--map-globe-casing\)/);
    expect(STYLE).toMatch(/\.map-globe-wrap \.map-arc-line \{ opacity: 1; \}/);
    expect(STYLE).toMatch(/\.map-limb \{[^}]*stroke: var\(--map-globe-limb\)/);
    expect(globeSrc).toContain('className="map-limb"');
  });
  test("the legend of a globe shows the globe's colours (legend = map), the flat legend the flat colours", async () => {
    const React = (await import("react")).default, { renderToStaticMarkup } = await import("react-dom/server"), { ScaleLegend, fillColours } = await import("./map-geo");
    const spec: any = { fills: [{ code: "US", value: 1 }, { code: "FR", value: 9 }], scale: { kind: "steps", unit: "", diverge: null, min: null, max: null, bins: 5, none: "No data" } };
    const range = { lo: 1, hi: 9, mid: null };
    const html = (globe: boolean) => renderToStaticMarkup(React.createElement(ScaleLegend, { spec, range, lowIsNone: false, globe }));
    expect(html(true)).toContain("--map-globe-heat-hi"); expect(html(true)).not.toMatch(/var\(--map-heat-/);
    expect(html(false)).toContain("var(--map-heat-hi)"); expect(html(false)).not.toContain("--map-globe-heat");
    expect(html(undefined as any)).toContain("var(--map-heat-hi)");
    const cs = (globe: boolean) => [...fillColours(spec.fills, range, spec, globe).values()].join(" ");
    expect(cs(true)).toContain("--map-globe-heat-"); expect(cs(false)).not.toContain("--map-globe-heat"); expect(cs(false)).toContain("var(--map-heat-");
  });
  test("the legend's no-data swatch on a globe is the globe's own land colour, and the globe outlines its filled regions", () => {
    expect(STYLE).toMatch(/\.map\[data-based="globe"\] \.map-none-sw \{[^}]*background: var\(--map-globe-land\)/);
    expect(globeSrc).toMatch(/--map-globe-casing/);
  });
  test("a pin's label on the globe is solid with a 2 px halo of the same colour, so the limb line never runs under a label, and no raw hex colours are used", () => {
    expect(STYLE).toMatch(/\.map-globe-wrap \.map-pin-label \{ background: var\(--surface\); box-shadow: 0 0 0 2px var\(--surface\); \}/);
    expect(STYLE.replace(/\/\*[\s\S]*?\*\//g, "")).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    const pins = view.slice(view.indexOf("map-pins"), view.indexOf("onGlobeRegion")); expect(pins).toContain("map-pin-label");
  });
  test("the globe's light comes from one place (GLOBE_LIGHT)", () => {
    expect(globeSrc).toContain("GLOBE_LIGHT.ambient"); expect(globeSrc).toContain("GLOBE_LIGHT.sun"); expect(globeSrc).toContain("GLOBE_LIGHT.dir");
  });
});

// the flat map keeps its 0.11.0 base ramp, token by token (commit 64b7059, before pass 21d): the flat maps sit on the light map tiles even in dark mode,
// so the globe's own dark ramp (made for slate land) would be light on light there.
const BASE: Record<"light" | "dark", Record<string, string>> = {
  light: { "--map-heat-lo": "color-mix(in oklab,color-mix(in oklab,var(--c3) 70%,var(--surface)) 70%,var(--muted))", "--map-heat-mid": "var(--c3-soft)", "--map-heat-hi": "color-mix(in oklab,var(--c5) 70%,var(--ink))", "--map-heat-neg": "var(--c6)" },
  dark: { "--map-heat-lo": "color-mix(in oklab,var(--c5) 62%,var(--surface))", "--map-heat-mid": "var(--c3-soft)", "--map-heat-hi": "var(--c3)", "--map-heat-neg": "var(--c6)" },
};
describe("the flat ramp is unchanged from the 0.11.0 base", () => {
  const rootDecl = decls(ruleBody(STYLE, ":root")), darkDecl = decls(ruleBody(STYLE, ':root[data-theme="dark"]')), mediaDecl = decls(STYLE.match(/:root:not\(\[data-theme="light"\]\)\{([^}]*)\}/)![1]);
  for (const k of Object.keys(BASE.light)) test(`${k}: light is the base string; dark is the base string in the data-theme block and in the media block`, () => {
    expect(rootDecl.get(k)).toBe(BASE.light[k]);
    expect(darkDecl.get(k) ?? rootDecl.get(k)).toBe(BASE.dark[k] === BASE.light[k] ? BASE.light[k] : BASE.dark[k]);
    expect(mediaDecl.get(k) ?? rootDecl.get(k)).toBe(BASE.dark[k] === BASE.light[k] ? BASE.light[k] : BASE.dark[k]);
  });
  for (const sc of SCHEMES) test(`${sc.name}: every flat value colour resolves to the base colour`, () => {
    const now = sc.vars(), was = new Map(now); for (const [k, x] of Object.entries(BASE[sc.name.startsWith("dark") ? "dark" : "light"])) was.set(k, x);
    const a = heatSteps(now, "heat"), b = heatSteps(was, "heat");
    for (let i = 0; i < a.length; i++) expect(a[i].c.map((x) => Math.round(x * 100) / 100)).toEqual(b[i].c.map((x) => Math.round(x * 100) / 100));
  });
});

// the globe's ramp keeps the flat ramp's order (low to high) in each scheme, and in dark it is lighter, so it holds 3:1 on its slate land
describe("the globe ramp keeps the flat ramp's order, lighter in dark", () => {
  for (const sc of SCHEMES) test(`${sc.name}`, () => {
    const v = sc.vars(), dark = sc.name === "dark";
    const flat = ["lo", "hi"].map((k) => rl(tok(v, `--map-heat-${k}`))), globe = ["lo", "hi"].map((k) => rl(tok(v, `--map-globe-heat-${k}`)));
    // the order low to high runs the same way: dark rises (lighter is more), light falls (darker is more)
    expect(Math.sign(globe[1] - globe[0])).toBe(Math.sign(flat[1] - flat[0]));
    expect(Math.sign(globe[1] - globe[0])).toBe(dark ? 1 : -1);
    // the diverging sides keep their roles: the low side and the high side of the midpoint stay on opposite hues (neg is not hi)
    expect(cr(tok(v, "--map-globe-heat-neg"), tok(v, "--map-globe-heat-hi"))).toBeGreaterThan(1.05);
    if (dark) for (const k of ["lo", "mid", "hi", "neg"]) expect(rl(tok(v, `--map-globe-heat-${k}`))).toBeGreaterThanOrEqual(rl(tok(v, `--map-heat-${k}`)) - 0.002);
    // the globe ramp holds 3:1 on its own land (the 3:1 contrast tests above) in every scheme; the flat ramp need not
    for (const k of ["lo", "hi"]) expect(worst(tok(v, `--map-globe-heat-${k}`), tok(v, "--map-globe-land"))).toBeGreaterThanOrEqual(3);
  });
});

if (process.env.GLOBE_TABLE) test("table", () => { console.log(`share of light ${SHADE.min.toFixed(3)} .. ${SHADE.max.toFixed(3)}\n` + table.join("\n")); });
