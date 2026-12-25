// The flame part (DESIGN 4.8): a flame chart (a trace) or a flame graph (folded stacks), our own SVG (tools/flame.ts).
// Click or tap a frame to zoom it to the full width (a crumb row zooms back out); a search lights matching frames and says
// their share; hover, tap or focus shows name, self, total and share; arrow keys walk the frames.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { bandsOf, holdStyle } from "../../ui/hold";
import { fmtNum, pct, searchFrames, type FlameSpec } from "./part";
import { Budget, BudgetError, partLimitsOf } from "../../core/budget";
import type { PartViewProps, PartStage } from "../types";
import { familyOf } from "../kit/text";
import { colBase, colSoft, colInk, useSteps } from "../kit/view";
const colourVar = (c: string, variant?: string) => variant === "soft" ? colSoft(c) : variant === "ink" ? colInk(c) : colBase(c);
import { usePopover } from "../kit/view";
import { PopSlot } from "../kit/popover";
import { numberOrder } from "./order";
import { W11 } from "./words";
import type { Ui } from "../../ui/ui";

const hash = (s: string) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };
/** p21k: the drawing box's height at the box's width cw (what the woken part draws before the reader turns it): a phone's rows are 28 px, the down layout is as tall as its frames, across it is a row each */
export function flameHeightAt(spec: FlameSpec, cw: number): number {
  const phone = cw < 560, rowH = phone ? 28 : 24, deepest = Math.max(...spec.frames.map((f) => f.depth)), base = phone ? spec.phone : spec.orient;
  const down = base === "down" && (deepest + 1) * COL_MIN <= cw;
  return down ? Math.min(1200, Math.max(320, spec.frames.length * 24)) + 4 : (deepest + 1) * (rowH + 1) + 4;
}
export const flameBands = (spec: FlameSpec) => bandsOf((cw) => ({ a: flameHeightAt(spec, Math.max(240, cw)), b: 0 }));
const useIsoEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
const COL_MIN = 44; // down: a column is at least this wide (a thumb, and room for a label)
const CH = 7.2; // 12 px mono (IBM Plex Mono: 0.6 em), this wide a character; 6.9 left a word 1 px from its frame's edge, the edge across its last letter (pass 20)

