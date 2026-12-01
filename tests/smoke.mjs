// Headless smoke test: serves the repo, boots the game in headless Chrome with ?debug, enters play
// without pointer lock, optionally runs a lane script inside the page, and saves screenshots.
//
//   node tests/smoke.mjs --lane R --port 8102 [--out /abs/dir] [--eval tests/lanes/r.js] [--wait 2500] [--size 1280x800]
//                        [--query 'mode=host&name=Ada'] [--relay] [--protocol-timeout 600000]
//
// --query adds URL parameters after ?debug (the launch mode, room, name, relay: src/config.js).
// --relay serves the page through relay/server.js instead of the built-in static server, so the same origin
// also has the multiplayer relay at /relay (a host page and joining iframes then talk over real WebSockets).
//
// Takes a heavy slot (~/.claude/scripts/heavy-slot.sh) for the whole Chrome run and always gives it back.
// The --eval file must contain the BODY of an async function; it receives `game` (window.__game),
// `sleep(ms)` and `shot(name)` and may return any JSON-able value, which is printed.
// Exit code 1 when the page logged errors (boot stub fallbacks count as errors).
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';

import puppeteer from 'puppeteer-core';   // npm install (devDependency)
const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith('--') ? a.concat([[v.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]]) : a), []));
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const port = Number(args.port || 8130);
const lane = String(args.lane || 'smoke');
const out = args.out ? path.resolve(String(args.out)) : null;
const query = args.query && args.query !== true ? '&' + String(args.query).replace(/^[?&]+/, '') : '';
const [w, h] = String(args.size || '1280x800').split('x').map(Number);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const slotScript = process.env.HOME + '/.claude/scripts/heavy-slot.sh';
const slot = (cmd) => { if (!fs.existsSync(slotScript)) return; try { execFileSync('bash', [process.env.HOME + '/.claude/scripts/heavy-slot.sh', cmd, 'gallery-' + lane, ...(cmd === 'wait' ? ['900'] : [])], { stdio: 'inherit' }); } catch (e) { if (cmd === 'wait') throw e; } };

if (out) fs.mkdirSync(out, { recursive: true });
// A small static server in this process. Python's http.server dropped module requests under the
// burst of parallel imports at boot, which made lanes randomly fall back to their stubs.
const MIME = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.md': 'text/plain' };
let relay = null;
const server = args.relay ? null : http.createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = path.join(root, url.endsWith('/') ? url + 'index.html' : url);
  if (!file.startsWith(root)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(buf);
  });
});
if (args.relay) {
  const { createRelay } = await import('../relay/server.js');
  relay = createRelay({ port, host: '127.0.0.1', root, log: null });
  await relay.listen();
} else await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); });
slot('wait');
let browser, code = 0;
try {
  browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: 'new',
    // a whole-story eval runs for minutes; puppeteer's default 180 s protocol timeout would cut it off on a busy machine
    protocolTimeout: Number(args['protocol-timeout'] || 600000),
    args: ['--ignore-gpu-blocklist', '--enable-webgl', '--use-angle=metal', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
  });
  const page = await browser.newPage();
  // A smoke page never takes the pointer lock: a hidden Chrome that is granted one grabs the real cursor of
  // whoever is using this Mac. Without the method the game plays in drag-look (src/player/input.js).
  await page.evaluateOnNewDocument(() => { delete Element.prototype.requestPointerLock; });
  const logs = [];
  // Lanes H and S are still writing these two modules (phase 4, part 1). src/main.js asks the server whether
  // each is there before it imports it, and Chrome logs the 404 that answers "not yet": that line alone is
  // let through. TODO(integration): drop this (and loadIfThere in src/main.js) once both have landed.
  const NOT_YET = ['/src/office/haunt.js', '/src/ui/office-ui.js'];
  const notYet = m => /\b404\b/.test(m.text()) && NOT_YET.some(f => String((m.location() || {}).url || '').split('?')[0].endsWith(f));
  page.on('console', m => { const t = m.type(); if ((t === 'error' && !notYet(m)) || t === 'warning') logs.push(t + ': ' + m.text().slice(0, 800)); });
  page.on('pageerror', e => logs.push('pageerror: ' + e.message));
  page.on('requestfailed', r => { if (!r.url().includes('fonts.g')) logs.push('requestfailed: ' + r.url()); });
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  const t0 = Date.now();
  await page.goto(`http://127.0.0.1:${port}/?debug${query}`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__game && window.__game.mode === 'title', { timeout: 60000 });
  const bootMs = Date.now() - t0;
  await sleep(Number(args.wait || 1500));
  if (out) await page.screenshot({ path: path.join(out, '00-title.png') });
  await page.evaluate(() => window.__game.debugPlay());
  await sleep(800);
  const fps = await page.evaluate(() => new Promise(res => { let n = 0; const t0 = performance.now(); (function f() { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else res(n / 2); })(); }));
  let result = null;
  if (args.eval) {
    const body = fs.readFileSync(path.resolve(String(args.eval)), 'utf8');
    await page.exposeFunction('__shot', async name => { if (out) await page.screenshot({ path: path.join(out, String(name) + '.png') }); return true; });
    // Trusted input (real CDP events: they take pointer capture, unlike a PointerEvent built in the page):
    //   await __input('move', x, y, steps?)   await __input('down' | 'up', button?)
    //   await __input('keydown' | 'keyup', code)   a real key, by its code ('KeyW', 'Space', 'Escape')
    //   await __input('blur')                 another tab takes focus (a real window blur)
    //   await __input('focus')                this tab takes it back
    let other = null;
    await page.exposeFunction('__input', async (action, a, b, c) => {
      if (action === 'move') await page.mouse.move(Number(a), Number(b), { steps: Number(c) || 1 });
      else if (action === 'down') await page.mouse.down({ button: a || 'left' });
      else if (action === 'up') await page.mouse.up({ button: a || 'left' });
      else if (action === 'keydown') await page.keyboard.down(String(a));
      else if (action === 'keyup') await page.keyboard.up(String(a));
      else if (action === 'blur') { other = other || await browser.newPage(); await other.bringToFront(); }
      else if (action === 'focus') await page.bringToFront();
      else throw new Error('__input: no action ' + action);
      return true;
    });
    result = await page.evaluate(new Function('return (async () => { const game = window.__game; const sleep = ms => new Promise(r => setTimeout(r, ms)); const shot = n => window.__shot(n);\n' + body + '\n})();'));
  } else if (out) {
    await page.screenshot({ path: path.join(out, '01-play.png') });
  }
  console.log(JSON.stringify({ bootMs, fps, result }, null, 1));
  const errors = logs.filter(l => !l.includes('three.min.js') && !l.startsWith('warning: [.WebGL'));
  if (errors.length) { console.log('--- page errors/warnings ---\n' + errors.join('\n')); if (errors.some(l => !l.startsWith('warning'))) code = 1; }
  else console.log('no page errors');
} catch (e) {
  console.error('smoke failed:', e.message); code = 1;
} finally {
  if (browser) await browser.close();
  slot('give');
  if (relay) await relay.close(); else server.close();
}
process.exit(code);
