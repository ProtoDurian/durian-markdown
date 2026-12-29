import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { writeFileSync, mkdirSync } from 'node:fs';
import { parse } from '../../src/index';
import { DocumentView } from '../../src/react/document';
import { mixed } from '../../test/text-gen';

// One current, immutable DOM for every historical stylesheet. No client effects,
// hydration, table observers, or active rich parts can change it during a swap.
const row=(text:string)=><div><DocumentView doc={parse(text,{frontMatter:false})}/></div>;
const rows=Array.from({length:120},(_,i)=>renderToStaticMarkup(row(mixed(2048+i%4*512)))).join('');
mkdirSync('style-history-results',{recursive:true});
writeFileSync('style-history-results/body.html',rows);
writeFileSync('style-history-results/row.html',renderToStaticMarkup(row(mixed(2048))));
