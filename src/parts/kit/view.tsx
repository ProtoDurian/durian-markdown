// The parts' kit, React side: the step player every stepping part uses (static aware), SVG text lines, theme colour
// variables and the one popover card. Add, never alter: every part draws with these.
import React, { useEffect, useState } from "react";
import { Controls, reducedMotion } from "../../ui/parts";
import { useSpeed } from "../../ui/speed";
import { nextFrame, onSight, onSize, onWindow, runJobs, setMore, type Job } from "../../ui/measure";
import { useStepLink } from "../../ui/step-link";
import { useVoice, VoiceLine } from "../../ui/voice";
import type { Ui } from "../../ui/ui";
import { useStatic, StaticSteps } from "./static";
import type { StaticProp } from "../types";
import { cssWord } from "../../safety";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

// a colour word -> the theme's variables (the base, its soft fill and its ink for words)
const SOFT: Record<string, string> = { acc: "var(--acc-soft)", good: "var(--good-soft)", warn: "var(--warn-soft)", bad: "var(--bad-soft)", muted: "var(--surface-2)" };
// (a word that is not a plain word is drawn as the default colour: cssWord, safety.ts)
export const colBase = (c: string) => (c ? `var(--${cssWord(c, "acc")})` : "var(--acc)");
export const colSoft = (c: string) => SOFT[c] ?? `var(--${cssWord(c || "c1", "c1")}-soft, var(--acc-soft))`;
export const colInk = (c: string) => (c === "muted" ? "var(--muted)" : c ? `var(--${cssWord(c, "acc")}-ink, var(--${cssWord(c, "acc")}))` : "var(--acc-ink)");

/** Is an item written under step s shown at step i (-1: before the first @step, always)? new: it came in at this step. */
export const shownAt = (s: number, i: number, n: number) => n < 2 || s <= i;
export const newAt = (s: number, i: number, n: number) => n >= 2 && s >= 0 && s === i;
export const oldAt = (s: number, i: number, n: number) => n >= 2 && s >= 0 && s < i;

/** The pause between two steps while a kit part plays, at speed 1. */
export const KIT_DWELL = 1600;
/** The step state of a part with n steps. Play starts at once and stops at the last step; static draws one step.
 * Play on the first step stays on it for a whole pause (owner feedback 17: the first step is played, not skipped);
 * elsewhere it moves on at once. The page's speed (ui/speed.ts) divides the pause. */
export function useSteps(n: number, stp: StaticProp, titles: string[] = []) {
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, cycleSpeed] = useSpeed();
  const sx = useStatic(stp, n, titles);
  useEffect(() => { if (sx.on) setPlaying(false); }, [sx.on]);
  const go = (k: number) => { setPlaying(false); setI(Math.max(0, Math.min(n - 1, k))); };
  // 21g: on the diff page one shared row can drive this part (src/ui/step-link.ts); a kit part counts its steps from 0, as the link does
  const link = useStepLink(n, titles, (k) => { setPlaying(false); setI(k); }, () => 0);
  // 21g 11b: narration made at build time (SPEC 4.2); Play stays on a step until its line has been heard (+400 ms)
  const voice = useVoice(i, speed, n > 1 && !sx.on && !link.linked);
  const dwell = Math.max(KIT_DWELL / speed, voice?.hold(i) ?? 0);
  useEffect(() => {
    if (!playing) return;
    const id = window.setTimeout(() => setI((v) => { if (v >= n - 1) { setPlaying(false); return v; } return v + 1; }), dwell);
    return () => window.clearTimeout(id);
  }, [playing, n, i, speed, dwell]);
  const play = () => {
    if (playing) { setPlaying(false); voice?.stop(); return; }
    // Play on the first step stays on it, so its line is read now; elsewhere the step changes and its line follows
    if (i === 0 && n > 1) voice?.speak();
    setI((v) => (v >= n - 1 || v === 0 ? 0 : v + 1)); setPlaying(!reducedMotion());
  };
  if (sx.on) return { i: sx.i, go: (_: number) => {}, playing: false, play: () => {}, sx, speed, cycleSpeed: () => {}, dwell, linked: false, voice: null };
  return { i, go, playing, play, sx, speed, cycleSpeed, dwell, linked: link.linked, voice };
}
export type Steps = ReturnType<typeof useSteps>;

export function StepTitle({ titles, index }: { titles: string[]; index: number }) {
  return <span className="dh-step-title">
    {titles.map((title, i) => <span key={i} data-band-room="" aria-hidden={i !== index || undefined} className={i === index ? undefined : "dh-step-hidden"}>{title}</span>)}
  </span>;
}

