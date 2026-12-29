# Attributing the remaining phone drawing cost

The fixed-slot renderer history shows 120 ordinary replies taking p50 380.9 ms
in 0.6.2 versus 444.1 ms in 0.13.0 at six-times CPU throttling. The first step is
already in 0.7.0 at 418.0 ms. The figure-animation query is not called in this
fixture, so it cannot explain that step.

This opt-in diagnostic compares the real releases with in-memory build
ablations. `Bun.build` intercepts `src/react/document.tsx` while bundling and
omits a selected hook call or speed-provider wrapper. **No library file is
edited. None of these omissions is a proposed production fix.**

The variants keep one synthetic div/pre/code host slot, the actual made-up
ordinary text, 120 replies and the same 0.13.0 stylesheet. Ten alternating rounds
on one free GitHub runner compare:

- unchanged 0.6.2, 0.7.0 and 0.13.0;
- 0.7.0 without `useTableMore`, introduced in 0.7.0-rc.3;
- 0.13.0 without the table hook, without the pause hook, without the speed
  provider, and without both table/pause hooks;
- a byte-identical unchanged 0.13.0 control.

Node and figure counts are reported with every sample. A changed count would
make a causal comparison less direct. Besides drawing totals, Chrome reports
script/style/layout time over the complete mount-and-settle interval. Parsing
and later effects are outside the drawing totals but inside those CPU metrics.

The workflow runs only by explicit dispatch or a deliberate push to
`measure/chat-phone-effects`; it adds no ordinary CI job. Each omitted feature
has accessibility, motion, sizing or dynamic-content responsibilities, so a
faster ablation alone cannot justify shipping it. A behaviour-preserving repair
would need its own design, exact fixture pictures and tests.
