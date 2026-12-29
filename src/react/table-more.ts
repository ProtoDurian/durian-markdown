// Tables wider than their box (0.7.0-rc.3, the owner's bullet E: the widest table lost its last columns at 1680 with
// nothing to say there was more). Every `.table-wrap` inside a document scrolls sideways already (base.css); this marks
// the side that has more of the table (`data-more` "l", "r" or "lr": base.css fades that edge out) and adds one line
// under a table that scrolls ("↔ Swipe the table to see all of it"). Both follow the scroll and any change of size.
// The line is out of the flow (base.css), so adding it never moves the page. No markup and no inline style text is
// written: the line is a plain element with textContent, placed with a CSSOM transform (strict CSP and Trusted Types).
import { useEffect, type RefObject } from "react";
import { roomOf, docRoomJob, FRAME_INSET } from "../ui/frame-box";
import { nextFrame, onSize, onWindow, runJobs, setMore, setVar, type Job } from "../ui/measure";

/** which sides of a box hold more than it shows: "l", "r", "lr" or "" */
export function moreSides(scrollLeft: number, clientWidth: number, scrollWidth: number): string {
  const wide = scrollWidth > clientWidth + 2;
  return (wide && scrollLeft > 2 ? "l" : "") + (wide && scrollLeft + clientWidth < scrollWidth - 2 ? "r" : "");
}

/**
 * A table box inside a part that has not hydrated yet: its marker (`.dh-turn[data-wait]`, set by the hydration queue
 * until the part has drawn itself) is the nearest one before it, going up the tree. Marking such a table would add
 * `data-more` and a line to server HTML React is still to adopt, and React warns about the extra attributes.
 */
export function waiting(w: Element): boolean {
  for (let n: Element | null = w; n; n = n.parentElement) {
    for (let s = n.previousElementSibling; s; s = s.previousElementSibling) if (s.classList.contains("dh-turn")) return s.hasAttribute("data-wait");
  }
  return false;
}

/**
 * A wide table grows past its column, centred on it (dh.css). Inside a framed box it grows only as far as the frame's
 * inside (pass 21i: 3 px out of the Format page's pane at 412): --dh-room-max, twice the nearer side's room from the
 * column's middle. With no frame the property is removed and the page's cap holds, as before. Run on a resize of the
 * window and when parts add tables, never from the ResizeObserver (setting it there resizes what it watches: a loop).
 */
const roomJob = (w: HTMLElement, then: Job): Job => () => {
  const col = w.parentElement, room = col ? roomOf(w) : null;
  if (!col || !room?.framed) return () => { setVar(w, "--dh-room-max", null); return then; };
  const r = col.getBoundingClientRect(), mid = (r.left + r.right) / 2;
  const max = `${Math.max(0, Math.floor(2 * Math.min(mid - room.left, room.right - mid) - 2 * FRAME_INSET))}px`;
  return () => { setVar(w, "--dh-room-max", max); return then; };
};

/** how far each swipe line is moved from its own place (its transform), so its place can be read without taking the transform off */
const moved = new WeakMap<Element, number>();
const lineOf = (w: HTMLElement) => { const next = w.nextElementSibling as HTMLElement | null; return next?.classList.contains("table-more") ? next : null; };
const placeLine = (w: HTMLElement): Job => () => {
  const line = lineOf(w); if (!line) return;
  const was = moved.get(line) ?? 0, y = Math.round(w.getBoundingClientRect().bottom + 1 - (line.getBoundingClientRect().top - was));
  return () => { if (y !== was || !line.style.transform) { moved.set(line, y); line.style.transform = `translateY(${y}px)`; } };
};
/** mark one table box: its faded sides, and the swipe line under it while it scrolls */
const markJob = (w: HTMLElement, hint: string): Job => () => {
  const wide = w.scrollWidth > w.clientWidth + 2, sides = moreSides(w.scrollLeft, w.clientWidth, w.scrollWidth);
  return () => {
    setMore(w, sides);
    const line = lineOf(w);
    if (!wide) { line?.remove(); return; }
    if (!line) { const p = w.ownerDocument.createElement("p"); p.className = "table-more"; p.textContent = hint; w.after(p); }
    return placeLine(w);
  };
};
export const markTable = (w: HTMLElement, hint: string): void => runJobs([markJob(w, hint)]);

/** several jobs as one: their reads together, then their writes, then what those ask for */
const all = (jobs: Job[]): (() => Job | void) | void => {
  const writes = jobs.map((j) => j()).filter((w): w is () => Job | void => typeof w === "function");
  if (writes.length) return () => { const next = writes.map((w) => w()).filter((j): j is Job => typeof j === "function"); if (next.length) return () => all(next); };
};
/** in a closed <details> (a chart's "Show the numbers"): nobody sees it, and to measure it the browser lays its hidden content out, one box at a time */
const closed = (w: Element) => !!w.closest("details:not([open])");
/** does this change of the page concern a table? (a playing animation adds and removes marks many times a second: its document's tables are not measured for that) */
const aboutTables = (r: MutationRecord) => r.type === "attributes" || !!(r.target as Element).closest?.(".table-wrap")
  || [...r.addedNodes].some((n) => n.nodeType === 1 && ((n as Element).matches(".table-wrap") || !!(n as Element).querySelector(".table-wrap")));

