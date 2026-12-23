// band: the caption band inside a stepped player's frame (pass 21g, item 11a).
// The band is the caption's room at the foot of the picture, inside the frame. Its height is the tallest caption of the
// player at its width, up to BAND_LINES lines. A player whose tallest caption needs more keeps its caption where it was
// (below the stage), so no word is ever cut and the band never grows past what the picture can spare.
import { BAND_LONG_CHARS, BAND_WARN_CHARS } from "../core/band-warn";
import { nextFrame, onSize, runJobs, setVar, type Job } from "./measure";
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

/** the most lines a band holds (the plan's decision 6) */
export const BAND_LINES = 3;
export { BAND_WARN_CHARS };

const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** the server's guess: a caption this long goes below, as today */
export const bandTooLong = (captions: readonly string[]): boolean => captions.some((c) => c.length > BAND_LONG_CHARS);

/**
 * `box` is the element that holds the caption and its hidden copies (one grid cell: its height is the tallest caption).
 * Returns true when the tallest caption is taller than BAND_LINES lines at the width it has now.
 * `guess` is what the server drew, so the first client render matches it. `key` names the captions: new ones are measured afresh.
 *
 * It must settle (pass 21j). The caption's type and padding differ in the band and under the controls, so one caption can take 3 lines
 * under the controls and 4 in the band: it went in and out until React stopped with error 185 and removed the whole document. Only the
 * band's own measure says a caption is too tall for it, and the player's width at that moment is kept: under the controls, the caption
 * goes back in only when the player is wider than that. The width kept only grows, so there is always a last move.
 */
export function useBandTooLong(box: RefObject<HTMLElement | null>, guess: boolean, key: string): boolean {
  const [long, setLong] = useState(guess);
  const tooTall = useRef({ key, w: 0 }); // the widest player whose band could not hold these captions
  useIso(() => {
    const el = box.current;
    if (!el) return;
    if (tooTall.current.key !== key) tooTall.current = { key, w: 0 };
    const host = el.closest<HTMLElement>(".stg, .scn, .anim"), foot = host?.querySelector<HTMLElement>(".stg-foot, .scn-foot, .ctl") ?? null;
    const measure: Job = () => {
      // a phone's band sticks above the sticky control row: it needs that row's height (stage.css --stg-foot-h)
      const footH = foot?.offsetHeight ?? 0, sayFoot = () => { if (host && foot) setVar(host, "--stg-foot-h", `${footH}px`); };
      const cap = el.querySelector<HTMLElement>(".stg-cap, .scn-cap, .dh-step-title > span");
      if (!cap) return sayFoot;
      const cs = getComputedStyle(cap);
      const fs = parseFloat(cs.fontSize) || 15;
      const lh = parseFloat(cs.lineHeight) || fs * 1.4;
      const pad = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
      let tallest = 0;
      el.querySelectorAll<HTMLElement>("[data-bar-caption], .stg-cap-room, [data-band-room]").forEach((p) => { tallest = Math.max(tallest, p.offsetHeight - pad); });
      if (tallest <= 0) return sayFoot;
      const over = tallest > lh * (BAND_LINES + 0.3), w = (host ?? el.parentElement ?? el).clientWidth;
      return () => {
        sayFoot();
        if (!live) return;
        if (!long && over) { tooTall.current.w = Math.max(tooTall.current.w, w); setLong(true); }
        else if (long && !over && w > tooTall.current.w) setLong(false);
      };
    };
    let live = true;
    runJobs([measure]);
    // a caption measured in the fallback font is measured once more when the page's own fonts are in
    const fonts = document.fonts;
    if (fonts?.status === "loading") void fonts.ready.then(() => { if (live) { tooTall.current.w = 0; nextFrame(measure); } });
    const offs = [onSize(el, measure)]; if (foot) offs.push(onSize(foot, measure));
    return () => { live = false; offs.forEach((f) => f()); };
  }, [box, key, long]);
  return long;
}
