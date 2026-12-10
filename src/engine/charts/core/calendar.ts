// The calendar coordinate system (design 2a: the calendar chart kind). Owner: P5.
// Weeks across, weekdays down, a year wrapped into strips when the room is narrow. The frame draws the weekday and month words once
// (keys fixed: `wd:*`, `month:*`) and tells where a day sits (`cell(i)`), so annotations can mark a day. The layer draws the days and
// the key. Built like ./build.ts buildCartesian: model -> frame -> layers -> one paint order -> one mark list (./partition.ts composeLayers).
import type { Rect } from "../../types";
import { calDecor, calGeom, type CalGeom } from "../kinds/calendar";
import type { CoordBuild } from "./build";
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
  const frame = calendarFrame(m.view, rect, ctx);
  // the calendar keeps its colour ramp key (design 3: a ramp is a key, not buttons); annotations `on:` a day or a `<from>|<to>` band are drawn by `annotate` (P7)
  return annotate(model, frame, composeLayers(model, frame, m, ctx), ctx);
};
