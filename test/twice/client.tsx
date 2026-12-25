import React from "react";
import { hydrateRoot } from "react-dom/client";
import { Pair, fixtureProps } from "./pair";
import { hydrateDocument } from "../../src/react/hydrate";

const data = JSON.parse(document.getElementById("payload")!.textContent!);
if (data.helper) data.docs.forEach((doc: any, i: number) => hydrateDocument(document.querySelector(`[data-copy="${i}"]`)!, doc, fixtureProps(doc, i, data.still),
  { identifierPrefix: `twice-${i}-`, onRecoverableError: (e: unknown) => console.error("hydrate", String(e)) }));
else hydrateRoot(document.getElementById("pair")!, <Pair {...data} />, {
  onRecoverableError: e => console.error("hydrate", String(e)),
});
document.documentElement.classList.add("js");
(window as any).twiceReady = true;