const NEAR = 1000;
const inReach = (w: HTMLElement): boolean => {
  const r = w.getBoundingClientRect(), height = w.ownerDocument.defaultView?.innerHeight ?? 0;
  return r.bottom >= -NEAR && r.top <= height + NEAR;
};
type NearTables = { watch(w: HTMLElement, job: Job): () => void };
const nearTables = new WeakMap<Document, NearTables>();
/** One near-view observer per page. Scroll is also checked before animation-frame callbacks: a jump must not paint an unmarked table. */
function nearQueue(doc: Document): NearTables {
  const existing = nearTables.get(doc); if (existing) return existing;
  const win = doc.defaultView!, pending = new Map<HTMLElement, Set<Job>>();
  const remove = (w: HTMLElement) => { pending.delete(w); io.unobserve(w); if (!pending.size) win.removeEventListener("scroll", scroll, true); };
  const wake = (tables: HTMLElement[]) => {
    const jobs: Job[] = [];
    for (const w of tables) {
      if (!w.isConnected) { remove(w); continue; }
      if (waiting(w) || closed(w)) continue;
      jobs.push(...pending.get(w) ?? []); remove(w);
    }
    runJobs(jobs);
  };
  const scroll = () => { const ready = [...pending.keys()].filter((w) => !w.isConnected || (!waiting(w) && !closed(w) && inReach(w))); wake(ready); };
  const io = new win.IntersectionObserver((entries) => wake(entries.filter(e => e.isIntersecting).map(e => e.target as HTMLElement)), { rootMargin: `${NEAR}px` });
  const queue: NearTables = { watch(w, job) {
    let jobs = pending.get(w);
    if (!jobs) { if (!pending.size) win.addEventListener("scroll", scroll, { capture: true, passive: true }); pending.set(w, jobs = new Set()); io.observe(w); }
    jobs.add(job);
    return () => { const set = pending.get(w); if (set?.delete(job) && !set.size) remove(w); };
  } };
  nearTables.set(doc, queue); return queue;
}

/** keep every table box under `root` marked: on scroll, on resize, and when parts add or grow tables */
export function useTableMore(root: RefObject<HTMLElement | null>, hint: string): void {
  useEffect(() => {
    const el = root.current, win = el?.ownerDocument.defaultView;
    if (!el || !win) return;
    type Table = { active: boolean; offs: (() => void)[]; offNear?: () => void; mark: Job; start: Job };
    const tables = new Map<HTMLElement, Table>(), offs: (() => void)[] = [];
    let disposed = false;
    const forget = (table: Table) => { table.offNear?.(); table.offs.forEach(f => f()); };
    // every document's tables are measured together (ui/measure.ts): each step below reads, or writes, for all of them
    const run: Job = () => {
      const fits: Job[] = [];
      el.querySelectorAll<HTMLElement>(".table-wrap").forEach((w) => {
        let table = tables.get(w);
        if (!table) {
          const mark = markJob(w, hint);
          const fresh: Table = { active: false, offs: [], mark, start: () => {
            if (disposed || !el.contains(w) || waiting(w) || closed(w)) return;
            fresh.offNear?.(); fresh.offNear = undefined;
            if (!fresh.active) {
              fresh.active = true;
              const sized: Job = () => (disposed || !el.contains(w) || waiting(w) || closed(w) ? undefined : mark());
              const on = () => runJobs([sized]); w.addEventListener("scroll", on, { passive: true }); fresh.offs.push(() => w.removeEventListener("scroll", on));
              fresh.offs.push(onSize(w, sized)); const t = w.querySelector("table"); if (t) fresh.offs.push(onSize(t, sized));
            }
            return roomJob(w, mark)();
          } };
          tables.set(w, table = fresh);
        }
        if (waiting(w) || closed(w)) return;
        if (table.active) fits.push(roomJob(w, table.mark));
        else if (typeof win.IntersectionObserver !== "function" || inReach(w)) fits.push(table.start);
        else if (!table.offNear) table.offNear = nearQueue(el.ownerDocument).watch(w, table.start);
      });
      for (const [w, table] of tables) if (!el.contains(w)) { forget(table); tables.delete(w); }
      return all(fits);
    };
    // Only .scn consumes the document's bleed-room variables. Ordinary replies do not need ancestor style walks.
    const room = docRoomJob(el.closest<HTMLElement>(".dh-doc") ?? el);
    let hasScene = false;
    const fit: Job = () => { hasScene = !!el.querySelector(".scn"); return hasScene ? room() : undefined; };
    const mo = typeof win.MutationObserver === "function" ? new win.MutationObserver((rs) => {
      if (rs.some(aboutTables)) nextFrame(run);
      if (!hasScene && rs.some(r => [...r.addedNodes].some(n => n.nodeType === 1 && ((n as Element).matches(".scn") || !!(n as Element).querySelector(".scn"))))) nextFrame(fit);
    }) : null;
    mo?.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-wait"] }); // a part that has drawn itself: its tables come next
    const opened = () => { nextFrame(run); }; el.addEventListener("toggle", opened, true); offs.push(() => el.removeEventListener("toggle", opened, true)); // the page may have changed its width while it was closed
    offs.push(onWindow(run), nextFrame(run));
    // pass 21i: the room of the document's edge-to-edge parts before they hydrate (frame-box.ts)
    offs.push(nextFrame(fit), onWindow(fit));
    return () => { disposed = true; mo?.disconnect(); offs.forEach((f) => f()); tables.forEach(forget); el.querySelectorAll(".table-more").forEach((p) => p.remove()); };
  }, [root, hint]);
}
