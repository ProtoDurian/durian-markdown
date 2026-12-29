# Drawing replies in a chat application

This diagnostic repeats the same generated Markdown with two releases and a
byte-identical duplicate of the newer release. It measures drawing and an
inherited-custom-property restyle separately. It changes no renderer or styles.

The entry deliberately preserves the original experiment: `parse()` followed by
`DocumentView` with no `components` prop, one React root per reply, and a forced
layout after each mount. Rich parts therefore render as plain fallbacks. This is
not an end-to-end chat test or a measurement of active rich parts. Parsing is
reported separately; an application may parse in a worker. The browser entry
imports the strict entry but does not pass its component registry.

## Prepare

Use a fresh clone and detached worktrees for the two tags. Do not reuse a
checkout where another change is being developed. Run these commands from the
repository containing this harness:

```sh
git fetch origin main --tags
git worktree add --detach ../chat-perf-old v0.6.2
git worktree add --detach ../chat-perf-new v0.13.0
bun install --cwd scripts/chat-perf --frozen-lockfile
```

In each version worktree, run `bun install --frozen-lockfile --ignore-scripts`
and `bun scripts/build-css.ts`. Copy this harness's `entry.tsx` into
`scripts/chat-perf/entry.tsx` in each worktree, preserving that relative path,
then build it there:

```sh
bun build scripts/chat-perf/entry.tsx --outdir out --target browser --minify
```

Use one browser at a time. `CHROME` may name an existing compatible Chromium
executable; otherwise install the Playwright-managed browser in the harness
directory with `bunx playwright install chromium`.

```sh
DMB_OLD=../chat-perf-old DMB_NEW=../chat-perf-new nice -n 19 bun scripts/chat-perf/repeat.mjs
```

Paths are resolved against the current working directory. `REPS` defaults to 5;
`DMB_RAW` and `DMB_SUMMARY` change the JSON output paths. A failed page aborts the
run and preserves completed raw rows. The browser and servers close in `finally`.

## Interpretation

- Each round visits the old release, newer release A, and newer release B in
  sequence; alternate rounds reverse that order. A and B serve identical bytes
  from the same worktree, with SHA-256 hashes printed before the run.
- Both 120 replies of 2–3 KB and one 100 KB document are drawn at 1280 and 390.
  Phone drawing uses six-times CPU throttling. Restyle measurements use a rate
  of 1 at both widths and average 30 inherited custom-property changes.
- This repeat uses mobile emulation for the phone context, unlike the original
  standalone style-only experiment. Compare results within a run and state this
  difference when comparing older numbers.
- Each case has a fresh browser context, one page, and device scale factor 1.
  Load averages are recorded with each row on Linux. CPU throttling is an
  emulation setting, not a measured device speed.
- p50 and p90 use nearest rank across whole-run totals. With five runs p90 is
  the largest sample, so report the sample count and the A/B control spread.
- A mount's forced layout does not include all later effects. Long-task counts
  cover the parse and draw observation interval and must not be attributed only
  to mounting. Restyle timing comes from Chrome's `RecalcStyleDuration` metric.

The 0.6.2/0.13.0 fixture's extra elements are syntax-colour spans, not extra
paragraph, list-item, table-cell, or code-line wrappers. Removing their colours
would change the rendering and is only an attribution experiment.

## An isolated runner

`Chat performance diagnostic` is deliberately absent from ordinary PR and main
CI. It runs on a standard GitHub-hosted runner when explicitly dispatched, or
when this harness is deliberately pushed to a `measure/**` branch. The latter
also allows checking the workflow before it reaches the default branch.

The workflow prepares both tag worktrees and runs ten rounds on that one
machine. Its artifact contains raw rows, p50/p90 summaries, hashes and browser
metadata. A separate, final-round trace counts restyled elements after all
untraced timing samples; missing trace counts are reported as null. The optional
`DMB_TRACE=1` enables that diagnostic locally too. Traces do not affect the timing
columns.
