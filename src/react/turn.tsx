// Hydration order (format version 10). A page with many parts used to hydrate every part at once, and an animation lays
// its scene out in the browser: on a slow phone the server's first drawing stayed for 12 to 15 seconds. Now what the
// reader sees comes first:
//   1. the parts on screen (and just below it), one per task, so the page paints between them;
//   2. the part the reader scrolls to jumps the queue;
//   3. then the parts close to the screen (AHEAD: one screen above it, two below), the nearest first, still one per task. A part
//      further away stays the server's HTML until the reader comes near it (pass 21j): the Format page's 200 parts all woke up
//      at load, 2 minutes of a slow phone's work for parts most readers never see, and each then went on measuring itself;
//   4. a part the reader touches, clicks, focuses or types in works at once (React replays the event once it is live);
//   4b. pass 21k: when the page has been quiet for a while (the opening done, nobody scrolling, touching or typing), the parts still
//      asleep and within 2 screens above or 3 below the window wake up too (IDLE_REACH, never the whole page), nearest first, a few at a time with a pause between (IDLE_*), each in an idle moment of the browser
//      (requestIdleCallback), so most are awake when the reader arrives and what the reader meets was drawn before (nothing wakes in their
//      view). It never runs while the page opens, scrolls, flies or is touched, and it gives way to every part the reader comes near;
//   5. pass 21d: while the reader is working the page (a wheel, a finger on the glass, a drag, a key, a scroll), the parts
//      off screen wait until 400 ms after the last of it: hydrating one is a long task (an animation lays out its scene),
//      and it made a map's zoom or pinch stutter while the rest of the page was still waking up. On-screen parts still go.
// How: each heavy part sits in a Suspense boundary that waits for its turn while the page hydrates. The server HTML of a
// waiting part stays as it is (React keeps it), so nothing flashes. Only hydrateDocument() turns this on; a page
// rendered on the server, rendered in the browser only, or hydrated by the host's own hydrateRoot is not delayed.
import React, { Suspense, createContext, useContext, useEffect, useId, useRef } from "react";
import { DhContext } from "./context";
import { nextFrame, onSize, type Job } from "../ui/measure";

/** view: the part as its Turn last drew it, with the page's settings (print draws a part still waiting from it) */
type Entry = { key: string; box: HTMLElement | null; mark: HTMLElement | null; /** the part's own element in the server's HTML */ part?: Element | null; then?: () => void; /** its content is skipped by the browser (skip()); the call that shows it again */ show?: () => void; /** never skipped: that would change its height */ whole?: boolean; released: boolean; done: boolean; promise: Promise<void>; resolve: () => void; seq: number; view?: () => React.ReactNode };

/** what a reader presses: a press on one of these that wakes its part sends the following click to it (pass 21k) */
const PRESSABLE = "button, a[href], [role=button], [role=tab], [role=option], [role=checkbox], [role=radio], [role=switch], summary, label, input, select";
/** a press and its click are one tap when they come this close */
const PRESS_MS = 1500;
/** a part the reader has seen this long and that is still not live shows the server's drawing (parts.css, "hold, then show") */
const PART_LATE_MS = 3000;
/** an element's box on the page (a scroll between a press and its click is no move) */
const pageRect = (el: Element): DOMRect => { const r = el.getBoundingClientRect(); return new DOMRect(r.left + scrollX, r.top + scrollY, r.width, r.height); };
/** pass 21k, "hold, then show" (parts.css): a live part's held drawing is shown once it is drawn at its real width: after the part has
 *  hydrated, once two frames pass with no change inside it (its width is measured and it redraws in between), or after 1.5 s at most */
