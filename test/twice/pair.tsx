import React from "react";
import type { Document } from "../../src/types";
import { DhDocument } from "../../src/react";
import { InteractivePart } from "../../src/react/interactive";
import type { DocumentProps } from "../../src/react/document";
import type { LoadMedia } from "../../src/media-loader";

const loaders: LoadMedia[] = [0, 1].map(side => async () => {
  const w = window as any;
  w.twiceLoads ??= [0, 0]; w.twiceLoads[side]++;
  return { bytes: Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR4nGP8z8Dwn4GBgYGJAQoAHhgCAh6X4CYAAAAASUVORK5CYII="), c => c.charCodeAt(0)) };
});
export function fixtureProps(doc: Document, side: number, still: boolean): Omit<DocumentProps, "doc"> {
  return { history: false, components: { interactive: InteractivePart }, interactive: still ? "static" : "on", ...(still ? { static: "1" } : {}),
    ...(doc.source.includes("media:twice.png") ? { loadMedia: loaders[side], mediaPrefixes: ["media:"] } : {}),
  };
}

export function Pair({ docs, still = false }: { docs: Document[]; still?: boolean }) {
  return <>{docs.map((doc, i) => <section key={i} data-copy={i}><DhDocument doc={doc} {...fixtureProps(doc, i, still)} /></section>)}</>;
}
