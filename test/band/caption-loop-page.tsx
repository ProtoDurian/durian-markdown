// The page test/band/caption-loop-browser.test.ts opens: many documents on one page, each its own React root, hydrated in one shared
// order (as the docs site's Format page does). A document named "throws" holds a part whose component throws once it is live.
import React, { useLayoutEffect, useState } from "react";
import { hydrateRoot } from "react-dom/client";
import { DhDocument } from "../../src/react/index";
import { HydrationOrder, TurnContext, hydrateDocument } from "../../src/react/hydrate";

/** an effect that sets state for ever: what the caption band did (React error 185) */
export function Loops() {
  const [n, set] = useState(0);
  useLayoutEffect(() => { set(n + 1); }, [n]);
  return <p className="loops">The server drew these words.</p>;
}
if (typeof document !== "undefined") {
  // ?only= and ?not= (names, by their first words): the other documents leave before anything hydrates
  const q = new URLSearchParams(location.search), only = q.get("only")?.split(","), not = q.get("not")?.split(",") ?? [], is = (n: string, w: string) => n === w || n.startsWith(w + "-");
  document.querySelectorAll<HTMLElement>("[data-document]").forEach((el) => { const n = el.dataset.name!; if ((only && !only.some((w) => is(n, w))) || not.some((w) => is(n, w))) el.closest(".frame")!.remove(); });
  // ?ls=: letter spacing in em, set before anything hydrates (the docs site's font is wider than the one a test machine has)
  document.querySelector("main")!.style.letterSpacing = `${+(q.get("ls") ?? 0)}em`;
  const order = new HydrationOrder();
  document.querySelectorAll<HTMLElement>("[data-document]").forEach((el) => {
    const doc = JSON.parse(document.getElementById(el.dataset.document!)!.textContent!);
    if (q.has("own")) { hydrateDocument(el, doc, {}, { identifierPrefix: `${el.dataset.document}-` }); return; } // ?own: each document with an order of its own
    const components = el.dataset.throws ? { terminal: Loops } as any : undefined;
    hydrateRoot(el, <TurnContext.Provider value={order}><DhDocument doc={doc} components={components} /></TurnContext.Provider>, { identifierPrefix: `${el.dataset.document}-`, onRecoverableError: () => {} });
  });
  order.watch(document.body);
}
