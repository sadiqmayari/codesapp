// Runs the ten everyday jobs from the first tap to the last, on a phone, and fails when one stops.
//   node tools/jobs.mjs --dist=DIR [--only=sell,book] [--shots=DIR] [--talk]
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, serve } from './browser.mjs';

const arg = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, ...v] = a.slice(2).split('='); return [k, v.length ? v.join('=') : '1']; }));
/* A plain string is a tap on the first control that carries that text.
   'see:x' waits for text on the page, 'type:label=value' fills a field. */
const JOBS = {
  sell: ['agent', 'today-agent', ['Open the chat', 'Create the order from this chat', 'see:New order', 'Create order', 'see:created']],
  book: ['desk', 'orders-confirm', ['Confirm', 'see:confirmed', 'Book', 'see:88%', 'Book']],
  bulk: ['owner', 'orders', ['Book all 40', 'Book 40 now']],
  sheet: ['dispatch', 'dispatch', ['Make sheet', 'see:Load sheet for Leopards is ready', 'Papers']],
  pack: ['packer', 'pack', ['Scan the next parcel', 'Stoneware mug', 'Packed', 'see:17']],
  return: ['dispatch', 'returns-scan', ['Scan the next parcel', 'Scan the next parcel', 'Scan the next parcel', 'Receive 3 returns']],
  advice: ['desk', 'orders-problems', ['Try again', 'Ask for a new try']],
  statement: ['finance', 'today-finance', ['8 to 14 Dec', 'Accept', 'Accept', 'Apply: mark', 'see:paid']],
  profit: ['owner', 'pnl', ['Came back', 'Back', 'Cash', 'see:Cash']],
  hr: ['hr', 'team-today', ['Requests', 'Yes, sick leave', 'People', 'Add', 'type:First name=Noor A', 'type:03=0300 5550100', 'Packer', 'Add Noor', 'Payroll', 'Approve pay']],
};
const S = (t) => JSON.stringify(t);
const FIND = `window.__f=(T,k)=>{const a=document.querySelector('.app');const sc=[...a.querySelectorAll('.sheet')].pop()||a;const l=[...sc.querySelectorAll(k)].filter(e=>e.offsetParent&&!e.disabled);const n=e=>((e.getAttribute('aria-label')||'')+' '+e.textContent).replace(/\\s+/g,' ').trim();return l.find(e=>(e.getAttribute('aria-label')||e.textContent.trim())===T)||l.find(e=>n(e).startsWith(T))||l.find(e=>n(e).includes(T))}`;
const s = await serve(arg.dist || join(dirname(fileURLToPath(import.meta.url)), '..', 'dist')); const b = await browser(); let bad = 0;
try {
  for (const [id, [role, at, steps]] of Object.entries(JOBS)) {
    if (arg.only && !arg.only.split(',').includes(id)) continue;
    const p = await b.page(); await p.size(390, 844);
    await p.goto(`${s.url}?${new URLSearchParams({ shot: at, role, theme: 'light', live: 1 })}`); await p.eval(FIND);
    let stop = '';
    for (const [i, st] of steps.entries()) {
      let ok = false;
      for (let n = 0; n < 12 && !ok; n += 1) {
        if (st.startsWith('see:')) ok = await p.eval(`document.querySelector('.app').textContent.includes(${S(st.slice(4))})`);
        else if (st.startsWith('type:')) { const [l, v] = st.slice(5).split('='); ok = await p.eval(`(()=>{const a=document.querySelector('.app');const e=[...a.querySelectorAll('input,textarea')].filter(x=>x.offsetParent).find(x=>((x.placeholder||'')+(x.getAttribute('aria-label')||'')+(x.closest('label,.field')?.textContent||'')).includes(${S(l)}));if(!e)return false;e.value=${S(v)};e.dispatchEvent(new Event('input',{bubbles:true}));return true})()`); }
        else ok = await p.eval(`(()=>{const e=__f(${S(st)},'button,a,[role=button]');if(!e)return false;e.click();return true})()`);
        if (!ok) await p.wait(300);
      }
      await p.wait(900);
      if (arg.shots) writeFileSync(join(arg.shots, `job-${id}-${i + 1}.png`), await p.shot());
      if (!ok) { stop = st; break; }
    }
    const say = await p.eval(`(()=>{const a=document.querySelector('.app');const sc=[...a.querySelectorAll('.sheet')].pop()||a;return [...sc.querySelectorAll('button,a,[role=button],input')].filter(e=>e.offsetParent).map(e=>(e.disabled?'(off) ':'')+(e.getAttribute('aria-label')||e.textContent.trim()||e.placeholder).slice(0,40)).join(' | ')+'  TOAST '+(a.querySelector('.toast')?.textContent||'')})()`);
    if (stop || p.errors.length) bad += 1;
    console.log(`${stop ? 'STOPPED' : 'works  '} ${id}${stop ? ` at "${stop}"` : ''}${p.errors.length ? ` errors: ${p.errors[0]}` : ''}${arg.talk || stop ? `\n     ${say.slice(0, 900)}` : ''}`);
    p.close();
  }
} finally { await b.close(); s.close(); }
process.exitCode = bad ? 1 : 0;
