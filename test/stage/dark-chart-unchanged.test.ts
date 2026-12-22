// Pass 21h: the light chart colours became Chart.js's; DARK MUST NOT CHANGE. The resolved dark chart tokens are the ones the base commit (91c3fd0) had
// (helpers/dark-chart-base.json), every new token resolves in dark to what dark painted before (edge = mark = family colour, bar = plane, band = soft,
// no mark edge line, the slice's own colour as its line, no ring gap, the funnel and waterfall mixes unset), and the two dark blocks of theme.css agree.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DARK, tok } from "./helpers/light-tokens";
import { hex } from "./helpers/colour-maths";
const base = JSON.parse(readFileSync(join(import.meta.dir, "helpers/dark-chart-base.json"), "utf8")) as { resolved: Record<string, string>; raw: Record<string, string> };
const theme = readFileSync(join(import.meta.dir, "../../src/ui/theme.css"), "utf8");
const block = (start: string): Record<string, string> => { const i = theme.indexOf(start), o = theme.indexOf("{", i); let d = 0, k = o; for (; k < theme.length; k++) { if (theme[k] === "{") d++; else if (theme[k] === "}" && --d === 0) break; } const out: Record<string, string> = {}; for (const m of theme.slice(o + 1, k).replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim(); return out; };
describe("dark chart colours are exactly what they were", () => {
  test("every resolved dark chart token equals the base commit's", () => {
    const now: Record<string, string> = {}; for (const n of Object.keys(base.resolved)) { try { now[n] = hex(tok(n, DARK)); } catch { now[n] = "?" + DARK[n]; } }
    expect(now).toEqual(base.resolved);
  });
  test("the dark tint percents are unchanged", () => { for (const [n, v] of Object.entries(base.raw)) expect(DARK[n] ?? "").toBe(v); });
  test("each new token resolves in dark to what was painted before", () => {
    for (let k = 1; k <= 8; k++) {
      expect(hex(tok(`--c${k}-mark-edge`, DARK))).toBe(base.resolved[`--c${k}`]);
      expect(hex(tok(`--c${k}-mark`, DARK))).toBe(base.resolved[`--c${k}`]);
      expect(hex(tok(`--c${k}-bar`, DARK))).toBe(base.resolved[`--c${k}-plane`]);
      expect(hex(tok(`--c${k}-band`, DARK))).toBe(base.resolved[`--c${k}-soft`]);
    }
    for (let k = 1; k <= 8; k++) for (const s of ["mark-x", "mark-edge-x", "band-x"]) expect(DARK[`--c${k}-${s}`]).toBe("initial"); // a line light moves to another family reads the fallback in dark: the original colour
    expect(DARK["--mark-edge-w"]).toBe("0px"); for (let k = 1; k <= 8; k++) expect(DARK[`--c${k}-bar-line`]).toBe("none"); expect(DARK["--slice-line"]).toBe("initial"); expect(DARK["--slice-gap"]).toBe("2px"); expect(DARK["--xy-dot-w"]).toBe("2px"); expect(DARK["--ann-fill-o"]).toBe(".45"); expect(DARK["--band-o"]).toBe(".5");
  });
  test("the media dark block and the data-theme dark block set the same chart tokens", () => {
    const a = block(':root:not([data-theme="light"])'), b = block(':root[data-theme="dark"]');
    for (const n of Object.keys(b)) if (/-mark|-bar|-band|-on$|slice|mark-edge-w|xy-dot-w|kd-sep/.test(n)) expect(a[n]).toBe(b[n]);
  });
  test("the funnel, waterfall and ring mixes are off in dark, so each rule keeps its own percent", () => {
    const k = readFileSync(join(import.meta.dir, "../../src/engine/charts/kinds/axis-kinds.css"), "utf8");
    expect(k).toContain('--kd-fun-mix: initial; --kd-wf-mix: initial; --kd-solid: 0;');
    expect(k).toContain("--kd-solid: 1");
  });
});
