import React from "react";
import { hydrateRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { DhDocument } from "../../src/react/index";
import { parse } from "../../src/index";

// Hydrate the server page, then let a chat render more Markdown in the same root.
const issues: string[] = [];
(window as any).__issues = issues;
const error = console.error;
console.error = (...args: unknown[]) => { issues.push(args.map(String).join(" ")); error(...args); };
window.addEventListener("error", e => issues.push(e.message));
window.addEventListener("securitypolicyviolation", e => issues.push(`CSP: ${e.violatedDirective}`));
const md = JSON.parse(document.getElementById("markdown")!.textContent!);
const root = hydrateRoot(document.getElementById("app")!, <DhDocument doc={parse(md)} />);
(window as any).__set = (md: string) => flushSync(() => root.render(<DhDocument doc={parse(md)} />));
