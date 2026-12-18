// A wide part (a calculator, a stage, a table) widens only into free space: never over a side nav or a rail beside the
// text column, never past the window, at every desktop width (pass 21c, ask 4: the tank calculator lay over the left nav at 1378 px).
import { describe, expect, test } from "bun:test";
import { placeWide, type Span } from "../src/ui/wide-place";

// the docs site's grid: nav 15rem (240), gap 48, text column 736, the grid centred in the window
const site = (W: number) => {
  const gridW = 240 + 48 + 736, g0 = (W - gridW) / 2;
  const nav: Span = { l: g0, r: g0 + 240 }, col: Span = { l: g0 + 288, r: g0 + 288 + 736 };
  return { nav, col };
};
const free = (W: number, o: ReturnType<typeof placeWide>, col: Span, rails: Span[]) => {
  expect(o).not.toBeNull();
  const l = col.l + o!.ml, r = l + o!.width;
  for (const rail of rails) expect(l >= rail.r || r <= rail.l).toBe(true);
  expect(l).toBeGreaterThanOrEqual(0);
  expect(r).toBeLessThanOrEqual(W);
  expect(l).toBeLessThanOrEqual(col.l + 0.01);
  expect(r).toBeGreaterThanOrEqual(col.r - 0.01);
};

describe("placeWide", () => {
  test("Kirin's window, 1378 px with the nav: the part stays right of the nav and inside the window", () => {
    // Arrange
    const { nav, col } = site(1378);
    // Act
    const o = placeWide({ page: 1378, col, want: 1180, gutter: 16, rails: [nav], gap: 24 });
    // Assert
    free(1378, o, col, [nav]);
    expect(col.l + o!.ml).toBeGreaterThanOrEqual(nav.r);
  });
  test("every desktop width from 1240 to 1920 with the nav", () => {
    for (let W = 1240; W <= 1920; W += 2) {
      const { nav, col } = site(W);
      const o = placeWide({ page: W, col, want: 1180, gutter: 16, rails: [nav], gap: 24 });
      free(W, o, col, [nav]);
    }
  });
  test("a rail on the right is kept clear as well", () => {
    // Arrange: nav left, a 200 px rail right of the column
    const { nav, col } = site(1800);
    const rail: Span = { l: col.r + 48, r: col.r + 48 + 200 };
    // Act
    const o = placeWide({ page: 1800, col, want: 1180, gutter: 16, rails: [nav, rail], gap: 24 });
    // Assert
    free(1800, o, col, [nav, rail]);
  });
  test("with no rail the part is centred on the page, as before", () => {
    const col: Span = { l: 432, r: 1168 };
    const o = placeWide({ page: 1600, col, want: 1180, gutter: 16, rails: [], gap: 24 });
    expect(o).toEqual({ width: 1180, ml: (1600 - 1180) / 2 - 432 });
  });
  test("a phone: the column is as wide as the window allows, nothing changes", () => {
    const col: Span = { l: 16, r: 374 };
    expect(placeWide({ page: 390, col, want: 390 - 32, gutter: 16, rails: [], gap: 24 })).toBeNull();
  });
  test("a rail that leaves no more room than the column keeps the column", () => {
    const col: Span = { l: 300, r: 1036 };
    const rails: Span[] = [{ l: 60, r: 276 }, { l: 1060, r: 1300 }];
    expect(placeWide({ page: 1320, col, want: 1180, gutter: 16, rails, gap: 24 })).toBeNull();
  });
});
