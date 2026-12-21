// voice: the narration of a stepped part (format version 12, SPEC 4.2). The audio is made at build time (src/node/narrate.ts);
// here a reader only plays it. ONE choice per page, like the speed: the speaker button ("Read aloud") is muted until the
// reader presses it, and the choice is kept in this browser. One shared audio element plays one step at a time; a step
// change stops the old line and plays the new one. Nothing is fetched before the button is pressed (preload none), and the
// first sound only ever starts from the reader's own press, so browser autoplay rules are met. Static, print and reduced
// motion draw no player and so no audio: a player passes `enabled: false` there.
import { createContext, createElement, useContext, useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import type { NarrationEntry } from "../core/narration-part";

const KEY = "dh-voice";
/** the pause after a line ends before Play moves on (SPEC 4.2) */
export const VOICE_TAIL = 400;

// ---- the page-wide choice
let wantOn = false, loaded = false;
const subs = new Set<() => void>();
const emit = () => { for (const f of subs) f(); };
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
/** read the reader's last choice (after hydrating, so the server's muted button matches the first render) */
function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try { if (localStorage.getItem(KEY) === "1") { wantOn = true; emit(); } } catch { /* private mode: this page only */ }
}
/** for tests: forget the choice and the audio element */
export function resetVoice() { wantOn = false; loaded = false; stopLine(); el = null; emit(); }

// ---- the one audio element
let el: HTMLAudioElement | null = null, current: { entry: NarrationEntry; owner: object; triedAlt: boolean } | null = null;
let speed = 1;
const play$ = new Set<() => void>();
const emitPlay = () => { for (const f of play$) f(); };
const subscribePlay = (f: () => void) => { play$.add(f); return () => { play$.delete(f); }; };
function audio(): HTMLAudioElement | null {
  if (el) return el;
  if (typeof Audio === "undefined") return null;
  el = new Audio();
  el.preload = "none";
  el.addEventListener("ended", () => { current = null; emitPlay(); });
  el.addEventListener("error", () => {
    // a browser that cannot play the Opus file asks for the MP3
    if (current && !current.triedAlt && current.entry.alt && el) { current.triedAlt = true; el.src = current.entry.alt; void el.play()?.catch?.(() => {}); } else { current = null; emitPlay(); }
  });
  return el;
}
/** the file this browser plays: Opus in Ogg where it says it can, else the MP3 */
function fileOf(a: HTMLAudioElement, e: NarrationEntry): string {
  const can = typeof a.canPlayType === "function" ? a.canPlayType('audio/ogg; codecs="opus"') : "";
  return can ? e.src : e.alt ?? e.src;
}
/** stop whatever line is playing */
export function stopLine() {
  if (el) { try { el.pause(); el.currentTime = 0; } catch { /* nothing loaded */ } }
  if (current) { current = null; emitPlay(); }
}
function playLine(owner: object, e: NarrationEntry) {
  const a = audio(); if (!a) return;
  if (current) { try { a.pause(); } catch { /* nothing loaded */ } }
  current = { entry: e, owner, triedAlt: false };
  a.defaultPlaybackRate = speed; // a new src resets the rate to the default
  a.src = fileOf(a, e);
  a.playbackRate = speed;
  emitPlay();
  try { void a.play()?.catch?.(() => { if (current?.owner === owner) { current = null; emitPlay(); } }); } catch { current = null; emitPlay(); }
}

// ---- what a part has to say
/** the audio of the part a player is inside: one slot per step (set by DocumentView, per part) */
export const NarrationContext = createContext<readonly (NarrationEntry | null)[] | null>(null);
export function NarrationScope({ entries, children }: { entries: readonly (NarrationEntry | null)[] | undefined; children: ReactNode }) {
  return entries && entries.some(Boolean) ? createElement(NarrationContext.Provider, { value: entries }, children) : createElement(NarrationContext.Provider, { value: null }, children);
}

export interface Voice {
  /** the speaker button is pressed */
  on: boolean;
  /** this part's line is playing now */
  playing: boolean;
  /** press the speaker button (a reader's press: the sound may start here) */
  toggle(): void;
  /** play this step's line now (Play that stays on the step it is on); no sound when muted */
  speak(): void;
  /** stop the line (Pause) */
  stop(): void;
  /** how long Play stays on step k so the line is heard whole: the line + 400 ms, at the page's speed; 0 when muted or no line */
  hold(k: number): number;
  /** the audio element's progress in the line, 0 to 1 (0 when not playing) */
  progress(): number;
}

