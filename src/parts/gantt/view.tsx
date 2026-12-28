import { SelectorRow } from "../kit/selector";
// The gantt part's view (format version 11): our own SVG and date code. Bars in the section's colour, progress as a
// darker fill, done bars faint with a tick, milestones as diamonds, `after` as thin right-angle arrows, a `today` line,
// steps (progress, done, move), the one popover on every bar, and Day, Week and Month buttons. On a phone the task
// names sit above their bars and the time scale scrolls sideways inside the part's own box. Static draws one step whole.
import React, { useMemo, useRef, useState } from "react";
import { Budget, partLimitsOf } from "../../core/budget";
import { Stepper, colBase, colInk, cx, stepKeys, useSteps, usePopover } from "../kit/view";
import { PopSlot } from "../kit/popover";
import { familyOf, textW } from "../kit/text";
import type { PartViewProps } from "../types";
import { scheduleGantt, spanText, type GanttSpec, type Sched } from "./part";
import { GANTT, layoutGantt, xOf, type Scale } from "./layout";
import { DAY, tickLabel } from "./time";
import { BAR_HALF, cutLine, planGantt } from "./route";

/** the part's own words (the renderer's shared words come from `ui`) */
const W = {
  day: "Day", week: "Week", month: "Month", scale: "Time scale", today: "Today", waitsFor: "Waits for", progress: "Progress", done: "Done", milestone: "Milestone",
  moved: "moved", critical: "On the longest chain", task: "Task", start: "Start", end: "End", cannot: "This gantt cannot be drawn:",
  hint: "Hover or tap a bar for its dates.", hintPhone: "↔ Swipe the chart to see all of it",
};
/** the room a gantt is laid out in before the first measure (the server's HTML) */
const FIRST_WIDTH = 760;
// a layout made while drawing pays from a budget of its own (a new one for each layout): the page's budget was charged
// when the page was parsed, and a render (every step click) must never spend it
const scratch = () => new Budget(partLimitsOf(), null, null, "the gantt part");
const SCALE_LIST: Scale[] = ["day", "week", "month"];

