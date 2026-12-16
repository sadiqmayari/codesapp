// Photograph the preview itself: node tools/stage.mjs OUT W H "#hash" ["js to run first"] [dpr] [--dist=DIR]
import { writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, serve } from './browser.mjs';
const args = process.argv.slice(2); const dist = args.find((x) => x.startsWith('--dist='))?.slice(7);
const [out, w, h, hash = '', js, dpr = 1] = args.filter((x) => !x.startsWith('--dist='));
const s = await serve(dist ? resolve(dist) : join(dirname(fileURLToPath(import.meta.url)), '..', 'dist')); const b = await browser(); const p = await b.page();
try {
  await p.size(+w, +h, +dpr, +w < 700);
  await p.goto(s.url + hash);
  if (js) { const r = await p.eval(js); if (r !== undefined) console.log(r); await p.wait(900); }
  writeFileSync(out, await p.shot());
  console.log(out, p.errors.length ? p.errors.join('\n') : 'no errors');
} finally { p.close(); await b.close(); s.close(); }
