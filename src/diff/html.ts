// renderDiffHtml (package 0.12.0): the diff as one static HTML string, for a host with no React in the page. It is the
// same React element renderDiff makes, so the markup is the same as React's; it waits until every part has finished
// drawing (a part that suspends, such as a lazy diagram or the map's globe, is in the string, not its fallback), and
// writes no script: React's streaming writer puts a patch script (RC / RV) after a boundary that finishes late, which a
// page with script-src 'self' blocks. So the stream only warms the lazy modules; the string itself is one
// renderToString once they are loaded, which has no script in it.
// Then hydrate(root) (hydrate.ts) wires the controls with no React; hydrateReact(root, model, opts) makes it fully live.
import type React from "react";
import { renderToString } from "react-dom/server";
import { renderDiff, type DiffViewOptions } from "./view";
import type { DiffModel } from "./model";

export interface DiffHtmlOptions extends DiffViewOptions {
  /** React's identifierPrefix for this render (the ids React makes inside parts); give each diff on one page its own, and the same to hydrateReact */
  identifierPrefix?: string;
}
/** Render once through React's stream until everything is ready (lazy parts loaded), and throw the output away. */
async function warm(el: React.ReactElement, identifierPrefix: string | undefined): Promise<void> {
  const server: any = await import("react-dom/server");
  const o = { identifierPrefix, onError() {} };
  if (typeof server.renderToPipeableStream === "function") {
    const { Writable } = await import("node:stream");
    await new Promise<void>((resolve, reject) => {
      const pipe = server.renderToPipeableStream(el, { ...o, onAllReady() { pipe.pipe(new Writable({ write(_c, _e, cb) { cb(); } })); resolve(); }, onShellError: reject });
    });
  } else if (typeof server.renderToReadableStream === "function") {
    const stream = await server.renderToReadableStream(el, o);
    await stream.allReady;
    await stream.cancel?.();
  }
}
/** The diff as HTML, once everything in it has drawn. The Split / Unified buttons are left out unless `modeToggle: true` (a static page keeps its layout; React hydration can switch it). */
export async function renderDiffHtml(model: DiffModel, opts: DiffHtmlOptions = {}): Promise<string> {
  const { identifierPrefix, ...view } = opts;
  const el = renderDiff(model, { modeToggle: false, ...view });
  try { await warm(el, identifierPrefix); } catch { /* a part that throws is drawn as the renderer draws it below */ }
  return renderToString(el, { identifierPrefix } as any);
}
/** The same HTML at once: a part that suspends is drawn as its fallback (use this only when no part suspends). */
export function renderDiffHtmlSync(model: DiffModel, opts: DiffHtmlOptions = {}): string {
  const { identifierPrefix, ...view } = opts;
  return renderToString(renderDiff(model, { modeToggle: false, ...view }), { identifierPrefix } as any);
}
