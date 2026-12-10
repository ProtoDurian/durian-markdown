// The reader's annotation controls, shared by both chart part frames: the "Annotations" switch (design 4: on by default, the writer
// can start it off with `annotations-on: false`; off hides the drawn ones and their marks, the list stays) and the list ("Show the
// annotations as a list", kept; a note's number is the pin's). Owner: P7.
// A part frame calls `useAnnSwitch(has, annStart(spec.opts))`, puts `node` in its control row and sends `on` to the drawing as
// opts["annotations-on"] = "0" when it is false (core/read.ts chartOpts reads it).
import React, { useId, useState } from "react";

export const ANN_WORDS = { annList: "Show the annotations as a list", annSwitch: "Annotations" };
export interface AnnSwitch { on: boolean; /** the switch for the chart's control row (null: none) */ node: React.ReactNode }
/** the writer's start: `annotations-on: false` reaches the drawing as opts["annotations-on"] = "0" */
export const annStart = (opts: Record<string, string> | undefined): boolean => opts?.["annotations-on"] !== "0";
/** The switch: a real checkbox with role switch (Space toggles, it is one tab stop, 44 px tall). `has` false: no switch at all. */
export function useAnnSwitch(has: boolean, start = true): AnnSwitch {
  const [on, setOn] = useState(start);
  const id = useId();
  if (!has) return { on: true, node: null };
  const node = (
    <div className="chart-ctl chart-ann-ctl" data-dh-slot="chart-ann-switch">
      <label className="cc cc-toggle" htmlFor={id}>
        <input id={id} type="checkbox" role="switch" checked={on} aria-checked={on} onChange={(e) => setOn(e.currentTarget.checked)} />
        <span className="cc-label">{ANN_WORDS.annSwitch}</span>
      </label>
    </div>
  );
  return { on, node };
}
export interface AnnItem { label: string; when?: string; text?: string; kind?: string }
export function AnnList({ anns }: { anns: AnnItem[] }) {
  if (!anns.length) return null;
  let n = 0;
  return (
    <details className="chart-table chart-anns"><summary>{ANN_WORDS.annList}</summary>
      <ul>{anns.map((a, i) => <li key={i}>{a.kind === "note" && <span className="ca-num" aria-label={`Note ${++n}`}>{n}</span>}<strong>{a.label}</strong> · {a.when}{a.text ? ` · ${a.text}` : ""}</li>)}</ul>
    </details>
  );
}