/** The caption of the shown step: its number and its words. In the frame (pass 21g, 11a) it is the band right under the picture; static
 * draws the chosen step's caption here too (the list of all steps stays under the control row's place). */
export const StepCap = React.forwardRef<HTMLDivElement, { n: number; titles: string[]; st: Steps; ui: Ui; inFrame?: boolean }>(function StepCap({ n, titles, st, ui, inFrame }, ref) {
  if (n < 2) return null;
  return <><div ref={ref} className={cx("anim-cap dh-cap", inFrame && "dh-band")} data-band={inFrame ? "in" : "below"} aria-live={st.sx.on ? undefined : "polite"}>{!inFrame && <span className="cw-num" aria-label={`${ui.step} ${st.i + 1}`} style={{ minWidth: `max(22px, calc(${String(n).length}ch + 12px))` }}>{st.i + 1}</span>}<StepTitle titles={titles} index={st.i} /></div><VoiceLine voice={st.voice} label={ui.readAloud} /></>;
});

/** Under a stepping part: the caption and the control row, or (static) the chosen caption and the list of all.
 * inFrame: the part draws its caption itself, in a band under its picture (StepCap), so only the control row (or the list) is here. */
export function Stepper({ n, titles, st, ui, label, inFrame, plain }: { n: number; titles: string[]; st: Steps; ui: Ui; label?: string; inFrame?: boolean; plain?: boolean }) {
  if (n < 2) return null;
  if (st.sx.on) return <StaticSteps titles={titles} i={st.i} print={st.sx.print} plain={plain} />;
  return (
    <>
      {!inFrame && <StepCap n={n} titles={titles} st={st} ui={ui} />}
      {!st.linked && <Controls ui={ui} i={st.i} n={n} onGo={st.go} playing={st.playing} onPlay={st.play} speed={st.speed} onSpeed={st.cycleSpeed} dwell={st.dwell} label={label ?? ui.step} stepNames={titles} />}
    </>
  );
}
/** Left and right arrows step the part (not while focus is in a control). */
export const stepKeys = (st: Steps, n: number) => (e: React.KeyboardEvent) => {
  if (n < 2 || (e.target as HTMLElement).closest("input,select,textarea,button")) return;
  if (e.key === "ArrowRight") { st.go(st.i + 1); e.preventDefault(); }
  if (e.key === "ArrowLeft") { st.go(st.i - 1); e.preventDefault(); }
};

/** Lines of SVG text, one tspan each. */
export const Lines = ({ lines, x, y, lh, anchor = "middle", cls }: { lines: string[]; x: number; y: number; lh: number; anchor?: "start" | "middle" | "end"; cls?: string }) => (
  <text x={x} y={y} textAnchor={anchor} className={cls}>{lines.map((l, k) => <tspan key={k} x={x} dy={k ? lh : 0}>{l}</tspan>)}</text>
);

// The one popover card: usePopover from ./popover (re-exported here).
export { usePopover, type PopData } from "./popover";

/** A sideways-scrolling row says so: sets data-more ("l", "r", "lr" or none) on the element, which kit.css fades. Follows scroll and resize. */
export function useRowMore(ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current, win = el?.ownerDocument.defaultView;
    if (!el || !win) return;
    const mark: Job = () => {
      const wide = el.scrollWidth > el.clientWidth + 2;
      const s = (wide && el.scrollLeft > 2 ? "l" : "") + (wide && el.scrollLeft + el.clientWidth < el.scrollWidth - 2 ? "r" : "");
      return () => setMore(el, s);
    };
    const scrolled = () => runJobs([mark]);
    el.addEventListener("scroll", scrolled, { passive: true });
    // A browser may defer offscreen layout/resize delivery. Refresh at the moment this row enters view too.
    const offs = [onSize(el, mark), onSight(el, mark), onWindow(mark), nextFrame(mark)];
    // the row's own children: watched as they come and go. (They were all watched afresh on every render, with a measure each time:
    // a slider on the page made the browser lay out the whole page at every step.)
    const kids = new Map<Element, () => void>();
    const sync = () => { for (const [c, off] of kids) if (c.parentElement !== el) { off(); kids.delete(c); } for (const c of el.children) if (!kids.has(c)) kids.set(c, onSize(c, mark)); };
    sync();
    const mo = typeof win.MutationObserver === "function" ? new win.MutationObserver(() => { sync(); nextFrame(mark); }) : null;
    mo?.observe(el, { childList: true });
    return () => { el.removeEventListener("scroll", scrolled); mo?.disconnect(); offs.forEach((f) => f()); kids.forEach((f) => f()); };
  }, [ref]);
}
