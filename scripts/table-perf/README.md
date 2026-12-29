# Table setup measurements

This diagnostic compares main at 0.13.4 (`83c288f`) with the table-helper change.
Both lanes include the same player speed-store optimization. The ordinary
fixture contains 120 made-up replies, nine tables and one fixed synthetic
div/pre/code host slot. It contains no private host code or stylesheet. Both
lanes use one fixed stylesheet; the candidate is duplicated byte-for-byte as a
control. Production React is selected explicitly in both builds.

The baseline setup already batches layouts. Its ordinary fixture performs one
deliberate layout per mounted reply; an eighty-table phone page performs three
layouts in total. The change targets ancestor-style reads and eager observers
and measurements on distant tables, rather than claiming to fix layout thrashing.

The performance workflow runs ten alternating before/after/control rounds at
1280 and 390, with CPU throttling 6 for phone. Drawing totals include synchronous
React mounts and their forced layout, and exclude parsing and settling. Counts
and traces come from separate instrumented probes and never supply timing claims.
Chrome Layout events with a JavaScript stack count synchronous forced layouts;
a separate three-forced-layout positive control validates that classification.
All natural layouts are also reported. `check.mjs` verifies bounded forced-layout
counts, fewer resize targets, and zero size reads on distant tables.

The picture workflow parses every public fixture on Bun and compares fresh
baseline/candidate mounts on one page, keeping the exact stylesheet and its
FontFace objects mounted. Each fixture has two unchanged-baseline controls.
Overlapping visible viewport tiles cover the whole page and bottom; every
picture must match its next consecutive capture before comparison. Any pixel,
height, node-count or scroll-position difference stops the candidate. A planted
one-pixel difference must be rejected. These are settled static/off pictures;
the separate browser regression tests cover an abrupt jump by its first frame,
streaming, resize, scroll cues, sleeping markers, print, fallback and cleanup.

Full runs use the free standard GitHub runners. Both workflows run only by
manual dispatch or deliberate pushes to their measurement branches; neither
starts on ordinary PR/main pushes. After the workflows build their inputs:

```sh
CHROME="$(command -v google-chrome)" bun scripts/table-perf/run.mjs
bun scripts/table-perf/check.mjs
CHROME="$(command -v google-chrome)" TABLE_WIDTH=390 TABLE_THEME=light bun scripts/table-perf/visual.mjs
```

For small count-only probes use `--counts`; `TABLE_PROBE_LANES=after` selects the
candidate. A filtered picture run (`--only '<fixture pattern>'`) records selected
and discovered counts and cannot establish an all-fixture pass.
