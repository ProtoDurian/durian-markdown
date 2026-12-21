// The sparkline in a sentence, drawn (format version 11): a line or bars the height of the text, as plain inline SVG with the
// numbers in its label. Hover, focus or tap shows the numbers in a small card that opens to the side that fits on screen.
import React, { useState } from "react";
import type { InlineViewProps } from "../inline";
import type { Spark } from "./inline";
import { cssWord } from "../../safety";
import { sparkGeometry, SPARK_H, SPARK_PAD, SPARK_W, type SparkGeo } from "./preset";

const W = SPARK_W, H = SPARK_H;
/** the geometry of one sparkline: pure (parts/spark/preset.ts, the chart core's sparkline preset), so the tests and the view read the same numbers */
export function sparkShapes(s: Spark): SparkGeo { return sparkGeometry(s.values, s.style, SPARK_W, SPARK_H, SPARK_PAD, { points: s.points, ref: s.ref, band: s.band }); }
/** the words a screen reader adds for the extras (nothing when there are none, so a plain sparkline's label is unchanged) */
const extraWords = (s: Spark): string => [s.ref !== undefined ? `reference ${s.ref}` : "", s.band ? `band ${s.band[0]} to ${s.band[1]}` : "", s.points?.includes("max") ? `highest ${Math.max(...s.values)}` : "", s.points?.includes("min") ? `lowest ${Math.min(...s.values)}` : ""].filter(Boolean).join(", ");
const colour = (c: string) => (c === "muted" ? "var(--faint)" : c === "acc" ? "var(--spark-ink)" : `var(--${cssWord(c, "spark-ink")})`);
const r1 = (n: number) => n.toFixed(1);

export default function SparkInline({ text, data }: InlineViewProps<Spark>) {
  const [side, setSide] = useState<"left" | "right">("left");
  // the card opens to the left or the right of the sparkline, so it never runs past the screen's edge
  const place = (e: React.SyntheticEvent<HTMLElement>) => { const r = e.currentTarget.getBoundingClientRect(); setSide(r.left > window.innerWidth / 2 ? "right" : "left"); };
  if (!data.values.length) return <>{text}</>;   // a wrong use stays as written (the page's problems say what is wrong)
  const list = data.values.join(", ");
  const sh = sparkShapes(data), col = colour(data.colour);
  return (
    <span className="spark" tabIndex={0} role="img" aria-label={`Trend: ${list}${extraWords(data) ? `. ${extraWords(data)}` : ""}`} data-vals={list} data-side={side} data-dh-slot="spark"
      onPointerEnter={place} onFocus={place} onPointerDown={place}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} aria-hidden="true" focusable="false">
        {sh.band && <rect x="0" y={r1(sh.band.y)} width={W} height={r1(sh.band.h)} fill={col} opacity="0.16" />}
        {sh.ref !== undefined && <line x1="0" x2={W} y1={r1(sh.ref)} y2={r1(sh.ref)} stroke="var(--faint)" strokeWidth="1" strokeDasharray="3 2" />}
        {data.style === "bar"
          ? sh.bars.map((b, i) => <rect key={i} x={r1(b.x)} y={r1(b.y)} width={r1(b.w)} height={r1(b.h)} rx="1" fill={col} {...(sh.hot && !sh.hot.includes(i) ? { opacity: "0.4" } : {})} />)
          : <><polyline points={sh.points} fill="none" stroke={col} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />{sh.last && <circle cx={r1(sh.last.x)} cy={r1(sh.last.y)} r="2.2" fill={col} />}{sh.dots?.map((d) => <circle key={d.kind} cx={r1(d.x)} cy={r1(d.y)} r="2.2" fill={col} />)}</>}
      </svg>
      <span className="spark-card" aria-hidden="true" data-dh-slot="spark-card">
        <span className="dh-pop-title is-muted">Trend, {data.values.length} values</span>
        <span className="dh-pop-rows">{[["Last", data.values[data.values.length - 1]], ["Low", Math.min(...data.values)], ["High", Math.max(...data.values)]].map(([k, v]) => <span key={String(k)} className="dh-pop-row"><i className="dh-pop-dot" style={{ background: col }} /><span className="dh-pop-lbl">{k}</span><b className="dh-pop-val">{String(v)}</b></span>)}</span>
        {data.values.length <= 14 && <span className="dh-pop-hint">{list}</span>}
      </span>
    </span>
  );
}
