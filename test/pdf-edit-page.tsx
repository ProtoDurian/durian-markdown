// The page the real-browser PDF tests open (test/pdf-edit-browser.test.ts): one pdf part, strict CSP, strict Trusted Types.
import React from "react";
import { createRoot } from "react-dom/client";
import { parse } from "../src/index";
import { DhDocument } from "../src/react/index";

const q = new URL(location.href).searchParams;
const file = q.get("file") ?? "sample", view = q.get("view") ?? "page";
const block = (n: number) => `\`\`\`pdf src="/${file}.pdf" title="A test PDF ${n}" view=${view} height=l ratio=210:297\n\`\`\`\n`;
const doc = parse(`# A PDF\n\nSome words before.\n\n${block(1)}\n${q.get("two") === "1" ? block(2) + "\n" : ""}Some words after.\n`);
const far = q.get("far") === "1";   // a tall block first, so the PDF is far below the screen
createRoot(document.getElementById("root")!).render(<>{far ? <div className="far" /> : null}<DhDocument doc={doc} /></>);
