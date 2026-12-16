// Photograph screens.
//   node tools/shoot.mjs orders,order,pack --out=C:/tmp/a.png [--role=owner] [--theme=dark] [--w=390] [--h=844] [--cols=4] [--live] [--js="..."]
// An id may carry its own role: order@desk
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, serve } from './browser.mjs';

const arg = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => { const [k, ...v] = a.slice(2).split('='); return [k, v.length ? v.join('=') : '1']; }));
const ids = process.argv[2];
const dist = arg.dist || join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const w = +(arg.w || 390); const h = +(arg.h || 844);
const n = ids.split(',').length; const cols = Math.min(n, +(arg.cols || 4));
const W = cols * (w + 16) + 16; const rows = Math.ceil(n / cols); const H = rows * (h + 42) + 16;
const s = await serve(dist); const b = await browser(); const p = await b.page();
try {
  await p.size(W, H, +(arg.dpr || 1));
  const q = new URLSearchParams({ shot: ids, role: arg.role || 'owner', theme: arg.theme || 'light', w, h, ...(arg.live ? { live: 1 } : {}), ...(arg.p ? { p: arg.p } : {}) });
  await p.goto(`${s.url}?${q}`);
  if (arg.js) { await p.eval(arg.js); await p.wait(+(arg.after || 900)); }
  writeFileSync(arg.out, await p.shot());
  console.log(`${arg.out} ${W}x${H}`, p.errors.length ? `\nERRORS\n${p.errors.join('\n')}` : '');
} finally { p.close(); await b.close(); s.close(); }