export function showPart(mark: Element | null | undefined) {
  const fig = mark?.closest?.("figure.part");
  if (!fig || fig.getAttribute("data-dh-shown") === "live" || typeof requestAnimationFrame !== "function") return;
  let quiet = 0; const t0 = Date.now();
  const mo = typeof MutationObserver === "function" ? new MutationObserver(() => { quiet = 0; }) : null;
  mo?.observe(fig, { subtree: true, childList: true, attributes: true, characterData: true, attributeFilter: undefined });
  const tick = () => { if (++quiet >= 3 || Date.now() - t0 > 1500) { mo?.disconnect(); fig.setAttribute("data-dh-shown", "live"); } else requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}
/** the document has its script: its held drawings wait for their parts (without this mark the CSS shows them after 8 s: a script that never
 *  started). The mark is on the part's own document (.dh-doc), not the page: a second document on the page that never hydrates keeps its net */
export function markLive(mark: Element | null | undefined) {
  const doc = mark?.closest?.(".dh-doc");
  if (!doc || doc.hasAttribute("data-dh-live")) return;
  // a script that came after the no-script fallback (parts.css dh-late, 8 s) finds the server drawings shown: they stay as they are (the
  // safety net's "late", so a part in view is not redrawn) rather than vanish when the document turns live. Only where the net has really
  // shown them (its animation finished): a document put on the page later (a host's client-side page) starts its own 8 s and still holds
  if (performance.now() >= LATE_CSS_MS) for (const f of doc.querySelectorAll("figure.part:not([data-dh-shown])")) if (f.querySelector(":scope > .dh-turn") && netShown(f)) f.setAttribute("data-dh-shown", "late");
  doc.setAttribute("data-dh-live", "");
}
/** parts.css shows the server drawings this long after the page began when no script has started (dh-late) */
const LATE_CSS_MS = 8000;
/** the no-script net (dh-late) has shown this part's drawing: its animation has finished (a browser with no getAnimations: by the page's age alone) */
const netShown = (f: Element) => typeof f.getAnimations !== "function" || f.getAnimations({ subtree: true }).some((a) => (a as CSSAnimation).animationName === "dh-late" && a.playState === "finished");
/** The queue behind the hydration order. hydrateDocument() makes one; a host never needs to. */
export class HydrationOrder {
  private entries = new Map<string, Entry>();
  private queue: Entry[] = [];
  private busy = false;
  private finished = false;
  private seq = 0;
  private io: IntersectionObserver | null = null;
  private pumpTimer: ReturnType<typeof setTimeout> | null = null;
  private off: (() => void)[] = [];
  /** the control a press on a sleeping part landed on, so the click that follows goes to it (pass 21k) */
  private pressed: { el: Element; at: number; r: DOMRect } | null = null;
  /** the reader was working the page until this time (performance.now()); parts off screen wait until it has passed */
  private activeUntil = 0;
  static QUIET_MS = 400;
  /** how far from the window a part wakes up, in screens */
  static AHEAD = { above: 1, below: 2 };
  /** pass 21k, waking ahead of the reader: it starts this long after the parts near the reader are all awake and the page is settled;
   *  then wakes IDLE_BURST parts (one per idle moment) and rests IDLE_PAUSE ms; the reader's last scroll, touch or key must be IDLE_QUIET ms ago */
  /** how far from the window the idle sweep goes, in screens (not the whole page: the Format page's 200 parts woke again, 16.7 s to open became 116 s) */
  static IDLE_REACH = { above: 2, below: 3 };
  /** the switch, OFF: measured on the phone setting it still cost the slider about 10 ms per change (69-75 vs 64-67 ms), so only the parts near the reader wake, as in 0.12.0; the reserved heights alone cure the jump. true turns the bounded idle sweep on */
  static IDLE = false;
  static IDLE_AFTER = 2500;
  static IDLE_QUIET = 800;
  static IDLE_BURST = 3;
  static IDLE_PAUSE = 1500;
  /** draws the waiting parts for print; returns the stop function (react/hydrate.tsx has it: this file has no React DOM) */
  protected print(): () => void { return () => {}; }
  /** wake every part, near or not (all()) */
  private everything = false;
  /** the page's own parts are all here: one that comes later is the browser's own drawing, and never waits */
  private settled = false;
  private settling: ReturnType<typeof setTimeout> | null = null;
  /** the page is scrolling fast: nothing wakes for a reader who is only passing (watch(), landed()) */
  private flying = false;
  private started = 0;
  private root: Element | null = null;
  /** pass 21k: the idle sweep (sweepSoon): its pending callback, the time the near parts were last all awake, how many it woke in this burst, the last window scroll */
  private sweepT: { stop: () => void } | null = null;
  private calmSince = 0;
  private burst = 0;
  private scrolledAt = 0;

  /** the entry for one part (made when its Suspense boundary first renders) */
  entry(key: string): Entry {
    let e = this.entries.get(key);
    if (!e) {
      let resolve!: () => void;
      const promise = new Promise<void>((r) => { resolve = r; });
      e = { key, box: null, mark: null, released: this.finished || this.settled, done: false, promise, resolve, seq: this.seq++ };
      if (e.released) resolve();
      else this.queue.push(e);
      this.entries.set(key, e);
      // the queue starts when the markers are in the page (attach), not before: until then nothing can be placed
    }
    return e;
  }
  /** the part's marker is in the page: it can be placed on the screen. `served`: the server's HTML of the part follows the marker */
  attach(key: string, mark: HTMLElement, served = true) {
    const e = this.entry(key);
    e.mark = mark; e.box = mark.parentElement; e.part = served ? mark.nextElementSibling : null;
    if (this.io && !e.released) {
      if (!served) this.release(e); // drawn by the browser alone: there is nothing on the page to leave as it is
      else this.settle();
    }
    if (!e.done) mark.setAttribute?.("data-wait", ""); // table-more leaves the part's tables alone until it has hydrated
    if (this.io && !e.released) { this.look(e); this.skipSoon(); }
    this.kick();
  }
  /** 3 s after the last part came: are all of the page's parts here? (Many documents hydrate one after another on a slow phone: a marker the
   *  queue has not met yet means one is still to come) */
  private settle() {
    if (this.settling != null) clearTimeout(this.settling);
    this.settling = setTimeout(() => {
      const known = [...this.entries.values()].filter((e) => e.mark?.hasAttribute?.("data-wait")).length;
      if ((this.root?.querySelectorAll?.(".dh-turn[data-wait]").length ?? 0) > known) this.settle(); else { this.settled = true; this.kick(); }
    }, 3000);
  }
  detach(key: string) { const e = this.entries.get(key); if (e) { this.unlook(e); e.show?.(); } e?.mark?.removeAttribute?.("data-wait"); if (e) { e.mark = null; e.box = null; } }
  /** the part has drawn itself: the next one may go */
  drawn(key: string) { const e = this.entries.get(key); if (e && !e.done) { e.done = true; e.mark?.removeAttribute?.("data-wait"); if (this.current === e && this.wait) this.wait(); e.then?.(); } }

  private wait: (() => void) | null = null;
  private current: Entry | null = null;
  /** where the part is, in px from the window: 0 on it (or just off it), else how far; Infinity in a closed box (a tab, a fold) */
  private away(e: Entry): number {
    const m = e.mark; if (!m) return Infinity;
    if (m.getClientRects && !m.getClientRects().length) return Infinity;
    const r = m.getBoundingClientRect(), bottom = Math.max(r.bottom, e.part?.getBoundingClientRect().bottom ?? r.bottom); // (a part taller than the window: its marker is only its top)
    return bottom > -200 && r.top < innerHeight + 400 ? 0 : r.top >= innerHeight ? r.top - innerHeight : -bottom;
  }
  /**
   * The content of a sleeping part far from the window is skipped by the browser (content-visibility), at the exact height it has now, so nothing
   * moves. Without this every change on the page (a slider's step, one frame of a scroll) made the browser walk through all of it: 42,000 boxes on
   * the Format page. Shown again before it can be seen: when the window comes near, when it wakes up, and when its width changes.
   */
  private skip: Job = () => {
    if (!this.io) return;
    const far = [...this.entries.values()].filter((e) => !e.released && !e.show && !e.whole && e.part instanceof HTMLElement && "contentVisibility" in e.part.style && !e.part.style.contentVisibility && this.away(e) !== Infinity
      && (e.part.getBoundingClientRect().top > innerHeight * (1 + HydrationOrder.AHEAD.below) || e.part.getBoundingClientRect().bottom < -innerHeight * HydrationOrder.AHEAD.above));
    const sizes = far.map((e) => { const c = getComputedStyle(e.part!), n = (v: string) => parseFloat(v) || 0, b = e.part!.getBoundingClientRect(); return { w: b.width, box: e.box!.getBoundingClientRect().height, h: b.height - n(c.paddingTop) - n(c.paddingBottom) - n(c.borderTopWidth) - n(c.borderBottomWidth) }; });
    if (!far.length) return;
    return () => {
      far.forEach((e, k) => {
        const el = e.part as HTMLElement, plain = !el.hasAttribute("style"); el.style.containIntrinsicHeight = `${sizes[k].h}px`; el.style.contentVisibility = "auto";
        const off = onSize(el, () => { if (Math.abs(el.getBoundingClientRect().width - sizes[k].w) > 0.5) return () => { e.show?.(); this.skipSoon(); }; });
        e.show = () => { e.show = undefined; off(); el.style.contentVisibility = ""; el.style.containIntrinsicHeight = ""; if (plain && !el.getAttribute("style")) el.removeAttribute("style"); };
      });
      // a part that is not exactly as tall as before (a margin that went through its edge) is left as it was
      return () => { const moved = far.filter((e, k) => e.show && Math.abs(e.box!.getBoundingClientRect().height - sizes[k].box) > 0.1); return () => moved.forEach((e) => { e.show?.(); e.whole = true; }); };
    };
  };
  private skipping: ReturnType<typeof setTimeout> | null = null;
  /** skip() once the page has been quiet for a moment, with its own fonts (another font is another height) */
  private skipSoon() {
    if (this.skipping != null) clearTimeout(this.skipping);
    this.skipping = setTimeout(() => { this.skipping = null; if (!this.io) return; const go = () => { nextFrame(this.skip); }; if (document.fonts?.status === "loading") void document.fonts.ready.then(go); else go(); }, 300);
  }
  private near(e: Entry) { return this.away(e) === 0; }
  private look(e: Entry) { if (e.mark) this.io?.observe(e.mark); if (e.part) this.io?.observe(e.part); }
  private unlook(e: Entry) { if (e.mark) this.io?.unobserve(e.mark); if (e.part) this.io?.unobserve(e.part); }
  /**
   * A live part can be taller or shorter than the server's HTML of it (a phone's animation by up to 900 px at a fold's width). Below the window
   * nobody sees that; above it, everything the reader looks at would move. A browser with scroll anchoring keeps the place itself; for one
   * without (Safari), the page is scrolled by the difference, in the same frame, while the part settles.
   */
  private hold(e: Entry) {
    const box = e.part?.parentElement;
    if (!this.io || !box || typeof ResizeObserver !== "function" || (typeof CSS !== "undefined" && CSS.supports?.("overflow-anchor", "auto"))) return;
    let h = box.getBoundingClientRect().height;
    const ro = new ResizeObserver(() => {
      const r = box.getBoundingClientRect(), d = r.height - h; h = r.height;
      if (Math.abs(d) >= 1 && r.bottom - d <= 0) window.scrollBy({ top: d, behavior: "instant" });
    });
    ro.observe(box); setTimeout(() => ro.disconnect(), 6000);
  }
  private release(e: Entry) { this.unlook(e); if (!e.released) { e.show?.(); this.hold(e); e.released = true; e.resolve(); } this.queue = this.queue.filter((x) => x !== e); }
  private kick() { if (this.pumpTimer == null && !this.busy && !this.finished) this.pumpTimer = setTimeout(() => { this.pumpTimer = null; this.pump(); }, 0); }
  private next(): Entry | undefined {
    // on screen first, in page order; then the parts close to the screen, nearest first; the rest stay as they are
    // (pass 21k: a part whose server drawing was shown by the safety net stays as it is while the reader can see it, so it is never redrawn
    // in view: it wakes once it is out of view, or at once when the reader touches it, release())
    const late = (e: Entry) => (e.part ?? e.mark?.closest?.("figure.part"))?.getAttribute?.("data-dh-shown") === "late" && this.away(e) === 0;
    const live = this.queue.filter((e) => !e.released && !late(e)).sort((a, b) => a.seq - b.seq), at = live.map((e) => this.away(e));
    const on = at.indexOf(0);
    if (on >= 0) return live[on];
    if (!this.io || this.everything) return live[0]; // (with no observer nobody would say when the reader comes near)
    let best: Entry | undefined, least = Infinity;
    live.forEach((e, k) => {
      const below = e.mark && e.mark.getBoundingClientRect().top >= innerHeight, reach = innerHeight * (below ? HydrationOrder.AHEAD.below : HydrationOrder.AHEAD.above);
      if (at[k] <= reach && at[k] < least) { best = e; least = at[k]; }
    });
    // a part whose marker never came cannot be placed: it may not stay waiting for long
    return best ?? (performance.now() - this.started > 3000 ? live.find((e) => !e.mark) : undefined);
  }
  private pump() {
    if (this.busy || this.finished) return;
    const e = this.next();
    if (!e) { if (this.entries.size && !this.queue.length) this.finished = true; else this.sweepSoon(); return; }
    this.calmSince = 0; this.burst = 0;
    if (this.flying) return; // (landed() starts it again)
    const now = performance.now();
    if (now < this.activeUntil && !this.near(e)) {
      if (this.pumpTimer == null) this.pumpTimer = setTimeout(() => { this.pumpTimer = null; this.pump(); }, this.activeUntil - now + 16);
      return;
    }
    this.start(e);
  }
  /** the part goes now (pump, and the idle sweep): the next waits until it has drawn itself */
  private start(e: Entry) {
    this.busy = true;
    this.current = e;
    this.release(e);
    // one part per task: the next waits until this one has drawn itself (or a short time has passed, so no part can hold up the rest)
    let over = false;
    const go = () => { if (over) return; over = true; this.wait = null; this.current = null; clearTimeout(t); this.busy = false; setTimeout(() => this.pump(), 0); };
    const t = setTimeout(go, 2000);
    this.wait = () => setTimeout(go, 0);
    if (e.done) this.wait();
  }

  /** pass 21k: the sleeping part nearest to the window, above or below, within IDLE_REACH screens of it (a part in a closed tab or fold is not
   *  reachable: it wakes when opened). Asked each time, so the reach follows the reader to where they settle. */
  private nearest(): Entry | undefined {
    let best: Entry | undefined, least = Infinity;
    const { above, below } = HydrationOrder.IDLE_REACH;
    for (const e of this.queue) {
      if (e.released || !e.mark) continue;
      const d = this.away(e); if (d === Infinity) continue;
      const under = e.mark.getBoundingClientRect().top >= innerHeight;
      if (d > innerHeight * (under ? below : above)) continue;
      if (d < least || (d === least && best && e.seq < best.seq)) { best = e; least = d; }
    }
    return best;
  }
  /**
   * pass 21k: nothing is near the reader. After IDLE_AFTER ms of that, with the page settled and nobody working it, wake the nearest sleeping
   * part in an idle moment of the browser; IDLE_BURST of them, then a rest of IDLE_PAUSE ms. Whatever the reader does (a scroll, a touch, a key,
   * a part coming near) puts it off: pump() runs first and the sweep only ever gets the queue when it has nothing near to do.
   */
  private sweepSoon() {
    if (!HydrationOrder.IDLE || this.sweepT || this.busy || this.finished || this.everything || !this.io || !this.settled || typeof window === "undefined") return;
    const now = performance.now(); if (!this.calmSince) this.calmSince = now;
    const rest = this.burst >= HydrationOrder.IDLE_BURST ? HydrationOrder.IDLE_PAUSE : 0;
    const wait = Math.max(this.calmSince + HydrationOrder.IDLE_AFTER - now, rest, this.activeUntil + HydrationOrder.IDLE_QUIET - now, this.scrolledAt + HydrationOrder.IDLE_QUIET - now, 0);
    let off = () => {};
    const run = () => {
      this.sweepT = null;
      if (this.busy || this.finished || this.everything || !this.io) return;
      const t = performance.now();
      // not quiet (the reader is scrolling, flying, touching): try again when the page has been quiet for IDLE_QUIET ms
      if (this.flying || t < this.activeUntil + HydrationOrder.IDLE_QUIET || t < this.scrolledAt + HydrationOrder.IDLE_QUIET || document.visibilityState === "hidden" || document.readyState !== "complete") { this.sweepSoon(); return; }
      const e = this.nearest(); if (!e) return;
      if (rest) this.burst = 0;
      this.burst++; this.start(e);
    };
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (h: number) => void }).requestIdleCallback;
    const timer = setTimeout(() => {
      if (!ric) { run(); return; }
      const h = ric.call(window, run, { timeout: 4000 }); off = () => (window as unknown as { cancelIdleCallback?: (h: number) => void }).cancelIdleCallback?.(h);
    }, wait);
    this.sweepT = { stop: () => { clearTimeout(timer); off(); this.sweepT = null; } };
  }

  /** the parts not drawn yet (their server HTML still stands): print draws these from their views (react/hydrate.tsx) */
  waiting(): { mark: HTMLElement; view: () => React.ReactNode }[] {
    return [...this.entries.values()].filter((e) => !e.done && e.mark && e.view).sort((a, b) => a.seq - b.seq).map((e) => ({ mark: e.mark!, view: e.view! }));
  }
  /** start watching the reader: scrolling to a part, and touching one */
  watch(root: Element) {
    // if no marker ever comes (the page did not hydrate as planned), nothing may stay waiting for long
    this.root = root; this.started = performance.now(); setTimeout(() => this.kick(), 3050);
    try {
      // the reader comes near a part (or opens the tab it is in): the queue looks again
      const { above, below } = HydrationOrder.AHEAD;
      this.io = new IntersectionObserver((es) => {
        const seen = new Set(es.filter((x) => x.isIntersecting).map((x) => x.target)); if (!seen.size) { this.skipSoon(); return; }
        for (const e of this.entries.values()) if (e.show && (seen.has(e.part!) || seen.has(e.mark!))) e.show();
        this.kick();
      }, { rootMargin: `${above * 100}% 0px ${below * 100}% 0px` });
      for (const e of this.entries.values()) if (e.mark && !e.released) this.look(e);
    } catch { this.io = null; }
    const now = (ev: Event) => {
      const t = ev.target as Node | null;
      // a finger that lands on a page still scrolling fast is most likely the next swipe: a real tap also sends pointerup (a scroll never does)
      if (!t || this.flying && (ev.type === "touchstart" || ev.type === "pointerdown" && (ev as PointerEvent).pointerType === "touch")) return;
      // a press names what it pressed (pass 21k): a part that wakes, or is waking, may lay itself out again under the finger (a phone's
      // funnel draws taller slices than the server's), and the browser then sent the click to whatever sat there by then: 8 of 10 phone taps
      // on a sleeping funnel opened another slice. If the pressed control has moved by the click, the click goes to it.
      // (a pointerdown starts a press; its touchstart comes right after and is the same press; the mousedown a touch sends after the part has
      // moved lands on whatever is under the finger then, so it is not a press. Places are on the page, not the window: a scroll moves nothing.)
      if (ev.type === "pointerdown" || ev.type === "touchstart" && !(this.pressed && Date.now() - this.pressed.at < 300)) {
        const el = (t as Element).closest?.(PRESSABLE); this.pressed = el ? { el, at: Date.now(), r: pageRect(el) } : null;
      }
      const held = [...this.entries.values()].filter((e) => !e.released && (e.part ?? e.box)?.contains(t));
      if (!held.length) return;
      this.release(held[0]);
    };
    const click = (ev: Event) => {
      const p = this.pressed; this.pressed = null;
      if (!p || Date.now() - p.at > PRESS_MS || !p.el.isConnected) return;
      const now = (ev.target as Element | null)?.closest?.(PRESSABLE);
      if (now === p.el || !root.contains(p.el)) return;
      const r = pageRect(p.el); if (Math.abs(r.top - p.r.top) < 2 && Math.abs(r.left - p.r.left) < 2 && Math.abs(r.height - p.r.height) < 2 && Math.abs(r.width - p.r.width) < 2) return; // (nothing moved: the reader slid off it)
      ev.preventDefault(); ev.stopImmediatePropagation(); (p.el as HTMLElement).click();
    };
    // (on the window, which sees the click before React does at the root)
    const top = typeof window !== "undefined" && typeof window.addEventListener === "function" ? window : root;
    top.addEventListener("click", click, { capture: true }); this.off.push(() => top.removeEventListener("click", click, { capture: true } as EventListenerOptions));
    const cancel = () => { this.pressed = null; }; // (a press the browser took for a scroll is no tap)
    root.addEventListener("pointercancel", cancel, { capture: true, passive: true }); this.off.push(() => root.removeEventListener("pointercancel", cancel, { capture: true } as EventListenerOptions));
    for (const type of ["pointerdown", "touchstart", "pointerup", "mousedown", "click", "focusin", "keydown"]) {
      root.addEventListener(type, now, { capture: true, passive: true });
      this.off.push(() => root.removeEventListener(type, now, { capture: true } as EventListenerOptions));
    }
    if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
      // how fast does the page go? Faster than 1.5 windows a second nobody reads: what passes stays as it is until the page slows down
      // (it has slowed down when two looks 150 ms apart, each after a new frame, say so. A clock alone does not do: while one part's long task holds
      // the page no scroll event comes, the page seemed to stand still, and the next part woke up in the middle of the scroll)
      const fast = (dy: number, dt: number) => Math.abs(dy) / dt * 1000 > innerHeight * 1.5;
      const landed = () => requestAnimationFrame(() => { const y = window.scrollY, at = performance.now(); setTimeout(() => requestAnimationFrame(() => {
        if (fast(window.scrollY - y, performance.now() - at)) landed(); else { this.flying = false; this.kick(); }
      }), 150); });
      let y0 = window.scrollY, t0 = 0;
      const speed = () => { const y = window.scrollY, at = performance.now(), dt = at - t0; if (dt < 12) return; if (dt < 250 && !this.flying && fast(y - y0, dt)) { this.flying = true; landed(); } y0 = y; t0 = at; };
      window.addEventListener("scroll", speed, { passive: true }); this.off.push(() => window.removeEventListener("scroll", speed));
      const scrolled = () => { this.scrolledAt = performance.now(); };
      window.addEventListener("scroll", scrolled, { passive: true }); this.off.push(() => window.removeEventListener("scroll", scrolled));
      const all = () => this.all(); window.addEventListener("dh-wake-all", all); this.off.push(() => window.removeEventListener("dh-wake-all", all));
      // pass 21k, the safety of "hold, then show": a part the reader has seen for 3 s that is still not live shows the server's drawing
      if (typeof IntersectionObserver === "function") {
        const late = new Map<Element, ReturnType<typeof setTimeout>>();
        const seen = new IntersectionObserver((es) => { for (const x of es) {
          if (x.isIntersecting && !x.target.hasAttribute("data-dh-shown")) { if (!late.has(x.target)) late.set(x.target, setTimeout(() => { late.delete(x.target); if (!x.target.hasAttribute("data-dh-shown")) x.target.setAttribute("data-dh-shown", "late"); }, PART_LATE_MS)); }
          else { const t = late.get(x.target); if (t) { clearTimeout(t); late.delete(x.target); } }
        } });
        if (typeof root.querySelectorAll === "function") for (const fig of root.querySelectorAll("figure.part")) if (fig.querySelector(":scope > .dh-turn")) seen.observe(fig);
        this.off.push(() => { seen.disconnect(); for (const t of late.values()) clearTimeout(t); });
      }
      // a log line's "Show span" speaks to a trace that may be far away and still asleep: it wakes, and hears it again
      const span = (ev: Event) => {
        const asleep = [...this.entries.values()].filter((e) => !e.done && e.part && e.box?.dataset?.dhPart === "trace");
        let left = asleep.length;
        for (const e of asleep) { e.then = () => { e.then = undefined; if (!--left) document.dispatchEvent(new CustomEvent("dh-trace-focus", { detail: (ev as CustomEvent).detail })); }; this.release(e); }
      };
      document.addEventListener("dh-trace-focus", span); this.off.push(() => document.removeEventListener("dh-trace-focus", span));
      this.off.push(this.print());
    }
    // the reader is working the page: a mouse moving with no button down is not (it would hold the queue for anyone reading with a hand on the mouse)
    const active = (ev: Event) => { if (ev.type === "pointermove" && !(ev as PointerEvent).buttons) return; this.activeUntil = performance.now() + HydrationOrder.QUIET_MS; };
    for (const type of ["wheel", "touchstart", "touchmove", "pointerdown", "pointermove", "keydown", "scroll"]) {
      root.addEventListener(type, active, { capture: true, passive: true });
      this.off.push(() => root.removeEventListener(type, active, { capture: true } as EventListenerOptions));
    }
  }
  /** wake every part, wherever it is, one per task (a page that is recorded or checked whole). A page can also be asked by the event "dh-wake-all" on window */
  all() { this.everything = true; this.kick(); }
  /** stop watching; every part waiting is let go at once */
  stop() {
    if (this.skipping != null) clearTimeout(this.skipping);
    if (this.settling != null) clearTimeout(this.settling);
    this.sweepT?.stop();
    this.io?.disconnect(); this.io = null;
    for (const f of this.off) f();
    this.off = [];
    this.finished = true;
    if (this.pumpTimer != null) clearTimeout(this.pumpTimer);
    for (const e of this.entries.values()) this.release(e);
  }
}

