// The chart framework's contract (B25, CHARTS-DESIGN.md section 2): a chart is
//   coordinate system + scales + layers + legend + annotations + steps/controls + theme.
// Every type a preset lane builds against is here. Owner: lane core. After "core READY" this file changes only through the lead
// (a lane that needs a new field asks: `fy send mildred --kind blocker`). Read ./CONTRACT.md first.
import type { ChartCtx, ChartSpec, Font, Prim, Rect } from "../../types";
import type { CartesianIn } from "./cartesian";

// ------------------------------------------------------------------ names
/** the four coordinate systems (design 2a) */
export type CoordName = "cartesian" | "polar" | "partition" | "calendar";
/** every chart type is a preset: a layer kind plus default options (design 2). The ```chart `kind:` words and the animation kinds. */
export const PRESET_NAMES = [
  "bar", "line", "area", "scatter", "bubble", "candlestick", "heatmap",             // P1 (heatmap: P2)
  "histogram", "boxplot", "violin", "waterfall",                                      // P2
  "sparkline", "stagebars", "dots", "spans",                                          // P3
  "pie", "doughnut", "polar", "radar", "sunburst",                                    // P4
  "treemap", "funnel", "units", "calendar",                                           // P5
] as const;
export type PresetName = (typeof PRESET_NAMES)[number];
export type AxisId = "y" | "y2";

// ------------------------------------------------------------------ data model (one table per layer)
/** One row of a layer's table: named fields, each optional; a preset says which it reads (design 2: category, time, value,
 *  open/high/low/close, low/high, size, raw values, tree node). `id` is the row's stable key part (a category's keyOf, a point's
 *  index, a node id): it is what `L<layer>:<kind>:<row>` keys are made of, so a step that changes a number glides. */
export interface Row {
  id: string;
  cat?: string;            // a category (band scale)
  t?: number;              // a time in ms (time scale)
  x?: number;              // a number on x (scatter, histogram bin start)
  v?: number;              // the value (NaN = no value)
  lo?: number; hi?: number; // a range (floating bar, band, bin end)
  ohlc?: [number, number, number, number]; // candle: open, high, low, close
  size?: number;           // bubble size
  raw?: number[];          // raw values (box plot, violin)
  node?: { id: number; parent: number; name: string; depth: number }; // a tree node (treemap, sunburst)
}
/** a series of a layer: its rows plus how it is drawn. `i` is the chart-wide series index (legend, `hidden`, `values[i]`). */
export interface SeriesData {
  i: number; name: string; role: string; axis: AxisId; hidden: boolean;
  line: "solid" | "dashed" | "dotted"; marker: string;
  rows: Row[];
}

// ------------------------------------------------------------------ scales (one set per chart, shared by all layers)
export type ScaleKind = "band" | "time" | "linear" | "log" | "colour";
/** categories: i -> the band's centre, 0..1 along the axis; `size` is one band's width (0..1) */
export interface BandScale { kind: "band"; domain: string[]; at(i: number): number; size: number }
/** time in ms -> 0..1 */
export interface TimeScale { kind: "time"; lo: number; hi: number; tz: string; at(t: number): number }
/** numbers -> 0..1 (0 = lo); the same shape as ../axis.ts Scale (linearScale, logScale make them) */
export interface ValueScale { kind: "linear" | "log"; lo: number; hi: number; log: boolean; ticks: number[]; at(v: number): number }
/** a colour ramp (heatmap, calendar, choropleth later): a value -> one of `steps` classes; a key, never legend buttons */
export interface ColourScale { kind: "colour"; lo: number; hi: number; diverge?: number; steps: number; at(v: number): number; cls(v: number): string }
export type AnyScale = BandScale | TimeScale | ValueScale | ColourScale;