/**
 * The voice of the part this player is in, or null (no narration, static, or no audio element). `step` is the step shown,
 * 0-based; `speed` the page's step speed (it sets the voice's rate too); `enabled` false in static, print and reduced motion.
 */
export function useVoice(step: number, pageSpeed: number, enabled = true): Voice | null {
  const entries = useContext(NarrationContext);
  const on = useSyncExternalStore(subscribe, () => wantOn, () => false);
  const live = useSyncExternalStore(subscribePlay, () => current, () => null);
  const owner = useRef({}).current, stepRef = useRef(step), first = useRef(true), seen = useRef(step);
  stepRef.current = step;
  const has = enabled && !!entries && entries.some(Boolean);
  useEffect(() => { if (has) load(); }, [has]);
  useEffect(() => { speed = pageSpeed; if (el) { el.defaultPlaybackRate = pageSpeed; el.playbackRate = pageSpeed; } }, [pageSpeed]);
  // a step change plays the new line (never on the first render, never from a reader who has not pressed the button)
  useEffect(() => {
    if (!has) return;
    if (first.current) { first.current = false; seen.current = step; return; }
    if (seen.current === step) return;
    seen.current = step;
    const e = entries?.[step];
    if (wantOn && e) playLine(owner, e); else if (current?.owner === owner) stopLine();
  }, [step, has]);
  // the part goes away (or goes static): its line stops
  useEffect(() => () => { if (current?.owner === owner) stopLine(); }, []);
  useEffect(() => { if (!has && current?.owner === owner) stopLine(); }, [has]);
  if (!has) return null;
  const mine = live?.owner === owner;
  return {
    on,
    playing: mine,
    toggle() {
      if (wantOn) { wantOn = false; try { localStorage.setItem(KEY, "0"); } catch { /* private mode */ } stopLine(); emit(); return; }
      wantOn = true; try { localStorage.setItem(KEY, "1"); } catch { /* private mode */ }
      const e = entries?.[stepRef.current];
      if (e) playLine(owner, e); // inside the reader's press: the browser lets the sound start
      emit();
    },
    speak() { const e = wantOn ? entries?.[stepRef.current] : null; if (e) playLine(owner, e); },
    stop() { if (current?.owner === owner) stopLine(); },
    hold: (k) => { const e = wantOn ? entries?.[k] : null; return e ? e.ms / Math.max(0.25, pageSpeed) + VOICE_TAIL : 0; },
    progress: () => {
      if (!mine || !el) return 0;
      const d = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : current!.entry.ms / 1000;
      return d > 0 ? Math.max(0, Math.min(1, el.currentTime / d)) : 0;
    },
  };
}

/**
 * The voice strip under a step's words: the speaker button ("Read aloud", muted until pressed) and the thin line that shows how
 * far the voice is. It sits in the caption's frame, not in the control row: on a phone the row has no room for one more button.
 * The line is a bar that moves with the audio (no re-render per frame).
 */
export function VoiceLine({ voice, label }: { voice: Voice | null; label?: string }) {
  const bar = useRef<HTMLSpanElement>(null), playing = !!voice?.playing;
  useEffect(() => {
    const b = bar.current;
    if (!b || !voice || !playing) { if (b) b.style.transform = "scaleX(0)"; return; }
    let raf = 0;
    const tick = () => { b.style.transform = `scaleX(${voice.progress()})`; raf = requestAnimationFrame(tick); };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [playing]);
  if (!voice) return null;
  const name = label ?? "Read aloud", on = voice.on;
  return (
    <div className="dh-voice" data-on={on || undefined}>
      <button type="button" className="btn btn-voice" onClick={voice.toggle} aria-pressed={on} aria-label={name} title={name}>
        <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false">
          <path d="M3 7.5h3l4-3.5v12l-4-3.5H3z" fill="currentColor" stroke="none" />
          {on ? <path d="M13 7a4 4 0 0 1 0 6M15.5 4.5a7.5 7.5 0 0 1 0 11" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /> : <path d="M13.5 7.5l4 5m0-5l-4 5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />}
        </svg>
      </button>
      <span className="dh-voice-line" data-playing={playing || undefined} aria-hidden="true"><span ref={bar} className="dh-voice-bar" /></span>
    </div>
  );
}
