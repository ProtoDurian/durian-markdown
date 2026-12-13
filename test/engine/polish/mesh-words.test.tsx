// pass 21, lane mesh (Kirin's phone review): the Format page's kube-proxy and service mesh scenes. Their speech bubbles sat
// across a pod's or node's border, a moving message pill covered a box's name, and a line ran straight through the "rules" box.
// The two fences are the Format page's own (test/engine/polish/mesh/*.txt), drawn at the common widths, every step.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beginDocument } from "../../../src/core/stage-budget";
import { compile } from "../../../src/engine/pipeline";
import { Draw, cameraOf, frameOf, textBox } from "../../../src/engine/render/svg";
import { pathPts, through } from "../lines-chips";

type R = { x: number; y: number; w: number; h: number };
export const MESH_WIDTHS = [300, 327, 347, 360, 363, 380, 390, 430, 663, 700, 768, 1178];
const src = (n: string) => ({ body: readFileSync(join(import.meta.dir, "mesh", `${n}.txt`), "utf8"), line0: 0, fence: { layout: "row", look: "classic" }, roles: {}, format12: true }) as never;
const inside = (o: R, r: R) => o.x <= r.x + 0.5 && o.y <= r.y + 0.5 && o.x + o.w >= r.x + r.w - 0.5 && o.y + o.h >= r.y + r.h - 0.5;
const meets = (a: R, b: R) => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
/** each word bubble (a say, a line's words) of each step that crosses a thing's outline, covers a box it is not inside, or
 *  has a line through it; and each line that runs through a box it neither starts nor ends at */
export function meshFaults(scene: string): string[] {
  const rows: string[] = [];
  beginDocument(); const c = compile(src(scene));
  for (const w of MESH_WIDTHS) {
    beginDocument(); const plan = c.plan(w);
    for (let k = 1; k < c.states.length; k++) {
      const rects = plan.rects(k), cam = cameraOf(c, plan, k);
      const html = renderToStaticMarkup(<Draw c={c} plan={plan} from={k - 1} to={k} t={1} cam={cam} still={true} />);
      const wires = html.split('data-key="rel:').slice(1).flatMap((ch) => { const d = /<path d="([^"]*)" class="stg-line/.exec(ch); return d ? [{ key: ch.slice(0, ch.indexOf('"')).replace("-&gt;", "->"), pts: pathPts(d[1]) }] : []; });
      const bubbles = [...html.matchAll(/<g[^>]*data-key="(say|pill):([^"]*)"[^>]*><rect x="([-\d.]+)" y="([-\d.]+)" width="([-\d.]+)" height="([-\d.]+)"/g)]
        .map((m) => ({ name: `${m[1]} ${m[2].replace("-&gt;", "->")}`, b: { x: +m[3], y: +m[4], w: +m[5], h: +m[6] } }));
      // the names of containers (a box's own name is under its outline, counted above)
      const titles = frameOf(plan, k).flatMap((p) => p.k === "text" && p.key.endsWith(":title") && p.id && rects[p.id] && Object.values(rects).some((x) => x !== rects[p.id!] && inside(rects[p.id!], x)) ? [{ key: p.key, r: textBox(p, plan.phone) }] : []);
      for (const { name, b } of bubbles) {
        for (const [id, r] of Object.entries(rects)) {
          if (!meets(b, r)) continue;
          const box = !Object.entries(rects).some(([o, x]) => o !== id && inside(r, x)); // a box (no thing inside it), else a container
          if (inside(r, b) && !box) continue; // wholly inside a container: not in its way
          rows.push(`${scene} w${w} k${k} ${name} ${inside(r, b) || inside(b, r) || box ? "covers" : "crosses"} ${id}`);
        }
        for (const t of titles) if (meets(b, t.r)) rows.push(`${scene} w${w} k${k} ${name} covers ${t.key}`);
        const hit = wires.filter((q) => through(q.pts, b, 1) && !(name.startsWith("pill ") && name.slice(5) === q.key));
        if (hit.length) rows.push(`${scene} w${w} k${k} ${name} on line ${hit.map((q) => q.key).join(",")}`);
      }
      for (const q of wires) { const [a, z] = q.key.split("->");
        for (const [id, r] of Object.entries(rects)) if (id !== a && id !== z && !inside(r, rects[a] ?? r) && !inside(r, rects[z] ?? r) && through(q.pts, { x: r.x + 1, y: r.y + 1, w: r.w - 2, h: r.h - 2 }, 0)) rows.push(`${scene} w${w} k${k} line ${q.key} through ${id}`); }
    }
  }
  return rows;
}
// before (d52ab51): kube-proxy's address bubbles across the kernel box and node 1 (21 widths x steps), the line from conntrack
// to veth through "rules" (9 widths); the service mesh's says across the pod and the node, "encrypted" on the network card's
// name, "pay order 7" on the payments pod's name (102 rows in all, d52ab51)
test("kube-proxy: no bubble across a border or on a box's name, no line through a box", () => {
  expect(meshFaults("kube-proxy")).toEqual([]);
}, 600000);
test("service mesh: no bubble across a border or on a box's name, no line through a box", () => {
  // left: on a 300 px stage "retries twice on failure" has no clear place by the orders proxy: the view leaves 52 px beside
  // node 1 on each side, the narrowest (three-line) bubble is 60 px wide, and inside the node the pods, the card and the lines
  // fill the room round the proxy; it crosses node 1's edge
  expect(meshFaults("service-mesh")).toEqual(["service-mesh w300 k7 say pxa crosses n1"]);
}, 600000);
// round 3 (stepped review): "retries twice on failure" sat flush on node 1's outline on the 390-430 phones (0.8 px off: it read
// as touching). From a 312 px stage (WebKit iPhone emulation 375 draws at 312) every plan keeps it at least 2 px off every
// outline; narrower (Chromium Android emulation 360 draws at 286) the view leaves no room and it crosses node 1's corner
test("service mesh: the retry bubble keeps 2 px off every outline from a 312 px stage up", () => {
  const c = compile(src("service-mesh")), rows: string[] = [];
  for (let w = 312; w <= 400; w += 2) {
    beginDocument(); const plan = c.plan(w), rects = plan.rects(7);
    const html = renderToStaticMarkup(<Draw c={c} plan={plan} from={6} to={7} t={1} cam={cameraOf(c, plan, 7)} still={true} />);
    const m = /data-key="say:pxa"[^>]*><rect x="([-\d.]+)" y="([-\d.]+)" width="([-\d.]+)" height="([-\d.]+)"/.exec(html)!;
    const b = { x: +m[1], y: +m[2], w: +m[3], h: +m[4] };
    for (const [id, o] of Object.entries(rects)) {
      const holds = inside(o, b), apart = holds ? Math.min(b.x - o.x, b.y - o.y, o.x + o.w - b.x - b.w, o.y + o.h - b.y - b.h) : Math.max(o.x - b.x - b.w, b.x - o.x - o.w, o.y - b.y - b.h, b.y - o.y - o.h);
      if (apart < 2 - 0.05) rows.push(`w${w} ${id} ${apart.toFixed(1)}`);
    }
  }
  expect(rows).toEqual([]);
}, 600000);
