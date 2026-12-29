// The parts' kit, React side: the step player every stepping part uses (static aware), SVG text lines, theme colour
// variables and the one popover card. Add, never alter: every part draws with these.
import React, { useEffect, useRef, useState } from "react";
import { Controls, reducedMotion } from "../../ui/parts";
import { useSpeed } from "../../ui/speed";
import { nextFrame, onSight, onSize, onWindow, runJobs, setMore, type Job } from "../../ui/measure";
import { useStepLink } from "../../ui/step-link";
import { usePlayClock, useVoice } from "../../ui/voice";
import { frameMs, readMs, readsFirst, startWords, type StartFrame } from "../../core/start";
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
 * Play moves at once: to the next step, or from the last one back to the first; a start with words of its author is read first. The page's speed (ui/speed.ts) divides the pause.
 * first: a part whose steps are movements (core/start.ts). n and titles then count its frames, the start first (framesOf). */
export function useSteps(n: number, stp: StaticProp, titles: string[] = [], first?: StartFrame) {
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, cycleSpeed] = useSpeed();
  const sx = useStatic(stp, n, titles, first?.own ? 1 : 0);
  useEffect(() => { if (sx.on) setPlaying(false); }, [sx.on]);
  const go = (k: number) => { setPlaying(false); setI(Math.max(0, Math.min(n - 1, k))); };
  // 21g: on the diff page one shared row can drive this part (src/ui/step-link.ts); a kit part counts its steps from 0, as the link does
  const link = useStepLink(n, titles, (k) => { setPlaying(false); setI(k); }, () => 0);
  // 21g 11b: narration made at build time (SPEC 4.2); Play stays on a step until its line has been heard (+400 ms)
  const voice = useVoice(i, speed, n > 1 && !sx.on && !link.linked);
  const reads0 = readsFirst(first, titles[0] ?? ""), words = titles[i] ?? "", said = voice?.says(i);
  const dwell = said ? Math.max(KIT_DWELL / speed, voice!.hold(i)) : (first ? (i === 0 && !reads0 ? 0 : frameMs(i > 0 ? 600 : 0, words)) : Math.max(KIT_DWELL, words ? readMs(words) : 0)) / speed;
  // the last step is shown: Play is over at once, or when its line is
  usePlayClock(playing, i, i >= n - 1 ? 0 : dwell, voice, () => { if (i >= n - 1) setPlaying(false); else setI(i + 1); }, i === 0 && reads0);
  const raf = useRef(0);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const play = () => {
    if (playing) { setPlaying(false); voice?.stop(); return; }
    // a start with words of its author is read (and heard) first, by the clock; from every other step Play moves now; from the last one it
    // begins again (a start with no words stands for one frame, then its first movement)
    cancelAnimationFrame(raf.current);
    const reads = reads0 && !reducedMotion(); // (reduced motion: Play is one step on)
    if (i >= n - 1) { setI(0); if (first && n > 1 && !reads) raf.current = requestAnimationFrame(() => setI(1)); }
    else if (i === 0 && reads) voice?.speak();
    else setI(i + 1);
    setPlaying(!reducedMotion());
  };
  // the Voice button: on, and the player plays, from the line of the frame shown (from the last frame: from the beginning); pressed again, off, and playing goes on
  const onVoice = () => {
    if (!voice) return;
    if (voice.on) { voice.toggle(); return; }
    const end = i >= n - 1; voice.toggle(end); if (end) setI(0);
    setPlaying(!reducedMotion());
  };
  if (sx.on) return { i: sx.i, go: (_: number) => {}, playing: false, play: () => {}, sx, speed, cycleSpeed: () => {}, dwell, linked: false, voice: null, onVoice: () => {}, first };
  return { i, go, playing, play, sx, speed, cycleSpeed, dwell, linked: link.linked, voice, onVoice, first };
}
export type Steps = ReturnType<typeof useSteps>;

/** the frames of a part with steps: the start's words first, when it is a frame of its own */
export const framesOf = (titles: string[], first: StartFrame | undefined, ui: Ui, title?: string): string[] => (first?.own ? [first.said ? first.words : startWords(title, ui.startPoint), ...titles] : titles);

export function StepTitle({ titles, index }: { titles: string[]; index: number }) {
  return <span className="dh-step-title">
    {titles.map((title, i) => <span key={i} data-band-room="" aria-hidden={i !== index || undefined} className={i === index ? undefined : "dh-step-hidden"}>{title}</span>)}
  </span>;
}

/** The words of the shown step. A part whose steps are movements shows them as every player does (.dh-words, parts.css); another part with steps
 * has its number and its caption line. Static draws the chosen step's words here too (the list of all steps is under them). */
export const StepCap = React.forwardRef<HTMLDivElement, { n: number; titles: string[]; st: Steps; ui: Ui }>(function StepCap({ n, titles, st, ui }, ref) {
  if (n < 2) return null;
  if (st.first) return <div ref={ref} className="dh-words" data-band="row" aria-live={st.sx.on ? undefined : "polite"}><StepTitle titles={titles} index={st.first.own && !st.first.said && st.i === 0 && !st.sx.on ? -1 : st.i} /></div>;
  return <div ref={ref} className="anim-cap dh-cap" data-band="below" aria-live={st.sx.on ? undefined : "polite"}><span className="cw-num" aria-label={`${ui.step} ${st.i + 1}`} style={{ minWidth: `max(22px, calc(${String(n).length}ch + 12px))` }}>{st.i + 1}</span><StepTitle titles={titles} index={st.i} /></div>;
});

/** Under a stepping part: the caption and the control row, or (static) the chosen caption and the list of all.
 * inFrame: the part draws its words itself (StepCap), so only the control row (or the list) is here. */
export function Stepper({ n, titles, st, ui, label, inFrame, plain }: { n: number; titles: string[]; st: Steps; ui: Ui; label?: string; inFrame?: boolean; plain?: boolean }) {
  if (n < 2) return null;
  if (st.sx.on) return <StaticSteps titles={titles} i={st.i} print={st.sx.print} plain={plain} start={st.first ? ui.start ?? "Start" : undefined} />;
  return (
    <>
      {!inFrame && <StepCap n={n} titles={titles} st={st} ui={ui} />}
      {!st.linked && <Controls ui={ui} i={st.i} n={n} onGo={st.go} playing={st.playing} onPlay={st.play} speed={st.speed} onSpeed={st.cycleSpeed} dwell={st.dwell} label={label ?? ui.step} stepNames={titles} start={!!st.first} voice={st.voice} onVoice={st.onVoice} />}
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
