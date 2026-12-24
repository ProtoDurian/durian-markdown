// Height hold (pass 21k, "the jump"): a block has its FINAL height from the first paint, at every width.
//
// WHY. A part wakes (hydrates) where the reader stops scrolling, often in view. Whatever its server HTML drew with another
// height than the woken part moves the page in front of the reader. So the server writes, for every block, how tall the block
// will be at every width, and CSS picks the number at first paint, before any script runs. The client draws the same height.
//
// THE FUNCTION. A block's height is a piecewise-linear function of its own content width w (the width of its container, in px):
// on each band [from, next from) it is  a + b * w.  Linear covers a drawing that scales with its width (a viewBox: b = viewBox
// height / viewBox width) plus fixed chrome (a). One pure function per block kind makes the bands; the server uses it to write
// them, the client's layout must land on the same height (a unit test per kind compares the two), so they cannot drift apart.
//
// THE LADDER. Bands start only at the library's fixed LADDER of container widths, so the CSS is one small static sheet
// (hold.css, made by holdCss() below; a test keeps the two equal). A kind's own layout switch (a plan chosen by width) must sit on
// a ladder value. To add a width, add it to LADDER and run `bun scripts/hold-css.ts` (it rewrites hold.css).
//
// HOW A KIND USES IT
//   server and client, in the kind's component (the same code on both sides: hydration keeps it as it is):
//     const bands: Band[] = [{ from: 0, a: 40, b: 0.62 }, { from: 560, a: 40, b: 0.41 }];   // 40 px of chrome + 0.62 of the width
//     <div className="dh-cbox">                       // the container: its width is w (a kind that has a container already
//       <figure {...holdProps(bands)}> ...            //   names it too: `container: mykind dh / inline-size`)
//   holdProps gives className "dh-hold" (height) and style with custom properties, only where a band starts or changes:
//     style="--dh-a0:40px;--dh-b0:.62;--dh-a560:..." (--dh-a<from>, --dh-b<from>: from is the band's start width).
//   "dh-hold" sets height, "dh-hold-min" (holdProps(bands, true)) sets min-height, "dh-var" (holdProps(bands, "var")) only defines
//   --dh-h for the kind's own rule (height: var(--dh-h) on a child). The element must be a DESCENDANT of the
//   container (cqw measures the nearest container above it, never itself).
//   A height that is not a function of the width but of the viewport (a 3D scene is min(70vh, 620px) tall) is a band whose `a`
//   is a Calc: { css: "max(320px, min(70vh, 620px))", at: (env) => px } with b 0 (or left out).
//   tests: holdAt(bands, w) is the number the CSS computes (cqw = 1% of w); a kind's test compares it with the client's own
//   layout (a browser test: test/first-paint-final-browser.test.ts, and a unit test that the bands come from the same plan
//   the live stage draws).
import type { CSSProperties } from "react";
import { atTableScale } from "../engine/charts/data-type";

/** the container widths (px) a band may start at; the first is 0. The stage's plan switches (ui/stage.tsx SSR_W thresholds:
 *  312 326 341 356 380 415 500 602 730 800 880 968 1063), the widths where its drawing stops being 4 px wider than its box
 *  (a plan of width W is drawn up to W wide in a box up to 4 px narrower: from W - 4 and from W: 282 286 454 458 547 551 660 664 1174 1178)
 *  and the usual layout switches (400 480 560 640 720 900 1100). */
export const LADDER = [0, 282, 286, 312, 326, 341, 356, 380, 400, 415, 454, 458, 480, 500, 547, 551, 560, 602, 640, 660, 664, 720, 730, 800, 880, 900, 968, 1063, 1100, 1174, 1178] as const;

/** a height that is a CSS expression (viewport units, clamp) and not a number of pixels: `css` for the sheet, `at` for tests */
export type Calc = { css: string; at: (env: { vh: number }) => number };
/** one band: from this container width up to the next band's `from`, the height is a + b * w */
export type Band = { from: number; a: number | Calc; b?: number };

const rung = (from: number): number => LADDER.indexOf(from as (typeof LADDER)[number]);
const num = (n: number, d: number): string => String(Math.round(n * 10 ** d) / 10 ** d);

/** the bands as a sorted list that starts at 0; throws when a band starts off the ladder (a bug in the kind, caught by its test) */
export function checkBands(bands: readonly Band[]): Band[] {
  if (!bands.length) throw new Error("hold: no bands");
  const sorted = [...bands].sort((x, y) => x.from - y.from);
  if (sorted[0].from !== 0) throw new Error("hold: the first band starts at 0");
  for (const [i, x] of sorted.entries()) {
    if (rung(x.from) < 0) throw new Error(`hold: ${x.from} is not on the ladder (${LADDER.join(", ")})`);
    if (i && x.from === sorted[i - 1].from) throw new Error(`hold: two bands start at ${x.from}`);
    if (!Number.isFinite(typeof x.a === "number" ? x.a : 0) || !Number.isFinite(x.b ?? 0)) throw new Error("hold: a band is not a number");
  }
  return sorted;
}

