// Smoke eval for lane D (body of an async function: game, sleep, shot). The grey computer on a fake monitor
// quad in perspective (a dark backdrop stands in for the room, and a painting under the page stands in for
// the island lane H renders on the monitor: it shows wherever the page has soaked away), every task played
// through the page's real hit-testing, the movement break, the errands, the dot and the blackout, the five
// arrivals mid-bloom and open, Play, the close over the live game (the colour drains, "Back to work."), the
// close button that refuses and blooms, the free desktop, and the office HUD sitting and standing.
// Prints what each step saw, the frame rate while the screen soaks, and the per-frame cost of desktop.update().
//   node tests/smoke.mjs --lane D4 --port 8403 --out /private/tmp/claude-501/gallery-D4/shots --eval tests/desktop-smoke.eval.js
const out = { checks: {}, events: [], cost: {} };
let step = 'setup';
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const until = async (fn, ms = 8000) => { const t0 = performance.now(); while (!fn()) { if (performance.now() - t0 > ms) return false; await sleep(50); } return true; };

// ---------------------------------------------------------------- set up: the desktop, a fake office
// The story director (lane S) drives the same desktop in a real run; here it is stopped so this eval alone
// decides what happens.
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
for (const n of ['desktop:task', 'desktop:play', 'desktop:window', 'desktop:closed', 'desktop:opening', 'desktop:break', 'desktop:sync', 'desktop:screen', 'desktop:soak']) game.bus.on(n, e => out.events.push(n + ' ' + JSON.stringify(e)));
// Each arrival's soak as it was announced (desktop:soak), with what the screen said and did at that moment:
// the island must already be the mode, and the front must take `seconds` from there to the open window.
out.soaks = [];
game.bus.on('desktop:soak', e => {
  const s = { ...e, u: +e.u.toFixed(3), v: +e.v.toFixed(3), mode: desk.screenMode, soaking: desk.debug.soaking, at: performance.now() };
  out.soaks.push(s);
});
game.bus.on('desktop:window', e => { const s = out.soaks[out.soaks.length - 1]; if (e.open && s && s.took === undefined) s.took = +((performance.now() - s.at) / 1000).toFixed(2); });
const seen = (name, from = 0) => out.events.slice(from).some(e => e.startsWith(name));
// What the screen said it was showing (desktop:screen {mode}) since the last time this was asked, as
// 'dot > island > work'. Lanes R and H draw the monitor's stand-in from it while you are on your feet.
out.modeLog = [];
let modeMark = 0;
const modesTo = label => {
  const m = out.events.slice(modeMark).filter(e => e.startsWith('desktop:screen ')).map(e => JSON.parse(e.slice('desktop:screen '.length)).mode).join(' > ') || '(no change)';
  modeMark = out.events.length;
  out.modeLog.push(label + ': ' + m);
  return m;
};
out.checks.modeAtStart = desk.screenMode;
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
// Frame gaps while something runs (the soak must hold 60 fps): {fps, worst gap in ms, frames over 20 ms}.
const framesWhile = async promise => {
  const gaps = []; let on = true, prev = performance.now();
  (function f(now) { if (!on) return; gaps.push(now - prev); prev = now; requestAnimationFrame(f); })(performance.now());
  const t0 = performance.now();
  await promise;
  on = false;
  const ms = performance.now() - t0;
  gaps.shift();
  return { seconds: +(ms / 1000).toFixed(1), fps: +(gaps.length / (ms / 1000)).toFixed(1), worst: +Math.max(0, ...gaps).toFixed(1), over20: gaps.filter(g => g > 20).length };
};

