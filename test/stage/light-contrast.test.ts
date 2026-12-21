// Light mode, every colour pair (0.11.0, pass 20 item C1). The built stylesheet's LIGHT tokens (every top-level `.dh-doc` / `:root`
// block, in cascade order, `var()` and `color-mix()` resolved) are paired the way the renderer pairs them:
//   words      4.5:1 against the surface they sit on (WCAG AA)
//   marks      3:1 against the page, the surface and the stage (WCAG non-text contrast): chart series, lines, arrows, edges, tones
// and the series colours stay apart from each other, also for protanopia and deuteranopia (OKLab 15 / 8). A pair that falls
// below its floor fails with its name, both colours and the ratio. Dark is not read here (it has its own checks in v11-colours).
import { describe, expect, test } from "bun:test";
import { TOK, tok } from "./helpers/light-tokens";
import { contrast, worstDE, hex } from "./helpers/colour-maths";
const PAGE = "--bg", SURF = "--surface", STAGE = "--surface-2";

const under: string[] = [];
const pair = (kind: "words" | "marks", fg: string, bg: string) => {
  const need = kind === "words" ? 4.5 : 3, r = contrast(tok(fg), tok(bg));
  if (r < need) under.push(`${fg} ${hex(tok(fg))} on ${bg} ${hex(tok(bg))}: ${r.toFixed(2)}:1 (needs ${need})`);
};
const check = (name: string, f: () => void) => test(name, () => { under.length = 0; f(); expect(under).toEqual([]); });

describe("light: words are 4.5:1 on the surface they sit on", () => {
  const plain = ["--ink", "--ink-2", "--muted", "--faint", "--acc-ink", "--info-ink", "--good-ink", "--warn-ink", "--hot-ink", "--bad-ink", "--untested-ink", "--strike-ink", "--c0-ink",
    ...[1, 2, 3, 4, 5, 6, 7, 8].map((k) => `--c${k}-ink`), "--explore-key", "--explore-string", "--explore-number", "--explore-bool", "--explore-null",
    "--compare-yes", "--compare-no", "--compare-partial"];
  check("every ink on the page, the surface and the stage", () => { for (const f of plain) for (const b of [PAGE, SURF, STAGE]) pair("words", f, b); });
  check("a tone's ink on its own tint", () => {
    for (const [f, b] of [["--acc-ink", "--acc-soft"], ["--acc-ink", "--acc-softer"], ["--info-ink", "--info-soft"], ["--good-ink", "--good-soft"], ["--warn-ink", "--warn-soft"], ["--hot-ink", "--hot-soft"], ["--bad-ink", "--bad-soft"], ["--untested-ink", "--untested-soft"], ["--ink", "--mark-bg"], ["--mark-ink", "--mark-bg"]]) pair("words", f, b);
  });
  check("a family's ink on its own fill; every ink and tone ink on every family fill", () => {
    for (const k of [1, 2, 3, 4, 5, 6, 7, 8]) pair("words", `--c${k}-ink`, `--c${k}-soft`);
    for (const f of ["--ink", "--ink-2", "--muted", "--acc-ink", "--good-ink", "--warn-ink", "--hot-ink"]) for (const k of [0, 1, 2, 3, 4, 5, 6, 7, 8]) pair("words", f, `--c${k}-soft`);
  });
  check("white words on the solid accent and on the strike-then-replace chip", () => { pair("words", "--on-acc", "--acc"); pair("words", "--new-ink", "--new-bg"); });
});

