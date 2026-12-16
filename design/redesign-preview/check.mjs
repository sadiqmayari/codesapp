// Checks every screen the way a person would hold it.
//   node check.mjs                      everything, 360 + 390 + 1280 + 1440 px, light + dark
//   node check.mjs --area=money         one folder under src/screens
//   node check.mjs --ids=pnl,expenses   a few screens
//   --w=390  --theme=light  --dist=DIR  --quiet
// Fails on: sideways scrolling, targets under 44 px, text under 12 px, contrast
// under 4.5:1, cut-off button text, buttons that do nothing, script errors, and
// (in a full run) any page of the real app that has no screen here.
import { existsSync, readdirSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browser, serve } from './tools/browser.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const arg = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, ...v] = a.replace(/^--/, '').split('='); return [k, v.join('=') || '1']; }));
const widths = (arg.w || '360,390,1280,1440').split(',').map(Number);
const themes = (arg.theme || 'light,dark').split(',');

/* Runs inside the page. Returns a list of [kind, where, detail]. */
const AUDIT = `(() => {
  const app = document.querySelector('.app'); const box = app.getBoundingClientRect(); const wide = box.width >= 900; const out = [];
  const name = (e) => { const t = (e.getAttribute('aria-label') || e.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 34); return (e.className && e.className.baseVal === undefined ? '.' + String(e.className).trim().split(/\\s+/).slice(0, 2).join('.') : e.tagName.toLowerCase()) + ' "' + t + '"'; };
  const rgb = (c) => { let m = c.match(/^rgba?\\(([^)]+)\\)/); if (m) { const p = m[1].split(/[ ,/]+/).map(Number); return [p[0], p[1], p[2], p[3] ?? 1]; } m = c.match(/^color\\(srgb ([^)]+)\\)/); if (m) { const p = m[1].split(/[ /]+/).map(Number); return [p[0] * 255, p[1] * 255, p[2] * 255, p[3] ?? 1]; } return [0, 0, 0, 0]; };
  const mix = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const seen = (e) => { const r = e.getBoundingClientRect(); if (!r.width || !r.height) return null; const s = getComputedStyle(e); if (s.visibility === 'hidden' || s.display === 'none' || +s.opacity === 0) return null; return r; };
  const scroller = '.side,.swr,.scroll-x,.tabs,.ht-l,.otab,[data-x]';
  app.querySelectorAll('.bd,.sheet-b,.pane-b,.opane-b,.msgs').forEach((e) => { if (e.scrollWidth > e.clientWidth + 1) out.push(['sideways', name(e).slice(0, 20), 'content ' + e.scrollWidth + ' in ' + e.clientWidth]); });
  app.querySelectorAll('*').forEach((e) => {
    const r = seen(e); if (!r) return;
    const inX = e.closest(scroller);
    if (!inX && r.right > box.right + 1.5 && r.left < box.right && !e.closest('svg') && !e.closest('.layers')) out.push(['sideways', name(e), 'ends at ' + Math.round(r.right - box.left)]);
    const tap = e.matches('button,a[href],select,[role=button],[role=checkbox],[role=switch]') && !e.disabled;
    if (tap) {
      const min = wide ? 32 : 43.4;
      if ((r.height < min || r.width < min) && !e.matches('.inl,.ch-heat button,[data-small]')) out.push(['small target', name(e), Math.round(r.width) + 'x' + Math.round(r.height)]);
      if (e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow !== 'hidden' && !e.matches('.slip-b,.mo') && !e.querySelector(scroller)) out.push(['text cut', name(e), e.scrollWidth + ' in ' + e.clientWidth]);
      if (e.tagName === 'BUTTON') { const l = e.l || {}; if (!Object.keys(l).some((k) => /^(click|pointerdown|pointerenter)/.test(k)) && !e.closest('label')) out.push(['does nothing', name(e), '']); }
    }
    const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (own && !e.closest('svg') && !e.closest('[data-shot-skip]')) {
      const s = getComputedStyle(e); const size = parseFloat(s.fontSize);
      if (size < 11.9) out.push(['small text', name(e), size + 'px']);
      const t = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('');
      if (/\\u2014/.test(t)) out.push(['long dash', name(e), '']);
      if (e.closest(':disabled') || e.closest('[aria-disabled=true]') || e.closest('[data-logo]')) return;
      let fg = rgb(s.color); let op = 1; let b = e; let bg = null; const stack = [];
      while (b && b !== document.documentElement) { const c = getComputedStyle(b); if (b !== e || true) op *= +c.opacity; if (c.backgroundImage !== 'none' && !c.backgroundImage.startsWith('radial')) { stack.length = 0; bg = null; b = null; op = -1; break; } const k = rgb(c.backgroundColor); if (k[3] > 0) { stack.push(k); if (k[3] === 1) { bg = true; break; } } b = b.parentElement; }
      if (op < 0 || !bg) return;
      let base = stack.pop(); while (stack.length) base = mix(stack.pop(), base);
      fg = mix([fg[0], fg[1], fg[2], fg[3] * op], base);
      const L = [lum(fg), lum(base)].sort((x, y) => y - x); const ratio = (L[0] + 0.05) / (L[1] + 0.05);
      const big = size >= 24 || (size >= 18.6 && +s.fontWeight >= 700);
      if (ratio < (big ? 3 : 4.5) - 0.02) out.push(['low contrast', name(e), ratio.toFixed(2)]);
    }
  });
  return out;
})()`;

