// Pass 21g, second routing pass (lane WIRES2). Kirin: "also the lines are all awkward here". The picture review of the
// first pass found five lines still wrong on Format; each test reads the drawn line the way the page draws it.
import { expect, test } from "bun:test";
import { compile } from "../../../src/engine/pipeline";
import { frameOf } from "../../../src/engine/render/svg";
import { curvePoints } from "../../../src/engine/render/route";
import { measureAt } from "../../../src/engine/render/font";
import { LINE_H } from "../../../src/core/stage-core";
import { compileScene, edgeGeom, bezPath } from "../../../src/core/scene";
import { wholeLayout } from "../../../src/core/whole";
import { beginDocument } from "../../../src/core/stage-budget";
import { parse } from "../../../src/index";
import { pageRoles } from "../../../src/core/stage-roles";

// the Format page's front matter (samples/parts.dh.md in the docs repo): its roles, format 12
const ROLES = pageRoles({ roles: { client: "c1", server: "c2", store: "c3", job: "c4", cache: "c5", ops: "c6", plain: "c0" }, format: 12 }).roles;

type Pt = { x: number; y: number };
type R = { x: number; y: number; w: number; h: number };
const anim = (body: string, fence: Record<string, string> = {}) => {
  beginDocument();
  const c = compile({ body, line0: 0, fence: { layout: "graph", ...fence }, roles: ROLES, format12: true });
  expect(c.problems.filter((p) => !p.warn)).toEqual([]);
  return c;
};
const pathOf = (c: ReturnType<typeof anim>, w: number, k: number, key: string) => {
  const plan = c.plan(w), p = frameOf(plan, k).find((q) => q.k === "path" && q.key === key);
  return { plan, rects: plan.rects(k), d: p && p.k === "path" ? p.d : "" };
};
// 2 px samples along a drawn path
const samples = (d: string): Pt[] => {
  const pts = curvePoints(d), out: Pt[] = [pts[0]];
  pts.slice(1).forEach((q, i) => { const p = pts[i], n = Math.max(1, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / 2)); for (let u = 1; u <= n; u++) out.push({ x: p.x + ((q.x - p.x) * u) / n, y: p.y + ((q.y - p.y) * u) / n }); });
  return out;
};
const gap = (s: Pt[], r: R) => Math.min(...s.map((p) => Math.hypot(Math.max(r.x - p.x, 0, p.x - r.x - r.w), Math.max(r.y - p.y, 0, p.y - r.y - r.h))));
// corners: a Q, or a C whose control points leave its chord
const turns = (d: string) => {
  let n = 0, cur = { x: 0, y: 0 };
  for (const m of d.matchAll(/([MLCQ])([^MLCQ]*)/g)) {
    const v = m[2].trim().split(/[\s,]+/).map(Number), s = cur;
    cur = { x: v.at(-2)!, y: v.at(-1)! };
    if (m[1] === "Q") n++;
    if (m[1] === "C") { const L = Math.hypot(cur.x - s.x, cur.y - s.y) || 1; if ([0, 2].some((i) => Math.abs((cur.x - s.x) * (v[i + 1] - s.y) - (cur.y - s.y) * (v[i] - s.x)) / L > 0.15)) n++; }
  }
  return n;
};
// the last straight run (the arrowhead needs 10 px of it)
const lastRun = (d: string) => { const p = curvePoints(d), q = p.at(-1)!, r = p.at(-2)!; return Math.hypot(q.x - r.x, q.y - r.y); };

const SHARDING = `layout: graph
server router [pill] note="maps each key range to a shard": router
store s1 [graph box group] legacy-layout="column": shard 1
  client k1 [pill]: users 1–100
  client k2 [pill]: users 101–200
store s2 [graph box group] legacy-layout="column": shard 2
  client k3 [pill]: users 201–300
  client k4 [pill]: users 301–400
store s3 [graph box group] legacy-layout="column": shard 3
router -> s1
router -> s2
@step The router sends each request to the shard that holds the user's key range.
router -> s2: user 250
@step Shard 2 is getting full. A third shard joins, empty.
show s3
router -> s3
tone s2 warn
@step Rebalance\\: the range 301–400 moves to shard 3.
k4 in s3
tone s2 off
@step The router's map changes with it\\: user 350 now goes to shard 3.
router -> s3: user 350`;

