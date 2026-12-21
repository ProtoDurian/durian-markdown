// The page test/band/captions-in-frame-browser.test.ts opens: the server's HTML of captions-page.md, hydrated as a host would.
import React from "react";
import { hydrateRoot } from "react-dom/client";
import { DhDocument } from "../../src/react/index";

const doc = JSON.parse(document.getElementById("doc")!.textContent!);
hydrateRoot(document.getElementById("root")!, <DhDocument doc={doc} />);
