// The page test/gallery-carousel-browser.test.ts opens in a real browser (strict CSP, require-trusted-types-for 'script'): a carousel
// of four pictures and a grid of the same four. ?motion=off sets the document's motion option.
import React from "react";
import { createRoot } from "react-dom/client";
import { DhDocument } from "../src/react/strict";
import { parse } from "../src/index";

const q = new URLSearchParams(location.search);
const four = `![A harbour at dawn](media/harbour.svg "Harbour")
![A pine forest](media/forest.svg "Forest")
![Sand dunes](media/dunes.svg "Dunes")
![A mountain lake](media/lake.svg "Lake")`;
const many = Array.from({ length: 26 }, (_, k) => `![Picture ${k + 1}](media/${["harbour", "forest", "dunes", "lake"][k % 4]}.svg)`).join("\n");
const md = q.get("many") ? `# Pictures\n\n\`\`\`gallery view=carousel\n${many}\n\`\`\`\n` : `# Pictures

\`\`\`gallery title="Four pictures" view=carousel
${four}
\`\`\`

\`\`\`gallery title="The same, as a grid" view=grid columns=2
${four}
\`\`\`

Some words under the pictures, so the page is taller than the carousel.
`;
createRoot(document.getElementById("root")!).render(<DhDocument doc={parse(md)} motion={q.get("motion") === "off" ? "off" : undefined} />);
