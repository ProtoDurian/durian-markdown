import React from "react";
import {createRoot} from "react-dom/client";
import {parse} from "../../src/index";
import {DhDocument} from "../../src/react/index";

const view=new URL(location.href).searchParams.get('view')==='scroll'?'scroll':'page';
const doc=parse(`# Media selector rows

\`\`\`pdf src="/form.pdf" title="A form" view=${view} height=s
\`\`\`

\`\`\`audio src="/talk.mp3" title="A voice" duration=0:57
chapter 0:00 Welcome
chapter 0:24 The transcript
chapter 0:38 The marker
\`\`\`
`);
createRoot(document.getElementById('root')!).render(<DhDocument doc={doc}/>);
