import {test,expect} from 'bun:test';
import {parse,check} from '../../index';
import {Budget,BudgetError} from '../../core/budget';
import {readTableOptions,selectTable} from './table';
const source=(attrs='')=>'# Page\n\n```csv explore '+attrs+'\nname,qty\ntea,2\ncup,1\npot,3\n```';
const budget=()=>new Budget({steps:1e6,values:1e6,chars:1e6});
test('CSV author selection, numeric filter and descending order reach the LLM',()=>{
 const doc=parse(source('columns=qty,name sort=-qty where="qty>1"'));
 expect(check(doc)).toEqual([]);expect(doc.llm).toContain('columns="qty,name"');
 expect(doc.llm).toContain('| qty | name |\n| --- | --- |\n| 3 | pot |\n| 2 | tea |');expect(doc.llm).not.toContain('| 1 | cup |');
});
test('conditions are AND, text contains is case insensitive, sort is stable',()=>{
 const rows=[{name:'Tea',qty:3},{name:'teapot',qty:1},{name:'tea',qty:3}];
 const options=readTableOptions({where:'name~TEA;qty>1',sort:'-qty'},['name','qty'],budget());
 expect(selectTable(rows,options)).toEqual([rows[0],rows[2]]);
});
test('unknown columns and malformed conditions are refused',()=>{
 for(const attrs of ['columns=oops','columns=qty,qty','sort=-oops','where="qty>no"','where="qty>1;"'])expect(check(parse(source(attrs))).some(p=>p.level==='error')).toBe(true);
});
test('legacy CSV jq runs and warns with the replacement options',()=>{
 const doc=parse(source('query=".[0].name"'));const warnings=check(doc).filter(p=>p.level==='warn');
 expect(warnings.some(p=>/columns=.*sort=.*where=/.test(p.message))).toBe(true);expect(doc.llm).toContain('"tea"');expect(check(doc).filter(p=>p.level==='error')).toEqual([]);
});
test('CSV table work shares the document budget',()=>expect(()=>selectTable(Array.from({length:20},()=>({a:1})),{columns:['a'],sort:'',conditions:[]},new Budget({steps:10,values:100,chars:100}))).toThrow(BudgetError));
test('default column order keeps the CSV header order, including numeric and prototype names',()=>{
 const doc=parse('# Page\n\n```csv explore\n2,1,__proto__,constructor\na,b,c,d\n```');expect(check(doc)).toEqual([]);
 expect(doc.llm).toContain('| 2 | 1 | __proto__ | constructor |');
});
test('legacy CSV projections keep keys that first occur on later rows',()=>{
 const doc=parse(source('query=".[] | if .qty > 1 then {many: .name} else {one: .name} end"'));
 expect(check(doc).filter(p=>p.level==='error')).toEqual([]);expect(doc.llm).toContain('| many | one |');expect(doc.llm).toContain('|  | cup |');
});
