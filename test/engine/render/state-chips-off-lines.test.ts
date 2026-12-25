// pass 20 (C3, Kirin: "the chips are still on lines"): a thing's state chip (`is`, half over its top edge) and a token chip stood on
// a line that runs into the thing (the Format page's "open" on the depot, "waiting", "ready", "shard B"). The drawn frame
// (render/svg.tsx frameOf) slides such a chip along its thing's top edge, or to its foot, to a place clear of the lines.
import { expect, test } from "bun:test";
import { compile } from "../../../src/engine/pipeline";
import { frameOf } from "../../../src/engine/render/svg";
import { curvePoints } from "../../../src/engine/render/route";
import { CHIP_H, chipW } from "../../../src/engine/render/prims";
import { atSizes } from "../../../src/engine/render/font";
import { allFixtureFences, gtFences } from "../parse/fixtures";

export function stateChipsOnLines(useFrame: boolean, widths = [700, 380, 356]): string[] {
  const rows: string[] = [];
  for (const f of [...allFixtureFences(), ...gtFences()]) {
    let c; try { c = compile(f.src); } catch { continue; } if (c.problems.some((p) => !p.warn) || c.model.layout === "lanes") continue;
    for (const w of widths) { let plan; try { plan = c.plan(w); } catch { continue; }
      for (let k = 1; k < c.states.length; k++) {
        const fr = useFrame ? frameOf(plan, k) : plan.frame(k);
        const wires = fr.flatMap((p) => (p.k === "path" && (p.key.startsWith("rel:") || !!p.arrow) ? [curvePoints(p.d)] : []));
        for (const p of fr) {
          if (p.k !== "chip" || !/(^|\s)eng-(state|token)(\s|$)/.test(p.cls ?? "")) continue;
          const b = { x: p.x + 1, y: p.y + 1, w: atSizes(plan.phone, () => chipW(p.words)) - 2, h: CHIP_H - 2 };
          if (wires.some((pts) => pts.slice(1).some((q, j) => { const a = pts[j]; for (let u = 0; u <= 20; u++) { const x = a.x + ((q.x - a.x) * u) / 20, y = a.y + ((q.y - a.y) * u) / 20; if (x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h) return true; } return false; })))
            rows.push(`${f.id} w${w} k${k} "${p.words}"`);
        }
      }
    }
  }
  return rows;
}
test("no state or token chip stands on a line where its thing's edge has a free place", () => {
  const before = stateChipsOnLines(false), after = stateChipsOnLines(true);
  // 76 before; one left: the seven layers' "encrypted" token at 700 rides a 40 px segment box among four lines, and no spot on
  // the box's edges or beside it is clear of them
  // pass 21g: square connectors leave fewer chips on lines even before the slide (76 -> 63 raw)
  expect(before.length).toBeGreaterThan(55);
  expect([...new Set(after.map((r) => r.replace(/ k\d+/, "")))]).toEqual(['format/69-3d-the-seven-network-layers-and-a-scene-inside-the-scene#1 w700 "encrypted"']);
}, 300000);
