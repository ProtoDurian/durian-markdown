// speed: how fast a stepped part plays. One choice per document, remembered for the tab in session storage.
// Standalone players outside DocumentView retain the page event. Play's pause and motion are divided by the speed.
import { createContext, createElement, startTransition, useContext, useEffect, useState, type ReactNode } from "react";

export const SPEEDS = [0.5, 1, 1.5, 2] as const;
const KEY = "dh-step-speed", EVENT = "dh-step-speed";
const SpeedContext = createContext<[number, () => void] | null>(null);

/** Keep the players of one document together without changing a sibling document's clocks. */
export function SpeedScope({ children }: { children: ReactNode }) {
  const [speed, setSpeed] = useState(1);
  useEffect(() => { startTransition(() => setSpeed(savedSpeed())); }, []);
  const cycle = () => {
    const value = nextSpeed(speed);
    try { sessionStorage.setItem(KEY, String(value)); } catch { /* private mode: this document only */ }
    setSpeed(value);
  };
  return createElement(SpeedContext.Provider, { value: [speed, cycle] }, children);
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
  return scoped ?? [s, cycle];
}
