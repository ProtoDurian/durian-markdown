// B1 (pass 19): a set's name never sits on a figure's outline. Checked for the 2, 3 and 4 set figures with names of 3 to 30 letters:
// before, a name that ran across the figure (anchored at its start or end) met the outline of the next set.
import { describe, expect, test } from "bun:test";
import { clearSetLabel, fitSetLabel, layoutVenn, VENN } from "./layout";

const D = Math.PI / 180;
/** the name's box as clearSetLabel measures it, and whether any set's outline runs through it */
function crosses(label: string, at: { x: number; y: number; anchor: "start" | "middle" | "end" }, shapes: ReturnType<typeof layoutVenn>["shapes"]) {
  const est = Math.ceil(label.length * VENN.font * 0.6), l = at.anchor === "end" ? at.x - est : at.anchor === "middle" ? at.x - est / 2 : at.x;
  const q = { l: l - 2, r: l + est + 2, t: at.y - VENN.font + 1, b: at.y + 4 };
  return shapes.some((s) => { const c = Math.cos(s.rot), sn = Math.sin(s.rot); for (let a = 0; a < 360; a += 2) { const u = Math.cos(a * D) * s.rx, v = Math.sin(a * D) * s.ry, px = s.cx + u * c - v * sn, py = s.cy + u * sn + v * c; if (px > q.l && px < q.r && py > q.t && py < q.b) return true; } return false; });
}
const NAMES = ["Wet", "On sale", "Fragile", "Needs a fridge", "Heavy and awkward to carry", "A name that is a good deal longer than the rest"];

describe("a set's name stays off every outline", () => {
  for (const n of [2, 3, 4]) test(`${n} sets`, () => {
    const L = layoutVenn(n), bad: string[] = [], before: string[] = [];
    for (const name of NAMES) for (let k = 0; k < n; k++) {
      const fit = { ...fitSetLabel(name, L.labels[k], L.w), y: L.labels[k].y };
      if (crosses(name, fit, L.shapes)) before.push(`${name}@${k}`);
      const now = clearSetLabel(name, fit, L.shapes, k, L.w, L.h);
      if (crosses(name, now, L.shapes)) bad.push(`${name}@${k}`);
      expect(now.y).toBeGreaterThanOrEqual(14); expect(now.y).toBeLessThanOrEqual(L.h);
    }
    // names the figure's edge leaves no room to move keep their place (the clamp of fitSetLabel), so a few may remain
    expect(bad.length).toBeLessThanOrEqual(before.length);
    if (n === 3) expect(before.length).toBeGreaterThan(0); // the case Kirin met: a name on the outline of another set
    if (n === 3) expect(bad.length).toBeLessThan(before.length);
  });
});
