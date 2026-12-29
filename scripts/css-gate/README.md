# Exact CSS fixture comparison

The renderer runs once per comparison; the driver swaps stylesheets on that same
DOM, retaining its state, fonts and raster initialization. The driver compares
all Markdown fixtures at desktop and phone widths, in light and dark themes.
Fixtures are parsed on Bun and sent to the browser as document data, so YAML
parts use the same parser as the package's existing browser tests.
Narrow diff headings (h1–h4, split and unified) are also compared in screen and
print media. Every fixture has two identical-CSS swap controls. Each image must
match the next consecutive image within five seconds; otherwise the run stops.
The workflow also proves that a planted one-pixel change is rejected.

Identical `@font-face` declarations stay mounted during swaps so the browser keeps
the same FontFace objects. A change to those declarations stops this rule-only
gate. This checks post-swap appearance, not candidate CSS cold-mount equivalence;
the normal browser suite separately tests hydration and delayed fonts.

```sh
bun scripts/css-gate/prepare.ts
bun build scripts/css-gate/entry.tsx --outdir css-gate-out --target browser --minify
bun install --cwd scripts/css-gate --frozen-lockfile
CSS_BASE=css-gate-out/before.css CSS_CANDIDATE=css-gate-out/after.css CHROME="$(command -v google-chrome)" bun scripts/css-gate/visual.mjs
```

Use the preinstalled Chrome executable via `CHROME`. Set `CSS_WIDTH` and
`CSS_THEME` for one matrix lane. `CSS_BASE_REF` selects the base git revision;
the default is `origin/main`. No host application CSS is used.

Any pixel, geometry, or node-count difference stops the run and saves both
pictures. There is no tolerance or snapshot update. External requests are
blocked. Both pages use static content and disabled motion, and visit the whole
page before capture. Overlapping visible viewport tiles cover the whole page,
including the bottom, and record their scroll positions. No offscreen paint is
requested during a screenshot. Results include stylesheet and renderer hashes.

Full runs belong on GitHub's free runners. For a small local check, `--only '^$'`
runs just the capture control and the four narrow diff/print comparisons.
Filtered runs report both selected and discovered fixture counts and do not
constitute an all-fixture pass.

The hold-state driver uses the same server-rendered HTML with both stylesheets:

```sh
CSS_BASE=css-gate-out/before.css CSS_CANDIDATE=css-gate-out/after.css bun scripts/css-gate/hold.mjs
```

It compares visibility, display, opacity, animation names/delays/durations, geometry,
node counts and chart legend pseudo-elements in nine states: held, live, late,
page static, a nested static document, an outer static/inner live document, print, reduced motion and the eight-second
CSS fallback. CSS clocks are paused at explicit times; no client hydration runs.
Every fixture gets exact full-page pictures while held and shown; the all-part
samples get pictures in all nine states. Requests outside the local server are
blocked. Existing browser tests separately exercise real hydration, wake and timers.

Positive controls require a hidden held target, an active eight-second fallback, a pending legend, and visible live/fallback drawings. Captures await animation pause readiness and foreground the page before seeking and painting. The normal browser suite also checks a custom Frame prefix and browser scripting disabled.
