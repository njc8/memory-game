// Smoke eval for lane D (body of an async function: game, sleep, shot). The grey computer on a fake monitor
// quad in perspective (a dark backdrop stands in for the office while lane O builds it), every task played
// through the page's real hit-testing, the five ways the Memory Game window comes back, Play, the close
// over the live game ("Back to work."), the close button that refuses and blooms, the free desktop, and the
// office HUD. Prints what each step saw and the per-frame cost of desktop.update().
//   node tests/smoke.mjs --lane D --port 8302 --out /private/tmp/claude-501/gallery-D/shots --eval tests/desktop-smoke.eval.js
const out = { checks: {}, events: [], cost: {} };
let step = 'setup';
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const frame = () => new Promise(r => requestAnimationFrame(() => r()));
const until = async (fn, ms = 8000) => { const t0 = performance.now(); while (!fn()) { if (performance.now() - t0 > ms) return false; await sleep(50); } return true; };

// ---------------------------------------------------------------- set up: the desktop, a fake office
// The story director (lane S) drives the same desktop in a real run; here it is stopped so this eval alone
// decides what happens (tests/e2e-story2.eval.js plays the real sequence).
if (game.story && typeof game.story.dispose === 'function') { game.story.dispose(); game.story.update = () => {}; }
let desk = game.desktop && !game.desktop.isStub ? game.desktop : null;
let ownLoop = false;
if (!desk) {
  const { createDesktop } = await import('/src/office/desktop.js');
  desk = createDesktop(game);
  game.desktop = desk;
  ownLoop = true;
}
out.checks.ownDesktop = ownLoop;
for (const n of ['desktop:task', 'desktop:play', 'desktop:window', 'desktop:closed']) game.bus.on(n, e => out.events.push(n + ' ' + JSON.stringify(e)));
let running = true, last = performance.now();
const costs = [];
if (!ownLoop) {
  (function sample() {
    if (!running) return;
    if (desk.isOpen) { costs.push(desk.frameMs); if (desk.frameMs > 4) out.cost.spikes = (out.cost.spikes || []).concat(step + ' ' + desk.frameMs.toFixed(1)); }
    requestAnimationFrame(sample);
  })();
}
if (ownLoop) {
  (function loop(now) {
    if (!running) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const t0 = performance.now();
    desk.update(dt);
    costs.push(performance.now() - t0);
    requestAnimationFrame(loop);
  })(performance.now());
}

// The monitor about where it is from the chair at 1280 x 800 (lane O's screen, lane C's seat: about
// 616 x 381 px), turned a touch so the fit is in perspective.
const Q = [{ x: 330, y: 172 }, { x: 950, y: 186 }, { x: 944, y: 556 }, { x: 336, y: 566 }];
const backdrop = document.createElement('div');
backdrop.style.cssText = 'position:fixed;inset:0;z-index:0;pointer-events:none;background:radial-gradient(ellipse 60% 55% at 50% 48%, #3a3c40 0%, #1c1d20 60%, #111214 100%)';
const pts = q => q.map(p => p.x + ',' + p.y).join(' ');
const grow = (q, k) => { const cx = q.reduce((s, p) => s + p.x, 0) / 4, cy = q.reduce((s, p) => s + p.y, 0) / 4; return q.map(p => ({ x: cx + (p.x - cx) * k, y: cy + (p.y - cy) * k })); };
backdrop.innerHTML = '<svg width="100%" height="100%" style="position:absolute;inset:0"><polygon points="' + pts(grow(Q, 1.06)) + '" fill="#2b2d31" stroke="#4a4d52" stroke-width="2"/>' +
  '<polygon points="' + pts([{ x: 590, y: 580 }, { x: 690, y: 580 }, { x: 720, y: 640 }, { x: 560, y: 640 }]) + '" fill="#26282b"/>' +
  '<polygon points="' + pts([{ x: 120, y: 640 }, { x: 1160, y: 640 }, { x: 1280, y: 800 }, { x: 0, y: 800 }]) + '" fill="#202124" stroke="#36383c"/></svg>';