// The monitor about where it is from the chair at 1280 x 800 (about 616 x 381 px), turned a touch so the fit
// is in perspective.
const Q = [{ x: 330, y: 172 }, { x: 950, y: 186 }, { x: 944, y: 556 }, { x: 336, y: 566 }];
const backdrop = document.createElement('div');
backdrop.style.cssText = 'position:fixed;inset:0;z-index:0;pointer-events:none;background:radial-gradient(ellipse 60% 55% at 50% 48%, #3a3c40 0%, #1c1d20 60%, #111214 100%)';
const pts = q => q.map(p => p.x + ',' + p.y).join(' ');
const grow = (q, k) => { const cx = q.reduce((s, p) => s + p.x, 0) / 4, cy = q.reduce((s, p) => s + p.y, 0) / 4; return q.map(p => ({ x: cx + (p.x - cx) * k, y: cy + (p.y - cy) * k })); };
backdrop.innerHTML = '<svg width="100%" height="100%" style="position:absolute;inset:0"><polygon points="' + pts(grow(Q, 1.06)) + '" fill="#2b2d31" stroke="#4a4d52" stroke-width="2"/>' +
  '<polygon points="' + pts([{ x: 590, y: 580 }, { x: 690, y: 580 }, { x: 720, y: 640 }, { x: 560, y: 640 }]) + '" fill="#26282b"/>' +
  '<polygon points="' + pts([{ x: 120, y: 640 }, { x: 1160, y: 640 }, { x: 1280, y: 800 }, { x: 0, y: 800 }]) + '" fill="#202124" stroke="#36383c"/></svg>';
document.getElementById('ui').prepend(backdrop);
const screenEl = desk.debug.screen;
// the island on the monitor, as lane H will render it there: a painting on the same four corners, under the page
const { paintIsland } = await import('/src/office/desktop-art.js');
const island = document.createElement('canvas');
paintIsland(island, 800, 500, 1);
island.style.cssText = 'position:fixed;left:0;top:0;width:800px;height:500px;transform-origin:0 0;z-index:1;pointer-events:none';
backdrop.after(island);
// ... and, like lane H's quad, it is only there while the screen says it is the island (desktop:screen); the
// rest of the time the dark panel of the backdrop stands for lane R's mesh
const mirror = mode => { island.style.visibility = mode === 'island' ? '' : 'hidden'; };
game.bus.on('desktop:screen', e => mirror(e.mode));
mirror(desk.screenMode);
// Is the page drawn? Not when it is hidden, and not when it has faded to nothing.
const pageDrawn = () => { const s = getComputedStyle(screenEl); return !desk.el.hidden && s.visibility !== 'hidden' && +s.opacity > 0.01; };
// Flip the layer as the story does; in the game layer the page covers the whole view (no pinned quad, no
// fake office), and main.js asks for a pointer lock headless Chrome cannot give, so play resumes by hand.
const setLayer = l => {
  game.layer = l;
  const office = l === 'office';
  backdrop.style.display = island.style.display = office ? '' : 'none';
  desk.setQuad(office ? Q : null);
  if (game.debugPlay) game.debugPlay();
};
setLayer('office');
desk.open();
await sleep(700);
island.style.transform = screenEl.style.transform;