test("sharding: router -> shard 3 stays out of shard 2 and keeps room for its head, at every step and width", () => {
  const c = anim(SHARDING), bad: string[] = [];
  for (const w of [313, 320, 330, 352, 356, 390, 702, 1178]) for (const k of [2, 3, 4]) {
    const { rects, d } = pathOf(c, w, k, "rel:router->s3");
    if (!d) { bad.push(`w${w} k${k}: no line`); continue; }
    const s = samples(d), s2 = rects.s2;
    if (gap(s, s2) < 6) bad.push(`w${w} k${k}: ${gap(s, s2).toFixed(1)} px from shard 2: ${d}`);
    if (lastRun(d) < 12) bad.push(`w${w} k${k}: last leg ${lastRun(d).toFixed(1)} px: ${d}`);
  }
  expect(bad).toEqual([]);
});

const CLASS = '```class title="Orders"\nclass Order note="An order is written once, at check out."\n  + id: OrderId\n  + total(): Money\n  - lines: Line[]\nclass Line\n  + quantity: int\ninterface Payable\n  + pay(amount: Money): Receipt\nabstract class Payment\nenum Status: open, paid, shipped\nOrder implements Payable\nOrder owns 1..* Line\nOrder has 1 Status\nCardPayment extends Payment\nOrder uses Clock\nOrder 0..* -> 1 Customer "placed by"\n```\n';

test("class on a phone: Order -> Clock leaves Order's bottom and enters Clock's top (no hook round), through no box", () => {
  const d: any = parse(CLASS), b = d.blocks.find((x: any) => x.type === "class");
  const wide = compileScene(b.anim.head, b.anim.steps, b.anim.base, b.anim.info), bad: string[] = [];
  // the page lays a diagram out at its stage's width, floored to 16 px (core/whole.ts layoutWidth), rows on
  for (const px of [320, 352, 368, 400, 416]) {
    const f = wholeLayout(wide, px, true).frames[0];
    const order = f.boxes.find((x) => x.id === "c.Order")!, clock = f.boxes.find((x) => x.id === "c.Clock")!;
    const e = f.edges.find((x) => x.from === order.key && x.to === clock.key)!;
    const path = bezPath(edgeGeom(e, order, clock)), pts = curvePoints(path), P = pts[0], Q = pts.at(-1)!;
    const below = clock.y >= order.y + order.h;
    if (below && Math.abs(P.y - (order.y + order.h)) > 4) bad.push(`${px}: leaves at y ${P.y.toFixed(1)}, Order's bottom is ${order.y + order.h}: ${path}`);
    if (below && Math.abs(Q.y - clock.y) > 4) bad.push(`${px}: enters at y ${Q.y.toFixed(1)}, Clock's top is ${clock.y}: ${path}`);
    const s = samples(path);
    for (const o of f.boxes) if (o.kind !== "field" && o !== order && o !== clock && s.some((p) => p.x > o.x + 1 && p.x < o.x + o.w - 1 && p.y > o.y + 1 && p.y < o.y + o.h - 1)) bad.push(`${px}: runs through ${o.id}`);
  }
  expect(bad).toEqual([]);
});