document.getElementById('ui').prepend(backdrop);
// Flip the layer as the story does; in the game layer the page covers the whole view (no pinned quad, no
// fake office), and main.js asks for a pointer lock headless Chrome cannot give, so play resumes by hand.
const setLayer = l => {
  game.layer = l;
  const office = l === 'office';
  backdrop.style.display = office ? '' : 'none';
  desk.setQuad(office ? Q : null);
  if (game.debugPlay) game.debugPlay();
};
setLayer('office');
desk.open();
await sleep(700);

// click through the browser's own hit-testing on the transformed page (proves the fit and the page agree)
const centre = el => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
const hitClick = el => {
  const p = centre(el), t = document.elementFromPoint(p.x, p.y);
  const ok = !!t && (t === el || el.contains(t));
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) t.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: p.x, clientY: p.y, button: 0, pointerId: 1 }));
  t.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: p.x, clientY: p.y, button: 0 }));
  return ok;
};
const key = k => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: /^\d$/.test(k) ? 'Digit' + k : 'Key' + k.toUpperCase(), bubbles: true, cancelable: true }));
const screenEl = desk.debug.screen;

try {
// ---------------------------------------------------------------- 1. the inbox
step = '1. the inbox';
out.checks.task1 = desk.task && desk.task.name;
await shot('d-01-inbox');
const rows = $$('.dk-mail .dk-mail-row', screenEl);
let hits = 0;
for (const r of rows.slice(0, 6)) { if (hitClick(r)) hits++; await sleep(140); }
out.checks.inboxHits = hits + '/6';
out.checks.inboxUnread = $('.dk-mail-head', screenEl).textContent;
await shot('d-02-inbox-half');
hitClick($('.dk-mail .dk-btn', screenEl));
await sleep(200);
out.checks.markAll = $('.dk-mail .dk-status', screenEl).textContent;

// ---------------------------------------------------------------- interruption 1: the first colour
step = 'interruption 1: the first colour';
const first = desk.showGameWindow('first');
await sleep(2600);
await shot('d-03-first-email-dim');
await first;
await sleep(300);
out.checks.firstState = desk.gameWindow;
out.checks.nobody = !!$('.dk-mail-row.is-nobody', screenEl);
await shot('d-04-first-window');
// while the window is up the tasks under it do not take clicks
const before = $('.dk-mail-head', screenEl).textContent;
const under = $$('.dk-mail .dk-mail-row.is-unread', screenEl)[1];
if (under) hitClick(under);
out.checks.blockedUnderWindow = $('.dk-mail-head', screenEl).textContent === before;
// Play
out.checks.playHit = hitClick($('.dk-play', screenEl));
await sleep(450);
await shot('d-05-play-maximise');
await sleep(600);
out.checks.afterPlay = desk.gameWindow;
desk.hideGameWindow();

// ---------------------------------------------------------------- 2. the spreadsheet, typed
step = '2. the spreadsheet, typed';
desk.nextTask('sheet');
await sleep(500);
await shot('d-06-sheet');
for (let i = 0; i < 7; i++) { key('0'); await sleep(90); }
key('7');
await sleep(150);
out.checks.onlyZero = $('.dk-sheet .dk-status', screenEl).textContent;
out.checks.zeros = desk.debug.current.zeros;
await shot('d-07-sheet-zeros');
// a click on a cell selects it, and the 0 button types
hitClick($$('.dk-sheet .dk-cell.is-f', screenEl)[9]);
hitClick($('.dk-zero', screenEl));
await sleep(100);
out.checks.zerosAfterButton = desk.debug.current.zeros;

// interruption 3: the spreadsheet paints itself
const sp = desk.showGameWindow('spreadsheet');
await sleep(3400);
await shot('d-08-sheet-painting');
await sleep(1800);
await shot('d-09-sheet-painted');
await sp;
await sleep(200);
await shot('d-10-spreadsheet-window');
desk.hideGameWindow();

// ---------------------------------------------------------------- 3. files
step = '3. files';
desk.nextTask('files');
await sleep(500);
const files = $$('.dk-file', screenEl);
const archive = $('.dk-archive', screenEl);
const drag = async (f, finish = true) => {
  const a = centre(f), b = centre(archive);
  f.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: a.x, clientY: a.y, button: 0, pointerId: 7 }));
  for (let i = 1; i <= 10; i++) {
    const k = i / 10;
    f.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: a.x + (b.x - a.x) * k, clientY: a.y + (b.y - a.y) * k, pointerId: 7 }));
    await sleep(25);
  }
  if (!finish) return;
  f.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: b.x, clientY: b.y, button: 0, pointerId: 7 }));
  await sleep(200);
};
const finals = files.filter(f => /^FINAL/.test(f.dataset.name));
const other = files.find(f => !/^FINAL/.test(f.dataset.name));
await drag(other);
out.checks.wrongFile = $('.dk-files .dk-status', screenEl).textContent;
await drag(finals[0]);
await drag(finals[1], false);
await shot('d-11-files-drag');
finals[1].dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: centre(archive).x, clientY: centre(archive).y, button: 0, pointerId: 7 }));
await sleep(200);
// the third one: click to pick up, click Archive
hitClick(finals[2]);
hitClick(archive);
await sleep(300);
out.checks.filesDone = $('.dk-files .dk-status', screenEl).textContent;
await shot('d-12-files-done');
await until(() => desk.task && desk.task.name === 'approve', 4000);

