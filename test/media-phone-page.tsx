import React from "react";
import { createRoot } from "react-dom/client";
import { parse } from "../src/index";
import { DhDocument } from "../src/react/index";

const pdf = new URL(location.href).searchParams.get("pdf");
const stream = new URL(location.href).searchParams.get("stream");
const noHistory = new URL(location.href).searchParams.get("history") === "off";
const ratio = new URL(location.href).searchParams.get("ratio");
const doc = parse(pdf ? `# A PDF\n\n\`\`\`pdf src="/sample.pdf?case=${pdf}" title="Retry a PDF" view=${pdf === "page" ? "page" : "scroll"} height=l ${ratio ? `ratio=${ratio}` : ""}\n\`\`\`\n` : `# Media on a phone

\`\`\`downloads
/sample.txt "A sample" 12 B sha256=66efd8e236ea82b7335bf236ffa664d20bdd28d914b924ac8dfeeed65b54c72e
\`\`\`

\`\`\`audio src="/talk.mp3" duration=0:57 title="A voice" skip=10
\`\`\`

\`\`\`video src="/clip.mp4" ${stream ? `stream="/${stream === "bad" ? "bad" : "hls"}/index.m3u8"` : ""} duration=0:15 title="A film" skip=10 download
\`\`\`

\`\`\`gallery title="One image"
![A harbour](/harbour.svg)
\`\`\`

\`\`\`gallery title="A carousel" view=carousel
![A harbour](/harbour.svg)
![A forest](/forest.svg)
\`\`\`

\`\`\`gallery title="A grid" view=grid
![A harbour](/harbour.svg)
![A forest](/forest.svg)
\`\`\`
`);
createRoot(document.getElementById("root")!).render(<DhDocument doc={doc} {...(noHistory ? {history:false} : {})} loadMedia={stream === "download" ? async req => {
  if (req.role === "download") {
    (window as any).__downloadAsked = {url:req.url,role:req.role,kind:req.kind};
    await new Promise<void>(resolve => { (window as any).__resolveDownload = resolve; });
    return {objectUrl:URL.createObjectURL(new Blob(["private MP4"],{type:"video/mp4"}))};
  }
  return {useDefault:true};
} : stream === "refused" ? async req => req.role === "stream" ? {refused:"Not allowed by this host"} : {useDefault:true} : undefined} />);
