// step-link: lets ONE outside control row drive a stepped player (the diff page's split pair of old and new parts).
// A player calls useStepLink() once. With no StepLinkProvider above it (every page but a linked diff) it returns
// { linked: false } and nothing about the player changes.
// The link speaks 0-based steps and titles. A player that counts from 1 (EngineStage) maps its own numbering.
import { createContext, createElement, useContext, useEffect, useRef, type ReactNode } from "react";

/** what a player tells the link about itself when it mounts or its steps change */
export interface StepLinkInfo {
  /** step titles in order, 0-based; the diff matches the two sides by these */
  titles: readonly string[];
  /** how long step k takes to play (its tween), in ms; the shared Play waits for both sides */
  stepMs?: (k: number) => number;
}

/** what the diff gives each side's player */
export interface StepLinkContextValue {
  side: "old" | "new";
  /** the step this side shows (0-based); null = this side has no step here and holds its last one */
  step: number | null;
  /** a player adds itself; the returned function removes it */
  register(info: StepLinkInfo): () => void;
  /** a player reports that the step it just moved to takes ms to play (so the shared Play can wait) */
  report(ms: number): void;
}

export const StepLinkContext = createContext<StepLinkContextValue | null>(null);

/** the diff puts one of these around each side's player */
export function StepLinkProvider({ value, children }: { value: StepLinkContextValue; children: ReactNode }) {
  return createElement(StepLinkContext.Provider, { value }, children);
}

export interface StepLink {
  /** true when an outside row drives this player: hide its own control row, keep its stage tools */
  linked: boolean;
  /** which side of a diff this player is on (null when not linked) */
  side: "old" | "new" | null;
  /** true when the player must not scroll itself into view (two linked players would fight) */
  noFollow: boolean;
  /** tell the link how long the step just shown takes (no-op when not linked) */
  report(ms: number): void;
}

const NONE: StepLink = { linked: false, side: null, noFollow: false, report: () => {} };

/**
 * n: how many steps the player has. titles: their titles (length n), 0-based.
 * go: moves the player to step k (0-based); called when the link's step changes, never with the same step twice in a row,
 * and not at all when the link holds (step null).
 */
export function useStepLink(
  n: number,
  titles: readonly string[],
  go: (k: number) => void,
  stepMs?: (k: number) => number,
): StepLink {
  const ctx = useContext(StepLinkContext);
  const goRef = useRef(go), msRef = useRef(stepMs), titlesKey = titles.join("\u0000");
  goRef.current = go;
  msRef.current = stepMs;
  const register = ctx?.register;
  useEffect(() => {
    if (!register) return;
    return register({ titles: titlesKey ? titlesKey.split("\u0000") : [], stepMs: (k) => msRef.current?.(k) ?? 0 });
  }, [register, titlesKey, n]);
  const step = ctx?.step ?? null, last = useRef<number | null>(null);
  useEffect(() => {
    if (!ctx || step === null || step === last.current) return;
    last.current = step;
    goRef.current(Math.max(0, Math.min(n - 1, step)));
  }, [ctx, step, n]);
  if (!ctx) return NONE;
  return { linked: true, side: ctx.side, noFollow: true, report: ctx.report };
}
