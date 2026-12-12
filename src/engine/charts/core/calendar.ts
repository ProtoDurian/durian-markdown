// The calendar coordinate system (design 2a: the calendar chart kind). Owner: P5.
// Weeks across, weekdays down, a year wrapped into strips when the room is narrow. The frame draws the weekday and month words once
// (keys fixed: `wd:*`, `month:*`) and tells where a day sits (`cell(i)`), so annotations can mark a day. The layer draws the days and
// the key. Built like ./build.ts buildCartesian: model -> frame -> layers -> one paint order -> one mark list (./partition.ts composeLayers).
import type { Rect } from "../../types";
import { calDecor, calGeom, type CalGeom } from "../kinds/calendar";
import type { CoordBuild } from "./build";
import { ANN_ROW } from "../xy/frame";
import { annotate, composeLayers } from "./partition";
import { PRESETS } from "./presets/index";
import type { CalendarFrame, CoreCtx, Preset } from "./types";
import type { View } from "../../../parts/chart-kinds/compute";

export type CalView = Extract<View, { kind: "calendar" }>;
/** the calendar frame, with the geometry the layer draws from (strips, columns, the day shown) */
export interface CalFrame extends CalendarFrame { geom: CalGeom }

export function calendarFrame(v: CalView, rect: Rect, ctx: CoreCtx): CalFrame {
  const geom = calGeom(v, rect, { phone: ctx.phone, at: ctx.at });
  return { coord: "calendar", plot: rect, decor: calDecor(geom, ctx), cell: (i) => geom.cell(i), geom };
}

/** a chart whose layer 0 is calendar */
export const buildCalendar: CoordBuild = (model, rect, ctx) => {
  const p0 = PRESETS[model.layers[0].kind] as Preset<CalFrame, { view: CalView }>;
  const m = p0.model!(model.spec, model.values);
  // the calendar keeps its colour ramp key (design 3: a ramp is a key, not buttons); annotations `on:` a day or a `<from>|<to>` band are drawn by `annotate` (P7)
  // pass 19 TAGS: a pin with no free spot off the days takes a row above the calendar (the chart grows by it), at most one per annotation
  // (a chart in steps keeps the tallest step's height, ctx.keepH: a shorter step's rest is empty rows)
  const draw = (rows: number) => { const g = rows * ANN_ROW, r = Math.floor(rows + 1e-6), frame = calendarFrame(m.view, g ? { ...rect, y: rect.y + g } : rect, ctx); return annotate(model, frame, composeLayers(model, frame, m, ctx), ctx, r ? { top: rect.y + g - r * ANN_ROW, rows: r } : undefined); };
  let rows = 0, out = draw(0);
  const n = (JSON.parse(model.spec.opts.ann ?? "[]") as unknown[]).length;
  while ((out.stuck ?? 0) > 0 && rows < n) { rows = Math.min(n, rows + (out.stuck ?? 0)); out = draw(rows); }
  for (let r = rows - 1; r >= 1; r--) { const o2 = draw(r); if ((o2.stuck ?? 0) > (out.stuck ?? 0)) break; out = o2; rows = r; } // pass 20 ANNOT: no empty rows
  if (ctx.keepH !== undefined && ctx.keepH > rect.h + rows * ANN_ROW + 0.5) { rows = (ctx.keepH - rect.h) / ANN_ROW; out = draw(rows); }
  const { stuck: _s, ...b } = out; void _s;
  return rows ? { ...b, h: rect.h + rows * ANN_ROW } : b;
};
