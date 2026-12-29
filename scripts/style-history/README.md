# Isolating the stylesheet release boundary

This diagnostic holds the current 17,010-element Markdown DOM constant while
changing only the built stylesheet from 0.6.2 through 0.12.0. It is attribution,
not a proposal to ship an older stylesheet. Rich parts are plain fallbacks, as in
the original drawing harness. The static HTML is generated with React's server
renderer; client observers and hydration cannot change its element count.

The order visits both endpoints, the 0.8.1 midpoint, and then both halves. It
finishes every release rather than assuming that costs grow monotonically.
Alternate rounds reverse the order. A byte-identical 0.12.0 control exposes
noise. All lanes run sequentially in one browser on the same free GitHub runner.

For each of ten rounds at 1280/390 it records the average of 30 inherited-property
restyles and the style cost of appending one static reply. DOM counts, CSS-rule
counts and computed root custom-property counts do not depend on timing noise.
Three warm-up restyles exclude stylesheet loading/parsing from the samples.
Final-round traces count restyled elements separately from all timing samples.
Tracing overhead is never mixed into the p50/p90 timing columns.

Only the stylesheet changes between versions. Historical CSS changes appearance
and layout by design; these attribution lanes cannot satisfy the no-visual-change
gate for a production fix. Append is a static DOM insertion, not React drawing
or a real chat application's virtualized transcript. Scrolling in a bare page
does not reproduce host CSS invalidation, so this test does not claim otherwise.

The workflow prepares every tag's CSS from a detached worktree with its frozen
dependencies, generates the fixed DOM, installs the diagnostic's browser, and
preserves raw JSON, exact hashes, counts and separate traces. It runs only by
explicit dispatch or deliberate push of this harness to
`measure/chat-style-bisect`; ordinary CI gains no job.

To reproduce after preparing `style-history-results/css/<tag>.css` for each tag:

```sh
bun install --frozen-lockfile --ignore-scripts
bun scripts/style-history/render.tsx
bun install --cwd scripts/style-history --frozen-lockfile
REPS=10 nice -n 19 bun scripts/style-history/run.mjs
```

Install Playwright Chromium from the harness directory with
`bunx playwright install chromium`, or set `CHROME` to an existing executable.
Use one browser at a time; the complete comparison belongs on a free runner.
