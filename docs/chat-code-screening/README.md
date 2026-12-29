# Code-colour screening

No library change is proposed. Three local interleaved rounds were used to
screen ordinary code alternatives before a deciding run on an isolated machine.
These samples are noisy: unchanged base/control draw medians are 529/680 ms at
1280 and 4778/5397 ms at 390. They do not establish a drawing improvement.

See [p50/p90, runs and element counts](table.md), [raw samples](raw.json),
[summaries](summary.json), and [small-fixture pixel comparisons](visuals.json).
The local entry draws `DocumentView` with plain part fallbacks; all variants use
the same host `Code` slot boundary except the old-release attribution control.
Phone draw uses CPU throttling 6; restyles use 1 at both widths. Each restyle
sample averages 30 inherited-custom-property changes.

- Default-colour token spans are already absent in Code Hike.
- Coalescing removes 630 elements but changes 638 pixels in every small-fixture
  width/theme case. Rejected; no production work continues on it.
- Near-view colouring initially leaves only one fence coloured in the long
  chat, but a jump to the last fence exposes uncoloured code for one or two
  animation frames. Geometry is effectively stable; colour is not. Rejected.
- Native Highlights remove all 2940 extra elements and keep 2940 coloured text
  ranges. Small-fixture pictures match at both widths/themes, including forced
  fallback. The drawing gain remains unproven. Full-fixture, print and cleanup
  diagnostics run separately and must not be inferred from the small fixture.
- With colours disabled, the 1280 restyle p50 is 43.8 ms against 33.8 ms for
  0.6.2 with the same 14,070-element total. About 10 ms therefore persists in
  this screening run, rather than being explained by the extra spans alone.
  The phone figures are 54.2 and 34.4 ms. This is attribution, not an acceptable
  colour-removal fix, and does not isolate the stylesheet from other new hooks.

Library integration of the Highlight prototype is deferred unless the isolated
machine demonstrates a clear gain in drawing or scrolling. Source, exact visual
gate and limitations are in [the diagnostic README](../../scripts/chat-code/README.md).
