# Chart framework (B25): the core contract for the 8 preset lanes

Design: `CHARTS-DESIGN.md` (owner approved "as written"). Branch base: **`p19-core`** (start your worktree from its tip).
Code: `src/engine/charts/core/`. Types: `core/types.ts` (read it whole; it is short).

**In one line:** a chart is **coordinate system + scales + layers + legend + annotations + steps/controls + theme**.
A chart type is a **preset** (a layer kind). The core reads a chart's layers, fits the scales over every layer and the whole
story, lets each layer draw, and puts everything in one paint order and one mark list.

---

## 1. What already works (proof, on `p19-core`)

- **bar, line and area draw through the core** (`core/presets/category.ts`), on the cartesian coordinate system
  (`core/cartesian.ts`). This covers grouped, stacked, 100% stacked, floating, horizontal, mixed bar + line, y2, time axis and
  (time, value) points.
- **Every old chart draws the same.** All 416 chart drawings were compared before and after: 336 page charts (every chart fence
  in `fixtures/` and the Format page, 3 widths, every step, with and without hidden series) and 80 animation chart frames.
  All 416 are **identical**, prim for prim. The script is `p19/lanes/core/golden.ts`, and `gdiff.ts` compares two runs.
- **Overlay:** a `layers:` chart (a bar layer, plus a line layer on y2) draws. The line's keys are `L1:...`, y2 has its own ticks,
  and each category's popover lists both layers' series.
- **A step glides:** every step has the same keys, and the scales do not move (they are fitted to `ChartCtx.max`).
- Tests: `test/engine/core-charts/core.test.ts` (68 tests). They include old-vs-core parity for 15 chart shapes, at 2 widths,
  still and moving.
- **Every kind tries the core first:** see `charts/build.ts buildChart`, `charts/index.ts CHART` (animations) and
  `charts/xy.ts xyBuild`. If layer 0 of a chart has no preset yet, the chart draws on the old path, unchanged.
  So you can port one preset at a time, and nothing breaks before you are done.

## 2. The pieces (all in `core/types.ts`)

| Piece | Type | Where |
| --- | --- | --- |
| Data model | `Row`, `SeriesData` (rows with named fields; `id` is the key part) | types.ts |
| Scales | `BandScale`, `TimeScale`, `ValueScale` (linear, log), `ColourScale` | scales.ts (all implemented) |
| Coordinate systems | `CartesianFrame` (done), `PolarFrame`, `PartitionFrame`, `CalendarFrame` | cartesian.ts, polar.ts, partition.ts, calendar.ts |
| Layer | `LayerSpec` (preset + series indexes + its own words), `Preset`, `LayerIn`, `LayerOut` | types.ts, presets/ |
| Marks | `Mark` (one popover list for every layer; `PMark` in build.ts is the same type) | types.ts |
| Legend | `LegendItem`, `LegendIn`, `LegendOut`, `LegendOpts` | legend.ts, ../legend-state.ts, ../marks.tsx |
| Annotations | `Annotation` (line, band, point, label, note), `AnnOut` | annotations.ts, ../ann-ui.tsx, src/core/chart-ann.ts |
| Steps, controls | `ChartCtx.max` (the largest numbers over the story); `extent()` per layer, on now and on max | build.ts |
| Theme | `--chart-ann-line`, `--chart-ann-band`, `--chart-ann-ink`, `--chart-ann-pin` | theme.css |

### 2a. How a chart is built (`core/build.ts`)
1. `layersOf(spec)` (read.ts) gives the layers. A `layers:` list arrives as `spec.opts.layers`, which is JSON of `LayerJson[]`
   (`{ kind, series: [indexes], axis?, stacked?, opts? }`). Old syntax is mapped as in design 5b: layer 0 = the series of the
   chart's own kind (it takes `stacked`), then one layer per other kind. Candlestick = candle layer + line layer. The stage's
   bars = `stagebars`. Anything else = one layer of its kind.
2. `ported(spec)`: layer 0 has a preset in `presets/index.ts PRESETS`, and its coordinate system has a build. Any other layer
   with no preset yet, or of another coordinate system, is left out (doccheck refuses the second case: P8). Old syntax never has
   such a layer, because bar, line and area are all ported.
   When layer 0 has no preset, `coreBuild` returns null and the old drawing is used.
