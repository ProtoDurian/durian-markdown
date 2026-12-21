// band: the caption band inside a stepped player's frame (pass 21g, item 11a).
// The band is the caption's room at the foot of the picture, inside the frame. Its height is the tallest caption of the
// player at its width, up to BAND_LINES lines. A player whose tallest caption needs more keeps its caption where it was
// (below the stage), so no word is ever cut and the band never grows past what the picture can spare.
import { BAND_LONG_CHARS, BAND_WARN_CHARS } from "../core/band-warn";
import { useEffect, useLayoutEffect, useState, type RefObject } from "react";

/** the most lines a band holds (the plan's decision 6) */
export const BAND_LINES = 3;
export { BAND_WARN_CHARS };

const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** the server's guess: a caption this long goes below, as today */
export const bandTooLong = (captions: readonly string[]): boolean => captions.some((c) => c.length > BAND_LONG_CHARS);

/**
 * `box` is the element that holds the caption and its hidden copies (one grid cell: its height is the tallest caption).
 * Returns true when the tallest caption is taller than BAND_LINES lines at the width it has now.
 * `guess` is what the server drew, so the first client render matches it.
 */
export function useBandTooLong(box: RefObject<HTMLElement | null>, guess: boolean, key: string): boolean {
  const [long, setLong] = useState(guess);
  useIso(() => {
    const el = box.current;
    if (!el) return;
    const host = el.closest<HTMLElement>(".stg, .scn, .anim"), foot = host?.querySelector<HTMLElement>(".stg-foot, .scn-foot, .ctl") ?? null;
    const measure = () => {
      // a phone's band sticks above the sticky control row: it needs that row's height (stage.css --stg-foot-h)
      if (host && foot) host.style.setProperty("--stg-foot-h", `${foot.offsetHeight}px`);
      const cap = el.querySelector<HTMLElement>(".stg-cap, .scn-cap, .dh-step-title > span");
      if (!cap) return;
      const cs = getComputedStyle(cap);
      const fs = parseFloat(cs.fontSize) || 15;
      const lh = parseFloat(cs.lineHeight) || fs * 1.4;
      const pad = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
      let tallest = 0;
      el.querySelectorAll<HTMLElement>("[data-bar-caption], .stg-cap-room, [data-band-room]").forEach((p) => { tallest = Math.max(tallest, p.offsetHeight - pad); });
      if (tallest <= 0) return;
      setLong(tallest > lh * (BAND_LINES + 0.3));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (foot) ro.observe(foot);
    return () => ro.disconnect();
  }, [box, key, long]);
  return long;
}
