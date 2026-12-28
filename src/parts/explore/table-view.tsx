import { SelectorRow } from "../kit/selector";
import { TapField } from "../kit/tap";
import React,{useId,useMemo,useRef,useState} from 'react';
import {Budget} from '../../core/budget';
import type {ExploreData} from './part';
import {asTable,selectTable,type Condition,type Row,type TableOptions} from './table';
import {useRowMore} from '../kit/view';
import {SourceTokens} from '../../ui/source';
import {runSql} from './sql';
import type {J} from '../log/jq';

type Tbl={headers:string[];rows:Row[];options:TableOptions};
type SqlShown={id:number;query:string;tbl:Tbl;total:number};
const plain=(n:string)=>/^[A-Za-z_][A-Za-z0-9_]*$/.test(n)&&!/^(select|from|where|group|by|order|limit|offset|as|and|or|not|in|is|null|like|between|distinct|having|asc|desc|all|data)$/i.test(n)?n:'"'+n.replace(/"/g,'')+'"';
const shownOf=(id:number,query:string,columns:string[],values:J[][],total:number):SqlShown=>{const t=asTable(columns,values);return {id,query,total,tbl:{headers:t.headers,rows:t.rows,options:{columns:t.headers,sort:'',conditions:[]}}};};
/** Starter queries made from the table's own columns: look at all rows, filter and order, then count or total. */
export function sqlStarters(headers:string[],rows:Row[]):string[]{
 const num=headers.find(h=>rows.some(r=>typeof r[h]==='number')&&rows.every(r=>typeof r[h]==='number'||r[h]===''||r[h]==null));
 const txt=headers.find(h=>h!==num&&rows.some(r=>typeof r[h]==='string'&&r[h]!==''));
 const out=['SELECT * FROM data LIMIT 10'];
 if(num){
  const vs=rows.map(r=>r[num]).filter((v):v is number=>typeof v==='number').sort((a,b)=>a-b),mid=vs[Math.floor(vs.length/2)]??0,mag=Math.pow(10,Math.max(0,Math.floor(Math.log10(Math.abs(mid)||1))-1)),thr=Math.floor(mid/mag)*mag;
  out.push(`SELECT ${txt?plain(txt)+', ':''}${plain(num)} FROM data WHERE ${plain(num)} > ${thr} ORDER BY ${plain(num)} DESC LIMIT 10`);
  const repeated=txt&&new Set(rows.map(r=>r[txt])).size<rows.length;
  out.push(repeated?`SELECT ${plain(txt!)}, COUNT(*) AS n, AVG(${plain(num)}) FROM data GROUP BY ${plain(txt!)}`:`SELECT COUNT(*), AVG(${plain(num)}), MAX(${plain(num)}) FROM data`);
 }else if(txt)out.push(`SELECT ${plain(txt)}, COUNT(*) AS n FROM data GROUP BY ${plain(txt)} ORDER BY n DESC`);
 return out;
}

/** The SQL box: a folded section under the table controls. The engine (sql.ts) is the one the parser uses for an author's sql=, so it ships once with the part (a lazy copy would only download the same code twice). */
function SqlBox({d,onShow,active,onReset}:{d:ExploreData;onShow:(s:SqlShown)=>void;active:boolean;onReset:()=>void}){
 const csv=d.csv!,id=useId(),[q,setQ]=useState(csv.sql?.query??''),[err,setErr]=useState(''),seq=useRef(0);
 const input=useRef<HTMLInputElement>(null),box=useRef<HTMLDetailsElement>(null),chips=useRef<HTMLDivElement>(null);useRowMore(chips);
 const starters=useMemo(()=>sqlStarters(csv.headers,csv.rows),[csv]);
 const run=(text:string)=>{
  const t=text.trim();if(!t)return;setErr('');
  const r=runSql(t,{columns:csv.headers,rows:csv.rows},new Budget({steps:d.caps.steps,values:d.caps.values,chars:d.caps.chars},null,null,'the SQL query'),d.caps.readerQueryChars);
  if(r.ok)onShow(shownOf(++seq.current,t,r.columns,r.rows,r.total));else setErr(r.message);
 };
 const key=(e:React.KeyboardEvent)=>{if(e.key!=='Escape')return;e.stopPropagation();if(document.activeElement===input.current){input.current?.blur();box.current?.querySelector('summary')?.focus();}else if(box.current?.open){box.current.open=false;box.current.querySelector('summary')?.focus();}};
 return <details className="dx-sql" ref={box} open={csv.sql?true:undefined} onKeyDown={key}>
  <summary>SQL{active?' (showing a result)':''}</summary>
  <p className="dx-note" id={`${id}-h`}>The table is called <code>data</code>. Columns: {csv.headers.map((h,i)=><React.Fragment key={h}>{i?', ':''}<code>{h}</code></React.Fragment>)}. Read only: one <b>SELECT</b> (WHERE, ORDER BY, LIMIT, GROUP BY, COUNT, SUM, AVG, LIKE and more).</p>
  <SelectorRow rowRef={chips} className="dx-chips dh-rowfade" role="group" aria-label="SQL starters" tabIndex={0}>{starters.map(s=><button key={s} type="button" className="dx-chip dh-control" onClick={()=>{setQ(s);run(s);}}><SourceTokens text={s} lang="sql" /></button>)}</SelectorRow>
  <form className="dx-sql-form" onSubmit={e=>{e.preventDefault();run(q);}}>
   <label className="dx-lab" htmlFor={`${id}-q`}>SQL</label>
   <TapField><input id={`${id}-q`} ref={input} className="dx-input dh-control" type="text" enterKeyHint="go" spellCheck={false} autoCapitalize="off" autoComplete="off" autoCorrect="off" value={q} placeholder="SELECT * FROM data LIMIT 10" maxLength={d.caps.readerQueryChars} aria-describedby={`${id}-h`} aria-invalid={err?true:undefined} onChange={e=>{setQ(e.target.value);setErr('');}}/></TapField>
   <button className="dx-btn dx-run" type="submit" disabled={!q.trim()}>Run</button>
   {active||q||err?<button className="dx-btn" type="button" onClick={()=>{setQ('');setErr('');onReset();}}>Reset</button>:null}
  </form>
  {q ? <pre className="dx-query-source" aria-label="SQL query"><SourceTokens text={q} lang="sql" /></pre> : null}
  {err?<p className="dx-err dx-sql-err" role="alert">{err}</p>:null}
 </details>;
}

export function CsvTable({d,staticOn=false}:{d:ExploreData;staticOn?:boolean}){
 const csv=d.csv!;
 const [shown,setShown]=useState<SqlShown|null>(()=>csv.sql?shownOf(0,csv.sql.query,csv.sql.columns,csv.sql.rows,csv.sql.total):null);
 const tbl=useMemo<Tbl>(()=>shown?.tbl??{headers:csv.headers,rows:csv.rows,options:csv.options},[shown,csv]);
 const sql=staticOn?null:<SqlBox d={d} active={!!shown} onShow={setShown} onReset={()=>setShown(null)}/>;
 return <TableControls d={d} tbl={tbl} staticOn={staticOn} sql={sql} note={shown?<>SQL result · <button className="dx-link" type="button" onClick={()=>setShown(null)}>Back to the table</button></>:null}/>;
}

function TableControls({d,tbl,staticOn,sql,note}:{d:ExploreData;tbl:Tbl;staticOn:boolean;sql:React.ReactNode;note:React.ReactNode}){
 const csv=tbl,id=useId(),all=csv.headers;
 const [columns,setColumns]=useState(csv.options.columns);
 const [sort,setSort]=useState(csv.options.sort);
 const [conditions,setConditions]=useState(csv.options.conditions);
 const [operators,setOperators]=useState<Record<string,Condition['op']>>({});
 const [expanded,setExpanded]=useState(d.display.tableRows);
 // a new table (an SQL result, or back to the source) starts from its own columns, sort and filters; the SQL box above stays mounted
 const [seen,setSeen]=useState(tbl);
 if(seen!==tbl){setSeen(tbl);setColumns(tbl.options.columns);setSort(tbl.options.sort);setConditions(tbl.options.conditions);setOperators({});setExpanded(d.display.tableRows);}
 const result=useMemo(()=>{try{return {rows:selectTable(csv.rows,{columns,sort,conditions},new Budget({steps:d.caps.steps,values:d.caps.values,chars:d.caps.chars})),error:''};}catch{return {rows:[],error:'Too much work: use a shorter filter.'};}},[csv,columns,sort,conditions]);
 const update=(column:string,op:Condition['op'],value:string)=>setConditions(s=>[...s.filter(c=>c.column!==column),...(value?[{column,op,value}]:[])]);
 const toggleSort=(column:string)=>setSort(s=>s===column?'-'+column:s==='-'+column?'':column);
 return <>
  <details className="dx-columns"><summary>Columns ({columns.length} of {all.length})</summary><SelectorRow className="dx-column-options">{all.map(c=><label className="dh-control" key={c}><input type="checkbox" checked={columns.includes(c)} onChange={()=>setColumns(s=>s.includes(c)?s.filter(x=>x!==c):[...s,c])}/>{c}</label>)}</SelectorRow></details>
  <details className="dx-filters"><summary>Filter rows{conditions.length?` (${conditions.length})`:''}</summary><p className="dx-note">All filters must match. Text contains ignores case.</p>{all.map((c,i)=>{
   const condition=conditions.find(x=>x.column===c),numeric=csv.rows.some(r=>typeof r[c]==='number')&&csv.rows.every(r=>typeof r[c]==='number'||r[c]===''||r[c]==null);
   const op=(Object.hasOwn(operators,c)?operators[c]:undefined)??condition?.op??(numeric?'=':'~');
   return <div className="dx-filter" key={c}><label htmlFor={`${id}-${i}`}>{c}</label>{numeric||Object.hasOwn(operators,c)||op!=='~'?<TapField fit><select className="dh-control" aria-label={`Compare ${c}`} value={op} onChange={e=>{const op=e.target.value as Condition['op'],value=condition?.value??'';setOperators(s=>({...s,[c]:op}));update(c,op,op==='~'||value===''?value:Number.isFinite(Number(value))?String(Number(value)):'');}}><option value="=">=</option><option value="<">&lt;</option><option value=">">&gt;</option><option value="~">contains</option></select></TapField>:<span className="dx-note">contains</span>}<TapField><input id={`${id}-${i}`} className="dx-input dh-control" type={op==='~'?'search':'number'} step="any" aria-label={`Filter ${c}`} value={condition?.value??''} onChange={e=>update(c,op,e.target.value)} maxLength={d.caps.readerQueryChars}/></TapField></div>;
  })}{conditions.length?<button className="dx-btn" type="button" onClick={()=>setConditions([])}>Clear filters</button>:null}</details>
  {sql}
  <p className="dx-status" role="status">{result.error||`${result.rows.length} of ${csv.rows.length} rows`}{note?<> · {note}</>:null}{sort?` · Sorted by ${sort.replace(/^-/,'')} ${sort.startsWith('-')?'descending':'ascending'}`:''}</p>
  {columns.length?<div className="dx-table-wrap" tabIndex={0} role="region" aria-label="CSV table"><table className="dx-table"><thead><tr>{columns.map(c=><th key={c} scope="col" aria-sort={sort===c?'ascending':sort==='-'+c?'descending':'none'}>{staticOn?c:<button className="dx-sort" type="button" onClick={()=>toggleSort(c)} aria-label={`Sort by ${c}`}>{c} <span aria-hidden="true">{sort===c?'↑':sort==='-'+c?'↓':'↕'}</span></button>}</th>)}</tr></thead><tbody>{result.rows.slice(0,expanded).map((r,i)=><tr key={i}>{columns.map(c=><td key={c}>{String(r[c]??'')}</td>)}</tr>)}</tbody></table>{result.rows.length>expanded?staticOn?<p className="dx-note">The first {expanded} of {result.rows.length} rows.</p>:<button className="dx-more" type="button" onClick={()=>setExpanded(n=>n+d.display.tableRows)}>Show more rows</button>:null}</div>:<p className="dx-note">Choose a column to show the table.</p>}
 </>;
}