export const TurnContext = createContext<HydrationOrder | null>(null);

/** the end of a waiting part's server HTML: the node after its Suspense comments, read while the part still waits */
function afterPart(mark: HTMLElement): { node: Node | null } | null {
  let n: Node | null = mark.nextSibling, depth = 0;
  if (n?.nodeType !== 8 || !(n as Comment).data.startsWith("$")) return null; // drawn in the browser only: there is no server HTML
  for (; n; n = n.nextSibling) {
    if (n.nodeType !== 8) continue;
    const d = (n as Comment).data;
    if (d.startsWith("$")) depth++;
    else if (d === "/$" && !--depth) return { node: n.nextSibling };
  }
  return null;
}

/**
 * A part that throws keeps the HTML it has on the page (pass 21j). Without this React removes the whole document around it: three
 * samples of the Format page went blank on a phone. The part's nodes are copied just before React takes them out and the copy is put
 * in their place: it can be read, and it does nothing. The rest of the document works on; the error still reaches the console
 * (React's onCaughtError). A new block in the part's place (a live editor) is tried afresh.
 */
type KeepProps = { of?: unknown; mark: React.RefObject<HTMLSpanElement>; end: React.RefObject<{ node: Node | null } | null>; onFail: () => void; children: React.ReactNode };
class KeepHtml extends React.Component<KeepProps, { failed: boolean; of: unknown }> {
  state = { failed: false, of: this.props.of };
  private kept: Node[] = [];
  static getDerivedStateFromError() { return { failed: true }; }
  static getDerivedStateFromProps(p: KeepProps, s: { of: unknown }) { return p.of === s.of ? null : { failed: false, of: p.of }; }
  getSnapshotBeforeUpdate(_: KeepProps, was: { failed: boolean }): Node[] | null {
    const mark = this.props.mark.current, end = this.props.end.current;
    if (was.failed || !this.state.failed || !mark || !end || (end.node && end.node.parentNode !== mark.parentNode)) return null;
    const copy: Node[] = [];
    for (let n = mark.nextSibling; n && n !== end.node; n = n.nextSibling) if (n.nodeType !== 8) copy.push(n.cloneNode(true));
    return copy;
  }
  componentDidUpdate(_: KeepProps, was: { failed: boolean }, copy: Node[] | null) {
    if (!was.failed && this.state.failed) { if (copy) { this.kept = copy; this.props.mark.current?.after(...copy); } this.props.onFail(); }
    else if (was.failed && !this.state.failed) this.drop();
  }
  componentWillUnmount() { this.drop(); }
  private drop() { for (const n of this.kept) n.parentNode?.removeChild(n); this.kept = []; }
  render() { return this.state.failed ? null : this.props.children; }
}

