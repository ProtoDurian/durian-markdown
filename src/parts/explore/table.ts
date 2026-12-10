import type { Budget } from '../../core/budget';
import type { J } from '../log/jq';

export type Row = Record<string, J>;
export type Condition = { column: string; op: '~' | '=' | '<' | '>'; value: string };
export type TableOptions = { columns: string[]; sort: string; conditions: Condition[] };
export function tableColumns(rows: Row[],budget?:Budget):string[]{
 const columns=new Set<string>();
 for(const row of rows){budget?.charge(1);for(const key of Object.keys(row)){budget?.charge(key.length+1,1,key.length);columns.add(key);}}
 return [...columns];
}
export function readTableOptions(attrs: Record<string,string>, cols: string[], budget: Budget): TableOptions {
 const columns = attrs.columns === undefined ? cols : attrs.columns.split(',').map(c=>c.trim());
 const sort = attrs.sort ?? '';
 const conditions: Condition[] = [];
 budget.charge((attrs.columns?.length ?? 0)+(attrs.sort?.length ?? 0)+(attrs.where?.length ?? 0)+cols.length);
 if (columns.some(c=>!cols.includes(c)) || new Set(columns).size !== columns.length) throw Error('columns=: name each CSV column once, separated by commas');
 if (sort && !cols.includes(sort.replace(/^-/,''))) throw Error('sort=: name a CSV column, with - before it for descending order');
 if (attrs.where !== undefined) for (const part of attrs.where.split(';')) {
  budget.charge(part.length+cols.length);
  const m = part.trim().match(/^([^~<>=;]+?)\s*([~<>=])\s*(.+)$/);
  if (!m || !cols.includes(m[1].trim())) throw Error('where=: use column~text or column=number, column<number, column>number; join conditions with ;');
  if(conditions.some(c=>c.column===m[1].trim()))throw Error('where=: use one condition per column');
  if(m[2]!=='~' && !/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(m[3].trim())) throw Error('where=: =, < and > need a decimal number; use ~ for text contains');
  conditions.push({column:m[1].trim(),op:m[2] as Condition['op'],value:m[3].trim()});
 }
 return {columns,sort,conditions};
}
/** Filter and sort full rows. Projection is separate so readers can restore hidden columns. */
export function selectTable(rows: Row[], options: TableOptions, budget?: Budget): Row[] {
 budget?.charge(rows.length,rows.length);
 const out = rows.filter(row=>options.conditions.every(c=>{
  const value=row[c.column]; budget?.charge(1+c.value.length+(typeof value==='string'?value.length:1));
  if(c.op==='~')return String(value ?? '').toLowerCase().includes(c.value.toLowerCase());
  if(typeof value!=='number')return false;
  const n=Number(c.value);return c.op==='='?value===n:c.op==='<'?value<n:value>n;
 }));
 if(options.sort){const desc=options.sort.startsWith('-'),key=options.sort.replace(/^-/, '');
  out.sort((a,b)=>{const x=a[key],y=b[key];budget?.charge(1+String(x).length+String(y).length);const n=typeof x==='number'&&typeof y==='number'?x-y:String(x??'')<String(y??'')?-1:String(x??'')>String(y??'')?1:0;return desc?-n:n;});
 }
 return out;
}
export function tableMarkdown(rows: Row[], columns: string[], budget: Budget): string {
 const cell=(value: J|undefined)=>{const s=String(value??'');budget.charge(s.length+1,0,s.length);return s.replace(/\|/g,'\\|').replace(/\r?\n/g,'<br>');};
 return ['| '+columns.map(cell).join(' | ')+' |','| '+columns.map(()=> '---').join(' | ')+' |',...rows.map(r=>'| '+columns.map(c=>cell(r[c])).join(' | ')+' |')].join('\n');
}
/** A query result as a table: column names made unique (a repeated name gets _2, _3), rows as objects. */
export function asTable(columns: string[], values: J[][]): { headers: string[]; rows: Row[] } {
 const seen = new Map<string, number>(), headers = columns.map((c) => { const n = (seen.get(c) ?? 0) + 1; seen.set(c, n); return n === 1 ? c : `${c}_${n}`; });
 return { headers, rows: values.map((r) => { const o: Row = Object.create(null); headers.forEach((h, i) => { o[h] = r[i] ?? ''; }); return o; }) };
}
