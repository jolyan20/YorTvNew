// A real Chrome for the tests and the demo screenshots, driven directly (DevTools protocol): nothing to install.
// The page's requests never reach the network: each test answers them itself (route), or they fail as when offline.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PAGE = 'file:///' + path.join(ROOT, 'dist/tv.html').replace(/\\/g, '/').replace(/^\//, '');
export const wait = ms => new Promise(r => setTimeout(r, ms));
const TYPES = { woff2: 'font/woff2', jpg: 'image/jpeg', png: 'image/png', svg: 'image/svg+xml', json: 'application/json', html: 'text/html; charset=utf-8' };

// the app's own files, as PhotoCache.java answers them on the TV
export function ownFiles(url) {
  const i = url.indexOf('/jolyan20/YorTvNew/master/'), rel = i > 0 ? decodeURIComponent(url.slice(i + 26).split('?')[0]) : '';
  if (!/^(assets|photos)\/[\w./-]+$/.test(rel) || rel.includes('..') || !existsSync(path.join(ROOT, rel))) return null;
  return { body: readFileSync(path.join(ROOT, rel)), type: TYPES[rel.split('.').pop()] };
}

export async function launch() {
  const exe = [process.env.CHROMIUM, '/usr/bin/google-chrome', '/usr/bin/chromium', 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(f => f && existsSync(f));
  if (!exe) throw new Error('Chrome is not installed: set CHROMIUM to its path');
  const dir = mkdtempSync(path.join(tmpdir(), 'yortv-'));
  const proc = spawn(exe, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + dir, '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--mute-audio', '--hide-scrollbars', '--allow-file-access-from-files',
    '--autoplay-policy=no-user-gesture-required', ...(process.env.CI ? ['--no-sandbox'] : []), 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  process.on('exit', () => proc.kill());   // a test that stops early leaves no browser behind
  const address = await new Promise((ok, no) => {
    let s = '';
    proc.stderr.on('data', d => { s += d; const m = s.match(/ws:\/\/\S+/); if (m) ok(m[0]); });
    proc.on('exit', () => no(new Error('Chrome did not start\n' + s)));
  });
  const ws = new WebSocket(address), calls = new Map(), pages = new Map();
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let id = 0;
  const send = (method, params = {}, sessionId) => new Promise((ok, no) => {
    calls.set(++id, { ok, no, method });
    ws.send(JSON.stringify({ id, method, params, sessionId }));
  });
  ws.onmessage = e => {
    const m = JSON.parse(e.data), c = calls.get(m.id);
    if (c) { calls.delete(m.id); return m.error ? c.no(new Error(c.method + ': ' + m.error.message)) : c.ok(m.result); }
    const p = pages.get(m.sessionId);
    if (p) p.on(m.method, m.params);
  };

  /** one page in a browser profile of its own. route(url, request) gives {body, type, status} or null (offline). */
  async function open(url, { width = 1920, height = 1080, route = ownFiles, init = '', mobile = false } = {}) {
    const { browserContextId } = await send('Target.createBrowserContext');
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const s = (method, params) => send(method, params, sessionId), errors = [], requests = [];
    pages.set(sessionId, { on(method, x) {
      if (method === 'Runtime.exceptionThrown') errors.push((x.exceptionDetails.exception || {}).description || x.exceptionDetails.text);
      if (method !== 'Fetch.requestPaused') return;
      const q = x.request;
      requests.push(q.method + ' ' + q.url + ' ' + (q.postData || ''));
      Promise.resolve(route(q.url, q)).then(a => a
        ? s('Fetch.fulfillRequest', { requestId: x.requestId, responseCode: a.status || 200, body: Buffer.from(a.body || '').toString('base64'),
          responseHeaders: [{ name: 'Content-Type', value: a.type || 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' }] })
        : s('Fetch.failRequest', { requestId: x.requestId, errorReason: 'InternetDisconnected' })).catch(() => {});
    } });
    await s('Page.enable'); await s('Runtime.enable');
    await s('Fetch.enable', { patterns: [{ urlPattern: 'http*' }] });
    await s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    if (init) await s('Page.addScriptToEvaluateOnNewDocument', { source: init });
    /** runs a function (with JSON arguments) or an expression in the page and gives back its value */
    const evaluate = async (f, ...args) => {
      const r = await s('Runtime.evaluate', { expression: typeof f === 'function' ? `(${f})(${args.map(a => JSON.stringify(a)).join(',')})` : f,
        awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text);
      return r.result.value;
    };
    const until = async (f, ms = 5000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(50)) if (await evaluate(f).catch(() => false)) return true; return false; };
    await s('Page.navigate', { url });
    await until(() => document.readyState === 'complete');
    return { evaluate, until, errors, requests, send: s,
      shot: async (file, quality = 86) => writeFileSync(file, Buffer.from((await s('Page.captureScreenshot',
        file.endsWith('.png') ? { format: 'png' } : { format: 'jpeg', quality })).data, 'base64')),
      size: (w, h) => s('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile }),
      close: async () => { pages.delete(sessionId); await send('Target.disposeBrowserContext', { browserContextId }); } };
  }
  const close = async () => {
    const gone = new Promise(r => proc.on('exit', r));
    send('Browser.close').catch(() => {});
    await Promise.race([gone, wait(5000)]);
    proc.kill();
    try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) { }
  };
  return { open, close };
}
