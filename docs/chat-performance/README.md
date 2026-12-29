# Baseline and element audit

The target remains unproven: match 0.6.2 performance with current colours and
behaviour at 1280 and 390. This change only supplies measurement tools and
records an untouched baseline. It changes no renderer, stylesheet, accessibility
or print behaviour.

## Deciding runs on isolated GitHub machines

The original experiment completed ten interleaved rounds on one free runner,
Chrome 159.0.8154.58. See [p50/p90 and sample counts](github-baseline-table.md),
[all 120 raw cases](github-baseline-raw.json), [summaries](github-baseline-summary.json)
and [byte hashes/browser metadata](github-baseline-metadata.json).
For 120 replies, draw p50 old/new A/identical new B is 270.4/328.1/323.4 ms at 1280,
and 1731.5/2219.9/2263.9 ms at 390 with CPU throttling 6. Restyle p50 is
20.25/27.09/27.17 ms and 20.79/28.68/27.55 ms. The standalone regression remains;
the performance target is not met by these unchanged releases.

Paired absolute identical-control differences have p50/p90 of 2.06/6.06% for
desktop draw and 2.02/4.34% for desktop restyle; phone 8.16/12.97% and 2.34/7.18%.
These controls are much steadier than the local machine, but a small phone draw
gain would still be inconclusive. Quantiles use nearest rank, not an average of
the middle samples.

A separate fixed-DOM stylesheet-history run completed ten rounds per lane:
[table](github-styles-table.md), [raw samples](github-styles-raw.json),
[metadata](github-styles-metadata.json), [summaries](github-styles-summary.json)
and [independent traces](github-styles-traces.json). At the same 17,010 elements,
desktop restyle p50 is 21.73 ms with 0.6.2 CSS, 23.19 with 0.7.0, 23.68 with 0.8.0,
23.31 with 0.10.0 and 26.33 with 0.12.0 (control 25.96). Phone values are
21.54/22.96/23.26/23.03/26.57 (control 26.31). The endpoint is 0.12.0, not 0.13.0.
The stylesheet difference is about 4.6 ms on desktop, not a fourfold cost. Appending
one static reply costs roughly 0.3–0.4 ms of style time in these lanes.

Every historical-CSS trace reports 41,133 restyled elements over three forced
restyles. The DOM is constant and the trace counts are constant, so the cost
difference is not more elements being restyled in that experiment. The original
old/new DOM trace counts are 32,313/41,133 over three restyles. These are static
inherited-property diagnostics; they do not identify the real host's scroll
invalidation or virtualized transcript behaviour.

**Integration boundary:** the actual chat benchmark supplies its own code slot
and its ordinary-text fixture has no tabs/rich parts. The original harness below
uses the fallback code renderer and contains 180 fallback figures. Its 2,940 extra
spans therefore cannot automatically explain the real chat benchmark. Follow-up
renderer-history measurements use the actual made-up ordinary text, a fixed
synthetic host code slot, and a fixed stylesheet to isolate renderer changes.

That renderer history has now completed ten rounds on one free runner:
[p50/p90 table](github-renderer-table.md), [raw totals](github-renderer-raw.json),
[summaries](github-renderer-summary.json), [metadata](github-renderer-metadata.json),
[paired control noise](github-renderer-noise.json), and
[independent watcher probes](github-renderer-probes.json). All eight releases
draw exactly 620 elements. Desktop p50 old/new/identical new control is
68.1/69.0/68.9 ms; old/new p90 both round to 70.6 ms. There is no material desktop
drawing step in this fixture with its integration point held constant.

The CPU-throttled phone p50 rises from 380.9 ms in 0.6.2 to 418.0 in 0.7.0,
434.6 in 0.8.0, 443.7 in 0.12.0 and 444.1 in 0.13.0 (control 446.6). That is a
remaining slowdown in this synthetic lane, beginning before the animation
watcher. It is not a reproduction of a real host's transcript window or code
renderer, and cannot establish their scroll cost.

The actual no-figure fixture makes zero `document.getAnimations()` calls in
every instrumented release. The figure-positive control gives 259 calls in
0.8.0 and 63–66 in 0.12/0.13. Timer registrations change from 120 in 0.8.0 to
one in 0.12/0.13, matching the source chronology; figure queries in the ordinary
fixture are cheap in these probes. This drops the animation query as the cause
of this no-figure workload. Per-reply timing arrays from the instrumented probes
are omitted from the committed counter summary; the complete artifact retains
them. They are never mixed into the uninstrumented timing totals.

A further ten-round phone experiment attributes two setup costs without editing
the library: [table and interpretation](github-phone-table.md),
[all 90 raw samples](github-phone-raw.json), [summaries](github-phone-summary.json),
[build hashes and browser metadata](github-phone-metadata.json), and
[paired control noise](github-phone-noise.json). Every lane keeps 620 elements
and zero figures, the same synthetic code slot and the same 0.13.0 stylesheet.
In-memory diagnostic builds omit one hook or provider while bundling; these
omissions are not production fixes.

