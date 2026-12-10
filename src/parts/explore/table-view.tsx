import React,{useId,useMemo,useState} from 'react';
import {Budget} from '../../core/budget';
import type {ExploreData} from './part';
import {selectTable,type Condition} from './table';

export function CsvTable({d,staticOn=false}:{d:ExploreData;staticOn?:boolean}){
 const csv=d.csv!,id=useId(),all=csv.headers;
 const [columns,setColumns]=useState(csv.options.columns);
 const [sort,setSort]=useState(csv.options.sort);
 const [conditions,setConditions]=useState(csv.options.conditions);
 const [operators,setOperators]=useState<Record<string,Condition['op']>>({});
 const [expanded,setExpanded]=useState(d.display.tableRows);
 const result=useMemo(()=>{try{return {rows:selectTable(csv.rows,{columns,sort,conditions},new Budget({steps:d.caps.steps,values:d.caps.values,chars:d.caps.chars})),error:''};}catch{return {rows:[],error:'Too much work: use a shorter filter.'};}},[csv,columns,sort,conditions]);
 const update=(column:string,op:Condition['op'],value:string)=>setConditions(s=>[...s.filter(c=>c.column!==column),...(value?[{column,op,value}]:[])]);
 const toggleSort=(column:string)=>setSort(s=>s===column?'-'+column:s==='-'+column?'':column);
 return <>
  <details className="dx-columns"><summary>Columns ({columns.length} of {all.length})</summary><div className="dx-column-options">{all.map(c=><label key={c}><input type="checkbox" checked={columns.includes(c)} onChange={()=>setColumns(s=>s.includes(c)?s.filter(x=>x!==c):[...s,c])}/>{c}</label>)}</div></details>
  <details className="dx-filters"><summary>Filter rows{conditions.length?` (${conditions.length})`:''}</summary><p className="dx-note">All filters must match. Text contains ignores case.</p>{all.map((c,i)=>{
   const condition=conditions.find(x=>x.column===c),numeric=csv.rows.some(r=>typeof r[c]==='number')&&csv.rows.every(r=>typeof r[c]==='number'||r[c]===''||r[c]==null);
   const op=(Object.hasOwn(operators,c)?operators[c]:undefined)??condition?.op??(numeric?'=':'~');
   return <div className="dx-filter" key={c}><label htmlFor={`${id}-${i}`}>{c}</label>{numeric||Object.hasOwn(operators,c)||op!=='~'?<select aria-label={`Compare ${c}`} value={op} onChange={e=>{const op=e.target.value as Condition['op'],value=condition?.value??'';setOperators(s=>({...s,[c]:op}));update(c,op,op==='~'||value===''?value:Number.isFinite(Number(value))?String(Number(value)):'');}}><option value="=">=</option><option value="<">&lt;</option><option value=">">&gt;</option><option value="~">contains</option></select>:<span className="dx-note">contains</span>}<input id={`${id}-${i}`} className="dx-input" type={op==='~'?'search':'number'} step="any" aria-label={`Filter ${c}`} value={condition?.value??''} onChange={e=>update(c,op,e.target.value)} maxLength={d.caps.readerQueryChars}/></div>;
  })}{conditions.length?<button className="dx-btn" type="button" onClick={()=>setConditions([])}>Clear filters</button>:null}</details>
  <p className="dx-status" role="status">{result.error||`${result.rows.length} of ${csv.rows.length} rows`}{sort?` · Sorted by ${sort.replace(/^-/,'')} ${sort.startsWith('-')?'descending':'ascending'}`:''}</p>
  {columns.length?<div className="dx-table-wrap" tabIndex={0} role="region" aria-label="CSV table"><table className="dx-table"><thead><tr>{columns.map(c=><th key={c} scope="col" aria-sort={sort===c?'ascending':sort==='-'+c?'descending':'none'}>{staticOn?c:<button className="dx-sort" type="button" onClick={()=>toggleSort(c)} aria-label={`Sort by ${c}`}>{c} <span aria-hidden="true">{sort===c?'↑':sort==='-'+c?'↓':'↕'}</span></button>}</th>)}</tr></thead><tbody>{result.rows.slice(0,expanded).map((r,i)=><tr key={i}>{columns.map(c=><td key={c}>{String(r[c]??'')}</td>)}</tr>)}</tbody></table>{result.rows.length>expanded?staticOn?<p className="dx-note">The first {expanded} of {result.rows.length} rows.</p>:<button className="dx-more" type="button" onClick={()=>setExpanded(n=>n+d.display.tableRows)}>Show more rows</button>:null}</div>:<p className="dx-note">Choose a column to show the table.</p>}
 </>;
}