describe("light: marks, lines and fills that carry meaning are 3:1 on the page, the surface and the stage", () => {
  const marks = [...[1, 2, 3, 4, 5, 6, 7, 8].map((k) => `--c${k}`), ...[1, 2, 3, 4, 5].map((k) => `--series-${k}`), "--acc", "--info", "--good", "--warn", "--bad", "--hot", "--c0", "--heat-hi", "--heat-neg", "--meter",
    "--scn-edge", "--scn-frame-edge", "--scn-band-edge", "--scn-good-edge", "--scn-warn-edge", "--scn-hot-edge", "--scn-acc-edge", "--scn-muted-edge", "--scn-faint-edge",
    "--chart-ann-line", "--chart-ann-pin", "--http-method-get", "--http-method-post", "--http-method-put", "--http-method-patch", "--http-method-delete",
    "--http-status-2xx", "--http-status-3xx", "--http-status-4xx", "--http-status-5xx", "--compare-bar", "--compare-pick-border", "--audio-played", "--gantt-today", "--untested"];
  check("every mark on the page, the surface and the stage", () => { for (const m of marks) for (const b of [PAGE, SURF, STAGE]) pair("marks", m, b); });
  check("the progress bar's fill on its track", () => pair("marks", "--meter", "--meter-track"));
  check("a family's border on its own fill (and on every other family's fill: v11-colours)", () => { for (const k of [1, 2, 3, 4, 5, 6, 7, 8]) pair("marks", `--c${k}`, `--c${k}-soft`); });
  check("the stage edges on every family fill and tone tint", () => {
    for (const e of ["--scn-edge", "--scn-frame-edge", "--scn-band-edge", "--scn-good-edge", "--scn-warn-edge", "--scn-hot-edge", "--scn-acc-edge", "--scn-muted-edge"])
      for (const b of [...[1, 2, 3, 4, 5, 6, 7, 8].map((k) => `--c${k}-plane`), "--acc-soft", "--good-soft", "--warn-soft", "--hot-soft", "--surface-3"]) pair("marks", e, b);
  });
});

describe("light: the colours of a chart are told apart", () => {
  test("series 1 to 5 and families 1 to 8: every pair 15 apart, 8 apart with protanopia or deuteranopia", () => {
    const sets = [[1, 2, 3, 4, 5].map((k) => `--series-${k}`), [1, 2, 3, 4, 5, 6, 7, 8].map((k) => `--c${k}`)], bad: string[] = [];
    for (const s of sets) for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) { const w = worstDE(tok(s[i]), tok(s[j])); if (w.normal < 15 || w.cvd < 8) bad.push(`${s[i]} ${s[j]} ${w.normal.toFixed(1)}/${w.cvd.toFixed(1)}`); }
    expect(bad).toEqual([]);
  });
  test("the check reads real tokens (a few known values)", () => {
    expect(hex(tok("--surface"))).toBe("#FFFFFF"); expect(hex(tok("--c1"))).toBe("#076FF3");
    expect(Object.keys(TOK).length).toBeGreaterThan(150);
  });
});

// Decision (jaeda, 20 Dec 2026, via mildred): a chart mark always sits on the white card, so a chart's mark colours (`--cN-mark`: the
// family colours, with a brighter turquoise #00A3AD and amber #D17A00 in light) need 3:1 on the CARD, not on the grey page or the
// animation stage (the animations keep the family colours). Text stays 4.5:1 (the ink checks above). The chart colours stay told apart.
describe("light: chart marks are 3:1 on the card and told apart", () => {
  const M = [1, 2, 3, 4, 5, 6, 7, 8].map((k) => `--c${k}-mark`);
  check("every chart mark colour on the white card", () => { for (const m of M) pair("marks", m, SURF); });
  test("every pair of chart mark colours 15 apart (8 with protanopia or deuteranopia)", () => {
    const bad: string[] = [];
    for (let i = 0; i < M.length; i++) for (let j = i + 1; j < M.length; j++) { const w = worstDE(tok(M[i]), tok(M[j])); if (w.normal < 15 || w.cvd < 8) bad.push(`${M[i]} ${M[j]} ${w.normal.toFixed(1)}/${w.cvd.toFixed(1)}`); }
    expect(bad).toEqual([]);
  });
  test("the brighter two are the ones jaeda named", () => { expect(hex(tok("--c2-mark"))).toBe("#00A3AD"); expect(hex(tok("--c3-mark"))).toBe("#D17A00"); });
});