// click through the browser's own hit-testing on the transformed page (proves the fit and the page agree)
const centre = el => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
const hitClick = el => {
  const p = centre(el), t = document.elementFromPoint(p.x, p.y);
  const ok = !!t && (t === el || el.contains(t));
  if (!t) return false;
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) t.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: p.x, clientY: p.y, button: 0, pointerId: 1 }));
  t.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: p.x, clientY: p.y, button: 0 }));
  return ok;
};
// a key press; returns whether the computer took it (W A S D and Space must be left for standing up)
const key = k => {
  const e = new KeyboardEvent('keydown', { key: k, code: k === ' ' ? 'Space' : /^\d$/.test(k) ? 'Digit' + k : 'Key' + k.toUpperCase(), bubbles: true, cancelable: true });
  window.dispatchEvent(e);
  return e.defaultPrevented;
};
const drag = async (f, target, finish = true) => {
  const a = centre(f), b = centre(target);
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

try {
// ---------------------------------------------------------------- 1. the inbox, and the grey of everything
step = '1. the inbox';
out.checks.task1 = desk.task && desk.task.name;
out.checks.menuCorner = $('.dk-clock', screenEl).textContent + ' | ' + $('.dk-day', screenEl).textContent;
out.checks.greyCursor = [screenEl, $('.dk-mail-row', screenEl), $('.dk-mail .dk-btn', screenEl)].map(el => getComputedStyle(el).cursor.startsWith('url(')).join(',');
await shot('d-01-inbox');
const rows = $$('.dk-mail .dk-mail-row', screenEl);
let hits = 0;
for (const r of rows.slice(0, 6)) { if (hitClick(r)) hits++; await sleep(140); }
out.checks.inboxHits = hits + '/6';
out.checks.inboxUnread = $('.dk-mail-head', screenEl).textContent;
hitClick($('.dk-mail .dk-btn', screenEl));
await sleep(200);
out.checks.markAll = $('.dk-mail .dk-status', screenEl).textContent;
out.checks.noFocusKept = !screenEl.contains(document.activeElement);
// the page is hidden on a quad that is not really in view: the monitor almost in the plane of the eye (its far
// side thousands of pixels away), or off the edge of the view
const FLUNG_QUAD = [{ x: 1100, y: 300 }, { x: 14000, y: -4000 }, { x: 14000, y: 5000 }, { x: 1100, y: 620 }];
const hiddenOn = async q => { desk.setQuad(q); await sleep(120); const v = getComputedStyle(screenEl).visibility; desk.setQuad(Q); await sleep(120); return v; };
out.checks.hiddenWhenNotInView = await hiddenOn(FLUNG_QUAD) + ',' + await hiddenOn([{ x: 1400, y: 300 }, { x: 2000, y: 300 }, { x: 2000, y: 700 }, { x: 1400, y: 700 }]) + ' -> ' + getComputedStyle(screenEl).visibility;

// ---------------------------------------------------------------- the mandatory movement break
step = 'the mandatory movement break';
let ev = out.events.length;
desk.showBreak();
await sleep(500);
await shot('d-02-break');
out.checks.breakOpen = desk.breakOpen && seen('desktop:break {"open":true}', ev);
out.checks.breakText = $('.dk-break-words', screenEl).innerText.replace(/\s+/g, ' ');
out.checks.breakKeys = $$('.dk-break .dk-key', screenEl).map(k => k.textContent).join(' ');
hitClick($('.dk-break .dk-btn', screenEl));
await sleep(150);
out.checks.breakDismiss = $('.dk-break-note', screenEl).textContent + ' open=' + desk.breakOpen;
hitClick($('.dk-break .dk-close', screenEl));
window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
await sleep(100);
out.checks.breakStillOpen = desk.breakOpen;
if (game.mode !== 'play' && game.debugPlay) game.debugPlay();      // Esc pauses the game, as it should; carry on
// the keys that walk are left alone, and the work under the pop-up cannot be reached
out.checks.breakLeavesWASD = ['w', 'a', 's', 'd', ' '].map(k => key(k)).join(',');
const unreadBefore = $('.dk-mail-head', screenEl).textContent;
const underBreak = $$('.dk-mail .dk-mail-row.is-unread', screenEl)[0];
if (underBreak) hitClick(underBreak);
out.checks.breakBlocksWork = $('.dk-mail-head', screenEl).textContent === unreadBefore;
await shot('d-03-break-refuses');
desk.hideBreak();
out.checks.breakClosed = !desk.breakOpen && seen('desktop:break {"open":false}', ev);

// ---------------------------------------------------------------- arrival 1: the dot, and the first colour
step = 'arrival 1: the dot, and the first colour';
modesTo('between: the inbox and the break');
desk.dot(true);
await sleep(1500);
out.checks.dot = desk.dark;
await shot('d-04-dot');
ev = out.events.length;
const first = desk.showGameWindow('first');
await sleep(1150);
await shot('d-05-first-bloom-early');
out.checks.firstOpening = seen('desktop:opening {"variant":"first"}', ev) && desk.gameWindow === 'opening';
await sleep(650);
await shot('d-06-first-bloom-mid');
await sleep(700);
await shot('d-07-first-bloom-late');
await first;
await sleep(200);
out.checks.firstState = desk.gameWindow + ' dark=' + desk.dark;
out.checks.firstCoverGone = getComputedStyle($('.dk-cover', screenEl)).visibility;
await shot('d-08-first-open');
// Play
out.checks.playHit = hitClick($('.dk-play', screenEl));
await sleep(500);
await shot('d-09-play');
out.checks.afterPlay = desk.gameWindow + ' ' + seen('desktop:play', ev);
desk.hideGameWindow();
await sleep(300);
out.checks.afterHide = desk.gameWindow + ' cover=' + getComputedStyle($('.dk-cover', screenEl)).visibility;
out.checks.modesFirst = modesTo('arrival 1, then the window taken away');

// ---------------------------------------------------------------- 2. the spreadsheet, typed
step = '2. the spreadsheet, typed';
desk.nextTask('sheet');
await sleep(500);
for (let i = 0; i < 7; i++) { key('0'); await sleep(90); }
out.checks.sheetTakesDigits = key('7');
await sleep(150);
out.checks.onlyZero = $('.dk-sheet .dk-status', screenEl).textContent;
out.checks.zeros = desk.debug.current.zeros;
// letters are not the spreadsheet's: W A S D stand you up
out.checks.sheetLeavesWASD = ['w', 'a', 's', 'd', ' '].map(k => key(k)).join(',');
await shot('d-10-sheet-zeros');
// a click on a cell selects it, and the 0 button types
hitClick($$('.dk-sheet .dk-cell.is-f', screenEl)[9]);
hitClick($('.dk-zero', screenEl));
await sleep(100);
out.checks.zerosAfterButton = desk.debug.current.zeros;

// arrival 3: the spreadsheet paints itself, and the island grows out of the grid
ev = out.events.length;
modesTo('between: the spreadsheet, typed');
const sp = desk.showGameWindow('spreadsheet');
await sleep(3300);
await shot('d-11-sheet-painting');
out.checks.sheetOpening = seen('desktop:opening {"variant":"spreadsheet"}', ev);
await until(() => desk.debug.soaking, 6000);
await sleep(1100);
await shot('d-12-sheet-bloom-mid');
await sp;
await sleep(200);
out.checks.sheetState = desk.gameWindow;
await shot('d-13-sheet-open');
desk.hideGameWindow();
out.checks.modesSheet = modesTo('arrival 3, then the window taken away');

// ---------------------------------------------------------------- 3. files, then restoring them
step = '3. files, then restoring them';
desk.nextTask('files');
await sleep(500);
let files = $$('.dk-file', screenEl), archive = $('.dk-archive', screenEl);
let finals = files.filter(f => /^FINAL/.test(f.dataset.name));
const other = files.find(f => !/^FINAL/.test(f.dataset.name));
await drag(other, archive);
out.checks.wrongFile = $('.dk-files .dk-status', screenEl).textContent;
await drag(finals[0], archive);
await drag(finals[1], archive);
hitClick(finals[2]);            // the third one: click to pick up, click Archive
hitClick(archive);
await sleep(300);
out.checks.filesDone = $('.dk-files .dk-status', screenEl).textContent;
out.checks.saved = $('.dk-todo-saved', screenEl).textContent + ' on=' + $('.dk-todo-saved', screenEl).classList.contains('is-on') + ' ' + $('.dk-todo-more', screenEl).textContent;
await shot('d-14-files-done-saved');
await until(() => desk.task && desk.task.name === 'restore', 4000);
await sleep(450);
out.checks.afterFiles = desk.task && desk.task.name;
files = $$('.dk-restore .dk-file', screenEl); archive = $('.dk-restore .dk-archive', screenEl);
finals = files.filter(f => /^FINAL/.test(f.dataset.name));
out.checks.restoreAsks = $('.dk-ask', screenEl).innerText.replace(/\s+/g, ' ');
out.checks.restoreFiles = files.map(f => f.dataset.name).join(' ');
await shot('d-15-restore');
await drag(files.find(f => !/^FINAL/.test(f.dataset.name)), archive);
out.checks.restoreWrong = $('.dk-restore .dk-status', screenEl).textContent;
await drag(finals[0], archive);
await drag(finals[1], archive, false);
await shot('d-16-restore-drag');
finals[1].dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: centre(archive).x, clientY: centre(archive).y, button: 0, pointerId: 7 }));
await sleep(200);
hitClick(finals[2]);
hitClick(archive);
await sleep(300);
out.checks.restoreDone = $('.dk-restore .dk-status', screenEl).textContent;
await until(() => desk.task && desk.task.name === 'approve', 4000);