export default function GanttView({ data: spec, ui, static: stp, stage }: PartViewProps<GanttSpec>) {
  const host = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState<Scale | null>(null);
  const nSteps = spec.steps.length, st = useSteps(nSteps, stp, spec.steps), step = st.i;
  const pop = usePopover(host, ui.close);
  // the stage's width less the part's own border and padding (12 px each side on a phone, 16 px otherwise)
  const room = Math.max(240, (stage.width || FIRST_WIDTH) - (stage.width && stage.width < 600 ? 26 : 34));
  const failed = spec.errors.length > 0 || !spec.tasks.length;
  const bodyHeight = useMemo(() => {
    const tasks = spec.tasks.filter(task => task.appear <= Math.max(0, nSteps - 1));
    const sections = new Set(tasks.filter(task => spec.sections[task.section]).map(task => task.section));
    return GANTT.head + tasks.length * GANTT.row + sections.size * GANTT.section + 6;
  }, [spec, nSteps]);
  const sched = useMemo(() => (failed ? [] : scheduleGantt(spec, step)), [spec, step, failed]);
  const L = useMemo(() => (failed ? null : layoutGantt(spec, sched, room, scale, scratch())), [spec, sched, room, scale, failed]);
  if (!L) return <div className="gantt dh-pop-host"><div className="cw-error">{W.cannot} {spec.errors[0]?.msg ?? "it has no tasks"}</div></div>;
  const tz = spec.tz, phone = L.phone, X = (t: number) => xOf(L, t);
  const byId = new Map(sched.map((s) => [s.id, s]));
  const rowOf = new Map<string, number>();
  L.rows.forEach((r) => { if (r.kind === "task") rowOf.set(r.s.id, r.cy); });
  const labels = new Map(spec.tasks.map((t) => [t.id, t.label]));
  const labelOf = (id: string) => labels.get(id) ?? id;
  const colourOf = (s: Sched) => s.colour ?? familyOf(s.section);
  const dayLen = (s: Sched) => Math.max(1, Math.round((s.end - s.start) / DAY));
  const desc = (s: Sched) => {
    const x = spanText(s, tz);
    const lines: string[] = [];
    if (s.after.length) lines.push(`${W.waitsFor}: ${s.after.map(labelOf).join(", ")}`);
    if (!s.milestone) lines.push(s.done ? W.done : s.progress > 0 ? `${W.progress}: ${Math.round(s.progress)}%` : "");
    if (s.moved) lines.push(W.moved);
    if (s.critical) lines.push(W.critical);
    const rows: { label: string; value: string }[] = s.milestone ? [{ label: W.milestone, value: x.start }] : [{ label: W.start, value: x.start }, { label: W.end, value: x.end }, ...(x.whole ? [{ label: "Length", value: `${dayLen(s)} ${dayLen(s) === 1 ? "day" : "days"}` }] : [])];
    if (s.after.length) rows.push({ label: W.waitsFor, value: s.after.map(labelOf).join(", ") });
    if (!s.milestone && (s.done || s.progress > 0)) rows.push({ label: W.progress, value: s.done ? W.done : `${Math.round(s.progress)}%` });
    if (s.moved) rows.push({ label: W.moved.replace(/^./, (c) => c.toUpperCase()), value: "" });
    if (s.critical) rows.push({ label: W.critical, value: "" });
    const dot = colBase(colourOf(s));
    return { rows: rows.map((r) => ({ ...r, role: dot })), title: s.label, meta: s.milestone ? `${W.milestone} · ${x.start}` : `${x.start} → ${x.end}${x.whole ? ` · ${dayLen(s)} ${dayLen(s) === 1 ? "day" : "days"}` : ""}`, text: lines.filter(Boolean).join(" · ") };
  };
  const todayAt = spec.today !== undefined && spec.today >= L.min && spec.today <= L.max ? X(spec.today) : null;
  // the arrows (a side entry where the bar starts clear of what it waits for, else a drop onto the bar), and where a phone's names go so no
  // line crosses one (pass 20: no word on a line)
  const plan = planGantt(L, sched, todayAt, (label) => textW(label, 12), (s, wd) => (!phone && wd > 90 && Math.round(s.progress) > 0 && !s.done ? Math.ceil(textW(`${Math.round(s.progress)}%`, 12) * 1.08) : 0));
  const grid = (x: number, cls: string) => cutLine(x, GANTT.head - 6, L.totalH, plan.gaps).map(([y1, y2], q) => <line key={q} x1={x} x2={x} y1={y1} y2={y2} className={cls} />);
  return (
    <div className={cx("gantt dh-pop-host", phone && "is-phone")} ref={host} data-dh-static={st.sx.on || undefined} data-dh-motion={stage.motion === "off" ? "off" : undefined} tabIndex={nSteps > 1 ? 0 : undefined} onKeyDown={stepKeys(st, nSteps)}>
      {spec.title && <div className="gantt-title">{spec.title}</div>}
      {!st.sx.on && (
        <SelectorRow className="gantt-bar" data-dh-slot="scale-buttons" role="group" aria-label={W.scale}>
          {SCALE_LIST.map((s) => <button key={s} type="button" className="btn btn-s dh-control" aria-pressed={L.scale === s} onClick={() => setScale(s)}>{W[s]}</button>)}
        </SelectorRow>
      )}
      <div className="gantt-body" style={{ minHeight: (st.sx.on ? L.totalH : bodyHeight) + 1 }}>
        {!phone && (
          <div className="gantt-names" style={{ width: GANTT.namesW, paddingTop: GANTT.head }} aria-hidden="true">
            {L.rows.map((r, k) => r.kind === "section" ? <div key={k} className="gn-section" style={{ height: GANTT.section }}>{r.name}</div> : <div key={k} className="gn-task" style={{ height: GANTT.row }} title={r.s.label}><span>{r.s.label}</span></div>)}
          </div>
        )}
        <div className="gantt-scroll">
          <svg width={L.svgW} height={L.totalH} viewBox={`0 0 ${L.svgW} ${L.totalH}`} role="group" aria-label={spec.title || "Gantt"}>
            <g data-dh-slot="scale" className="gt-scale">
              {L.weekends.map((t) => <rect key={t} x={X(t)} y={GANTT.head} width={L.ppd} height={L.totalH - GANTT.head} className="gt-weekend" />)}
              {L.scale === "month" ? <>
                {L.weeks.map((w) => <g key={`w${w.t}`}>{grid(X(w.t), "gt-grid gt-minor")}{w.label && <text x={X(w.t) + 4} y={GANTT.head - 12} className="gt-tick gt-minor-t">{w.label}</text>}</g>)}
                {L.months.map((m, k) => <g key={m.t}>{k > 0 && grid(X(m.t), "gt-grid")}{m.label && <text x={X(m.t) + 4} y={GANTT.head - 12} className="gt-tick">{m.label}</text>}</g>)}
              </> : L.ticks.t.map((t, k) => <g key={t}>{grid(X(t), "gt-grid")}<text x={X(t) + 4} y={GANTT.head - 12} className="gt-tick">{tickLabel(t, L.labelUnit, tz, k === 0)}</text></g>)}
            </g>
            {L.rows.map((r, k) => r.kind === "section" && (
              <g key={`s${k}`} data-dh-slot="section"><rect x={0} y={r.y} width={L.svgW} height={GANTT.section} className="gt-sec-bg" />{phone && <text x={8} y={r.y + GANTT.section / 2} dominantBaseline="central" className="gt-sec-text">{r.name}</text>}</g>
            ))}
            {todayAt !== null && (
              <g data-dh-slot="today" className="gt-today"><line x1={todayAt} x2={todayAt} y1={GANTT.head - 4} y2={L.totalH} /><text x={todayAt + 4} y={GANTT.head + 12} className="gt-today-label">{W.today}</text></g>
            )}
            <g data-dh-slot="dependency" className="gt-deps">
              {plan.deps.map((d) => <g key={d.key}><path d={d.line.d} className="gt-dep" /><path d={d.line.head} className="gt-arrowhead" /></g>)}
            </g>
            {L.rows.map((r) => {
              if (r.kind !== "task") return null;
              const s = r.s, x = X(s.start), wd = Math.max(s.milestone ? 0 : 4, X(s.end) - x), cy = r.cy, c = colourOf(s), d = desc(s);
              const hitW = s.milestone ? 24 : Math.max(24, wd + 4);
              return (
                <g key={s.id} className={cx("gt-task", s.done && "is-done", s.critical && "is-critical", s.milestone && "is-milestone")} data-dh-slot="task" style={{ transform: `translate(${x}px, 0)` }}
                  role="button" tabIndex={0} aria-label={`${d.title}: ${d.meta}${d.text ? `. ${d.text}` : ""}`} {...pop.bind(`t${s.id}`, d)}>
                  {phone && (() => { const slot = plan.names.get(s.id); return slot ? <text x={slot.x - x} y={r.y + 12} textAnchor={slot.anchor} className="gt-name">{s.label}</text> : null; })()}
                  {s.milestone ? (
                    <path data-dh-slot="milestone" d={`M0,${cy - 10}L10,${cy}L0,${cy + 10}L-10,${cy}Z`} fill={colBase(c)} className="gt-diamond" />
                  ) : (
                    <>
                      <rect data-dh-slot="bar" x={0} y={cy - BAR_HALF} width={wd} height={GANTT.bar} rx={5} fill={colBase(c)} className="gt-barrect" style={{ width: wd }} />
                      {s.progress > 0 && <rect data-dh-slot="progress" x={0} y={cy - GANTT.bar / 2} width={(wd * Math.min(100, s.progress)) / 100} height={GANTT.bar} rx={5} className="gt-prog" style={{ width: (wd * Math.min(100, s.progress)) / 100 }} fill={colInk(c)} />}
                      {s.done && <path d={`M${Math.max(6, wd - 18)},${cy}l4,4l8,-8`} className="gt-tick-done" fill="none" />}
                    </>
                  )}
                  <rect x={s.milestone ? -12 : -(hitW - wd) / 2} y={cy - 14} width={hitW} height={28} fill="transparent" />
                  {!phone && wd > 90 && <text x={8} y={cy} dominantBaseline="central" className="gt-inbar">{Math.round(s.progress) > 0 && !s.done ? `${Math.round(s.progress)}%` : ""}</text>}
                </g>
              );
            })}
          </svg>
        </div>
      </div>
      {!st.sx.on && <PopSlot pop={pop} />}
      {!st.sx.on && <p className="gantt-hint">{phone ? W.hintPhone : W.hint}</p>}
      <Stepper n={nSteps} titles={spec.steps} st={st} ui={ui} />
      <details className="chart-table"><summary>{ui.table}</summary>
        <div className="table-wrap"><table><thead><tr><th>{W.task}</th><th>{W.start}</th><th>{W.end}</th><th>{W.waitsFor}</th></tr></thead>
          <tbody>{sched.map((s) => { const x = spanText(s, tz); return <tr key={s.id}><th>{s.label}{s.milestone ? ` (${W.milestone.toLowerCase()})` : s.done ? ` (${W.done.toLowerCase()})` : s.progress ? ` (${Math.round(s.progress)}%)` : ""}</th><td>{x.start}</td><td>{x.end}</td><td>{s.after.map(labelOf).join(", ")}</td></tr>; })}</tbody></table></div>
      </details>
      {pop.node}
    </div>
  );
}
