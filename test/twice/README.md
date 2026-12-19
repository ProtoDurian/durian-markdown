# Two documents on one page

`ids.test.tsx`, `budgets.test.ts`, `popovers.test.ts` and `weather.test.ts` run in the normal Bun suite.

The browser checks use the real parser, `DhDocument`, SSR and hydration. Install Playwright and its Chromium/WebKit browsers in an external tools directory and make `playwright` resolvable to Node (for example with `NODE_PATH`). No browser dependency is added to the package.

Start the fixture server:

```sh
bun test/twice/serve.tsx
```

In another shell with the Playwright environment loaded:

```sh
node test/twice/browser.mjs
node test/twice/behavior.mjs
TWICE_HELPER=1 node test/twice/browser.mjs
```

The matrix is Chromium desktop 1280, Chromium Android emulation 390, and WebKit iPhone emulation 390. `TWICE_CASES=editor,glossary,references` narrows the first script. `TWICE_REPORT=report.json` writes JSON; `TWICE_PORT` changes the server port and `TWICE_URL` changes the runner's destination. Stop the server with Ctrl-C to remove its temporary bundle directory. Playwright removes its temporary browser profiles when the scripts close their browsers; no screenshots are created.

The server's `/cases` route lists every sample. `/?case=editor` renders old/new with distinct parser prefixes; `&same=1` deliberately reuses the prefix (recorded, never treated as a passing isolation guarantee). `&still=1` asks the host for static step 1. `&helper=1` renders and hydrates two independent React roots through `hydrateDocument`, using matching server/browser React identifier prefixes.

The general matrix checks duplicate IDs, hydration errors, and up to five available controls per copy. It records console messages, error blocks and intentional same-prefix collisions. It uses keyboard activation for graph/chart/map hit targets that overlap visually. Ordinary hover/blur dismissal is allowed to settle between copies. Inline glossary/citation cards have a separate coexistence assertion. The focused behavior script checks clocks, independent Play/Next, static rendering, and sandbox counters. The matrix does not certify every media codec, optional external map adapter, or every control of each large sample.

Prefer one React root containing both documents. For separate roots, the parser's `idPrefix` scopes authored anchors; React's `identifierPrefix` separately scopes `useId` controls. Use distinct values per root, and exactly matching values for server rendering and hydration:

```tsx
const doc = parse(source, { idPrefix: "old-" });
const html = renderToString(<DhDocument doc={doc} />, { identifierPrefix: "old-ui-" });
hydrateDocument(element, doc, {}, { identifierPrefix: "old-ui-" });
```

Components that intentionally suspend while loading (for example an authored globe) can report a recoverable Suspense error under `renderToString`. Use a streaming server renderer that waits for the component when the host requires complete initial HTML. `static="1"` selects a still step and hides its controls; it is distinct from a live player paused at step 1. Lottie has its own authored `start=paused` option. Browser-wide printing and system reduced-motion remain browser-wide reader preferences.