// ---------------------------------------------------------------- 4. approve, three deep
step = '4. approve, three deep';
await sleep(400);
hitClick($('.dk-dialog .dk-btn:not(.is-main)', screenEl));
await sleep(200);
out.checks.deny = $('.dk-dialog .dk-dlg-note', screenEl).textContent;
for (let i = 0; i < 2; i++) { const d = $$('.dk-dialog', screenEl).pop(); hitClick($('.dk-btn.is-main', d)); await sleep(380); }
out.checks.depth = $$('.dk-dialog', screenEl).length;

// ---------------------------------------------------------------- the errands: print it, then shred it
step = 'the errands: print it, then shred it';
desk.nextTask('print');
await sleep(500);
out.checks.print = $('.dk-errand', screenEl).innerText.replace(/\s+/g, ' ');
await shot('d-17-print');
await sleep(2200);
out.checks.printWaits = desk.task && desk.task.name;                 // it does not finish by itself
out.checks.wrongErrand = desk.finishTask('shred') + ',' + desk.finishTask('lunch');
ev = out.events.length;
out.checks.printFinished = desk.finishTask('print') + ',' + desk.finishTask('print') + ' ' + seen('desktop:task {"name":"print","done":true', ev);
await sleep(200);
out.checks.printStatus = $('.dk-errand-status', screenEl).textContent;
await until(() => desk.task && desk.task.name === 'shred', 4000);
await sleep(450);
out.checks.afterPrint = desk.task && desk.task.name;
out.checks.shred = $('.dk-errand', screenEl).innerText.replace(/\s+/g, ' ');
await shot('d-18-shred');
desk.finishTask();                                                    // no name: whatever is up
await until(() => desk.task && desk.task.name === 'sync', 4000);
out.checks.afterShred = desk.task && desk.task.name;                 // the round picks up after 'approve'

