// hydrate: a part off the screen keeps its CSS animations still. A running CSS animation (a weather icon's rain, a
// terminal's cursor, a map's flowing arc) makes the browser work out the page's styles and layout again every frame, on
// the screen or not: on the 87-stage sample page, 24 of them, all off the screen, held a slow phone at 12 to 30 frames a
// second with nothing to see move. Each figure is watched (IntersectionObserver); the animations inside one that is
// away from the screen are paused (Web Animations, no change to the markup React owns) and played again, only the ones
// paused here, when it comes back. New animations inside a figure that is away are caught on the next sweep (2 s).
//
// ONE watcher per page, however many documents it holds. Each document had its own observer and its own 2 s timer, and
// document.getAnimations() always answers for the whole page: the Format page (158 documents) asked for every animation
// of the page about 80 times a second (pass 21j: 9.5 s of a slow phone's load, and most of its work at rest).
import { useEffect, type RefObject } from "react";

/** how far outside the screen a figure still counts as on it (so an animation is running before it scrolls in) */
export const AWAY_MARGIN = "300px 0px";

type Win = Window & typeof globalThis;
type Watcher = { add(root: Element): void; remove(root: Element): void };
const watchers = new WeakMap<Document, Watcher>();

function watcher(doc: Document, win: Win): Watcher {
  /** the documents on the page, each with the figures watched in it */
  const roots = new Map<Element, Set<Element>>(), away = new Set<Element>(), ours = new Set<Animation>();
  let timer = 0;
  /** is this element inside a watched figure that is away? (null: not inside one of our documents) */
  const isAway = (t: Element): boolean | null => {
    let off = false, ours = false;
    for (let el: Element | null = t; el; el = el.parentElement) { if (away.has(el)) off = true; if (roots.has(el)) ours = true; }
    return ours ? off : null;
  };
  const sweep = () => {
    for (const a of doc.getAnimations()) {
      const t = (a.effect as KeyframeEffect | null)?.target, off = t ? isAway(t) : null;
      if (off === null) continue;
      if (off) { if (a.playState === "running") { a.pause(); ours.add(a); } }
      else if (ours.has(a)) { ours.delete(a); if (a.playState === "paused") a.play(); }
    }
    for (const a of ours) if (!(a.effect as KeyframeEffect | null)?.target?.isConnected) ours.delete(a);
  };
  const io = new win.IntersectionObserver((es) => {
    for (const e of es) { if (e.isIntersecting) away.delete(e.target); else away.add(e.target); }
    sweep();
  }, { rootMargin: AWAY_MARGIN });
  // (a document inside another one: its figures belong to both, and stay watched while either is there)
  const drop = (f: Element, figs: Set<Element>) => { figs.delete(f); for (const o of roots.values()) if (o.has(f)) return; io.unobserve(f); away.delete(f); };
  const watch = (root: Element, figs: Set<Element>) => {
    for (const f of figs) if (!f.isConnected) drop(f, figs);
    for (const f of root.querySelectorAll("figure")) if (!figs.has(f)) { figs.add(f); io.observe(f); }
  };
  return {
    add(root) {
      const figs = new Set<Element>(); roots.set(root, figs); watch(root, figs);
      if (!timer) timer = win.setInterval(() => { for (const [r, f] of roots) watch(r, f); if (away.size) sweep(); }, 2000) as unknown as number;
    },
    remove(root) {
      const figs = roots.get(root); if (!figs) return;
      for (const a of ours) { const t = (a.effect as KeyframeEffect | null)?.target; if (t && root.contains(t)) { ours.delete(a); if (a.playState === "paused") a.play(); } }
      for (const f of [...figs]) drop(f, figs);
      roots.delete(root);
      if (!roots.size) { win.clearInterval(timer); timer = 0; io.disconnect(); watchers.delete(doc); }
    },
  };
}

/** watch the figures under `root`; returns the stop function (every animation paused here is played again) */
export function pauseAway(root: Element, win: Win = window): () => void {
  const doc = root.ownerDocument;
  if (typeof win.IntersectionObserver !== "function" || typeof doc?.getAnimations !== "function") return () => {};
  let w = watchers.get(doc); if (!w) watchers.set(doc, w = watcher(doc, win));
  const mine = w; mine.add(root);
  return () => mine.remove(root);
}

/** the document's hook: pause the animations of the figures away from the screen */
export function usePauseAway(root: RefObject<HTMLElement | null>): void {
  useEffect(() => { const el = root.current; return el ? pauseAway(el) : undefined; }, [root]);
}