// ------------------------------------------------------------------ coordinate systems
/** What every coordinate system's frame gives: the plot's rect and the decor it draws once (axes, grid, rings), keys fixed. */
export interface CoordFrame { coord: CoordName; plot: Rect; decor: Prim[] }
/** cartesian (implemented: ./cartesian.ts). Same fields as ../xy/frame.ts Frame, so every xy drawing helper takes it. */
export interface CartesianFrame extends CoordFrame {
  coord: "cartesian";
  /** p19 wf: a row (px) the frame needs over its plot (a waterfall value with no room): the core grows the chart by it and lays the frame out again with `topRow` */
  growTop?: number;
  horizontal: boolean;
  /** the category axis: `n` bands; `mid(i)` and `size` in px along the category direction (x, or y when horizontal) */
  n: number; mid(i: number): number; size: number;
  /** time (ms) to px along the category direction; null when x is not time */
  time: ((t: number) => number) | null;
  /** the value scales (y, and y2 when a layer sits on it) */
  scale: Record<AxisId, (Omit<ValueScale, "kind"> & { kind?: "linear" | "log" }) | null>;
  /** a value to px along the value direction (y when vertical, x when horizontal) */
  val(axis: AxisId, v: number): number;
  /** x as a number (scatter, bubble, histogram): its scale and value -> px */
  xs: (Omit<ValueScale, "kind"> & { kind?: "linear" | "log" }) | null;
  px(v: number): number;
  /** the band above the plot that holds annotation tags (0 = none) */
  annH?: number;
}
/** polar (P4: ./polar.ts): pie, doughnut, polar area, radar, sunburst. Angle by category or share, radius by value or ring depth. */
export interface PolarFrame extends CoordFrame {
  coord: "polar";
  cx: number; cy: number; r0: number; r1: number;
  /** a category index (or a share 0..1 when `shares`) -> angle in radians, 0 at 12 o'clock, clockwise */
  angle(i: number): number;
  /** a value (or a ring depth) -> px from the centre */
  radius(v: number): number;
}
/** partition (P5: ./partition.ts): treemap rectangles, funnel bands, units tiles. No axes: the shape is the value. */
export interface PartitionFrame extends CoordFrame { coord: "partition" }
/** calendar (P5: ./calendar.ts): weeks x weekdays by date */
export interface CalendarFrame extends CoordFrame { coord: "calendar"; cell(day: number): Rect }
export type AnyFrame = CartesianFrame | PolarFrame | PartitionFrame | CalendarFrame;

// ------------------------------------------------------------------ marks (one popover list for every layer)
/** a popover place: `kind` says what it is; `series` a legend item's series; `zoom` a tree's node to open; `skip` is not walked by the
 *  arrow keys; `hit` a tap shape (SVG path d in the mark's own box); `help` a bigger tap shape under the rest (a mark too small for a finger);
 *  `card` where its card points (in the chart's box), when not at the top middle of `rect` (a slice: its middle); `under`: the `help` shape lies
 *  under every mark's own shape, not over the big ones (a round chart's slice: it takes a tap only where no slice is drawn) */
/** one line of a card: a colour dot (role), the name on the left and the value on the right (p21g TIPS) */
export type CardRow = { label: string; value: string; role?: string };
export type Mark = { key: string; kind: string; rect: Rect; title: string; meta?: string; text?: string; said?: string; rows?: CardRow[]; lead?: boolean; guide?: number; note?: number; series?: number; zoom?: number; skip?: boolean; pin?: { x: number; y: number }; hit?: string; help?: { rect: Rect; hit: string }; card?: { x: number; y: number }; under?: boolean };
/** `h`: the chart's height when it needs more than its rect (pfix: a legend that needs more room than 0.10.0's grows the chart instead of shrinking the plot) */
/** `tagRows` (pass 19 TAGS): the rows of tags the chart opened above its plot for tags with no free spot */
/** `fit` (pass 21): `h` is the height the drawing fills, the page draws it that tall even when that is less than its own height (a phone radar) */
export interface Built { prims: Prim[]; marks: Mark[]; h?: number; tagRows?: number; fit?: boolean }

// ------------------------------------------------------------------ layers
/** one layer as the chart's words give it (design 5a `layers:` or the old syntax, mapped by ./read.ts): which preset, which series
 *  (chart-wide indexes into ChartSpec.series and values), and the layer's own words (all strings, like ChartSpec.opts). */
