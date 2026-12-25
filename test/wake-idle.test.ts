// Pass 21k: waking parts BEFORE the reader comes near (react/turn.tsx, the idle sweep). The queue behind the hydration order with stub
// parts: the near part wakes at once; the others only after the page has been calm for IDLE_AFTER ms, nearest first, IDLE_BURST at a time with a rest between,
// and never while the reader scrolls or touches the page. (The real browser's half is test/wake-near-browser.test.ts.)
import { afterEach, beforeEach, expect, test } from "bun:test";
import { HydrationOrder } from "../src/react/turn";

const g = globalThis as Record<string, any>;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const was: Record<string, unknown> = {};
const STATIC = { IDLE_AFTER: HydrationOrder.IDLE_AFTER, IDLE_QUIET: HydrationOrder.IDLE_QUIET, IDLE_BURST: HydrationOrder.IDLE_BURST, IDLE_PAUSE: HydrationOrder.IDLE_PAUSE, IDLE: HydrationOrder.IDLE };
beforeEach(() => {
  for (const k of ["window", "document", "innerHeight", "IntersectionObserver", "requestIdleCallback", "requestAnimationFrame", "cancelAnimationFrame", "HTMLElement", "scrollY"]) was[k] = g[k];
  g.window = g; g.innerHeight = 800; g.scrollY = 0;
  g.document = { readyState: "complete", visibilityState: "visible", fonts: undefined, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {}, dispatchEvent() {} };
  g.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
  g.requestIdleCallback = (cb: () => void) => setTimeout(cb, 0);
  g.HTMLElement = class {};
  g.requestAnimationFrame = (cb: () => void) => setTimeout(cb, 0); g.cancelAnimationFrame = (h: number) => clearTimeout(h);
  Object.assign(HydrationOrder, { IDLE_AFTER: 60, IDLE_QUIET: 80, IDLE_BURST: 2, IDLE_PAUSE: 250, IDLE: true });
});
afterEach(() => { for (const [k, v] of Object.entries(was)) { if (v === undefined) delete g[k]; else g[k] = v; } Object.assign(HydrationOrder, STATIC); });

/** a stub part: its marker sits `top` px from the window's top (a screen is 800 px), 100 px tall */
const at: Record<string, number> = {};
function part(top: number, key = "") {
  const rect = () => { const t = at[key] ?? top; return { top: t, bottom: t + 100, height: 100, width: 300, left: 0, right: 300 }; };
  const part = { getBoundingClientRect: rect, style: {}, hasAttribute: () => false };
  const mark = { getClientRects: () => [1], getBoundingClientRect: rect, hasAttribute: () => true, setAttribute() {}, removeAttribute() {}, parentElement: { getBoundingClientRect: rect }, nextElementSibling: part };
  return mark as unknown as HTMLElement;
}
function setup(tops: number[]) {
  const order = new HydrationOrder(), handlers = new Map<string, (e: Event) => void>(), order_: string[] = [];
  const root = { addEventListener: (t: string, f: (e: Event) => void) => handlers.set(t, f), removeEventListener() {} } as unknown as Element;
  const keys = tops.map((_, i) => `p${i}`);
  order.watch(root);
  keys.forEach((k, i) => { const e = order.entry(k); e.promise.then(() => { order_.push(k); setTimeout(() => order.drawn(k), 5); }); at[k] = tops[i]; order.attach(k, part(tops[i], k)); });
  (order as unknown as { settled: boolean }).settled = true; // (the 3 s the page waits for its last part)
  (order as unknown as { kick(): void }).kick();
  return { order, handlers, woke: order_ };
}

test("the part near the reader wakes at once; the others within 2 screens above and 3 below wake after a calm, nearest first, a burst at a time; the rest of the page never", async () => {
  // a screen is 800 px. p0 near; away: p4 1400 above, p1 2200 below, p5 2400 below (the edge); out of reach: p3 3900 above, p6 5200 and p2 8200 below
  const { order, woke } = setup([100, 3000, 9000, -4000, -1500, 3200, 6000]);
  await sleep(30); expect(woke).toEqual(["p0"]);
  await sleep(260); expect(woke.length).toBeGreaterThanOrEqual(2); expect(woke.length).toBeLessThanOrEqual(3); // the first burst: 2 parts
  expect(woke).toEqual(["p0", "p4", "p1", "p5"].slice(0, woke.length));
  await sleep(900); expect(woke).toEqual(["p0", "p4", "p1", "p5"]); // the rest of those in reach, after the pause; the far ones stay asleep
  await sleep(500); expect(woke).toEqual(["p0", "p4", "p1", "p5"]);
  // the reader settles 5000 px further down: the reach moves with them
  for (const k of Object.keys(at)) at[k] -= 5000; await sleep(20); (order as unknown as { kick(): void }).kick(); await sleep(1200);
  expect(woke.slice(0, 4)).toEqual(["p0", "p4", "p1", "p5"]); expect(woke).toContain("p6"); expect(woke).not.toContain("p2"); expect(woke).not.toContain("p3");
  order.stop();
});

test("nothing wakes ahead while the reader scrolls (or touches or types); it goes on once the page has been quiet", async () => {
  const { order, handlers, woke } = setup([100, 3000, 6000]);
  await sleep(20); expect(woke).toEqual(["p0"]);
  const end = performance.now() + 400; // a reader scrolling: a wheel every 20 ms
  while (performance.now() < end) { handlers.get("wheel")?.({ type: "wheel" } as Event); g.scrollY += 10; await sleep(20); }
  expect(woke).toEqual(["p0"]);
  await sleep(600); expect(woke).toEqual(["p0", "p1"]); // (p2, 6000 px away, is out of reach)
  order.stop();
});

test("a page that is hidden or still loading wakes nothing ahead", async () => {
  g.document.readyState = "loading";
  const { order, woke } = setup([100, 3000]);
  await sleep(400); expect(woke).toEqual(["p0"]);
  g.document.readyState = "complete"; await sleep(500); expect(woke).toEqual(["p0", "p1"]);
  order.stop();
});

test("the switch: HydrationOrder.IDLE = false wakes only the parts near the reader", async () => {
  HydrationOrder.IDLE = false;
  try { const { order, woke } = setup([100, 3000, -1500]); await sleep(500); expect(woke).toEqual(["p0"]); order.stop(); } finally { HydrationOrder.IDLE = STATIC.IDLE; }
});

test("all() and stop() still wake everything at once, and a stopped order has no timer left", async () => {
  const a = setup([100, 3000, 9000]); a.order.all(); await sleep(60); expect(a.woke.length).toBe(3); a.order.stop();
  const b = setup([100, 3000]); b.order.stop(); await sleep(30); expect(b.woke.length).toBe(2);
});
