// The made-up ordinary Markdown fixture used by the real chat benchmark.
const F='`'.repeat(3);
export const text=(n:number):string=>{
  const line=`C0-${String(n).padStart(5,'0')} · Some made-up words about the work, number ${n}.`;
  const k=n%14;
  if(k===1)return `${line}\n\n| Name | Number | State |\n|---|---:|---|\n| a | ${n} | **done** |\n| b | 2 | open |`;
  if(k===5)return `${line}\n\n${F}ts\nexport const row = { id: ${n} };\nconsole.log(row);\n${F}`;
  if(k===9)return `${line}\n\n- one **bold** word\n- two with a [link](https://example.com)\n  - deeper`;
  if(k===11)return `${line}\n\n## A heading\n\n${'More made-up words. '.repeat(14)}`;
  return line;
};