/** the Turn button's own icon: an arrow that bends a quarter turn (not the circular arrow of a refresh). It shows where the chart will go: its tip points down when the button turns the chart to run down, across when it turns it back. */
function TurnIcon({ toDown }: { toDown: boolean }) {
  return <svg className="flame-turn-i" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><path d={toDown ? "M2 3h6a4 4 0 0 1 4 4v6M9 10l3 3 3-3" : "M3 2v6a4 4 0 0 0 4 4h6M10 9l3 3-3 3"} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

export function Flame({ spec, error, ui, stage, static: stp }: { spec: FlameSpec | null; error: string | null; ui: Ui; stage: PartStage; static?: string | false }) {
  const w = W11(ui);
  const host = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const width = Math.max(240, (stage.width || 760) - (stage.width > 0 && stage.width <= 600 ? 26 : 34));
  const still = useSteps(0, stp).sx.on;
  const [zoom, setZoom] = useState(-1); // the frame zoomed to; -1 is the whole
  const [q, setQ] = useState("");
  const [focus, setFocus] = useState(0);
  // the frames ease only once the first layout is settled: the page writes the wide layout and a phone turns it into the column one, and the
  // frames used to slide from one to the other, a wide frame over the words of the column (pass 20)
  const [armed, setArmed] = useState(false);
  useEffect(() => { let b = 0; const a = requestAnimationFrame(() => { b = requestAnimationFrame(() => setArmed(true)); }); return () => { cancelAnimationFrame(a); cancelAnimationFrame(b); }; }, []);
  const [turned, setTurned] = useState(false); // the reader's Turn button; kept nowhere, so a new page starts from the author's choice
  const pop = usePopover(host, ui.close);
  const selfFrames = useMemo(() => {
    if (!spec) return [];
    const budget = new Budget(partLimitsOf(), null, null, "the flame part");
    for (const f of spec.frames) budget.charge(8 + f.name.length, 2, f.name.length);
    return numberOrder(spec.frames, (f) => -f.self, budget).slice(0, 40);
  }, [spec]);
  const found = useMemo(() => {
    if (!spec || !q.trim()) return { ids: new Set<number>(), total: 0, err: "" };
    try { const r = searchFrames(spec, q, new Budget(partLimitsOf(), null, null, "the flame search")); return { ids: new Set(r.ids), total: r.total, err: "" }; }
    catch (e) { if (e instanceof BudgetError) return { ids: new Set<number>(), total: 0, err: w.tooMuch }; throw e; }
  }, [spec, q]);
  // p21k: the server writes the box's height by its width (hold.ts bands); the browser keeps it. (Zoomed or turned, the box follows the drawing as before.)
  const bands = useMemo(() => (typeof window === "undefined" && spec && !spec.errors.length && spec.frames.length ? holdStyle(flameBands(spec)) : undefined), [spec]);
  const [held, setHeld] = useState(false);
  useIsoEffect(() => { if (host.current?.querySelector("[data-dh-held]")) setHeld(true); }, []);
  if (!spec || spec.errors.length || !spec.frames.length) return <div className="flame" data-dh-static={still || undefined}><div className="cw-error">{w.cannot} {error || spec?.errors[0]?.msg || "No frames"}</div></div>;
  const phone = width < 560;
  const rowH = phone ? 28 : 24, gap = 1, pitch = rowH + gap;
  const base = phone ? spec.phone : spec.orient;
  const deepest = Math.max(...spec.frames.map((f) => f.depth));
  const canDown = (deepest + 1) * COL_MIN <= width; // a deep stack in a narrow box: its columns would be too thin to read, so it stays across
  const wanted = still || !turned ? base : base === "across" ? "down" : "across";
  const layout = wanted === "down" && !canDown ? "across" : wanted; // across: the axis runs left to right; down: top to bottom
  const vertical = layout === "down";
  const downH = Math.min(1200, Math.max(320, spec.frames.length * 24)) + 4; // the height down draws at (it does not depend on the width)
  // before the page is hydrated the width is not known (0): a phone-sized box holds the height down will need, so nothing moves under the reader's finger
  const svgW = width; // always the part's own width: the chart never scrolls sideways
  const activeZoom = still ? -1 : zoom;
  const z = activeZoom >= 0 ? spec.frames[zoom] : null;
  const lo = z ? z.start : spec.origin, hi = z ? z.end : spec.origin + spec.span;
  const chain: number[] = []; for (let p = activeZoom; p >= 0; p = spec.frames[p].parent) chain.unshift(p);
  const inZoom = (id: number) => { if (!z) return true; for (let p = id; p >= 0; p = spec.frames[p].parent) if (p === activeZoom) return true; return false; };
  const ancestor = (id: number) => chain.includes(id) && id !== activeZoom;
  const total = spec.roots.reduce((a, r) => a + spec.frames[r].total, 0);
  const visible = spec.frames.filter((f) => (inZoom(f.id) || ancestor(f.id)) && (ancestor(f.id) || (f.end > lo && f.start < hi)));
  const maxDepth = Math.max(...(vertical ? visible : spec.frames).map((f) => f.depth)); // down: only the columns the zoomed view needs
  const axisLen = vertical ? Math.min(1200, Math.max(320, spec.frames.length * 24)) : svgW; // down: the height the time (or share) axis gets
  const scale = axisLen / Math.max(1e-9, hi - lo);
  const height = vertical ? axisLen + 4 : (maxDepth + 1) * pitch + 4;
  const yOf = (depth: number) => (spec.dir === "down" ? depth * pitch + 2 : (maxDepth - depth) * pitch + 2);
  // down: a column per nesting level, the root on the left (read left to right, whatever dir= says), as wide as its longest name wants (a short name needs little), all together exactly the part's width
  const colX: number[] = [], colW: number[] = [];
  if (vertical) {
    const want = Array.from({ length: maxDepth + 1 }, () => 4);
    for (const f of visible) want[f.depth] = Math.max(want[f.depth], Math.min(18, f.name.length) + 2);
    const unit = svgW / want.reduce((a, b) => a + b, 0);
    let x = 0;
    for (let i = 0; i <= maxDepth; i++) { colX[i] = x; colW[i] = want[i] * unit; x += colW[i]; }
    // no column under COL_MIN: the short ones grow, the long ones give up the room (the sum stays the part's width)
    const short = colW.filter((c) => c < COL_MIN).length;
    if (short) {
      const room = svgW - COL_MIN * short, rest = colW.filter((c) => c >= COL_MIN).reduce((a, b) => a + b, 0);
      let x2 = 0;
      for (let i = 0; i <= maxDepth; i++) { colW[i] = colW[i] < COL_MIN ? COL_MIN : (colW[i] / rest) * room; colX[i] = x2; x2 += colW[i]; }
    }
  }
  const maxSelf = Math.max(1e-9, ...spec.frames.map((f) => f.self / Math.max(1e-9, f.total)));

  const fill = (f: (typeof spec.frames)[number]) => {
    if (spec.colour === "heat") return `color-mix(in oklab, var(--flame-heat-lo) ${Math.round(100 - (f.self / Math.max(1e-9, f.total) / maxSelf) * 100)}%, var(--flame-heat-hi))`;
    if (f.colour) return colourVar(f.colour, "soft");
    const g = f.name.includes(".") ? f.name.split(".")[0] : "";
    return g ? colourVar(familyOf(hash(g)), "soft") : "var(--flame-frame, var(--acc-softer))";
  };
  const edge = (f: (typeof spec.frames)[number]) => (spec.colour === "heat" ? "var(--line-2)" : f.colour ? colourVar(f.colour) : f.name.includes(".") ? colourVar(familyOf(hash(f.name.split(".")[0]))) : "var(--line-2)");
  const unit = spec.unit ? ` ${spec.unit}` : "";
  const key = (e: React.KeyboardEvent) => {
    const id = Number((e.target as Element).closest("[data-fid]")?.getAttribute("data-fid") ?? NaN);
    if (!Number.isFinite(id)) return;
    const f = spec.frames[id], sibs = f.parent < 0 ? spec.roots : spec.children[f.parent];
    const at = sibs.indexOf(id), dn = spec.dir === "down";
    // the arrows follow what the reader sees: along the axis to the next frame, across it to the parent or the first child
    const [back, fwd, up, down] = vertical ? ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"] : ["ArrowLeft", "ArrowRight", dn ? "ArrowUp" : "ArrowDown", dn ? "ArrowDown" : "ArrowUp"];
    let to = -1;
    if (e.key === fwd) to = sibs[Math.min(sibs.length - 1, at + 1)]; else if (e.key === back) to = sibs[Math.max(0, at - 1)];
    else if (e.key === up) to = f.parent >= 0 ? f.parent : id; else if (e.key === down) to = spec.children[id][0] ?? id;
    else if (e.key === "Enter" || e.key === " ") { setZoom(id); e.preventDefault(); return; }
    else if (e.key === "Escape" || e.key === "Backspace") { if (zoom >= 0 && !pop.openId) { setZoom(spec.frames[zoom].parent); e.preventDefault(); } return; }
    if (to >= 0) { e.preventDefault(); setFocus(to); requestAnimationFrame(() => (host.current?.querySelector(`[data-fid="${to}"]`) as HTMLElement | null)?.focus()); }
  };
  return (
    <div className={`flame dh-pop-host${phone ? " is-phone" : ""}${vertical ? " fl-down" : ""}${armed ? " is-armed" : ""}`} data-layout={layout} ref={host} data-dh-static={still || undefined}>
      {spec.title && <div className="chart-title">{spec.title}</div>}
      {!still && <div className="flame-bar">
        <nav className="flame-crumbs" data-dh-slot="crumbs" aria-label={w.zoomed}>
          <button type="button" className="flame-crumb" onClick={() => setZoom(-1)} aria-current={zoom < 0 ? "true" : undefined}>{w.root}</button>
          {chain.map((id) => <React.Fragment key={id}><span aria-hidden="true">›</span><button type="button" className="flame-crumb" onClick={() => setZoom(id)} aria-current={id === zoom ? "true" : undefined}>{spec.frames[id].name}</button></React.Fragment>)}
        </nav>
        <div className="flame-tools" data-dh-slot="tools">
          <label className="flame-search" data-dh-slot="search"><span className="sr-only">{w.search}</span>
            <input type="search" value={q} placeholder={w.search} onChange={(e) => setQ(e.currentTarget.value)} />
          </label>
          {canDown && <button type="button" className="flame-turn" data-dh-slot="turn" onClick={() => setTurned(!turned)} aria-label={vertical ? w.turnAcross : w.turnDown} title={vertical ? w.turnAcross : w.turnDown}><TurnIcon toDown={!vertical} /><span className="flame-turn-t">{w.turn}</span></button>}
        </div>
      </div>
      }
      {q.trim() && <p className="flame-found" aria-live="polite">{found.err || (found.ids.size === 1 ? w.matchOne : w.matches).replace("{n}", String(found.ids.size)).replace("{p}", String(pct(found.total, total)))}</p>}
      <div className="dh-cbox"><div className={`flame-box${(held || bands) && !turned ? " dh-hold" : ""}`} ref={box} suppressHydrationWarning style={bands} data-dh-held={bands ? "" : undefined}>
        <svg width={svgW} height={height} viewBox={`0 0 ${svgW} ${height}`} role="group" aria-label={spec.title || "Flame"} onKeyDown={still ? undefined : key}>
          {visible.map((f) => {
            const a0 = ancestor(f.id) ? 0 : Math.max(0, (f.start - lo) * scale), a1 = ancestor(f.id) ? axisLen : Math.min(axisLen, (f.end - lo) * scale), len = a1 - a0;
            if (len < 0.8) return null;
            const wd = vertical ? Math.max(1, colW[f.depth] - gap) : len, ht = vertical ? len : rowH, x0 = vertical ? colX[f.depth] : a0, y0 = vertical ? a0 : yOf(f.depth);
            const dim = ancestor(f.id) || (found.ids.size > 0 && !found.ids.has(f.id));
            const hit = found.ids.has(f.id);
            const dot = spec.colour === "heat" ? "var(--acc)" : f.colour ? colBase(f.colour) : f.name.includes(".") ? colBase(familyOf(hash(f.name.split(".")[0]))) : "var(--acc)";
            const d = { title: f.name, meta: `${w.self} ${fmtNum(f.self)}${unit} · ${w.total} ${fmtNum(f.total)}${unit} · ${pct(f.total, total)}%`, text: f.parent >= 0 ? `${pct(f.total, spec.frames[f.parent].total)}% ${w.of} ${spec.frames[f.parent].name}` : "",
              rows: [{ label: w.self, value: `${fmtNum(f.self)}${unit}` }, { label: w.total, value: `${fmtNum(f.total)}${unit}` }, { label: w.share, value: `${pct(f.total, total)}%` }, ...(f.parent >= 0 ? [{ label: `${w.of} ${spec.frames[f.parent].name}`.replace(/^./, (c) => c.toUpperCase()), value: `${pct(f.total, spec.frames[f.parent].total)}%` }] : [])].map((r) => ({ ...r, role: dot })) };
            // across: the words run along the bar, which is wd long and ht (a row) tall. down: the bar is a column, wd wide and ht long, and the words turn
            // with it (read top to bottom), so they run along its length instead of being cut at the column's width
            const run = vertical ? ht : wd, thick = vertical ? wd : ht;
            const room = Math.floor((run - 12) / CH); // 5 px in at the start, and as much clear at the end
            // (the words are centred across the frame by their own numbers, the baseline 0.35 em under the middle, not by dominant-baseline: WebKit
            // turns that differently on the rotated words of a column, and the word rode the frame's edge there). A column's word moves with the
            // frame's width by the same transition (its box grows over the first moments: the word sat at the frame's edge until it had grown)
            const label = room >= 3 && thick >= 14 ? (f.name.length > room ? f.name.slice(0, Math.max(1, room - 1)) + "…" : f.name) : "";
            return (
              <g key={f.id} data-fid={f.id} className={`fl-frame${dim ? " is-dim" : ""}${hit ? " is-hit" : ""}${f.id === zoom ? " is-zoomed" : ""}`} data-dh-slot="frame" role="button" tabIndex={still ? undefined : f.id === focus || (focus >= spec.frames.length && f.id === 0) ? 0 : -1}
                aria-label={`${d.title}: ${d.meta}`} style={{ transform: `translate(${x0}px, ${y0}px)` }} {...(still ? {} : pop.bind(`f${f.id}`, d))}
                onClick={still ? undefined : (e) => { setFocus(f.id); if (e.detail >= 0) setZoom(f.id); (pop.bind(`f${f.id}`, d) as any).onClick(e); }}>
                <rect width={wd} height={ht} rx={3} fill={fill(f)} stroke={edge(f)} strokeWidth={hit ? 2 : 1} style={{ width: wd, height: ht }} className="fl-rect" />
                {label && (vertical
                  ? <text x={5} y={4.2} style={{ transform: `translate(${wd / 2}px, 0px) rotate(90deg)` }} className="fl-label is-turned" data-dh-slot="frame-label">{label}</text>
                  : <text x={5} y={rowH / 2 + 4.2} className="fl-label" data-dh-slot="frame-label">{label}</text>)}
              </g>
            );
          })}
        </svg>
      </div></div>
      {!still && <PopSlot pop={pop} />}
      {!still && <p className="part-hint">{w.flameHint}</p>}
      <details className="chart-table"><summary>{ui.table}</summary>
        <div className="table-wrap"><table><thead><tr><th>Frame</th><th>{w.self}</th><th>{w.total}</th><th>{w.share}</th></tr></thead>
          <tbody>{selfFrames.map((f) => <tr key={f.id}><th>{f.name}</th><td>{fmtNum(f.self)}</td><td>{fmtNum(f.total)}</td><td>{pct(f.total, total)}%</td></tr>)}</tbody></table></div>
      </details>
      {!still && pop.node}
    </div>
  );
}

export default function FlameView({ data, ui, stage, static: stp }: PartViewProps<FlameSpec>) { return <Flame spec={data} error={null} ui={ui} stage={stage} static={stp} />; }