// the part itself: throws a promise until its turn comes (only while the page hydrates)
function Wait({ id, order, mark, children }: { id: string; order: HydrationOrder | null; mark: React.RefObject<HTMLSpanElement>; children: React.ReactNode }) {
  if (order) {
    const e = order.entry(id);
    if (!e.released) throw e.promise;
  }
  useEffect(() => { order?.drawn(id); mark.current?.removeAttribute("data-wait"); showPart(mark.current); }, [order, id, mark]);
  return <>{children}</>;
}

/**
 * Puts a part into the hydration queue (hydrateDocument). Everywhere else it draws the part at once. The marker is a
 * block with no height at the top of the part, so the queue can tell where on the page the part is. Its data-wait
 * also keeps table decoration off dehydrated server HTML when a host hydrates without the queue. `of` is the block drawn.
 */
export function Turn({ children, of }: { children: React.ReactNode; of?: unknown }) {
  const order = useContext(TurnContext), dh = useContext(DhContext);
  const id = useId();
  if (order) order.entry(id).view = () => <DhContext.Provider value={dh}>{children}</DhContext.Provider>;
  const ref = useRef<HTMLSpanElement>(null), end = useRef<{ node: Node | null } | null>(null);
  useEffect(() => {
    const m = ref.current; markLive(m);
    if (m && !end.current) end.current = afterPart(m);
    if (order && m) { order.attach(id, m, !!end.current); return () => order.detach(id); }
  }, [order, id]);
  return (
    <>
      <span className="dh-turn" ref={ref} aria-hidden="true" data-wait="" />
      <KeepHtml of={of} mark={ref} end={end} onFail={() => { order?.drawn(id); ref.current?.removeAttribute("data-wait"); ref.current?.closest?.("figure.part")?.setAttribute("data-dh-shown", "late"); }}>
        <Suspense fallback={null}><Wait id={id} order={order} mark={ref}>{children}</Wait></Suspense>
      </KeepHtml>
    </>
  );
}
