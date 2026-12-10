// The chart registry (integrator, M0; lanes do not edit it): xy (lane ch-xy), radial (ch-radial), kinds (ch-wire).
import type { ChartDraw, ChartKind } from "../types";
import { KINDS as XY } from "./xy";
import { KINDS as RADIAL } from "./radial";
import { KINDS as OURS } from "./kinds";
import { coreBuild } from "./core/build";
/** B25: every kind tries the core first (a chart whose layers are all ported), then its old drawing (animations reach charts here) */
const coreFirst = (d: ChartDraw): ChartDraw => ({ ...d, draw: (s, v, r, c) => coreBuild(s, v, r, c)?.prims ?? d.draw(s, v, r, c) });
export const CHART: Record<ChartKind, ChartDraw> = Object.fromEntries([...XY, ...RADIAL, ...OURS].map((c) => [c.kind, coreFirst(c)])) as Record<ChartKind, ChartDraw>;