export interface LayerSpec {
  kind: PresetName;
  series: number[];
  /** the layer's value axis (a whole layer can sit on y2; a series may still name its own) */
  axis?: AxisId;
  /** stacking inside this layer: false, true, or "percent" (old syntax: the chart's `stacked:` goes to layer 0 only) */
  stacked?: false | true | "percent";
  opts: Record<string, string>;
}
/** the chart's shared words, read once (design 5a: title, x, y, y2, legend, annotations, steps, controls) */
export interface ChartOpts {
  legend: LegendOpts;
  /** the reader's "Annotations" switch starts on (writer: `annotations-on: false`) */
  annotationsOn: boolean;
}
export interface LegendOpts { off: boolean; at: "auto" | "top" | "bottom" | "right"; /** series or category names that start hidden */ hidden: string[] }
/** the model the core builds from: the chart spec (shared words), its numbers and its layers */
export interface ChartModel {
  spec: ChartSpec;
  values: number[][];
  layers: LayerSpec[];
  opts: ChartOpts;
  coord: CoordName;
}

/** a piece of output tagged for paint order: sorted by `z` then the series index `s` (stable), across all layers.
 *  z: 10 bars and boxes, 20 lines and areas, 30 points, 40 candles. Labels and marks use the same tag. */
export interface Tagged<T> { z: number; s: number; v: T; /** the colour of this line's dot in the card, when it is not its series' (a candle's four numbers: up or down) */ role?: string }
/** what a layer gives back. `data` is drawn between the annotations' under and over parts; `labels` above the annotations
 *  (value words on bars); `marks` are its own popover places (points); `cat[i]` adds lines to category i's shared popover
 *  (band x: one popover per category lists every layer's series there). Keys: the core prefixes `L<n>:` for a `layers:` layer n >= 1. */
export interface LayerOut {
  data: Tagged<Prim[]>[];
  labels: Tagged<Prim[]>[];
  marks: Tagged<Mark>[];
  cat?: Tagged<string>[][];
}
/** what a layer draws with: its spec, its index, the frame of the chart's coordinate system and the chart context */
export interface LayerIn<F extends CoordFrame = AnyFrame, M = unknown> {
  layer: LayerSpec; index: number;
  /** the chart-wide model of this coordinate system (cartesian: the xy model, ../xy/model.ts XyModel) */
  model: M;
  frame: F;
  ctx: CoreCtx;
  /** band slots this layer was given (cartesian bars: grouped bars of every bar layer share the band) */
  slots?: { first: number; count: number; total: number };
}
/** A preset: a layer kind plus default options. Registered in ./presets/index.ts (one line per preset, written by core). */
export interface Preset<F extends CoordFrame = AnyFrame, M = unknown> {
  name: PresetName;
  coord: CoordName;
  /** cartesian: the values this layer needs to fit on `axis` in model `m` (the current numbers, or the story's largest: ChartCtx.max) */
  extent?(layer: LayerSpec, m: M, axis: AxisId): number[];
  /** cartesian: the band slots it takes (grouped bars), 0 when it does not use the band's width */
  slots?(layer: LayerSpec, m: M): number;
  /** cartesian: does its value axis start at 0 (bars, areas: yes; lines alone: no) */
  zero?: boolean;
  /** cartesian, layer 0 only: the chart-wide model when the spec is not xy-shaped (a kinds chart's View in opts.view): the axes' words,
   *  categories and series the frame, legend and annotations read. Absent: ../xy/model.ts readXy(spec, values). */
  model?(spec: ChartSpec, values: number[][]): M;
  /** the preset draws the WHOLE chart itself (its own frame, words and keys: stage bars, dots, spans, sparkline); when layer 0 has it and the chart has one layer, the coordinate system is skipped */
  own?(model: ChartModel, rect: Rect, ctx: CoreCtx): Built;
  /** cartesian, layer 0 only: its own frame instead of the shared one (a kinds chart keeps its kd frame, a heatmap draws no value axes).
   *  Gets the same input the shared frame gets (scales fitted over every layer and the story). Absent: ./cartesian.ts cartesianFrame. */
  frame?(i: CartesianIn): CartesianFrame;
  draw(input: LayerIn<F, M>): LayerOut;
  /** its lines of the LLM view (optional: the chart's own LLM view is used when absent) */
  llm?(layer: LayerSpec, m: M): string[];
}