// ---------------------------------------------------------------- 5. sync, then arrival 4: the dark
step = '5. sync, then arrival 4: the dark';
await sleep(4200);
out.checks.syncAt4s = $('.dk-sync-pct', screenEl).textContent + ' ' + $('.dk-sync-text', screenEl).textContent;
hitClick($('.dk-sync .dk-btn', screenEl));
await sleep(200);
ev = out.events.length;
modesTo('between: files, restore, approve, the errands, sync');
const dr = desk.showGameWindow('drips');
await until(() => seen('desktop:sync {"below":true}', ev), 6000);
await sleep(1500);
out.checks.syncBelow = $('.dk-sync-pct', screenEl).textContent;
await shot('d-19-sync-below-zero');
desk.blackout(true);                                                  // the story's: every light in the building
await sleep(250);
out.checks.blackout = desk.dark + ' cursor=' + getComputedStyle(screenEl).cursor;
await shot('d-20-blackout');
await sleep(1750);
desk.blackout(false);
await sleep(250);
out.checks.darkAfterBlackout = desk.dark;                             // the screen stays dark: the lights never come back
await until(() => seen('desktop:opening {"variant":"drips"}', ev), 4000);
await sleep(1100);
await shot('d-21-drips');
await until(() => desk.debug.soaking, 4000);
await sleep(1250);
await shot('d-22-drips-bloom-mid');
await dr;
await sleep(200);
out.checks.dripsState = desk.gameWindow + ' dark=' + desk.dark;
await shot('d-23-drips-open');
desk.hideGameWindow();
out.checks.modesDrips = modesTo('arrival 4 with the story\'s blackout, then the window taken away');
// a blackout by itself: on at once, and off again
desk.blackout(true); await sleep(120);
const wasBlack = desk.dark;
desk.blackout(false); await sleep(600);
out.checks.blackoutAlone = wasBlack + ' -> ' + desk.dark;
out.checks.modesBlackoutAlone = modesTo('a blackout by itself');

// ---------------------------------------------------------------- 6. captcha
step = '6. captcha';
desk.nextTask('captcha');
await sleep(500);
hitClick($$('.dk-tile', screenEl)[0]);
hitClick($('.dk-captcha .dk-btn.is-main', screenEl));
await sleep(200);
out.checks.captchaWrong = $('.dk-captcha .dk-status', screenEl).textContent;
const { TILES } = await import('/src/office/desktop-words.js');
for (const t of $$('.dk-tile', screenEl)) if (TILES[t.dataset.kind]) hitClick(t);
await sleep(150);
hitClick($('.dk-captcha .dk-btn.is-main', screenEl));
await sleep(200);
out.checks.captchaDone = $('.dk-captcha .dk-status', screenEl).textContent;
await sleep(1600);
out.checks.afterCaptcha = desk.task && desk.task.name;

