import React from "react";
import {compile} from "../../src/engine/pipeline";
import {EngineStage} from "../../src/engine/render/svg";
import {Stage} from "../../src/ui/stage";
import {parse} from "../../src/index";
import Log from "../../src/parts/log/view";
import {UI} from "../../src/ui/ui";
/** Real wrappers matter: the engine's footer has more specific phone CSS than a bare Controls row. */
export function PlayerFixture(){
 const compiled=compile({body:'layout: graph\nplain cache: cache\n@step Read: read cache\nlight cache\n@step Write: store cache\ntext cache: stored',line0:1,fence:{},roles:{},format12:true});
 const log=parse('# Log\n\n```log\nlevel=info msg="Ready"\nlevel=warn msg="Retry"\n```').blocks.find(b=>b.type==='log')!;
 return <main className="dh-doc" style={{margin:12,width:'calc(100vw - 24px)'}}>
  <section data-player="engine"><EngineStage compiled={compiled} ui={UI.en}/></section>
  <section data-player="legacy"><Stage src={{head:'title: Books\ncolumns 2 plain: Books returned | books\n  labels: A, B',steps:[{title:'Read',raw:'counts 2: 1, 2',line:4},{title:'Write',raw:'counts 2: 2, 3\nlight B',line:6}],base:1,info:{}}} roles={{}} ui={UI.en}/></section>
  <section data-narrow-log="" style={{width:240}}><Log block={log} ui={UI.en} stage={{width:240,theme:'light',motion:'off',report:()=>{}}} data={{...log.data,filter:'Ready'}} static={false}/></section>
 </main>;
}
