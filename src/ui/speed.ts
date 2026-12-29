// speed: how fast a stepped part plays. One choice per document, remembered for the tab in session storage.
// Standalone players outside DocumentView retain the page event. Play's pause and motion are divided by the speed.
import { createContext, createElement, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";

export const SPEEDS = [0.5, 1, 1.5, 2] as const;
const KEY = "dh-step-speed", EVENT = "dh-step-speed";
/** a document's speed: its players listen to it, the document itself does not. A document without a player (a chat's reply) reads no
 *  storage, runs no effect and never draws again for it */
interface SpeedStore { now: () => number; listen: (heard: () => void) => () => void; cycle: () => void }
function speedStore(): SpeedStore {
  let speed: number | null = null; const heard = new Set<() => void>();
  const now = () => (speed ??= savedSpeed()); // the tab's choice, read by the first player that asks
  return {
    now,
    listen: (f) => { heard.add(f); return () => { heard.delete(f); }; },
    cycle: () => {
      speed = nextSpeed(now());
      try { sessionStorage.setItem(KEY, String(speed)); } catch { /* private mode: this document only */ }
      for (const f of [...heard]) f();
    },
  };
}
const SpeedContext = createContext<SpeedStore | null>(null);
const atRest = () => 1, deaf = () => () => {};

/** Keep the players of one document together without changing a sibling document's clocks. */
export function SpeedScope({ children }: { children: ReactNode }) {
  const [store] = useState(speedStore);
  return createElement(SpeedContext.Provider, { value: store }, children);
}

/** the speed a page starts with: the tab's last choice, else 1 */
export function savedSpeed(): number {
  try {
    const v = Number(sessionStorage.getItem(KEY));
    return (SPEEDS as readonly number[]).includes(v) ? v : 1;
  } catch { return 1; }
}
/** the next speed in the cycle 0.5, 1, 1.5, 2, 0.5 ... */
export const nextSpeed = (s: number) => SPEEDS[(SPEEDS.indexOf(s as (typeof SPEEDS)[number]) + 1) % SPEEDS.length];
/** how a speed reads on its button: 0.5×, 1×, 1.5×, 2× */
export const speedText = (s: number) => `${s}×`;

/** This document's step speed and a function that moves it to the next one; standalone players use the page event. */
export function useSpeed(): [number, () => void] {
  const scoped = useContext(SpeedContext);
  const own = useSyncExternalStore(scoped?.listen ?? deaf, scoped?.now ?? atRest, atRest); // (the server draws 1×, also for a part that wakes up later)
  const [s, setS] = useState(1); // the server draws 1×; the browser reads the tab's choice after hydrating
  useEffect(() => {
    if (scoped) return;
    setS(savedSpeed());
    const on = (e: Event) => setS((e as CustomEvent<number>).detail);
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, [!!scoped]);
  const cycle = () => {
    const v = nextSpeed(s);
    try { sessionStorage.setItem(KEY, String(v)); } catch { /* private mode: this page only */ }
    window.dispatchEvent(new CustomEvent(EVENT, { detail: v }));
  };
  return scoped ? [own, scoped.cycle] : [s, cycle];
}