Phone draw p50 is 423.9 ms in unchanged 0.7.0 and 386.1 ms without table-hint
setup; unchanged 0.13.0 is 445.3 ms (identical control 441.8), versus 420.9 ms
without table setup or 426.7 ms without the speed scope. That attributes roughly
24–38 ms to table setup and 19 ms to the speed scope in this workload. Omitting
the pause hook changes 445.3 to 441.8 ms, the same as the unchanged control;
there is no decisive pause-hook gain here. Combined omissions are not additive.

Possible future repairs are to batch table size reads before writes or defer
setup until a table approaches the view, and open the speed scope only where a
player exists. Both require separate behaviour-preserving work, including
dynamic content and accessibility checks; neither is implemented here. Chrome's
script/style/layout durations cover a different interval from the drawing
totals and must not be added to them as a decomposition.

## Local repeat

Five rounds per release/control, alternating forward/reverse order, one browser
process and one page at a time, nice 19. Browser: Chromium 160.0.8195.19. CPU
throttling is 1 at 1280, 6 for drawing at 390, and 1 for restyles at both widths.
See [the table](local-table.md), [all 60 raw samples](local-raw.json),
[summaries](local-summary.json), and [paired control noise](local-control-noise.json).

The 120-reply draw p50 values (old / new A / identical new B) were
534.5 / 650.5 / 723.2 ms at 1280 and 4503.0 / 5971.3 / 5602.3 ms at 390.
Restyles were 45.8 / 60.1 / 69.6 ms and 39.3 / 55.0 / 61.7 ms respectively.
The newer release is slower in this repeat, but load varied substantially.

Paired absolute A/B differences use `abs(A-B) / mean(A,B)`. For 120 replies,
the median/max differences were 15.7/35.9% for desktop draw and 13.2/33.3% for
desktop restyle; 6.3/13.6% and 18.8/24.0% on the phone profile. One large-document
phone control pair differed by 49.8%. These samples cannot decide a small gain.
The opt-in ten-round GitHub workflow is the deciding comparison; local results
are provisional, not an acceptance threshold.

The artifacts served to the two newer-release controls were byte-identical:

| File | 0.6.2 SHA-256 | 0.13.0 SHA-256 |
| --- | --- | --- |
| Browser entry | c195921e97d63e5544f12df273d4853ee444e56446a7e26c4f848a85b7d6bb8d | 8274d64f7a9cb3194133535ba7d21ad05b771af6442efb4b60ee69bcd0f8aa1e |
| Stylesheet | e9da73bc9d8d9104571c9639c2f92cb6f06b2a5f54217113f4b31a17f9b11ce7 | 41a500a72ad7ed6461e053db7f375c001d24cb9fc7b281c11e14e9f507bf2103 |

## Where the extra elements come from

Each source fixture is rendered with `DocumentView`, matching the timing entry.
Counts include its document root:

| Fixture | 0.6.2 elements | 0.13.0 elements | Difference |
| --- | ---: | ---: | --- |
| Paragraph with inline formatting | 6 | 6 | None |
| Four list items, including a nested item | 8 | 8 | None |
| Table with four headers and twelve body cells | 26 | 26 | None |
| Five-line TypeScript fence | 10 | 24 | Fourteen syntax-colour spans |
| Generated 2 KB mixed reply | 79 | 93 | The same fourteen spans |

Across the exact 120-reply input there are 210 TypeScript fences. Their
`210 × 14 = 2940` colour spans account for the entire difference between the
14,070 and 17,010 live elements. Paragraphs, list items, table cells, and ordinary
code lines gained no wrappers in this benchmark.

`plainCode()` acquired a small fallback tokenizer after 0.6.2. Code Hike already
renders default-colour token strings as text nodes; only coloured tokens become
spans. Removing those spans without an alternative would remove visible colours.
Joining equal-colour neighbours across whitespace is a possible smaller change,
but its effect must be measured separately. The five-line fixture has three such
redundant boundaries, so that candidate would remove 630 elements from the chat.

This is an audit of ordinary Markdown and plain part fallbacks. Importing the
strict entry does not automatically add its component registry to `DocumentView`.
For example, the generated tabs are fallback text here, not an active tab widget.
Active tabs gained a selector-row wrapper, but that does not contribute any of
the measured 2940 extra elements. Production hosts that supply `slots.Code` or
pre-highlight documents can also differ from this fallback path.

Follow-up diagnostics retained current colours through joined same-colour runs,
near-viewport colouring and the CSS Custom Highlight API with span fallback.
Colour-off runs were attribution controls only and cannot be shipped as a fix.

Those candidates have now been screened and stopped. Joining equal-colour runs
changes 638 pixels in each small-fixture width/theme case. Near-view colouring
shows uncoloured code for 1–2 frames after a jump. Native Highlights match the local
fixture but fail the isolated Chrome 159 exact-pixel control: one pixel changes
at 447,30 by 4 in one channel while unchanged screen/print controls remain zero.
[Exact control evidence](native-quiet-rejection.json) is preserved. The full
194-fixture matrix correctly stopped before its first fixture; there is no
all-fixture native pass. [The experimental PR is closed](https://github.com/ProtoDurian/durian-markdown/pull/30),
with its branch and run artifacts retained. No tolerance or production renderer
was changed.

Reproduction instructions and limitations are in
[the harness README](../../scripts/chat-perf/README.md).