// ---------------------------------------------------------------- arrival 2: the painted page (stage 2: stranger mail)
step = 'arrival 2: the painted page';
desk.setStage(2);
desk.nextTask('inbox');
await sleep(400);
out.checks.strangeMail = $$('.dk-mail .dk-subj', screenEl).map(s => s.textContent).filter(s => /blinds/.test(s));
ev = out.events.length;
modesTo('between: the captcha, the stage 2 inbox');
const pg = desk.showGameWindow('blinds');                              // phase 3's name: taken as 'pages'
await sleep(450);
out.checks.pagesOpening = seen('desktop:opening {"variant":"pages"}', ev) && desk.gameWindow === 'opening';
await shot('d-24-page-slapped');
await until(() => desk.debug.soaking, 3000);
await sleep(1100);
await shot('d-25-page-bloom-mid');
await pg;
await sleep(200);
out.checks.pagesState = desk.gameWindow;
out.checks.modesPages = modesTo('arrival 2');
await shot('d-26-page-open');

// ---------------------------------------------------------------- the close over the live game
step = 'the close over the live game';
// Play, the layer flips to the game (the island renders), then the chapter ends and the character closes it.
hitClick($('.dk-play', screenEl));
await sleep(1000);
setLayer('game');
await sleep(300);
out.checks.hiddenInGame = desk.el.hidden;
ev = out.events.length;
const ac = desk.autoClose();
await sleep(600);
out.checks.coveringDuringClose = desk.covering;
await sleep(1400);
await shot('d-27-autoclose-hover');
await until(() => desk.debug.soaking, 3000);
await sleep(330);
await shot('d-28-colour-draining');
out.checks.modeWhileDraining = desk.screenMode + ' / ' + modesTo('Play, the game layer, the close up to the drain');
await sleep(330);
await shot('d-29-colour-drained');
await until(() => $('.dk-word', screenEl).classList.contains('is-on'), 3000);
await sleep(750);
out.checks.word = $('.dk-word', screenEl).textContent + ' on=' + $('.dk-word', screenEl).classList.contains('is-on');
await shot('d-30-back-to-work');
await ac;
out.checks.closedEvent = seen('desktop:window {"variant":"pages","open":false}', ev);
out.checks.modesClose = modesTo('the colour drained, "Back to work."');
// the pull-out lands in the office: the next task arrives by itself
setLayer('office');
await sleep(1200);
out.checks.nextAfterClose = desk.task && desk.task.name;
await shot('d-31-office-after-close');

// ---------------------------------------------------------------- arrival 5: the morning, in the office
step = 'arrival 5: the morning, in the office';
const fin = desk.showGameWindow('final');
await until(() => desk.debug.soaking, 3000);
await sleep(1500);
await shot('d-32-final-bloom-mid');
out.checks.hiddenMidArrival = desk.debug.soaking + ' ' + await hiddenOn(FLUNG_QUAD) + ' -> ' + getComputedStyle(screenEl).visibility;
await fin;
await sleep(200);
out.checks.finalOffice = desk.gameWindow;
await shot('d-33-final-open');
desk.hideGameWindow();
out.checks.modesFinalOffice = modesTo('arrival 5 in the office, then the window taken away');

// ---------------------------------------------------------------- the end: the close button refuses and blooms
step = 'the end: the close button refuses and blooms';
setLayer('game');
await desk.showGameWindow('final');
out.checks.finalOverGame = desk.gameWindow + ' covering=' + desk.covering;
out.checks.modesFinalOverGame = modesTo('the window over the live game');
const rc = desk.refuseClose();
await sleep(1900);
await shot('d-34-refuse-dodge');
await rc;
await shot('d-35-bloom');
setLayer('office');
await sleep(400);
await shot('d-36-bloom-on-monitor');
desk.close();

// ---------------------------------------------------------------- the free desktop after the ending
step = 'the free desktop after the ending';
setLayer('game');
const freeDone = desk.openFree();
await sleep(400);
await shot('d-37-free');
await sleep(5600);
out.checks.freeCount = $('.dk-free .dk-mail-head', screenEl).textContent;
out.checks.freeCover = desk.covering;
out.checks.modesFree = desk.screenMode + ' / ' + modesTo('the bloom, then the free desktop');
window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
await Promise.race([freeDone, sleep(1000)]);
out.checks.freeClosed = !desk.isOpen;

