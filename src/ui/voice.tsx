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
    if (current && !current.triedAlt && current.entry.alt && el) { const line = current; line.triedAlt = true; el.src = current.entry.alt; void el.play()?.catch?.(() => { if (current === line) { current = null; emitPlay(); } }); } else { current = null; emitPlay(); }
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
  const line = current = { entry: e, owner, triedAlt: false };
  a.defaultPlaybackRate = speed; // a new src resets the rate to the default
  a.src = fileOf(a, e);
  a.playbackRate = speed;
  emitPlay();
  // the refusal of an older line comes late, when the next one plays already: it ends only its own line, else the new one played on and Pause could not stop it
  try { void a.play()?.catch?.(() => { if (current === line && !line.triedAlt) { current = null; emitPlay(); } }); } catch { current = null; emitPlay(); }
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
  /** press the Voice button (a reader's press: the sound may start here). quiet: turn it on without reading the frame shown (the player goes to another one now) */
  toggle(quiet?: boolean): void;
  /** read the frame shown, when the voice is on (Play on a frame that is read first; Replay of the frame shown) */
  speak(): void;
  /** stop the line (Pause) */
  stop(): void;
  /** how long Play stays on step k so the line is heard whole: the line + 400 ms, at the page's speed; 0 when muted or no line */
  hold(k: number): number;
  /** does step k have a line to hear now (voice on, and the build made its audio) */
  says(k: number): boolean;
  /** run f when this part's line has ended (+400 ms), or now when none is playing: Play waits for the real end of the sound, not only its length. Returns the cancel */
  whenDone(f: () => void): () => void;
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
    toggle(quiet = false) {
      if (wantOn) { wantOn = false; try { localStorage.setItem(KEY, "0"); } catch { /* private mode */ } stopLine(); emit(); return; }
      wantOn = true; try { localStorage.setItem(KEY, "1"); } catch { /* private mode */ }
      const e = entries?.[stepRef.current];
      if (e && !quiet) playLine(owner, e); // inside the reader's press: the browser lets the sound start
      emit();
    },
    speak() { const e = wantOn ? entries?.[stepRef.current] : null; if (e) playLine(owner, e); },
    stop() { if (current?.owner === owner) stopLine(); },
    hold: (k) => { const e = wantOn ? entries?.[k] : null; return e ? e.ms / Math.max(0.25, pageSpeed) + VOICE_TAIL : 0; },
    says: (k) => wantOn && !!entries?.[k],
    whenDone(f) {
      let tm: ReturnType<typeof setTimeout> | undefined, off = () => {};
      if (current?.owner !== owner) { f(); return off; }
      const go = () => { off(); clearTimeout(cap); tm = setTimeout(f, VOICE_TAIL); };
      // a sound that never ends (a network that stops) does not hold the story: at most the line's length again, and 4 s
      const cap = setTimeout(go, current.entry.ms / Math.max(0.25, pageSpeed) + 4000);
      off = subscribePlay(() => { if (current?.owner !== owner) go(); });
      return () => { off(); clearTimeout(cap); clearTimeout(tm); };
    },
    progress: () => {
      if (!mine || !el) return 0;
      const d = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : current!.entry.ms / 1000;
      return d > 0 ? Math.max(0, Math.min(1, el.currentTime / d)) : 0;
    },
  };
}

/**
 * Play's clock: while `active`, it calls `next` when the frame shown has had its time, `ms` from the moment it appeared (its words, or
 * its movement: core/start.ts frameMs), and never before the voice has said its line. One clock for every step player.
 * `reads`: this frame is read first when Play is pressed (core/start.ts readsFirst), so its time counts from the press, however long it was on the screen.
 */
export function usePlayClock(active: boolean, frame: number, ms: number, voice: Voice | null, next: () => void, reads = false) {
  const on = !!voice?.on, t0 = useRef(0), nextRef = useRef(next), voiceRef = useRef(voice);
  nextRef.current = next; voiceRef.current = voice;
  useEffect(() => { t0.current = performance.now(); }, [frame, on]);
  useEffect(() => { if (active && reads) t0.current = performance.now(); }, [active]);
  useEffect(() => {
    if (!active) return;
    let cancel = () => {};
    const tm = setTimeout(() => { const v = voiceRef.current; if (v) cancel = v.whenDone(() => nextRef.current()); else nextRef.current(); }, Math.max(0, ms - (performance.now() - t0.current)));
    return () => { clearTimeout(tm); cancel(); };
  }, [active, frame, ms, on]);
}

/**
 * The Voice button of a control row: an icon, the word, and a thin line in the button that shows how far the line is. Off until the
 * reader presses it. The bar moves with the audio (no re-render per frame).
 */
export function VoiceButton({ voice, label, onPress }: { voice: Voice | null; label?: string; onPress?: () => void }) {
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
  const name = label ?? "Voice", on = voice.on;
  return (
    <button type="button" className="btn btn-voice" onClick={onPress ?? (() => voice.toggle())} aria-pressed={on} title={name} data-on={on || undefined} data-playing={playing || undefined}>
      <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" focusable="false">
        <path d="M3 7.5h3l4-3.5v12l-4-3.5H3z" fill="currentColor" stroke="none" />
        {on ? <path d="M13 7a4 4 0 0 1 0 6M15.5 4.5a7.5 7.5 0 0 1 0 11" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /> : <path d="M13.5 7.5l4 5m0-5l-4 5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />}
      </svg>
      <span>{name}</span>
      <span className="ctl-tick-mask" aria-hidden="true"><span ref={bar} className="dh-voice-bar" /></span>
    </button>
  );
}
