// The page test/calculator-browser.test.ts opens in a real browser (strict CSP, require-trusted-types-for 'script'): the server's HTML of
// test/calculator-page.md (the four calculators of the Format page), hydrated as a host would.
import React from "react";
import { hydrateRoot } from "react-dom/client";
import { DhDocument } from "../src/react/index";

const doc = JSON.parse(document.getElementById("doc")!.textContent!);
hydrateRoot(document.getElementById("root")!, <DhDocument doc={doc} />);
