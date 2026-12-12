// The marks over a chart: one real button per mark (a bar's category, a point, a slice, an annotation, a legend item), moved out of
// page.tsx for B25. Owner: P6. The legend (design 3) is its own group: ONE tab stop, the arrow keys walk its items, each item takes a 44 px
// tall tap area even when it is drawn small; the other marks are a second group with their own tab stop.
import React, { useEffect, useRef, useState } from "react";
import type { usePopover } from "../../parts/kit/popover";
import type { PMark } from "./build";
import { FIXED_FROM, SHOW_ALL } from "./core/legend";
import { TAP_PX as TAP } from "./xy/frame";

type Pop = ReturnType<typeof usePopover>;
/** the tap area of a legend item: 44 px tall (the hit-testing of design 3), counted from the middle of its drawn row */
export const TAP_PX = TAP;

/** how far a legend button's tap area reaches above and below its box: up to (44 - h) / 2, less where another item is (no two items share a tap) */
export function tapPads(keys: PMark[], room: number = Infinity): { up: number; down: number }[] {
  return keys.map((m) => {
    if ((m.series ?? 0) >= FIXED_FROM) return { up: 0, down: 0 }; // a fixed item (a size key, Up and Down) takes no tap area
    const want = Math.max(0, (TAP_PX - m.rect.h) / 2);
    // the chart's box clips a tap area (overflow hidden): a side that cannot reach lends its share to the other side
    const availUp = Math.max(0, m.rect.y), availDown = Math.max(0, room - (m.rect.y + m.rect.h));
    let up = Math.min(availUp, want + Math.max(0, want - availDown)), down = Math.min(availDown, want + Math.max(0, want - availUp));
    for (const o of keys) {
      if (o === m || (o.series ?? 0) >= FIXED_FROM || o.rect.x >= m.rect.x + m.rect.w - 0.5 || o.rect.x + o.rect.w <= m.rect.x + 0.5) continue; // not over or under it
      const above = m.rect.y - (o.rect.y + o.rect.h), below = o.rect.y - (m.rect.y + m.rect.h);
      if (above > -0.5) up = Math.min(up, Math.max(0, above / 2));
      if (below > -0.5) down = Math.min(down, Math.max(0, below / 2));
    }
    return { up, down };
  });
}

/** one real button over each mark: focus or hover opens its card, the arrow keys walk them (one tab stop), Esc closes (popover).
 *  A mark with a `hit` shape (a sunburst's arc) takes a tap only on that shape (clip-path), so a tap lands on the arc under the finger and not on the box of
 *  a neighbour; a mark with `help` (an arc too thin for a finger) also has a bigger shape under the others that passes a tap on to its button. */
export function Marks({ marks, pop, onMark, hidden }: { marks: PMark[]; pop: Pop; onMark?: (m: PMark) => boolean | void; hidden?: number[] }) {
  if (!marks.length) return null;
  const keys = marks.filter((m) => m.kind === "key"), rest = marks.filter((m) => m.kind !== "key");
  return (
    <div className="chart-marks" data-dh-slot="chart-marks">
      {keys.length > 0 && <Walk marks={keys} pop={pop} onMark={onMark} hidden={hidden} label="Legend" slot="chart-legend" />}
      {rest.length > 0 && <Walk marks={rest} pop={pop} onMark={onMark} hidden={hidden} label="Chart" slot="chart-marks-data" />}
    </div>
  );
}

function Walk({ marks, pop, onMark, hidden, label, slot }: { marks: PMark[]; pop: Pop; onMark?: (m: PMark) => boolean | void; hidden?: number[]; label: string; slot: string }) {
  const [cur, setCur] = useState(0);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  // the arrow keys walk the marks that are not skipped; a skipped mark (a tree's "up" centre) is reached by a tap only (the path above is the keyboard way up)
  const walk = marks.flatMap((m, i) => (m.skip ? [] : [i]));
  const to = (j: number) => { setCur(j); refs.current[j]?.focus(); };
  const move = (i: number, d: number) => { const k = walk.indexOf(i); if (walk.length) to(walk[Math.max(0, Math.min(walk.length - 1, (k < 0 ? 0 : k) + d))]); };
  const first = walk[0] ?? 0;
  const at = Math.min(cur, marks.length - 1);
  const clip = (hit?: string): React.CSSProperties | undefined => (hit ? { clipPath: `path('${hit}')` } : undefined);
  const box = useRef<HTMLDivElement>(null), [room, setRoom] = useState(Infinity);
  useEffect(() => { const p = box.current?.parentElement; if (p && label === "Legend") setRoom(p.clientHeight); }, [label, marks]);
  const pads = label === "Legend" ? tapPads(marks, room) : null;
  return (
    <div role="group" aria-label={label} data-dh-slot={slot} className="chart-marks-group" ref={box}>
      {marks.map((m, i) => {
        const key = m.kind === "key", data = { title: m.title, meta: m.meta, text: m.text }, all = key && m.series === SHOW_ALL;
        const bound = key ? {} : pop.bind(m.key, data);
        const pad = pads?.[i];
        return (
          <React.Fragment key={m.key}>
            {m.help && <span className="chart-mark-help" aria-hidden="true" data-pop-id={m.key} data-help={m.key} style={{ left: m.help.rect.x, top: m.help.rect.y, width: m.help.rect.w, height: m.help.rect.h, zIndex: 2, ...clip(m.help.hit) }} onClick={() => refs.current[i]?.click()} />}
            <button type="button" ref={(el) => { refs.current[i] = el; }} className={`chart-mark chart-mark-${m.kind}${all ? " chart-mark-all" : ""}${m.hit ? " chart-mark-shaped" : ""}`} data-hit={m.key}
              style={{ left: m.rect.x, top: m.rect.y, width: m.rect.w, height: m.rect.h, ...(m.hit ? { zIndex: m.help ? 3 : 1 } : null), ...(pad ? ({ "--tap-up": `${pad.up}px`, "--tap-down": `${pad.down}px` } as React.CSSProperties) : null), ...clip(m.hit) }} tabIndex={!m.skip && i === (walk.includes(at) ? at : first) ? 0 : -1}
              aria-label={key ? m.title : [m.title, m.meta, m.text].filter(Boolean).join(". ")} aria-pressed={key && !all && (m.series ?? 0) < FIXED_FROM ? !hidden?.includes(m.series ?? -1) : undefined}
              {...(bound as object)}
              onFocus={(e) => { setCur(i); (bound as any).onFocus?.(e); }}
              onClick={(e) => { if (onMark?.(m)) return; (bound as any).onClick?.(e); }}
              onKeyDown={(e) => {
                const k = e.key;
                if (k === "ArrowRight" || k === "ArrowDown") { e.preventDefault(); move(i, 1); }
                else if (k === "ArrowLeft" || k === "ArrowUp") { e.preventDefault(); move(i, -1); }
                else if (k === "Home") { e.preventDefault(); to(first); } else if (k === "End") { e.preventDefault(); to(walk[walk.length - 1] ?? i); }
              }} />
          </React.Fragment>
        );
      })}
    </div>
  );
}
