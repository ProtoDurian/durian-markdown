// B25 core hooks for preset lanes: `frame` (layer 0's own frame).
import { afterEach, describe, expect, test } from "bun:test";
import { measure } from "../../../src/core/stage-core";
import { coreBuild } from "../../../src/engine/charts/core/build";
import { cartesianFrame, type CartesianIn } from "../../../src/engine/charts/core/cartesian";
import { PRESETS } from "../../../src/engine/charts/core/presets/index";
import { bar } from "../../../src/engine/charts/core/presets/category";
import type { ChartSpec } from "../../../src/engine/types";

const spec: ChartSpec = { kind: "bar", title: "", unit: null, x: ["a", "b"], series: [{ name: "s", role: null, values: [1, 2] }], flags: [], opts: {} };
const go = () => coreBuild(spec, [[1, 2]], { x: 0, y: 0, w: 600, h: 300 }, { phone: false, measure })!;
afterEach(() => { PRESETS.bar = bar; });

describe("preset hooks", () => {
  test("frame: layer 0's own frame replaces the shared one (same input)", () => {
    let seen: CartesianIn | null = null;
    PRESETS.bar = { ...bar, frame: (i) => { seen = i; const f = cartesianFrame(i); return { ...f, decor: [] }; } };
    const b = go();
    expect(seen!.zeroBase).toBe(true);
    expect(b.prims.some((p) => p.key.startsWith("g:y:"))).toBe(false);
    expect(b.prims.some((p) => p.key === "b:a:s")).toBe(true);
  });
});
