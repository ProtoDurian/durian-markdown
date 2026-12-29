import React from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { DhDocument } from "../../src/react/strict";
import { taskBlock } from "../../example/host-block";
import type { Document } from "../../src/types";

export function mount(host: HTMLElement, doc: Document): () => void {
  const root = createRoot(host);
  flushSync(() => root.render(<DhDocument doc={doc} blocks={[taskBlock]} motion="off" static="" />));
  return () => root.unmount();
}