// ---------------------------------------------------------------- 4. approve, three deep
step = '4. approve, three deep';
await sleep(400);
hitClick($('.dk-dialog .dk-btn:not(.is-main)', screenEl));
await sleep(200);
out.checks.deny = $('.dk-dialog .dk-dlg-note', screenEl).textContent;
for (let i = 0; i < 2; i++) { const d = $$('.dk-dialog', screenEl).pop(); hitClick($('.dk-btn.is-main', d)); await sleep(380); }
out.checks.depth = $$('.dk-dialog', screenEl).length;
await shot('d-13-approve-three-deep');
hitClick($('.dk-btn.is-main', $$('.dk-dialog', screenEl).pop()));
await sleep(300);
out.checks.approved = $('.dk-req-empty', screenEl).textContent;
await until(() => desk.task && desk.task.name === 'sync', 4000);

// ---------------------------------------------------------------- 5. sync, then interruption 4: the drips
step = '5. sync, then interruption 4: the drips';
await sleep(5200);
out.checks.syncAt5s = $('.dk-sync-pct', screenEl).textContent + ' ' + $('.dk-sync-text', screenEl).textContent;
hitClick($('.dk-sync .dk-btn', screenEl));
await sleep(200);
await shot('d-14-sync');
const dr = desk.showGameWindow('drips');
await sleep(2600);
await shot('d-15-drips-rewind');
await dr;
out.checks.syncAfterDrips = $('.dk-sync-pct', screenEl).textContent;
await sleep(200);
await shot('d-16-drips-window');
desk.hideGameWindow();

// ---------------------------------------------------------------- 6. captcha
step = '6. captcha';
desk.nextTask('captcha');
await sleep(500);
const tiles = $$('.dk-tile', screenEl);
hitClick(tiles[0]);
hitClick($('.dk-captcha .dk-btn.is-main', screenEl));
await sleep(200);
out.checks.captchaWrong = $('.dk-captcha .dk-status', screenEl).textContent;
const { TILES } = await import('/src/office/desktop-words.js');
for (const t of $$('.dk-tile', screenEl)) if (TILES[t.dataset.kind]) hitClick(t);
await sleep(150);
await shot('d-17-captcha');
hitClick($('.dk-captcha .dk-btn.is-main', screenEl));
await sleep(200);
out.checks.captchaDone = $('.dk-captcha .dk-status', screenEl).textContent;
await sleep(1600);
out.checks.afterCaptcha = desk.task && desk.task.name;

// ---------------------------------------------------------------- interruption 2: the blinds (stage 2: stranger mail)
step = 'interruption 2: the blinds (stage 2: stranger mail)';
desk.setStage(2);
desk.nextTask('inbox');
await sleep(400);
out.checks.strangeMail = $$('.dk-mail .dk-subj', screenEl).map(s => s.textContent).filter(s => /blinds/.test(s));
await desk.showGameWindow('blinds');
await sleep(300);
await shot('d-18-blinds-window');

