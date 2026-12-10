// A step glide for the parts that draw their own SVG: when the step changes, `t` runs from 0 to 1 over a short time and the
// part draws each moving thing at lerp(where it was at the old step, where it is at the new one, ease(t)). Drawn by one
// state change per frame, so the part's own layout is the only thing that decides where a thing sits: lines, groups and
// labels that follow a thing follow it for free. Still (no glide) when the reader asks for less motion, the host or the
// page turns motion off, or the part is static: the new step is drawn at once, as before.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { reducedMotion } from "../../ui/parts";

const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect;

export const GLIDE_MS = 560;
/** ease in and out: a thing leaves and lands softly */
export const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Where a glide starts: a step, or (when the reader moved on mid-glide) the blend that was on screen: from `a` towards step `b`, eased to `e`. */
export type GlideStart = number | { a: GlideStart; b: number; e: number };
/** A thing's place at a start: `at(step)` is where it sits at a step; a blend is lerped the way the glide drew it. */
export const placeAt = (start: GlideStart, at: (step: number) => { x: number; y: number }): { x: number; y: number } => {
  if (typeof start === "number") return at(start);
  const p = placeAt(start.a, at), q = at(start.b);
  return { x: lerp(p.x, q.x, start.e), y: lerp(p.y, q.y, start.e) };
};

/** step: the step shown; off: draw no motion (the stage says motion is off, or the part is static).
 *  Returns the step the glide started from, how far it has come (0..1) and `start`, where it began (a blend, when a new step
 *  was asked for mid-glide: the new glide starts from the place on screen, never from the old glide's end). At rest: { from: step, t: 1 }. */
export function useStepGlide(step: number, off: boolean, ms: number = GLIDE_MS): { from: number; t: number; start: GlideStart } {
  const prev = useRef(step);
  const [g, setG] = useState<{ from: number; t: number; start: GlideStart }>({ from: step, t: 1, start: step });
  const live = useRef(g); live.current = g;
  useIso(() => {
    const from = prev.current; prev.current = step;
    if (from === step) return;
    if (off || reducedMotion() || typeof requestAnimationFrame !== "function") { setG({ from: step, t: 1, start: step }); return; }
    const now0 = live.current;
    // mid-glide (it was heading for `from`, and not there yet): start from the blend on screen
    const start: GlideStart = now0.t < 1 && now0.from !== from ? { a: now0.start, b: from, e: ease(now0.t) } : from;
    let raf = 0; const t0 = performance.now();
    setG({ from, t: 0, start }); // before the browser paints: no frame at the new place
    const tick = (now: number) => { const t = Math.min(1, (now - t0) / ms); setG({ from, t, start }); if (t < 1) raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [step, off, ms]);
  return g.from === step ? { from: step, t: 1, start: step } : g;
}
