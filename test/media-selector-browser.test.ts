import {afterAll,beforeAll,describe,expect,test} from 'bun:test';
import {which} from 'bun';
import {launch,type Page} from '../scripts/cdp';
import {mediaSelectorFixture,mediaRowsJS} from './helpers/media-selector-fixture';
type Row={selector:string;missing:boolean;rows:number;ownRow:boolean;wrap:string;overflowX:string;overflow:boolean;more:string;mask:string;targets:{height:number;contained:boolean}[]};
const enabled=!!which('google-chrome')&&process.env.DH_CDP_TEST!=='0';
let f:Awaited<ReturnType<typeof mediaSelectorFixture>>,p:Page;
beforeAll(async()=>{if(!enabled)return;f=await mediaSelectorFixture();p=await launch();},90000);
afterAll(async()=>{await p?.close();f?.close();});
async function open(width:number,view='page'){await p.viewport(width,900,true);await p.goto(f.url+'/?view='+view);for(let i=0;i<50;i++){if(await p.eval<boolean>(`!!document.querySelector('.pv-edit-btn:not(:disabled)')`))return;await p.sleep(40);}throw Error('PDF not ready');}
describe.skipIf(!enabled)('PDF and audio choice sets use one scrolling row',()=>{
 for(const width of [360,390,430])for(const view of ['page','scroll'])test(`${width} ${view}: fit, highlight and chapter groups never wrap or share a row`,async()=>{
  await open(width,view);await p.eval(`(()=>{const b=document.querySelector('.pv-edit-btn');if(b.getAttribute('aria-expanded')!=='true')b.click()})()`);await p.sleep(60);
  const rows=await p.eval<Row[]>(mediaRowsJS);expect(rows.length).toBe(3);for(const r of rows){expect(r.missing,r.selector).toBe(false);expect(r.rows,r.selector).toBe(1);expect(r.ownRow,r.selector).toBe(true);expect(r.wrap,r.selector).toBe('nowrap');expect(r.overflowX,r.selector).toBe('auto');expect(r.targets.every(t=>t.height>=44&&t.contained),r.selector).toBe(true);if(r.overflow){expect(r.more).toContain('r');expect(r.mask).not.toBe('none');}}
  expect(await p.eval<boolean>('document.documentElement.scrollWidth>innerWidth')).toBe(false);
 });
 test('row keys scroll without selecting; native buttons keep their labels and activation',async()=>{
  await open(360);await p.eval(`(()=>{const b=document.querySelector('.pv-edit-btn');if(b.getAttribute('aria-expanded')!=='true')b.click()})()`);await p.sleep(50);
  for(const sel of ['.pv-tools[data-dh-selector]','.am-chapters']){await p.eval(`document.querySelector(${JSON.stringify(sel)}).focus()`);await p.key('End','End',35);await p.sleep(60);expect(await p.eval<number>(`document.querySelector(${JSON.stringify(sel)}).scrollLeft`)).toBeGreaterThan(0);await p.key('Home','Home',36);await p.sleep(60);expect(await p.eval<number>(`document.querySelector(${JSON.stringify(sel)}).scrollLeft`)).toBe(0);}
  expect(await p.eval<number>(`document.querySelectorAll('[role="radiogroup"][aria-label="Highlight colour"] [role="radio"]').length`)).toBe(4);
  await p.eval(`document.querySelector('[role="radio"][aria-label="Blue"]').focus()`);await p.key(' ','Space',32);await p.sleep(40);expect(await p.eval<string>(`document.querySelector('[aria-label="Blue"]').getAttribute('aria-checked')`)).toBe('true');
  await p.eval(`document.querySelector('.am-chapters button:last-child').focus()`);await p.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r'});await p.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});await p.sleep(60);expect(await p.eval<string>(`document.querySelector('.am-chapters [aria-current="true"]').textContent`)).toContain('The marker');
 });
});
