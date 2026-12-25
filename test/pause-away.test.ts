// hydrate: a figure off the screen keeps its CSS animations still, and gets back only the ones paused for it. The DOM
// is faked here (the package tests have no DOM); the browser run (idle frames on the sample page) is in the lane's notes.
import { expect, test } from "bun:test";
import { pauseAway } from "../src/react/pause-away";

type Anim = { playState: string; effect: { target: any }; pause: () => void; play: () => void };
const anim = (target: any, playState = "running"): Anim => { const a: Anim = { playState, effect: { target }, pause: () => { a.playState = "paused"; }, play: () => { a.playState = "running"; } }; return a; };

function world() {
  const top: any = { parentElement: null };
  const figs: any[] = [0, 1, 2].map((i) => ({ id: i, isConnected: true, parentElement: top }));
  const kids = figs.map((f) => ({ fig: f.id, isConnected: true, parentElement: f }));
  const anims: Anim[] = [];
  let ioCb: (es: { target: any; isIntersecting: boolean }[]) => void = () => {};
  const observed: any[] = [];
  const timers: (() => void)[] = [];
  const count = { asked: 0, observers: 0, cleared: 0 };
  const doc = { getAnimations: () => { count.asked++; return anims; } };
  const root = Object.assign(top, { ownerDocument: doc, contains: (t: any) => figs.includes(t) || kids.includes(t), querySelectorAll: () => figs });
  const win = { IntersectionObserver: class { constructor(cb: any) { ioCb = cb; count.observers++; } observe(el: any) { observed.push(el); } unobserve(el: any) { observed.splice(observed.indexOf(el), 1); } disconnect() {} }, setInterval: (f: () => void) => { timers.push(f); return 1; }, clearInterval: () => { count.cleared++; } };
  return { figs, kids, anims, root, win, doc, count, timers, observed, see: (es: { target: any; isIntersecting: boolean }[]) => ioCb(es), tick: () => timers.forEach((f) => f()) };
}

test("the animations of a figure away from the screen pause; on the screen they run; back on the screen they run again", () => {
  const w = world();
  const a0 = anim(w.kids[0]), a1 = anim(w.kids[1]), a2 = anim(w.kids[2]);
  w.anims.push(a0, a1, a2);
  const stop = pauseAway(w.root as any, w.win as any);
  expect(w.observed).toEqual(w.figs);
  w.see([{ target: w.figs[0], isIntersecting: true }, { target: w.figs[1], isIntersecting: false }, { target: w.figs[2], isIntersecting: false }]);
  expect([a0.playState, a1.playState, a2.playState]).toEqual(["running", "paused", "paused"]);
  w.see([{ target: w.figs[1], isIntersecting: true }]);
  expect([a0.playState, a1.playState, a2.playState]).toEqual(["running", "running", "paused"]);
  stop();
  expect(a2.playState).toBe("running");
});

test("an animation the page paused itself stays paused when its figure comes back; a new one in a figure away is caught on the next sweep", () => {
  const w = world();
  const own = anim(w.kids[1], "paused");
  w.anims.push(own);
  pauseAway(w.root as any, w.win as any);
  w.see([{ target: w.figs[1], isIntersecting: false }]);
  w.see([{ target: w.figs[1], isIntersecting: true }]);
  expect(own.playState).toBe("paused");
  w.see([{ target: w.figs[2], isIntersecting: false }]);
  const late = anim(w.kids[2]); w.anims.push(late);
  expect(late.playState).toBe("running");
  w.tick();
  expect(late.playState).toBe("paused");
});

test("one watcher for the whole page: many documents share one observer, one timer and one look at the page's animations", () => {
  const w = world(), docs = Array.from({ length: 158 }, () => { const top: any = { parentElement: null, ownerDocument: w.doc }; const fig: any = { isConnected: true, parentElement: top }, kid = { isConnected: true, parentElement: fig }; Object.assign(top, { contains: (t: any) => t === fig || t === kid, querySelectorAll: () => [fig] }); return { top, fig, kid, a: anim(kid) }; });
  w.anims.push(...docs.map((d) => d.a));
  const stops = docs.map((d) => pauseAway(d.top, w.win as any));
  expect([w.count.observers, w.timers.length, w.observed.length]).toEqual([1, 1, 158]);
  w.see(docs.map((d, i) => ({ target: d.fig, isIntersecting: i === 3 })));
  expect(w.count.asked).toBe(1);
  expect(docs.filter((d) => d.a.playState === "running")).toEqual([docs[3]]);
  w.tick(); expect(w.count.asked).toBe(2);   // was one per document
  // a document that leaves gives back its own animations only; the last one stops the timer
  stops[5](); expect([docs[5].a.playState, docs[6].a.playState, w.observed.length]).toEqual(["running", "paused", 157]);
  expect(w.count.cleared).toBe(0);
  stops.forEach((s) => s()); expect(w.count.cleared).toBe(1);
  expect(docs.every((d) => d.a.playState === "running")).toBe(true);
});

test("no IntersectionObserver or no getAnimations: nothing is paused, nothing breaks", () => {
  const w = world(); const a = anim(w.kids[0]); w.anims.push(a);
  pauseAway(w.root as any, {} as any)();
  pauseAway({ ...w.root, ownerDocument: {} } as any, w.win as any)();
  expect(a.playState).toBe("running");
});