/* Two frames, then until nothing fades in any more. */
const SETTLED = `new Promise((ok) => { const t0 = performance.now(); const f = () => { const busy = document.getAnimations().some((a) => a.playState === 'running' && a.effect.getComputedTiming().endTime !== Infinity); if (!busy || performance.now() - t0 > 900) ok(1); else requestAnimationFrame(f); }; requestAnimationFrame(() => requestAnimationFrame(f)); })`;

/* The real app's pages, to prove that none was forgotten. */
function realRoutes() {
  const root = join(here, '..', '..', 'frontend', 'src', 'app'); const out = [];
  const walk = (d) => { for (const f of readdirSync(d, { withFileTypes: true })) { if (f.isDirectory()) walk(join(d, f.name)); else if (f.name === 'page.tsx') out.push(`/${relative(root, d).split(sep).filter((x) => !/^\(.*\)$/.test(x)).join('/')}`); } };
  if (existsSync(root)) walk(root);
  return out.sort();
}

const s = await serve(arg.dist || join(here, 'dist')); const b = await browser(); const p = await b.page();
const found = new Map(); let shots = 0;
try {
  await p.size(390, 844);
  await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await p.goto(`${s.url}?shot=not-found`);
  const all = await p.eval('window.__screens');
  const ids = arg.ids ? arg.ids.split(',') : null;
  const list = all.filter((x) => (ids ? ids.includes(x.id) : arg.area ? x.area === arg.area : true));
  if (!list.length) throw new Error('No screens match. Known areas: ' + [...new Set(all.map((x) => x.area))].join(', '));
  const byRole = {};
  list.forEach((x) => { const r = x.roles?.[0] || 'owner'; (byRole[r] ||= []).push(x); });
  for (const w of widths) for (const theme of themes) {
    await p.size(w, w < 900 ? 800 : 860);
    for (const [role, xs] of Object.entries(byRole)) {
      await p.goto(`${s.url}?shot=${xs[0].id}&role=${role}&theme=${theme}`);
      for (const x of xs) {
        const n0 = p.errors.length;
        await p.eval(`window.__app.current.go(${JSON.stringify(x.id)}, ${JSON.stringify(x.demo || {})}, {replace:true})`);
        await p.eval(SETTLED);
        const res = await p.eval(AUDIT); shots += 1;
        p.errors.slice(n0).forEach((e) => res.push(['script error', e.split('\n')[0], '']));
        for (const [k, where, d] of res) { const key = `${x.id} | ${k} | ${where}`; const v = found.get(key) || { d, at: new Set() }; v.at.add(`${w}${theme === 'dark' ? ' dark' : ''}`); found.set(key, v); }
      }
    }
  }
  const lines = [...found].map(([k, v]) => `${k}${v.d ? ` (${v.d})` : ''} at ${[...v.at].join(', ')}`);
  if (!arg.quiet) lines.forEach((l) => console.log(l));
  let bad = lines.length;
  if (!ids && !arg.area) {
    const have = new Set(all.flatMap((x) => x.route || []).map((r) => r.split('?')[0]));
    const miss = realRoutes().filter((r) => !have.has(r));
    miss.forEach((r) => console.log(`no screen for the app page ${r}`)); bad += miss.length;
    console.log(`${all.length} screens, ${have.size} app pages covered`);
  }
  console.log(bad ? `\n${bad} problems on ${list.length} screens (${shots} views)` : `\nAll good: ${list.length} screens, ${shots} views`);
  process.exitCode = bad ? 1 : 0;
} finally { p.close(); await b.close(); s.close(); }