/** the chart context the core passes on: ChartCtx (phone, measure, step, prev, max, lit) and the chart part's extras */
/** `keepH` (pass 19 TAGS): a stepped chart's height, the tallest step's (the page decides it once): a shorter step fills the rest with empty
 *  rows of tags above its plot, so no step changes the height and the plot keeps its size */
export type CoreCtx = Partial<ChartCtx> & Pick<ChartCtx, "phone" | "measure"> & { look?: string; zoom?: number; at?: number; keepH?: number; oneLine?: boolean; /** p21j: the chart part is narrower than ANN_PIN_W: annotations are drawn as marks with a numbered pin, their words in the key under the chart */ pins?: boolean };

// ------------------------------------------------------------------ legend (P6: ./legend.ts)
export type LegendShape = "bar" | "line" | "point" | "up" | "down" | "heat" | "area" | "size" | "slice" | "more";
/** one legend item: a series or a category of a round or tree chart (`cat` set), numbered from 0; i >= FIXED_FROM (1,000,000) is a fixed item (not a button), "more" is the "+N more" word */
export interface LegendItem { i: number; label: string; role: string; shape: LegendShape; line: string; marker: string; hidden: boolean; cat?: number;
  /** p21e: the words the item's cell is sized for, when its label can be shorter than they are (a hidden slice drops its share): no item moves when one hides */ room?: string;
  /** p21e: its words with nothing hidden (the rows they take are 0.10.0's; a row only `room` adds grows the chart) */ base?: string }
export interface LegendIn { items: LegendItem[]; rect: Rect; ctx: CoreCtx; opts: LegendOpts; /** a colour ramp drawn as a key (no buttons) */ ramp?: ColourScale }
/** the legend's primitives, its marks (kind "key": one button per item, aria-pressed, 44 px tap area), and the room it takes */
/** `grow`: how much more room (px) this legend takes above or below the plot than the same items in plain 18 px rows with no "Show all" row (0.10.0's key):
 *  the 44 px rows a phone gives a wrapping legend, and a "Show all" row. The caller adds it to the chart's height, so the plot keeps its size (pfix). */
export interface LegendOut { prims: Prim[]; marks: Mark[]; h: number; w: number; grow?: number }

// ------------------------------------------------------------------ annotations (P7: ./annotations.ts)
/** design 4: line (x or y), band (x or y range), point (at or on), label (words + leader), note (any of these with longer `text`) */
export type AnnKind = "line" | "band" | "point" | "label" | "note";
export interface Annotation {
  kind: AnnKind;
  /** x: one value or [from, to] in the x axis' units (ms on a time axis, a category index on a band axis) */
  x?: number | [number, number];
  /** y: one value or [from, to] on `axis` */
  y?: number | [number, number];
  /** a point: [x, y] */
  at?: [number, number];
  /** a point on a named thing: a category, slice, node, stage or day */
  on?: string;
  label: string; text: string; tone: string; axis: AxisId;
  /** old words kept: `goal` (a solid named line), `fill` above/below a y line, `when` (the words of its place) */
  goal?: boolean; fill?: "above" | "below"; when?: string;
}
/** `to` (pass 20 ANNOT): what each annotation's tag points at, by its index (../xy/shared.ts pointTags draws the pointer) */
export interface AnnOut { under: Prim[]; over: Prim[]; marks: Mark[]; to?: Record<number, import("../xy/shared").Target> }

// ------------------------------------------------------------------ theme (./theme.css; the page tokens only)
/** the tokens the core's classes use: the series and palette colours of the page, plus the annotation tokens of design 4 */
export const CHART_TOKENS = ["--series-1", "--c1", "--chart-ann-line", "--chart-ann-band", "--chart-ann-ink", "--chart-ann-pin"] as const;

// ------------------------------------------------------------------ re-exports for presets
export type { ChartSpec, Prim, Rect, Font, ChartCtx };