// ---------------------------------------------------------------- the close over the live game
step = 'the close over the live game';
// Play, the layer flips to the game (the island renders), then the chapter ends and the character closes it.
hitClick($('.dk-play', screenEl));
await sleep(1000);
setLayer('game');
await sleep(300);
out.checks.hiddenInGame = desk.el.hidden;
await shot('d-19-game-layer-plain');
const ac = desk.autoClose();
await sleep(600);
out.checks.coveringDuringClose = desk.covering;
await sleep(900);
await shot('d-20-autoclose-reaching');
await sleep(550);
await shot('d-21-autoclose-hover');
await ac;
out.checks.word = $('.dk-word', screenEl).textContent + ' on=' + $('.dk-word', screenEl).classList.contains('is-on');
await shot('d-22-back-to-work');
// the pull-out lands in the office: the next task arrives by itself
setLayer('office');
await sleep(1200);
out.checks.nextAfterClose = desk.task && desk.task.name;
await shot('d-23-office-after-close');

// ---------------------------------------------------------------- the end: the close button refuses and blooms
step = 'the end: the close button refuses and blooms';
setLayer('game');
await desk.showGameWindow('final');
const rc = desk.refuseClose();
await sleep(1900);
await shot('d-24-refuse-dodge');
await sleep(1300);
await shot('d-25-refuse-second');
await rc;
await shot('d-26-bloom');
setLayer('office');
await sleep(400);
await shot('d-27-bloom-on-monitor');
desk.close();

// ---------------------------------------------------------------- the free desktop after the ending
step = 'the free desktop after the ending';
setLayer('game');
const freeDone = desk.openFree();
await sleep(400);
await shot('d-28-free');
await sleep(5600);
out.checks.freeCount = $('.dk-free .dk-mail-head', screenEl).textContent;
out.checks.freeCover = desk.covering;
key('Escape');
window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
await Promise.race([freeDone, sleep(1000)]);
out.checks.freeClosed = !desk.isOpen;

// ---------------------------------------------------------------- the office HUD
step = 'the office HUD';
setLayer('office');
desk.open();
await sleep(500);
const hud = $('.lh-hud');
out.checks.hud = { layer: hud.dataset.layer, panels: $$('.lh-hud .lh-panel').filter(p => getComputedStyle(p).display !== 'none').map(p => p.innerText.replace(/\s+/g, ' ')), hotbar: getComputedStyle($('.lh-bottom')).display, goal: getComputedStyle($('.lh-top')).display };
await shot('d-29-office-hud');
setLayer('game');
await sleep(300);
out.checks.hudGame = $$('.lh-hud .lh-panel').filter(p => getComputedStyle(p).display !== 'none').length + ' panel(s), hotbar ' + getComputedStyle($('.lh-bottom')).display;

} catch (e) { out.error = step + ': ' + e.message + ' ' + (e.stack || '').split('\n')[1]; }
// ---------------------------------------------------------------- what the page costs the frame
// fps with the desktop up on the monitor and with it closed, the same layer and view, twice each (the machine
// may be shared with other headless runs, so only the difference means anything)
const fpsFor = ms => new Promise(res => { let n = 0; const t0 = performance.now(); (function f() { n++; if (performance.now() - t0 < ms) requestAnimationFrame(f); else res(Math.round(n / (ms / 1000))); })(); });
out.cost.fps = [];
for (let i = 0; i < 2; i++) {
  desk.open(); await sleep(300); const on = await fpsFor(1500);
  desk.close(); await sleep(300); const off = await fpsFor(1500);
  out.cost.fps.push({ open: on, closed: off });
}

// ---------------------------------------------------------------- cost
running = false;
costs.sort((a, b) => a - b);
const q = p => costs.length ? +costs[Math.min(costs.length - 1, Math.floor(costs.length * p))].toFixed(3) : null;
out.cost = { ...out.cost, frames: costs.length, median: q(0.5), p95: q(0.95), p99: q(0.99), max: q(1) };
backdrop.remove();
return out;
