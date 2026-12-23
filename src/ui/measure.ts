// Measuring without making the browser lay the page out again and again (pass 21j).
// A part that writes a style and then reads a size makes the browser lay out the page at once. One part doing so is nothing; on a
// page of 200 parts each read came after another part's write, so one fold of a phone laid the page out over a thousand times (tasks
// of 9 to 20 seconds on a slow phone). Here every part's READS run first, all together, and every WRITE after them: one layout.
//
// A job reads, and returns its write (or nothing). A write may return one more job, for the few that must read what they wrote; those
// run together too, after all the writes. The page has one ResizeObserver, one IntersectionObserver and one listener for the window.

export type Write = () => Job | void;
export type Job = () => Write | void;

// one part's error must not stop the others: it is thrown again on its own, so the console still has it
const safe = <T>(f: () => T): T | undefined => { try { return f(); } catch (e) { queueMicrotask(() => { throw e; }); return undefined; } };

/** run the jobs now: all the reads, then all the writes */
export function runJobs(jobs: Iterable<Job>): void {
  let now = [...jobs];
  for (let round = 0; now.length && round < 4; round++) {
    const writes = now.map(safe).filter((w): w is Write => typeof w === "function");
    now = writes.map(safe).filter((j): j is Job => typeof j === "function");
  }
}

let queued = new Set<Job>(), frame = 0;
/** run the job in the next frame, together with every other job asked for before it; asked twice, it runs once */
export function nextFrame(job: Job): () => void {
  queued.add(job);
  if (!frame) frame = requestAnimationFrame(() => { frame = 0; const jobs = queued; queued = new Set(); runJobs(jobs); });
  return () => { queued.delete(job); };
}

const NOTHING = () => {};
type Observer = { observe(el: Element): void; unobserve(el: Element): void };
/** one observer for the page: element -> the jobs to run when it reports */
function shared(make: (hit: (els: Iterable<Element>) => void) => Observer | null): (el: Element, job: Job) => () => void {
  const jobs = new Map<Element, Set<Job>>(); let io: Observer | null | undefined;
  const hit = (els: Iterable<Element>) => { const run = new Set<Job>(); for (const el of els) for (const j of jobs.get(el) ?? []) run.add(j); runJobs(run); };
  return (el, job) => {
    if (io === undefined) io = make(hit);
    if (!io) return NOTHING;
    const set = jobs.get(el);
    if (set) { set.add(job); if (set.size > 1) nextFrame(job); } // (the browser reports a watched element's first size only once)
    else { jobs.set(el, new Set([job])); io.observe(el); }
    return () => { const s = jobs.get(el); if (!s?.delete(job)) return; if (!s.size) { jobs.delete(el); io!.unobserve(el); } };
  };
}
/** run the job when the element's size changes (and once at the start, as a ResizeObserver does) */
export const onSize = shared((hit) => typeof ResizeObserver === "function" ? new ResizeObserver((es) => hit(new Set(es.map((e) => e.target)))) : null);
/** run the job when the element comes into the window or leaves it (and once at the start) */
export const onSight = shared((hit) => typeof IntersectionObserver === "function" ? new IntersectionObserver((es) => hit(new Set(es.map((e) => e.target)))) : null);

const windowJobs = new Set<Job>(), resized = () => runJobs(windowJobs);
/** run the job when the window's size changes */
export function onWindow(job: Job): () => void {
  if (typeof window === "undefined") return NOTHING;
  if (!windowJobs.size) window.addEventListener("resize", resized);
  windowJobs.add(job);
  return () => { windowJobs.delete(job); if (!windowJobs.size) window.removeEventListener("resize", resized); };
}

/** set a custom property only when it changes: the same value written again still costs the browser a style pass */
export function setVar(el: HTMLElement, name: string, value: string | null): void {
  if (el.style.getPropertyValue(name) === (value ?? "")) return;
  if (value == null) el.style.removeProperty(name); else el.style.setProperty(name, value);
}
/** the same for data-more, the mark of a box that scrolls sideways */
export function setMore(el: HTMLElement, sides: string): void {
  if ((el.dataset.more ?? "") === sides) return;
  if (sides) el.dataset.more = sides; else delete el.dataset.more;
}
