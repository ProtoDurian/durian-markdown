# Code-colour diagnostics

These are experimental host `Code` slots for measuring alternatives to the
ordinary Markdown code renderer. No library file or public component changes.
They are not production implementations or an accepted performance fix.

The original 120-reply fixture has 210 code fences. Its 2940 extra elements in
0.13.0 are all syntax-colour spans. Code Hike already renders default-colour
tokens as text nodes, so removing default-colour spans offers no further saving.

## Candidates and stops

- `coalesce` joins adjacent equal-colour tokens across whitespace. It removes
  630 elements but changes 638 pixels in each small-fixture width/theme case.
  This candidate is rejected. It remains here only to reproduce that diagnostic.
- `near` colours code within an 800 px margin. Code keeps effectively the same
  height, but a jump to an unseen fence shows uncoloured code for one or two
  animation-frame samples. This candidate is rejected because the flash is a
  visible change. It is not advanced to the full fixture gate.
- `native` replaces coloured spans with text nodes and registers ranges through
  the [CSS Custom Highlight API](https://drafts.csswg.org/css-highlight-api-1/).
  It keeps Code Hike's existing line boxes and colours. The small code fixture
  matches exactly at 1280/390 in light/dark and has the old 14,070-element total.
  This is only a fixture-level screening pass; full-fixture and print checks must
  finish before drawing a broader conclusion.
- `native-fallback` deliberately disables that capability check. The existing
  span path stays intact, including server-highlighted input. `off` removes
  colours only as an attribution control and cannot be shipped.

The native prototype uses `useSyncExternalStore` with a false server snapshot so
an extracted implementation could retain span markup during hydration. This
browser entry has no SSR acceptance coverage. Its layout effect creates
ranges before a client paint and removes ranges on updates/unmount. The fixture
gate also checks updates/unmount and forces the fallback path. This is not yet a
complete hydration, cross-browser, or accessibility acceptance suite.

## Full fixture visual gate

```sh
bun install --frozen-lockfile --ignore-scripts
bun scripts/build-css.ts
bun build scripts/chat-code/entry.tsx --outdir code-diagnostic-out --target browser --minify
bun install --cwd scripts/chat-code --frozen-lockfile
```

Install the harness's Playwright Chromium with `bunx playwright install chromium`
from its directory, or set `CHROME` to an existing executable. Run one browser at
a time. For a shared local machine use `nice -n 19`; the complete fixture run
belongs on a free GitHub runner.

```sh
bun scripts/chat-code/visual.mjs
```

The dedicated workflow runs only on explicit dispatch or a deliberate push of
this harness to `measure/chat-code-colours`. It does not add a normal CI job.

It discovers every Markdown fixture recursively (currently 194), compares the
base, native and forced-fallback slots at 1280/390 in light/dark, and stops at the first nonzero
pixel or geometry difference. Static parts and reduced motion provide stable
pictures; every page is visited by scrolling before capture so both sides wake
the same lazy parts. The browser visits no external services, fonts, media or
maps. The output records each compared image's hash and exact pixel counts;
failed pictures are saved. Controls compare unchanged rendering, forced fallback,
normal/print pictures, and native range cleanup before the full matrix starts.
The four width/theme combinations run independently on free GitHub runners;
each runner uses one browser and processes its fixtures serially.

This tests the current fallback-token path. Authored pre-highlighted input keeps
the existing renderer. A full-fixture failure is a stop, never a tolerance or a
weakened threshold. No API or stylesheet is changed by these diagnostics.