/** the height in px at container width w: the same number the CSS computes. `env.vh` is the viewport height for a Calc band. */
export function holdAt(bands: readonly Band[], w: number, env: { vh: number } = { vh: 800 }): number {
  const sorted = checkBands(bands);
  let x = sorted[0];
  for (const s of sorted) if (w >= s.from) x = s;
  return (typeof x.a === "number" ? x.a : x.a.at(env)) + (x.b ?? 0) * w;
}

/** the bands for a function of the width: its value at each rung where it changes, read off the function's own a and b at
 *  that rung (`of(w)` gives { a, b } for any w; a band is written only where the pair differs from the one before) */
export function bandsOf(of: (w: number) => { a: number; b: number }): Band[] {
  return atTableScale(() => bandsAt(of)); // (at the width table's scale, as the server reads it: the first client render matches the server's, whatever the page's face probe found)
}
function bandsAt(of: (w: number) => { a: number; b: number }): Band[] {
  const out: Band[] = [];
  for (const from of LADDER) {
    const { a, b } = of(from === 0 ? 0 : from);
    const p = out.at(-1);
    if (!p || p.a !== a || (p.b ?? 0) !== b) out.push({ from, a, b });
  }
  return out;
}

/** the custom properties for the bands: a (and b) only where it starts or changes (hold.css carries a rung's values on to the next) */
export function holdStyle(bands: readonly Band[], prefix = ""): CSSProperties {
  const style: Record<string, string> = {};
  let la = "", lb = "";
  for (const x of checkBands(bands)) {
    const a = typeof x.a === "number" ? `${num(x.a, 2)}px` : x.a.css, b = num(x.b ?? 0, 5);
    if (a !== la) style[`--dh-${prefix}a${x.from}`] = a; // a and b are written apart: a rung that changes only one keeps the other
    if (b !== lb) style[`--dh-${prefix}b${x.from}`] = b;
    la = a; lb = b;
  }
  return style as CSSProperties;
}

/** className and style for the block that holds its height (true: min-height, not height; "var": only --dh-h, for a rule of the kind's own).
 *  `reduced`: other bands for a reader who asked for reduced motion (a scene that opens in 3D holds the 3D box, and the flat plan under
 *  reduced motion: that reader never gets the 3D box). The block then has the class dh-rm too, and the style carries --dh-ra<from>, --dh-rb<from>. */
export function holdProps(bands: readonly Band[], how: boolean | "var" = false, reduced?: readonly Band[]): { className: string; style: CSSProperties } {
  const className = how === "var" ? "dh-var" : how ? "dh-hold-min" : "dh-hold";
  return { className: reduced ? `${className} dh-rm` : className, style: { ...holdStyle(bands), ...(reduced ? holdStyle(reduced, "r") : {}) } };
}

/** src/ui/hold.css: what the ladder needs once. Written by `bun scripts/hold-css.ts`; test/hold.test.ts keeps the file equal to this. */
export function holdCss(): string {
  const sel = ".dh-var, .dh-hold, .dh-hold-min", ea = (i: number) => `--dh-ea${i}`, eb = (i: number) => `--dh-eb${i}`;
  const lines = [
    "/* GENERATED by `bun scripts/hold-css.ts` from LADDER in hold.ts: do not edit. Pass 21k: a block holds its final height from the first paint. */",
    "/* A block's height at container width w is a + b * w on each band; the server writes --dh-a<from> and --dh-b<from> where a band starts */",
    "/* or changes (rung = the band's start width, e.g. --dh-a560); a rung it does not write keeps the one before. The element sits inside a */",
    "/* `container: dh / inline-size` box whose width is w; .dh-hold sets height, .dh-hold-min min-height, .dh-var only defines --dh-h. See hold.ts. A block with no band written has no --dh-h: height stays auto. */",
    ".dh-cbox { container: dh / inline-size; }",
    `${sel} {`,
  ];
  LADDER.forEach((_, i) => lines.push(i ? `  ${ea(i)}: var(--dh-a${LADDER[i]}, var(${ea(i - 1)})); ${eb(i)}: var(--dh-b${LADDER[i]}, var(${eb(i - 1)}));` : `  ${ea(0)}: var(--dh-a0); ${eb(0)}: var(--dh-b0);`));
  lines.push(`  --dh-a: var(${ea(0)}); --dh-b: var(${eb(0)}); --dh-h: calc(var(--dh-a) + var(--dh-b) * 100cqw);`, "}");
  LADDER.forEach((from, i) => { if (i) lines.push(`@container dh (min-width: ${from}px) { ${sel} { --dh-a: var(${ea(i)}); --dh-b: var(${eb(i)}); } }`); });
  // reduced motion: a block with .dh-rm takes the bands written as --dh-ra<from> and --dh-rb<from> (every rung it uses is written there)
  lines.push("@media (prefers-reduced-motion: reduce) {", `${sel.split(", ").map((x) => x + ".dh-rm").join(", ")} {`);
  LADDER.forEach((_, i) => lines.push(i ? `  ${ea(i)}: var(--dh-ra${LADDER[i]}, var(${ea(i - 1)})); ${eb(i)}: var(--dh-rb${LADDER[i]}, var(${eb(i - 1)}));` : `  ${ea(0)}: var(--dh-ra0); ${eb(0)}: var(--dh-rb0);`));
  lines.push("}", "}", ".dh-hold { height: var(--dh-h); }", ".dh-hold-min { min-height: var(--dh-h); }", "");
  return lines.join("\n");
}
