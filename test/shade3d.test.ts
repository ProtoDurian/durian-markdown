// B20 (pass 19): "3d animation, lighting no contrast". The 3D stage's boxes are unlit, so their faces are painted: before, the top
// was the fill and the four sides all one colour (a white top over one grey side on the light theme). Faces now read apart: the
// lightness (CIE L*) steps between the top, the front, the left and the right are checked here for every tone, in both themes,
// from the page's own tokens. The numbers of the old paint are kept in the test to show the change.
import { describe, expect, test } from "bun:test";
import { Color } from "three";
import { faceColours, isDark, lightness } from "../src/ui/shade3d";

type Tone = { fill: string; line: string };
const THEMES: Record<string, { surface: string; ink: string; tones: Record<string, Tone> }> = {
  light: { surface: "#FFFFFF", ink: "#00081C", tones: {
    neutral: { fill: "#FFFFFF", line: "#596172" }, acc: { fill: "#DEE0FF", line: "#4E58FF" }, good: { fill: "#DCF1E3", line: "#1CAA53" },
    warn: { fill: "#FFE3CE", line: "#FF760D" }, hot: { fill: "#FDD9E8", line: "#F91974" }, muted: { fill: "#E3E7F0", line: "#596172" },
  } },
  dark: { surface: "#0F1424", ink: "#F4F6FB", tones: {
    neutral: { fill: "#0F1424", line: "#95A3C6" }, acc: { fill: "#272D5C", line: "#929AFF" }, good: { fill: "#11301F", line: "#34C76E" },
    warn: { fill: "#3A2410", line: "#FF8F3A" }, hot: { fill: "#3B1529", line: "#FF75A6" }, muted: { fill: "#1D2439", line: "#98A3C2" },
  } },
};
const oldFaces = (fill: Color, line: Color) => { const side = fill.clone().lerp(line, 0.38); return { top: fill, front: side, left: side, right: side, back: side, bottom: side }; };
const steps = (f: { top: Color; front: Color; left: Color; right: Color }) => [["top", "front", f.top, f.front], ["front", "left", f.front, f.left], ["left", "right", f.left, f.right]].map(([a, b, x, y]) => ({ pair: `${a}/${b}`, d: Math.abs(lightness(x as Color) - lightness(y as Color)) }));

describe("a box's faces read apart in both themes", () => {
  for (const [theme, T] of Object.entries(THEMES)) for (const [tone, v] of Object.entries(T.tones)) test(`${theme} ${tone}`, () => {
    const fill = new Color(v.fill), line = new Color(v.line), ink = new Color(T.ink), dark = isDark(new Color(T.surface));
    expect(dark).toBe(theme === "dark");
    const now = steps(faceColours(fill, line, ink, dark)), before = steps(oldFaces(fill, line));
    for (const s of now) expect(s.d, `${theme} ${tone} ${s.pair}`).toBeGreaterThanOrEqual(4.2);
    // the old paint had no step between its sides at all
    expect(before.find((s) => s.pair === "front/left")!.d).toBe(0);
    expect(before.find((s) => s.pair === "left/right")!.d).toBe(0);
  });
  test("light theme: the step from the top to the front is never smaller than 0.10.0's (a pale front lost the box's edge, WebKit iPhone emulation); dark: at least 15 L*", () => {
    for (const [theme, T] of Object.entries(THEMES)) for (const [tone, v] of Object.entries(T.tones)) {
      const fill = new Color(v.fill), line = new Color(v.line), ink = new Color(T.ink), dark = isDark(new Color(T.surface));
      const now = steps(faceColours(fill, line, ink, dark)).find((s) => s.pair === "top/front")!.d, old = steps(oldFaces(fill, line)).find((s) => s.pair === "top/front")!.d;
      expect(now, `${theme} ${tone}`).toBeGreaterThanOrEqual(theme === "light" ? old - 0.05 : 15);
    }
  });
  test("the light comes from above: the top is never darker than the front, nor the front darker than the right (light theme)", () => {
    for (const v of Object.values(THEMES.light.tones)) {
      const f = faceColours(new Color(v.fill), new Color(v.line), new Color(THEMES.light.ink), false);
      expect(lightness(f.top)).toBeGreaterThanOrEqual(lightness(f.front));
      expect(lightness(f.front)).toBeGreaterThan(lightness(f.left));
      expect(lightness(f.left)).toBeGreaterThan(lightness(f.right));
    }
  });
  test("in the dark theme the top is a touch lighter than the fill and the sides step up front, left, right", () => {
    for (const v of Object.values(THEMES.dark.tones)) {
      const f = faceColours(new Color(v.fill), new Color(v.line), new Color(THEMES.dark.ink), true);
      expect(lightness(f.top)).toBeGreaterThan(lightness(new Color(v.fill)));
      expect(lightness(f.front)).toBeGreaterThan(lightness(f.top));
      expect(lightness(f.left)).toBeGreaterThan(lightness(f.front));
      expect(lightness(f.right)).toBeGreaterThan(lightness(f.left));
    }
  });
  // WCAG contrast of two colours as the screen shows them
  const Y = (c: Color) => { const { r, g, b } = c.clone(); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a: Color, b: Color) => (Math.max(Y(a), Y(b)) + 0.05) / (Math.min(Y(a), Y(b)) + 0.05);
  test("the name written on a box's top keeps a contrast of at least 7 to 1, in both themes (0.10.0 had it on the plain fill)", () => {
    for (const [theme, T] of Object.entries(THEMES)) for (const v of Object.values(T.tones)) {
      const ink = new Color(T.ink), f = faceColours(new Color(v.fill), new Color(v.line), ink, theme === "dark");
      expect(ratio(ink, f.top)).toBeGreaterThanOrEqual(7);
    }
  });
  test("a box reads apart from the container it stands on: its top and the container's top differ by at least 4 L* in both themes", () => {
    for (const [theme, T] of Object.entries(THEMES)) {
      const v = T.tones.neutral, dark = theme === "dark", ink = new Color(T.ink);
      // a container in the stage is the next surface (surface-2) and a thing on it is the plain surface
      const floor = faceColours(new Color(dark ? "#151B2E" : "#F2F4F9"), new Color(v.line), ink, dark, true), box = faceColours(new Color(v.fill), new Color(v.line), ink, dark);
      expect(Math.abs(lightness(box.top) - lightness(floor.top)), theme).toBeGreaterThanOrEqual(4);
    }
  });
});
