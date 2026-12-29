# Baseline and element audit

The target remains unproven: match 0.6.2 performance with current colours and
behaviour at 1280 and 390. This change only supplies measurement tools and
records an untouched baseline. It changes no renderer, stylesheet, accessibility
or print behaviour.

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

The next diagnostics retain current colours: coalesced same-colour runs,
near-viewport colouring with unchanged geometry, and the CSS Custom Highlight
API with the existing span rendering as fallback. Colour-off runs are attribution
controls only and cannot be shipped as a performance fix.

Reproduction instructions and limitations are in
[the harness README](../../scripts/chat-perf/README.md).