3. The coordinate system of layer 0 builds the chart: `COORDS[coord](model, rect, ctx)`. Cartesian is `buildCartesian` in
   build.ts; it is the worked example to copy. Polar, partition and calendar are `buildPolar` / `buildPartition` /
   `buildCalendar`; each is `null` until its lane fills it in.
4. Cartesian steps: make the chart-wide model (`preset.model` of layer 0, else `readXy`) → work out the legend's room →
   fit the scales to the sum of every layer's `extent(axis)` (now **and** `ChartCtx.max`) → make the frame → draw the
   annotations → each layer's `draw()` → put it all together.
5. **Paint order:** annotations under → frame decor → layer data, sorted by `z` then series index → annotations over →
   labels → legend.
   **z values:** 10 bars and boxes, 20 lines and areas, 30 points, 40 candles.
6. **Marks:** legend marks first, then annotation marks, then one `cat:<category>` mark per category (only when a layer
   returns `cat`; it lists every layer's lines in series order), then the layers' own marks.
7. **Keys:** layer 0, and every layer read from the old syntax, keeps today's keys. A `layers:` layer n ≥ 1 gets the prefix
   `L<n>:` (the core adds it; do not add it yourself). Keys must stay the same from step to step, so that the shapes glide.

## 3. Adding a preset (every preset lane)

1. Write it in **your** preset file (§5), as `Preset<YourFrame, YourModel>`:
   - `name`, `coord`
   - `draw(input)` returns `{ data, labels, marks, cat? }`, tagged `{ z, s, v }`
   - cartesian only: `extent(layer, m, axis)`, `slots(layer, m)` (only if it takes band width, like bars), `zero`
     (does its value axis start at 0), and `model(spec, values)` (layer 0 only, when the spec is not xy-shaped: a
     kinds chart's View). Note: `model` is also called with `ChartCtx.max` as `values`; read the numbers from `values`,
     not from the View, so the scales stay still.
   - cartesian, layer 0 only: `frame(i: CartesianIn)` gives its own frame instead of the shared one, from the same input
     (scales fitted over every layer and the story). Use it to keep the kinds' kd frame, or to draw a heatmap with no value axes.
   - `own(model, rect, ctx)`: the preset draws the whole chart itself, when it is the only layer (sparkline, stage bars, dots, spans).
     The core then adds nothing: no frame, legend or annotations.
2. Put it in your file's `PRESETS` object. From then on, its charts draw through the core: page, chart-kinds part and animations.
3. Prove it:
   - run `bun <S>/p19/lanes/core/golden.ts <your worktree> <out.json> <S>/p19/site-a2/samples/parts.dh.md` before and
     after, then `gdiff.ts` on the two files. **Same** is the goal. **Better** is allowed: say why for each drawing that changed,
     and judge it side by side, 390 and 1280, light and dark.
   - run your part of the existing tests, plus your own new test file (§6).
4. The old drawing code stays until the cleanup at the end (§7).

## 4. Rules

- **Only edit files you own (§5).** Need a change in a file you do not own? Send the owner `fy send <owner> --kind action`
  with the exact change. Or copy the code into your own file (a copy is fine; the owner deletes the old one at cleanup).
- **New files are free:** put them under a folder you own.
- `core/types.ts`, `core/build.ts`, `core/scales.ts`, `charts/index.ts`, `charts/xy.ts` and `charts/paint.tsx` are
  **frozen**. Need a change? Ask the lead (`fy send mildred --kind blocker`) with the exact change. Additive fields are
  usually a yes.
- **Generated files:** after any CSS edit, run `bun src/engine/charts/gen.ts`. Commit `src/ui/chartprims.css` too.
  On a merge conflict, the lead regenerates it. For `SPEC.md`, run `bun scripts/parts.ts` (P8 does this at the end).
- `CHANGELOG.md`: add your lines under the lead's heading. They are append-only; the lead merges any conflicts.
- Format page examples: put your snippet in your report. P8 builds the one site diff for the lead.
- Spec words: write them in `src/engine/charts/core/notes/<lane>.md` (you own that file). P8 folds them into SPEC.md and the
  chart-kinds `spec.md`.
- COMMON.md rules still apply: unsigned commits, never push, targeted `bun test` only, `bun run typecheck` must be clean,
  plain words. Ports: 4641 is core; lane Pn uses 4650+n.

## 5. Who owns which file (no two lanes edit the same file)

Paths are under `src/engine/charts/` unless they start with `src/` or `test/`.

| Lane | Work | Files it owns |
| --- | --- | --- |
| **P1** cartesian | one frame (join `xy/frame.ts`, `kinds/axisframe.ts`, `chart-kinds/layout.ts`); scatter, bubble, candlestick; overlays of design 2b on cartesian; layer switch bar↔line in a step | `core/cartesian.ts`, `core/presets/category.ts`, `core/presets/points.ts`, `core/css/cartesian.css`, `xy/frame.ts`, `xy/model.ts`, `xy/category.ts`, `xy/others.ts`, `xy/shared.ts`, `xy/css.ts`, `xy/xy.css`, `xy/preview.ts`, `xy/INPUT.md`, `xy/NOTES.md`, `axis.ts`, `kinds/axisframe.ts`, `kinds/AXIS-NOTES.md`, `src/parts/chart-kinds/layout.ts`, `src/core/chart-time.ts` |
| **P2** axis kinds | histogram, boxplot, violin, waterfall, heatmap as cartesian presets (`model()` from the View; `marks:` become y or x lines through the annotations) | `core/presets/axiskinds.ts`, `core/css/axiskinds.css`, `kinds/histogram.ts`, `kinds/boxplot.ts`, `kinds/violin.ts`, `kinds/waterfall.ts`, `kinds/common.ts`, `kinds.ts`, `kinds/axis-kinds.css` |
| **P3** small + animation | sparkline (`:spark`) as a cartesian preset; stagebars, dots (columns), spans | `core/presets/anim.ts`, `core/css/anim.css`, `src/parts/spark/*`, `xy/stagebars.ts`, `radial/dots.ts`, `radial/spans.ts`, `src/engine/parse/lower-stage.ts` (chart parts only; the animation lanes of 0.11.0 may touch it too: ask the lead) |
| **P4** polar | the polar coordinate system; pie, doughnut, polar, radar, sunburst | `core/polar.ts`, `core/presets/round.ts`, `core/css/polar.css`, `radial/round.ts`, `radial/radar.ts`, `radial/common.ts`, `radial.ts`, `kinds/sunburst.ts`, `kinds/POLISH-SUNBURST.md`, `rot.ts`, `build.ts` (its `roundMarks`; the dispatch at the top stays) |
| **P5** partition + calendar | the partition and calendar coordinate systems; treemap, funnel, units, calendar | `core/partition.ts`, `core/calendar.ts`, `core/presets/partition.ts`, `core/css/partition.css`, `kinds/treemap.ts`, `kinds/funnel.ts`, `kinds/calendar.ts`, `kinds/tree-kinds.css`, `radial/units.ts` |
| **P6** legend | the one legend (design 3) for every chart: buttons, aria-pressed (not on fixed items, ids from `FIXED_FROM` = 1,000,000), one tab stop, arrows, 44 px (a phone's wrapped legend: rows in 44 px slots), at most 60 items then "+N more", "Show all", `legend: off / at / hidden`, ramp key | `core/legend.ts`, `core/css/legend.css`, `legend-state.ts`, `marks.tsx` |
| **P7** annotations | the one model (design 4) on every chart of its table; the switch; the list; theme tokens; the old words mapped | `core/annotations.ts`, `core/theme.css`, `core/css/annotations.css`, `ann-ui.tsx`, `src/core/chart-ann.ts` |
| **P8** reading + format 13 | `layers:` reading (into `opts.layers`), `legend` and `annotations-on` words, doccheck refusals, format version 13, SPEC.md, the LLM view, the Format page diff, the part frames | `core/read.ts`, `legacy.ts`, `xy/legacy.ts`, `xy/llm.ts`, `page.tsx`, `page.css`, `NOTES.md`, `src/core/chart11.ts`, `src/core/chart.ts`, `src/core/chart-llm.ts`, `src/core/chart-work.ts`, `src/core/doccheck.ts`, `src/core/pagecharts.ts`, `src/ui/pagecharts.tsx`, `src/document.ts` (FORMAT_VERSION), `src/parts/chart-kinds/{compute,part,view,fmt,limits}.*`, `src/parts/chart-kinds/{spec.md,sample.md,style.css}`, `SPEC.md` |
| core / lead | frozen contract | `core/types.ts`, `core/build.ts`, `core/scales.ts`, `core/presets/index.ts`, `core/CONTRACT.md`, `index.ts`, `xy.ts`, `paint.tsx`, `gen.ts`, `src/ui/chartprims.css` (generated), `src/engine/types.ts` |

**Tests:** do not edit a shared test file. Add your own: `test/engine/core-charts/<lane>-*.test.ts` (for example
`p4-polar.test.ts`). If an existing test must change because the drawing got better, tell the lead which test and why. The
existing chart tests are `src/parts/chart-kinds/chart-kinds.test.ts`, `src/parts/spark/spark.test.ts`, `test/engine/chxy/`,
`test/engine/charts2/`, `test/engine/chwire/`, `test/engine/chradial/`, `test/engine/stagebars/`, `test/chart*.test.ts`,
and `test/pagecharts.test.ts`.
**Fixtures:** add yours under `fixtures/charts13/<lane>-*.dh.md`. One file per overlay row of 2b, per legend case and per
annotation case.

## 6. Who waits for whom (start in parallel; these are the hand-offs)

| Needs | From | What, by when (Thu 10 Dec, PST) |
| --- | --- | --- |
| P2 (kinds on the shared frame) | P1 | `cartesianFrame` draws a number x (bins) and a band x in the kinds' look. **First cut by 6 PM.** Until then, write your presets against the `CartesianFrame` interface (it already has `xs` and `px` for a number x, `mid` and `size` for a band x, and `val` for y) |
| P4, P5, P2 (legend) | P6 | a generic `buildLegend(LegendIn)` (items → prims, marks, room) **by 4 PM**. Until then, cartesian keeps `cartesianLegend` |
| P4, P5 (annotations) | P7 | `drawAnnotations(frame, anns, ctx)` for polar `on:` slice / node / stage / day **by 5 PM**. Cartesian already works (`cartesianAnnotations`) |
| everyone (`layers:` in fences) | P8 | `layers:` YAML → `opts.layers` **by 4 PM**. Until then, set `spec.opts.layers` by hand in tests (see core.test.ts) |
| P6 (start hidden), P7 (start off) | P8 | `legend.*` and `annotations-on` in opts (`core/read.ts chartOpts` already reads them) |

Every lane: a first preset on the core by **Thu 8 PM**, then parity and polish. Report as COMMON.md says.

## 7. Cleanup (last, after every lane is merged; the lead runs it)

Delete the old copies that are no longer called: `xy/category.ts buildCategory` (kept now for the parity test), the
kinds' own frames, the radial legend, `xy/shared.ts` annotations and key. Each owner deletes their own.
Then check the size budget (design 6: chart drawing at most 38 KB gzip) with `bun scripts/sizes.ts`.

## 8. Where the design did not fit the code (decided here; the smallest change)

1. **Keys:** the design says layer 0 keeps today's keys. Every old-syntax layer keeps them too, not only layer 0. A mixed
   bar + line chart is 2 layers, and its line must not change keys (`l:<series>`). The `L<n>:` prefix is only for `layers:` lists.
2. **One layer holds many series:** grouped and stacked bars need every bar series together, so a layer is a preset +
   *series*, not one series. "One layer per series" (design 5b) is read as "one layer per kind".
3. **Data model:** the cartesian presets keep the xy column form (`Ser`: `y[]`, `lo[]`, `pts`, `candles`). This is the
   same table stored by column; `Row` is the row view for the popover, the table and the LLM view. Converting every preset to rows
   now would cost time and draw nothing better.
4. **Stacking lives on the layer** (`LayerSpec.stacked`). The old chart-wide `stacked:` goes to layer 0.
5. **One part frame:** `page.tsx` (```chart) and `chart-kinds/view.tsx` stay two React parts. They now share the legend state
   (`legend-state.ts`), the annotation controls (`ann-ui.tsx`) and the mark buttons (`marks.tsx`). Merging them into one
   component is not needed for the design, and would make 2 lanes edit the same file.
6. **Theme tokens** live in `core/theme.css`, copied into `chartprims.css`. They are not in `src/ui/theme.css`, which is shared
   with the 0.11.0 lanes. They use the page's own tokens, so dark mode follows.
7. **Annotation reading** moved unchanged from `chart11.ts` to `src/core/chart-ann.ts`, so P7 and P8 do not share a file.

## 9. Known before you start

- `test/parts.test.ts` has 3 failures (audio, downloads, video `:root` tokens). They are on `feat/0.11.0` too, so they are
  not from the core.
- If your old drawing has no Prim kind for something (for example rotated text: `rot.ts`, classes `kd-rot<deg>`), keep using
  the class. `paint.tsx` is frozen.
