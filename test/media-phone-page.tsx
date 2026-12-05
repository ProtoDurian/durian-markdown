import React from "react";
import { createRoot } from "react-dom/client";
import { parse } from "../src/index";
import { DhDocument } from "../src/react/index";

const doc = parse(`# Media on a phone

\`\`\`downloads
/sample.txt "A sample" 12 B
\`\`\`

\`\`\`audio src="/talk.mp3" duration=0:57 title="A voice" skip=10
\`\`\`

\`\`\`video src="/clip.mp4" duration=0:15 title="A film" skip=10
\`\`\`
`);
createRoot(document.getElementById("root")!).render(<DhDocument doc={doc} />);