// the Format page's scene, as written (3D: a message through a router, in segments)
const ROUTER = `layout: layers
role a c1: host A
role b c2: host B
role rr c3: router
a ha [graph box group] legacy-layout="column": host A
  a msg [token]: message
rr r [free box group closed] closed="yes": router
  rr q [queue] pos="0,0" title="input queue"
  rr rt [box table] pos="0,2.2" title="routing table": to port
    rr r1 [box row]: host B, 2
    rr r2 [box row]: host C, 1
  rr p2 [graph box group] pos="4.4,2.2" legacy-layout="column": port 2
b hb [graph box group] legacy-layout="column": host B
a msg.1 [token]: seg 1
a msg.2 [token]: seg 2
a msg.3 [token]: seg 3
a msg.4 [token]: seg 4
## one network [id=net]
ha -> q
p2 -> hb
@step Host A has one message for host B\\: too big for one packet.
light msg
@step TCP cuts it into four numbered segments.
show msg.1
show msg.2
show msg.3
show msg.4
split msg into msg.1="seg 1" msg.2="seg 2" msg.3="seg 3" msg.4="seg 4"
@step Zoom into the router\\: an input queue, a routing table, and port 2.
zoom into r
@step The segments arrive. The queue holds three; segment 4 finds it full.
msg.1, msg.2, msg.3 in q
drop msg.4 at q
@step The routing table says host B is behind port 2.
light r1
@step The oldest segment leaves the queue for port 2.
msg.1 at p2
@step The next one follows; segment 3 waits its turn.
msg.2 at p2
@step Zoom out\\: segments 1 and 2 cross the wire to host B.
zoom out
msg.1, msg.2 in hb
@step Segment 3 follows them.
msg.3 at hb
@step Host B has 1, 2 and 3, but not 4. Host A sends segment 4 again.
show msg.4
@step This time it gets through the router.
msg.4 at r
@step It reaches host B.
msg.4 in hb
@step Host B puts the four segments back in order\\: the message.
merge msg.1 msg.2 msg.3 msg.4 into msg`;

const routerCheck = (which: "head" | "middle") => {
  const c = anim(ROUTER, { layout: "layers", "3d": "" }), bad: string[] = [];
  for (const w of [313, 320, 329, 352, 356, 390]) for (let k = 0; k < c.states.length; k++) {
    const plan = c.plan(w), fr = frameOf(plan, k), rects = plan.rects(k);
    const head = fr.find((q) => q.k === "path" && q.key === "rel:ha->q");
    // the heading's words as drawn (render/route.ts wordsOf: measured at the plan's type sizes)
    const t = fr.find((q) => q.k === "text" && q.id === "r");
    const word = t?.k === "text" ? (() => { const ww = Math.max(...t.lines.map((x) => measureAt(x, t.font, !!plan.phone))), pitch = LINE_H[t.font] ?? 16; return { x: t.x, y: t.y - pitch + 4, w: ww, h: t.lines.length * pitch }; })() : null;
    if (which === "head" && head?.k === "path" && word) {
      const p = curvePoints(head.d), q = p.at(-1)!, r = p.at(-2)!, L = Math.hypot(q.x - r.x, q.y - r.y) || 1, ux = (q.x - r.x) / L, uy = (q.y - r.y) / L;
      const xs = [q.x, q.x - ux * 10 - uy * 6, q.x - ux * 10 + uy * 6], ys = [q.y, q.y - uy * 10 + ux * 6, q.y - uy * 10 - ux * 6];
      const hb = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
      const clear = hb.x >= word.x + word.w + 2 || hb.x + hb.w <= word.x - 2 || hb.y >= word.y + word.h + 2 || hb.y + hb.h <= word.y - 2;
      if (!clear) bad.push(`w${w} k${k}: head ${JSON.stringify(hb)} on "router" ${JSON.stringify(word)}`);
    }
    const out = fr.find((q) => q.k === "path" && q.key === "rel:p2->hb"), p2 = rects.p2;
    if (which === "middle" && out?.k === "path" && p2) {
      const P = curvePoints(out.d)[0], mid = Math.abs(P.y - (p2.y + p2.h + 3)) < 0.5 ? p2.x + p2.w / 2 : Math.abs(P.x - (p2.x + p2.w + 3)) < 0.5 || Math.abs(P.x - (p2.x - 3)) < 0.5 ? null : p2.x + p2.w / 2;
      if (mid !== null && Math.abs(P.x - mid) > 2) bad.push(`w${w} k${k}: p2 -> hb leaves ${Math.abs(P.x - mid).toFixed(1)} px off port 2's middle: ${out.d}`);
    }
  }
  return bad;
};
test("router scene, flat drawing on phones: host A's arrowhead keeps 2 px or more clear of the word 'router'", () => {
  expect(routerCheck("head")).toEqual([]);
});
test("router scene, flat drawing on phones: the line to host B leaves the middle of port 2's facing side", () => {
  expect(routerCheck("middle")).toEqual([]);
});

