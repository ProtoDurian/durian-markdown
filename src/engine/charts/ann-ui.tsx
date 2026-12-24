// The reader's annotation controls, shared by both chart part frames: the "Annotations" switch (design 4: on by default, the writer
// can start it off with `annotations-on: false`; off hides the drawn ones and their marks, the list stays) and the list ("Show the
// annotations as a list", kept; a note's number is the pin's). Owner: P7.
// A part frame calls `useAnnSwitch(has, annStart(spec.opts))`, puts `node` in its control row and sends `on` to the drawing as
// opts["annotations-on"] = "0" when it is false (core/read.ts chartOpts reads it).
import React, { useId, useState } from "react";
import { cssWord } from "../../safety";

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
export interface AnnItem { label: string; when?: string; text?: string; kind?: string; tone?: string }
/** `base`: how many annotations the drawing has before these (a box plot's, violin's or histogram's `marks:` come first), so a key line's
 *  `ann:<i>` is the id of its pin in the drawing.
 *  p21j `pins` (the drawing is under 560 px wide): every annotation is a numbered pin in the drawing and an entry of the "Notes:" key, in the
 *  drawing's order and with its number (`lead`: the `marks:` before them, `base` of them). */
export function AnnList({ anns, base = 0, pins = false, lead = [], said = {}, both = false, saidNarrow = {} }: { anns: AnnItem[]; base?: number; pins?: boolean; lead?: AnnItem[]; said?: Record<number, string>; both?: boolean; saidNarrow?: Record<number, string> }) {
  // p21k: until the drawing has measured its width (the server HTML and the first client render) BOTH keys are drawn and the part's own
  // width picks one by CSS (ann-ui.css: the container query at ANN_PIN_W), so the key's rows are in the HTML from the start and nothing moves
  // when the part wakes; once the width is known only the key in force stays
  // (the keys sit in a `dh-cbox` container whose width is the chart's: the same box before and after the width is known)
  if (!anns.length && !(both || pins ? lead.length : 0)) return null;
  if (both) return <div className="dh-cbox"><div className="dh-ann-wide"><AnnKey anns={anns} base={base} pins={false} lead={lead} said={{}} /></div><div className="dh-ann-narrow"><AnnKey anns={anns} base={base} pins lead={lead} said={saidNarrow} /></div></div>;
  return <div className="dh-cbox"><AnnKey anns={anns} base={base} pins={pins} lead={lead} said={said} /></div>;
}
function AnnKey({ anns, base, pins, lead, said }: { anns: AnnItem[]; base: number; pins: boolean; lead: AnnItem[]; said: Record<number, string> }) {
  const every = pins ? [...lead, ...anns] : anns;
  if (!every.length) return null;
  let n = 0;
  const notes = pins ? every.map((a, i) => ({ ...a, i, n: i + 1 })) : anns.flatMap((a, i) => a.kind === "note" ? [{ ...a, i, n: ++n }] : []);
  const id = (i: number) => (pins ? `ann:${i}` : `ann:${base + i}`);
  // (a pin's words are the laptop tag's own, "Team target · 20": `said`; a note's are its label and place)
  const heads = (a: AnnItem, i: number): string => (pins && said[i] ? said[i] : [a.label, a.when].filter(Boolean).join(" · "));
  const words = (a: AnnItem, i = 0) => (pins && said[i] ? [said[i], a.text] : [a.label, a.when, a.text]).filter(Boolean).join(". ");
  const pinStyle = (a: AnnItem) => a.tone ? { background: `var(--${cssWord(/^[1-8]$/.test(a.tone) ? `c${a.tone}` : a.tone, "chart-ann-pin")})` } : undefined;
  const row = (a: AnnItem, i: number) => <li key={i}>{a.kind === "note" || pins ? <button type="button" className="ca-key-line" data-note-id={id(i)} data-note-words={words(a, i)} aria-label={words(a, i)}><span className="ca-num ca-list-num" style={pinStyle(a)} aria-hidden="true">{notes.find((note) => note.i === i)?.n}</span>{pins && said[i] ? <strong>{said[i]}</strong> : <><strong>{a.label}</strong>{a.when ? ` · ${a.when}` : ""}</>}{a.text ? ` · ${a.text}` : ""}</button> : <><strong>{a.label}</strong>{a.when ? ` · ${a.when}` : ""}{a.text ? ` · ${a.text}` : ""}</>}</li>;
  return (
    <>
      {notes.length > 0 && <div className="chart-note-key"><strong>Notes:</strong><ul>{notes.map((a) => <li key={a.i}><button type="button" className="ca-key-line" data-note-id={id(a.i)} data-note-words={words(a, a.i)} aria-label={`Note ${a.n}: ${words(a, a.i)}`}><span className="ca-num" style={pinStyle(a)} aria-label={`Note ${a.n}`}>{a.n}</span><span>{heads(a, a.i)}{a.text ? ` · ${a.text}` : ""}</span></button></li>)}</ul></div>}
      <details className="chart-table chart-anns"><summary>{ANN_WORDS.annList}</summary><ul>{every.map(row)}</ul></details>
    </>
  );
}
