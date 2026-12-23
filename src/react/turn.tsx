// Hydration order (format version 10). A page with many parts used to hydrate every part at once, and an animation lays
// its scene out in the browser: on a slow phone the server's first drawing stayed for 12 to 15 seconds. Now what the
// reader sees comes first:
//   1. the parts on screen (and just below it), one per task, so the page paints between them;
//   2. the part the reader scrolls to jumps the queue;
//   3. then the rest, in page order, still one per task;
//   4. a part the reader touches, clicks, focuses or types in works at once (React replays the event once it is live);
//   5. pass 21d: while the reader is working the page (a wheel, a finger on the glass, a drag, a key, a scroll), the parts
//      off screen wait until 400 ms after the last of it: hydrating one is a long task (an animation lays out its scene),
//      and it made a map's zoom or pinch stutter while the rest of the page was still waking up. On-screen parts still go.
// How: each heavy part sits in a Suspense boundary that waits for its turn while the page hydrates. The server HTML of a
// waiting part stays as it is (React keeps it), so nothing flashes. Only hydrateDocument() turns this on; a page
// rendered on the server, rendered in the browser only, or hydrated by the host's own hydrateRoot is not delayed.
import React, { Suspense, createContext, useContext, useEffect, useId, useRef } from "react";
import { DhContext } from "./context";

/** view: the part as its Turn last drew it, with the page's settings (print draws a part still waiting from it) */
type Entry = { key: string; box: HTMLElement | null; mark: HTMLElement | null; released: boolean; done: boolean; promise: Promise<void>; resolve: () => void; seq: number; view?: () => React.ReactNode };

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
  /** the reader was working the page until this time (performance.now()); parts off screen wait until it has passed */
  private activeUntil = 0;
  static QUIET_MS = 400;

  /** the entry for one part (made when its Suspense boundary first renders) */
  entry(key: string): Entry {
    let e = this.entries.get(key);
    if (!e) {
      let resolve!: () => void;
      const promise = new Promise<void>((r) => { resolve = r; });
      e = { key, box: null, mark: null, released: this.finished, done: false, promise, resolve, seq: this.seq++ };
      if (this.finished) resolve();
      else this.queue.push(e);
      this.entries.set(key, e);
      // the queue starts when the markers are in the page (attach), not before: until then nothing can be placed
    }
    return e;
  }
  /** the part's marker is in the page: it can be placed on the screen */
  attach(key: string, mark: HTMLElement) {
    const e = this.entry(key);
    e.mark = mark; e.box = mark.parentElement;
    if (!e.done) mark.setAttribute?.("data-wait", ""); // table-more leaves the part's tables alone until it has hydrated
    if (this.io && !e.released) this.io.observe(mark);
    this.kick();
  }
  detach(key: string) { const e = this.entries.get(key); if (e?.mark && this.io) this.io.unobserve(e.mark); e?.mark?.removeAttribute?.("data-wait"); if (e) { e.mark = null; e.box = null; } }
  /** the part has drawn itself: the next one may go */
  drawn(key: string) { const e = this.entries.get(key); if (e && !e.done) { e.done = true; e.mark?.removeAttribute?.("data-wait"); if (this.current === e && this.wait) this.wait(); } }

  private wait: (() => void) | null = null;
  private current: Entry | null = null;
  private near(e: Entry) {
    if (!e.mark) return false;
    const r = e.mark.getBoundingClientRect();
    return r.bottom > -200 && r.top < innerHeight + 400;
  }
  private release(e: Entry) { if (!e.released) { e.released = true; e.resolve(); } this.queue = this.queue.filter((x) => x !== e); }
  private kick() { if (this.pumpTimer == null && !this.busy && !this.finished) this.pumpTimer = setTimeout(() => { this.pumpTimer = null; this.pump(); }, 0); }
  private next(): Entry | undefined {
    // on screen first, in page order; then the rest in page order
    const live = this.queue.filter((e) => !e.released).sort((a, b) => a.seq - b.seq);
    return live.find((e) => this.near(e)) ?? live[0];
  }
  private pump() {
    if (this.busy || this.finished) return;
    const e = this.next();
    if (!e) { if (this.entries.size) this.finished = true; return; }
    const now = performance.now();
    if (now < this.activeUntil && !this.near(e)) {
      if (this.pumpTimer == null) this.pumpTimer = setTimeout(() => { this.pumpTimer = null; this.pump(); }, this.activeUntil - now + 16);
      return;
    }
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

  /** the parts not drawn yet (their server HTML still stands): print draws these from their views (react/hydrate.tsx) */
  waiting(): { mark: HTMLElement; view: () => React.ReactNode }[] {
    return [...this.entries.values()].filter((e) => !e.done && e.mark && e.view).sort((a, b) => a.seq - b.seq).map((e) => ({ mark: e.mark!, view: e.view! }));
  }
  /** start watching the reader: scrolling to a part, and touching one */
  watch(root: Element) {
    // if no marker ever comes (the page did not hydrate as planned), nothing may stay waiting for long
    setTimeout(() => this.kick(), 3000);
    try {
      this.io = new IntersectionObserver((es) => {
        for (const x of es) {
          if (!x.isIntersecting) continue;
          const e = [...this.entries.values()].find((y) => y.mark === x.target);
          this.io?.unobserve(x.target);
          // a part the reader scrolls to jumps the queue
          if (e && !e.released) { this.queue = [e, ...this.queue.filter((y) => y !== e)]; e.seq = -1 - this.seq++; this.kick(); }
        }
      }, { rootMargin: "400px 0px 600px 0px" });
      for (const e of this.entries.values()) if (e.mark && !e.released) this.io.observe(e.mark);
    } catch { this.io = null; }
    const now = (ev: Event) => {
      const t = ev.target as Node | null;
      if (!t) return;
      for (const e of this.entries.values()) if (!e.released && e.box && e.box.contains(t)) { this.release(e); break; }
    };
    for (const type of ["pointerdown", "touchstart", "mousedown", "click", "focusin", "keydown"]) {
      root.addEventListener(type, now, { capture: true, passive: true });
      this.off.push(() => root.removeEventListener(type, now, { capture: true } as EventListenerOptions));
    }
    // the reader is working the page: a mouse moving with no button down is not (it would hold the queue for anyone reading with a hand on the mouse)
    const active = (ev: Event) => { if (ev.type === "pointermove" && !(ev as PointerEvent).buttons) return; this.activeUntil = performance.now() + HydrationOrder.QUIET_MS; };
    for (const type of ["wheel", "touchstart", "touchmove", "pointerdown", "pointermove", "keydown", "scroll"]) {
      root.addEventListener(type, active, { capture: true, passive: true });
      this.off.push(() => root.removeEventListener(type, active, { capture: true } as EventListenerOptions));
    }
  }
  /** stop watching; every part waiting is let go at once */
  stop() {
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
  useEffect(() => { order?.drawn(id); mark.current?.removeAttribute("data-wait"); }, [order, id, mark]);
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
    const m = ref.current;
    if (m && !end.current) end.current = afterPart(m);
    if (order && m) { order.attach(id, m); return () => order.detach(id); }
  }, [order, id]);
  return (
    <>
      <span className="dh-turn" ref={ref} aria-hidden="true" data-wait="" />
      <KeepHtml of={of} mark={ref} end={end} onFail={() => { order?.drawn(id); ref.current?.removeAttribute("data-wait"); }}>
        <Suspense fallback={null}><Wait id={id} order={order} mark={ref}>{children}</Wait></Suspense>
      </KeepHtml>
    </>
  );
}