const STILL = `layout: graph
role user c4: the customer
role edge c1: edge
role app c2: our services
role data c3: data
user user [person]: Customer
edge cdn [box] note="Serves the static files and passes API calls on.": CDN
edge gw [box] note="Checks the token, then picks the service.": API gateway
app svc [graph box group] legacy-layout="column": services
  app orders [box] note="Owns an order from cart to delivery.": Orders
  app stock [box]: Stock
  app pay [box]: Payments
data db [cylinder]: orders database
data events [queue] title="order events"
user -> cdn: HTTPS
cdn -> gw
gw -> orders
gw -> stock
gw -> pay
orders -> db
orders --> events: publishes`;

test("still architecture: the dashed 'publishes' line takes two turns at most, keeps 8 px off orders database and leaves the middle of Orders' side", () => {
  const c = anim(STILL), bad: string[] = [];
  for (const w of [313, 320, 330, 352, 356, 390, 702, 1178]) {
    const { rects, d } = pathOf(c, w, 0, "rel:orders->events");
    if (!d) { bad.push(`w${w}: no line`); continue; }
    if (turns(d) > 2) bad.push(`w${w}: ${turns(d)} turns: ${d}`);
    const g = gap(samples(d), rects.db);
    if (g < 8) bad.push(`w${w}: ${g.toFixed(1)} px from orders database: ${d}`);
    // and off the orders -> database line beside it
    const db = pathOf(c, w, 0, "rel:orders->db").d, near = Math.min(...samples(d).filter((p) => p.y > rects.orders.y + rects.orders.h + 4).map((p) => Math.min(...samples(db).map((q) => Math.hypot(p.x - q.x, p.y - q.y)))));
    if (near < 8) bad.push(`w${w}: ${near.toFixed(1)} px from the orders -> database line`);
    // it leaves the middle of the Orders side it leaves from (the database line steps aside)
    const P = curvePoints(d)[0], o = rects.orders, bottom = Math.abs(P.y - (o.y + o.h + 3)) < 0.5;
    const off = bottom ? Math.abs(P.x - (o.x + o.w / 2)) : Math.abs(P.y - (o.y + o.h / 2));
    if (off > 2) bad.push(`w${w}: leaves ${off.toFixed(1)} px off the middle of Orders' side: ${d}`);
  }
  expect(bad).toEqual([]);
});

test("class on a phone: a line's end words sit nearest their own line, clear of every other line by more than that", () => {
  const d: any = parse(CLASS), b = d.blocks.find((x: any) => x.type === "class");
  const wide = compileScene(b.anim.head, b.anim.steps, b.anim.base, b.anim.info), bad: string[] = [];
  const gapTo = (r: R, d0: string) => Math.min(...samples(d0).map((p) => Math.hypot(Math.max(r.x - p.x, 0, p.x - r.x - r.w), Math.max(r.y - p.y, 0, p.y - r.y - r.h))));
  for (const px of [320, 352, 368]) {
    const f = wholeLayout(wide, px, true).frames[0];
    const paths = new Map(f.edges.map((e) => [e.key, bezPath(edgeGeom(e, f.boxes.find((x) => x.key === e.from)!, f.boxes.find((x) => x.key === e.to)!))]));
    for (const e of f.edges) for (const t of e.tags ?? []) {
      const own = gapTo(t.r, paths.get(e.key)!);
      for (const [k, p] of paths) if (k !== e.key && gapTo(t.r, p) <= own + 2) bad.push(`${px}: "${t.text}" of ${e.key} is ${own.toFixed(1)} px from its line, ${gapTo(t.r, p).toFixed(1)} px from ${k}`);
    }
  }
  expect(bad).toEqual([]);
});
