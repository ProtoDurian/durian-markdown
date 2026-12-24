// band: the caption band inside a stepped player's frame (pass 21g, item 11a).
// The band is the caption's room at the foot of the picture, inside the frame. Its height is the tallest caption of the
// player at its width, up to BAND_LINES lines. A player whose tallest caption needs more keeps its caption where it was
// (below the stage), so no word is ever cut and the band never grows past what the picture can spare.
import { BAND_LONG_CHARS, BAND_WARN_CHARS } from "../core/band-warn";
import { onSize, runJobs, setVar, type Job } from "./measure";
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

/** the most lines a band holds (the plan's decision 6) */
export const BAND_LINES = 3;
export { BAND_WARN_CHARS };

const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** where the captions of a player sit (pass 21k): below the stage when the longest is over BAND_LONG_CHARS displayed characters, else in the band.
 *  A pure function of the words, asked by the server and by the browser alike; nothing measures a line count any more, so the page never
 *  moves when the player wakes. */
export const bandTooLong = (captions: readonly string[]): boolean => captions.some((c) => c.length > BAND_LONG_CHARS);
/** the same, from the displayed lengths when the caller has them (a title and its words, marks left out) */
export const bandTooLongBy = (lengths: readonly number[]): boolean => lengths.some((n) => n > BAND_LONG_CHARS);

/**
 * `box` is the element that holds the caption and its hidden copies. Returns where the captions sit: `guess`, which is bandTooLong(...), as it
 * was on the server (pass 21k: it used to measure the tallest caption against 3 lines and move it in or out, so a part could change height when it woke).
 * What is still measured is the control row's height for the phone's sticky band (stage.css --stg-foot-h).
 */
export function useBandTooLong(box: RefObject<HTMLElement | null>, guess: boolean, key: string): boolean {
  useIso(() => {
    const el = box.current;
    if (!el) return;
    const host = el.closest<HTMLElement>(".stg, .scn, .anim"), foot = host?.querySelector<HTMLElement>(".stg-foot, .scn-foot, .ctl") ?? null;
    const measure: Job = () => {
      const footH = foot?.offsetHeight ?? 0;
      return () => { if (host && foot) setVar(host, "--stg-foot-h", `${footH}px`); };
    };
    runJobs([measure]);
    const offs: (() => void)[] = []; if (foot) offs.push(onSize(foot, measure));
    return () => offs.forEach((f) => f());
  }, [box, key, guess]);
  return guess;
}