// ---------------------------------------------------------------- the office HUD, sitting and standing
step = 'the office HUD, sitting and standing';
const realWalker = game.walker;
const hud = $('.lh-hud');
const panelText = () => $$('.lh-hud .lh-panel').filter(p => getComputedStyle(p).display !== 'none').map(p => $$('li', p).map(li => li.innerText.replace(/\s+/g, ' ').trim()).join(' | '));
const posture = p => { game.walker = { posture: p, target: null, pos: null, locked: false, update() {}, lock() {}, standUp: async () => {}, sitDown: async () => {} }; };
posture('seated');
setLayer('office');
desk.open();
desk.nextTask('inbox');
// a flip to the office makes the cinema pull the view back by itself a moment later, and the panel steps
// aside while it does: wait for that to start and to finish
await sleep(1800);
await until(() => !(game.cinema && game.cinema.active) && hud.dataset.moving !== 'true', 8000);
await sleep(600);
out.checks.hudSeated = { layer: hud.dataset.layer, posture: hud.dataset.posture, panel: panelText(), cross: getComputedStyle($('.lh-cross')).display, hotbar: getComputedStyle($('.lh-bottom')).display, goal: getComputedStyle($('.lh-top')).display, away: desk.away };
await shot('d-38-hud-seated');
// while the story holds you in the chair (the opening), the panel does not say how to stand up
game.walker.locked = true;
await sleep(250);
out.checks.hudHeld = panelText();
game.walker.locked = false;
await sleep(250);
out.checks.hudFreed = panelText();
posture('standing');
// the page fades out as you get up: part way there after a tenth of a second, gone after four
await sleep(110);
const fadingOut = +(+getComputedStyle(screenEl).opacity).toFixed(2);
await sleep(290);
const mailBefore = $('.dk-mail-head', screenEl).textContent;
const pe = getComputedStyle(screenEl).pointerEvents;
// a press on the page goes through it to the canvas, so on your feet you can look and use things through it
const through = document.elementFromPoint(centre(screenEl).x, centre(screenEl).y);
hitClick($$('.dk-mail .dk-mail-row.is-unread', screenEl)[0]);
out.checks.hudStanding = { posture: hud.dataset.posture, panel: panelText(), cross: getComputedStyle($('.lh-cross')).display, hotbar: getComputedStyle($('.lh-bottom')).display, away: desk.away, pagePointer: pe, pressLandsOn: through && (through.id || through.tagName), ignoresClick: $('.dk-mail-head', screenEl).textContent === mailBefore, ignoresKeys: !key('0') };
// on your feet the page is not drawn at all (the room could not stand in front of it): it has faded out, it
// says it has no place on screen, and the work on it carries on unseen
out.checks.standingPage = { fadingOut, drawn: pageDrawn(), opacity: getComputedStyle(screenEl).opacity, visibility: getComputedStyle(screenEl).visibility, rect: desk.rect, monitorInView: !!desk.monitorRect, mode: desk.screenMode, task: desk.task && desk.task.name };
await shot('d-39-hud-standing');
game.walker.target = { id: 'printer', kind: 'printer' };
await sleep(300);
out.checks.hudAim = hud.dataset.aim;
await shot('d-40-hud-standing-aim');
// the panel keeps clear of the page: standing beside the desk the monitor fills the lower left of the view,
// right where the panel lives, so the panel moves to a spot that is clear and comes home afterwards
const BESIDE = [{ x: 28, y: 462 }, { x: 512, y: 470 }, { x: 510, y: 800 }, { x: 30, y: 800 }];
const touching = () => { const r = $('.lh-panel--office').getBoundingClientRect(), b = desk.monitorRect; return !!b && r.left < b.x1 && r.right > b.x0 && r.top < b.y1 && r.bottom > b.y0; };
backdrop.firstChild.style.visibility = 'hidden';
desk.setQuad(BESIDE);
await sleep(150);
island.style.transform = screenEl.style.transform;
await sleep(650);
out.checks.panelKeepsClear = { dock: hud.dataset.dock, touching: touching(), screen: desk.monitorRect && Object.values(desk.monitorRect).map(Math.round).join(',') };
await shot('d-44-panel-keeps-clear');
desk.setQuad(Q);
await sleep(150);
island.style.transform = screenEl.style.transform;
backdrop.firstChild.style.visibility = '';
await sleep(650);
out.checks.panelHome = hud.dataset.dock + ' touching=' + touching();
// an arrival plays the same on your feet, unseen: the page is not drawn at any moment of it, while the
// screen says what it is showing and announces its soak for the stand-in in the room; and the window's own
// things wait until you sit down
posture('standing');
modesTo('between: the HUD, seated and standing');
const unseen = { samples: 0, drawn: 0 };
let watching = true;
(async () => { while (watching) { unseen.samples++; if (pageDrawn()) unseen.drawn++; await sleep(40); } })();
const soaksBefore = out.soaks.length;
await desk.showGameWindow('final');
await sleep(400);
watching = false;
out.checks.arrivalUnseen = { ...unseen, modes: modesTo('arrival 5 on your feet'), soaks: out.soaks.length - soaksBefore, rect: desk.rect, window: desk.gameWindow };
const gwinEl = $('.dk-game', screenEl);
const own = () => 'drawn=' + pageDrawn() + ' far=' + gwinEl.classList.contains('is-far') + ' title=' + getComputedStyle($('.dk-gtitle', screenEl)).opacity + ' bar=' + getComputedStyle($('.dk-gbar', screenEl)).opacity + ' writing=' + gwinEl.classList.contains('is-writing');
out.checks.openStanding = desk.gameWindow + ' ' + own();
await shot('d-41-open-standing');
posture('seated');
await sleep(2300);
out.checks.openSatDown = desk.gameWindow + ' ' + own();
await shot('d-42-open-sat-down');
desk.hideGameWindow();
await sleep(300);
out.checks.hudSeatedAgain = hud.dataset.posture + ' away=' + desk.away + ' drawn=' + pageDrawn() + ' rect=' + !!desk.rect;
game.walker = realWalker;
setLayer('game');
await sleep(300);
out.checks.hudGame = $$('.lh-hud .lh-panel').filter(p => getComputedStyle(p).display !== 'none').length + ' panel(s), hotbar ' + getComputedStyle($('.lh-bottom')).display + ', cross ' + getComputedStyle($('.lh-cross')).display;
// the island's own panel, with the click rules of docs/STORY.md "Clicks, the satchel and chests"
out.checks.islandPanel = { rows: panelText(), height: Math.round($('.lh-hud .lh-panel:not(.lh-panel--office)').getBoundingClientRect().height) };
await shot('d-43-island-panel');
// ---------------------------------------------------------------- the soak holds its frame rate (no screenshots in the way)
step = 'the soak holds its frame rate';
setLayer('office');
desk.open();
await sleep(400);
desk.dot(true); await sleep(900);
out.cost.firstBloom = await framesWhile(desk.showGameWindow('first'));
desk.hideGameWindow(); await sleep(300);
out.cost.pagesBloom = await framesWhile(desk.showGameWindow('pages'));
// ... and the drain, over the live game at the full size of the view
hitClick($('.dk-play', screenEl)); await sleep(600);
setLayer('game'); await sleep(300);
out.cost.drainOverGame = await framesWhile(desk.autoClose());
desk.hideGameWindow();
setLayer('office');
await sleep(300);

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
// every arrival that soaked announced it once, with the island already the mode; the window opened `seconds`
// later (plus the 1.75 s the name takes to write itself for someone sitting at it)
out.checks.soaks = out.soaks.map(s => s.variant + ' ' + s.kind + ' ' + s.seconds + ' s from ' + s.u + ',' + s.v + ', mode ' + s.mode + ', soaking ' + s.soaking + (s.took !== undefined ? ', open after ' + s.took + ' s' : ''));
out.checks.modesBetween = out.modeLog.filter(l => l.startsWith('between')).map(l => l.split(': ').pop()).join(' | ');
running = false;
costs.sort((a, b) => a - b);
const q = p => costs.length ? +costs[Math.min(costs.length - 1, Math.floor(costs.length * p))].toFixed(3) : null;
out.cost = { ...out.cost, frames: costs.length, median: q(0.5), p95: q(0.95), p99: q(0.99), max: q(1) };
backdrop.remove(); island.remove();
return out;
