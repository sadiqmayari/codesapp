// A tiny browser driver: serves dist/ on a free port, starts its own headless
// Chrome and talks to it over the DevTools protocol. No packages needed.
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => p && existsSync(p));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function serve(dir) {
  return new Promise((ok) => {
    const s = createServer((q, r) => {
      const path = normalize(decodeURIComponent(q.url.split('?')[0])).replace(/^([\\/]|\.\.)+/, '') || 'index.html';
      const f = join(dir, path);
      if (path === 'favicon.ico') { r.writeHead(204); r.end(); return; }
      if (!existsSync(f)) { r.writeHead(404); r.end(); return; }
      r.writeHead(200, { 'content-type': TYPES[extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
      r.end(readFileSync(f));
    }).listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${s.address().port}/`, close: () => s.close() }));
  });
}
export async function browser() {
  if (!CHROME) throw new Error('Chrome was not found. Set CHROME to its path.');
  const dir = mkdtempSync(join(tmpdir(), 'ca-preview-'));
  const child = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--force-color-profile=srgb', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', 'about:blank'], { stdio: 'ignore' });
  const pf = join(dir, 'DevToolsActivePort');
  const close = async () => { child.kill(); await wait(500); try { rmSync(dir, { recursive: true, force: true }); } catch { /* Windows may still hold a file */ } };
  let port = '';
  /* Chrome writes this file while we look at it, so a busy file only means "not yet". */
  for (let i = 0; i < 150 && !port; i += 1) { await wait(100); try { port = readFileSync(pf, 'utf8').split('\n')[0]; } catch { port = ''; } }
  if (!port) { await close(); throw new Error('Chrome did not start'); }
  return { port, close, page: () => page(port) };
}
async function page(port) {
  const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  let id = 0; const wait4 = new Map(); const on = new Map(); const errors = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) { const w = wait4.get(d.id); wait4.delete(d.id); d.error ? w.no(new Error(d.error.message)) : w.ok(d.result); return; }
    if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
    if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.push(d.params.args.map((a) => a.value ?? a.description).join(' '));
    if (d.method === 'Network.responseReceived' && d.params.response.status >= 400) errors.push(`${d.params.response.status} ${d.params.response.url}`);
    on.get(d.method)?.forEach((f) => f(d.params));
  };
  const send = (method, params = {}) => new Promise((ok, no) => { id += 1; wait4.set(id, { ok, no }); ws.send(JSON.stringify({ id, method, params })); });
  const once = (m) => new Promise((r) => { const f = (p) => { on.get(m).delete(f); r(p); }; if (!on.has(m)) on.set(m, new Set()); on.get(m).add(f); });
  await Promise.all([send('Page.enable'), send('Runtime.enable'), send('Network.enable')]);
  const api = {
    send, errors,
    size: (w, h, dpr = 1, mobile = false) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile }),
    goto: async (url) => { const l = once('Page.loadEventFired'); await send('Page.navigate', { url }); await l; await api.eval('document.fonts.ready.then(()=>1)'); await wait(250); },
    eval: async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; },
    shot: async (o = {}) => Buffer.from((await send('Page.captureScreenshot', { format: o.format || 'png', quality: o.quality, captureBeyondViewport: !!o.clip, ...(o.clip ? { clip: { scale: 1, ...o.clip } } : {}) })).data, 'base64'),
    wait, close: () => ws.close(),
  };
  return api;
}
