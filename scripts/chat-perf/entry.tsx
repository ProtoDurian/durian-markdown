import React from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { parse } from '../../src/index';
import { DocumentView } from '../../src/react/strict';

const tick = () => new Promise<void>(r => setTimeout(r, 0));
(window as unknown as { __bench: (texts: string[]) => Promise<unknown> }).__bench = async (texts: string[]) => {
  const longs: number[] = [];
  const po = new PerformanceObserver(list => { for (const e of list.getEntries()) longs.push(e.duration); });
  po.observe({ entryTypes: ['longtask'] });
  const t0 = performance.now();
  const docs = texts.map(t => parse(t, { frontMatter: false }));
  const parseMs = performance.now() - t0;
  await tick();
  const host = document.getElementById('root')!;
  const mount: number[] = [];
  for (let i = 0; i < docs.length; i++) {
    const box = document.createElement('div');
    host.appendChild(box);
    const a = performance.now();
    flushSync(() => createRoot(box).render(<DocumentView doc={docs[i]!} />));
    void host.offsetHeight; // style + layout
    mount.push(performance.now() - a);
    await tick();
  }
  await new Promise(r => setTimeout(r, 300));
  po.disconnect();
  return { parseMs, mount, longs, nodes: host.querySelectorAll('*').length };
};
