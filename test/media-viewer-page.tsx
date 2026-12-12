// The page test/media-viewer-browser.test.ts opens in a real browser (strict CSP, require-trusted-types-for 'script'): the server's HTML
// of its Markdown, hydrated as a host would, with a media loader (the audio file is asked for when the reader presses Play).
import React from "react";
import { hydrateRoot } from "react-dom/client";
import { DhDocument } from "../src/react/index";

const doc = JSON.parse(document.getElementById("doc")!.textContent!);
hydrateRoot(document.getElementById("root")!, <DhDocument doc={doc} loadMedia={async () => ({ useDefault: true })} />);
