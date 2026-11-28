// The grey computer on the office desk, and the Memory Game window that keeps opening on it. Lane D.
//
// createDesktop(game) -> desktop
//   open() / close() / isOpen      show or hide the desktop (a DOM page fitted onto the monitor)
//   nextTask(name?)                start the next useless task now (or the named one); work never runs out
//   showGameWindow(variant)        the window comes back: 'first' | 'blinds' | 'spreadsheet' | 'drips' | 'final'
//                                  (Promise, resolves when it is fully open)
//   hideGameWindow()               take it away at once
//   autoClose()                    the cursor glides to the close button by itself, the game closes and
//                                  "Back to work." appears (Promise). Works over the live game (layer 'game')
//                                  and inside the office monitor.
//   refuseClose()                  the ending: the close button slides away twice, then blooms into a flower
//                                  (Promise). The window stays open.
//   openFree()                     after the ending: a quiet desktop where the inbox only counts up and
//                                  nothing is asked of you. Close (button, Esc or a click beside it) returns
//                                  to the game. Promise resolves when it closes.
//   update(dt)                     per frame: the fit, the task timers
// Extras: setStage(n) (0..5, how strange the office has become), setMonitor(rect | null), setQuad(points | null)
// (pin the page to four screen points, for tests), covering (the desktop hides the 3D view), task
// ({name, round}), debug helpers (finishTask, pressPlay).
// Events: desktop:task {name, done}, desktop:play {variant}, desktop:window {variant, open}, desktop:closed {free},
//         desktop:opening {variant} (the moment a game window starts to appear: the story starts its music on it).
//
// The page is W x H logical pixels (H follows the monitor's aspect) mapped onto the four projected corners of
// game.office.monitor with one CSS matrix3d (desktop-fit.js); in the 'game' layer, while it covers the live
// game, it is mapped onto the whole viewport instead. The cursor is the real mouse: pointer lock is off in
// the office, so the page takes ordinary clicks and the canvas around it keeps its drag-to-look.
// Cost: update() projects four points and writes one transform only when a corner moved; tasks touch the
// DOM only when something changes (the sync bar while it moves). Measured in tests/desktop-smoke.eval.js.
import { h, uiRoot, play as playSound } from '../ui/hud-dom.js';
import * as T from './desktop-words.js';
import { monitorCorners, homography, invert, apply, cssMatrix, usable, moved, rectQuad, projectPoint } from './desktop-fit.js';
import { ICON_SVG, CHROME_SVG, CHECK_SVG, CURSOR_SVG, TITLE_STROKE_SVG, flowerSvg, paintIsland } from './desktop-art.js';
import { makeTask, chrome, localRect, breakable } from './desktop-tasks.js';

// 800 logical px across: from the chair the monitor is about 620 screen px wide, so body text lands near 11 px.
export const W = 800;
const VARIANTS = new Set(['first', 'blinds', 'spreadsheet', 'drips', 'final']);
const NEXT_DELAY = 1.3;          // seconds between finishing a task and the next one opening
const AFTER_WORD = 1.6;          // "Back to work." stays this long before the next task
const FREE_EVERY = 2.6;          // the free inbox gets a new email this often
const BAR = 24;                  // menu bar height (logical px)
const wait = s => new Promise(r => setTimeout(r, s * 1000));
const animate = (el, frames, opts) => { try { return el.animate(frames, opts); } catch (e) { return null; } };
const done = a => (a && a.finished ? a.finished.catch(() => {}) : Promise.resolve());

export function createDesktop(game) {
  const bus = game.bus;
  const emit = (name, e) => { try { if (bus) bus.emit(name, e); } catch (err) { console.error('[desktop] ' + name + ' listener failed', err); } };
  const sound = name => playSound(game, name);
  const layerNow = () => game.layer || 'game';

  // ---------------------------------------------------------------- DOM
  const menuRight = h('span.dk-menu-right', null, h('span.dk-next', null, T.MENU.next), h('span.dk-clock', null, T.MENU.clock));
  const clock = menuRight.lastChild;
  const bar = h('header.dk-bar', null,
    h('span.dk-logo', { 'aria-hidden': 'true' }), h('strong.dk-app', null, T.MENU.app),
    ...T.MENU.menus.map(m => h('span.dk-menu', null, m)), menuRight);
  const icons = h('div.dk-icons', null, T.ICONS.map(ic => h('div.dk-icon', null, h('i.dk-icon-art', { html: ICON_SVG[ic.id] }), h('span.dk-icon-name', null, breakable(ic.label)))));
  const todoList = h('ol.dk-todo-list'), todoMoreEl = h('p.dk-todo-more');
  const todo = h('aside.dk-todo', { 'aria-label': T.TODO_TITLE }, h('h3.dk-todo-title', null, T.TODO_TITLE), todoList, todoMoreEl);
  const apps = h('div.dk-apps');
  const word = h('p.dk-word', { role: 'status', 'aria-live': 'polite' });
  const dim = h('div.dk-dim');
  const stripes = h('div.dk-stripes', { 'aria-hidden': 'true' });
  const pool = h('div.dk-pool', { 'aria-hidden': 'true' });
  const drips = h('div.dk-drips', { 'aria-hidden': 'true' }, pool);
  // paint runs down the lower part of the screen into a pool along its bottom edge (and on, in the room,
  // onto the keyboard: lane O's props.drips)
  for (let i = 0; i < 11; i++) {
    const d = h('i.dk-drip');
    d.style.left = (4 + i * 8.7 + ((i * 37) % 5)) + '%';
    d.style.top = (52 + ((i * 29) % 30)) + '%';
    d.style.width = (6 + ((i * 13) % 6)) + 'px';
    d.style.setProperty('--d', ((i * 0.41) % 1.9).toFixed(2) + 's');
    d.style.setProperty('--s', (2.6 + ((i * 17) % 10) / 6).toFixed(2) + 's');
    d.style.setProperty('--c', ['#6fae5b', '#f3c75a', '#ee8f7e', '#86b8d6', '#8cc46e', '#e8965a', '#a4d07a', '#9cc4e4', '#f2a3a0', '#f3c75a', '#6fae5b'][i]);
    drips.append(d);
  }

  // the Memory Game window: grey OS chrome around the only colour on the computer
  const closeBtn = h('button.dk-cb.dk-close', { type: 'button', 'aria-label': 'Close Memory Game', html: CHROME_SVG.close });
  const flower = h('i.dk-flower', { html: flowerSvg(), 'aria-hidden': 'true' });
  closeBtn.append(flower);
  const gBar = h('header.dk-win-bar.dk-gbar', null, h('span.dk-gicon', { 'aria-hidden': 'true' }), h('span.dk-win-title', null, T.GAME_TITLE), chrome(closeBtn));
  const paint = h('canvas.dk-paint', { 'aria-hidden': 'true' });
  const playBtn = h('button.dk-play', { type: 'button' }, T.PLAY);
  const gTitle = h('div.dk-gtitle', null, h('span.dk-gname', null, T.GAME_TITLE), h('i.dk-gstroke', { html: TITLE_STROKE_SVG }), playBtn);
  const gBody = h('div.dk-gbody', null, paint, gTitle);
  const gwin = h('section.dk-win.dk-game', { role: 'dialog', 'aria-label': T.GAME_TITLE, hidden: true }, gBar, gBody);
  const cursor = h('i.dk-cursor', { html: CURSOR_SVG, 'aria-hidden': 'true' });

  // the quiet free desktop after the ending
  const freeCount = h('strong.dk-mail-head');
  const freeList = h('ol.dk-mail-list');
  const freeClose = h('button.dk-cb.dk-close', { type: 'button', 'aria-label': T.FREE_CLOSE, html: CHROME_SVG.close });
  const freeWin = h('section.dk-win.dk-mail.dk-free', { role: 'dialog', 'aria-label': T.INBOX_TITLE, hidden: true },
    h('header.dk-win-bar', null, h('span.dk-win-title', null, T.INBOX_TITLE), chrome(freeClose)),
    h('div.dk-win-body', null, h('div.dk-tools', null, freeCount), freeList));

  const screen = h('div.dk-screen', null, h('div.dk-wall'), bar, icons, todo, apps, word, stripes, drips, dim, freeWin, gwin, cursor);
  const root = h('div.dk', { hidden: true }, screen);
  uiRoot().append(root);

  // ---------------------------------------------------------------- state
  let isOpen = false, cover = false, coverUntilOffice = false, free = false, freeResolve = null;
  let Hh = 500, shownLayer = null, hiddenFit = true, lastQ = null, matrix = null, inverse = null;
  let quadPin = null, monitorPin = null, stage = 0, stageSet = false;
  let task = null, taskName = null, order = -1, pending = -1, scripted = false, seq = 0;
  let todoMore = T.TODO_MORE_START;
  const rounds = {}, history = [];          // history: [{name, text}] of finished tasks
  const gw = { state: 'hidden', variant: null, breathe: 0, closing: false };
  let mouse = null, freeT = 0, freeN = 1204, freeI = 0, clockT = 0;
  let frameMs = 0;

  const stageNow = () => {
    if (stageSet) return stage;
    const o = game.office;
    return o && Number.isFinite(o.stage) ? o.stage : 0;
  };
  // Input reaches the tasks only on the office computer, with no window or scripted move in the way.
  const inputOK = () => isOpen && !scripted && !free && gw.state === 'hidden' && layerNow() !== 'game';

  // ---------------------------------------------------------------- the fit
  function monitor() {
    if (monitorPin) return monitorPin;
    const o = game.office;
    return o && o.monitor && Number.isFinite(o.monitor.w) ? o.monitor : null;
  }
  function setAspect(m) {
    const want = m ? Math.round(Math.max(380, Math.min(650, (W * m.h) / m.w))) : 500;
    if (want !== Hh) { Hh = want; screen.style.height = Hh + 'px'; lastQ = null; }
  }
  screen.style.width = W + 'px';
  screen.style.height = Hh + 'px';
  screen.style.visibility = 'hidden';            // until the first fit lands
  // The canvas fills the window (base.css), so the window's size is the viewport; it is read on resize only,
  // never per frame (a size read after the page changed would force a layout every frame).
  const vp = { w: window.innerWidth, h: window.innerHeight };
  const viewport = () => vp;
  const tmp = { x: 0, y: 0, z: 0 };
  function project(p) {
    const cam = game.renderer.camera;
    if (cam && cam.matrixWorldInverse && cam.projectionMatrix) return projectPoint(cam.matrixWorldInverse.elements, cam.projectionMatrix.elements, p, vp.w, vp.h);
    tmp.x = p.x; tmp.y = p.y; tmp.z = p.z;
    return game.renderer.project(tmp);
  }
  // Where the page goes this frame: four screen points, or null when the monitor is out of view.
  function targetQuad() {
    if (quadPin) return quadPin;
    const layer = layerNow();
    if (free && layer === 'game' && !monitorPin) return rectQuad(vp.w, vp.h, W, Hh, { frac: 0.86 });
    if (layer === 'game') return rectQuad(vp.w, vp.h, W, Hh, { stretch: true });
    const m = monitor();
    if (!m || !game.renderer || !game.renderer.project) return rectQuad(vp.w, vp.h, W, Hh, { frac: 0.72 });
    setAspect(m);
    const cam = game.renderer.camera;
    if (cam && cam.updateMatrixWorld) cam.updateMatrixWorld();
    const q = [];
    for (const c of monitorCorners(m, cam && cam.position)) {
      const s = project(c);
      if (!s || !s.visible) return null;
      q.push({ x: s.x, y: s.y });
    }
    return q;
  }
  function fit(force) {
    const q = targetQuad();
    const ok = !!q && usable(q);
    if (ok !== !hiddenFit) { hiddenFit = !ok; screen.style.visibility = ok ? '' : 'hidden'; }
    if (!ok) return;
    if (!force && moved(q, lastQ) < 0.05) return;
    const m = homography(W, Hh, q);
    if (!m) return;
    lastQ = q.map(p => ({ x: p.x, y: p.y }));
    matrix = m; inverse = invert(m);
    screen.style.transform = cssMatrix(m);
  }
  window.addEventListener('resize', () => { vp.w = window.innerWidth; vp.h = window.innerHeight; lastQ = null; if (shown()) fit(true); });
  // Screen point -> page point (the inverse of the fit), for dragging files.
  function toLocal(cx, cy) {
    if (!inverse) return { x: cx, y: cy };
    return apply(inverse, cx, cy);
  }

  // The page is drawn while it is open on the office computer, or while it covers the live game (a close,
  // the free desktop). Leaving the office for the game hides it unless one of those is running.
  const shown = () => isOpen && (layerNow() !== 'game' || cover || free);
  function syncShown() {
    const s = shown();
    if (root.hidden === s) {
      root.hidden = !s;
      if (s) { lastQ = null; fit(true); }
    }
    const layer = layerNow();
    if (layer !== shownLayer) {
      shownLayer = layer;
      root.dataset.layer = layer;
      if (layer !== 'game' && coverUntilOffice) { coverUntilOffice = false; cover = false; }
      lastQ = null;
    }
    // over the live game the game window is a hole the island shows through
    const live = layer === 'game' && gw.state === 'full' && !gw.closing;
    if (screen.classList.contains('is-live') !== live) screen.classList.toggle('is-live', live);
    // whatever the pointer holds on a task (a file mid-drag) is let go once input stops reaching the tasks:
    // a game window or a scripted move over them, the free desktop, the game layer, the desktop closed
    if (task && !inputOK()) cancelTask(task);
  }
  function cancelTask(t) { try { t.cancel(); } catch (e) { console.error('[desktop] task cancel failed', e); } }

  // ---------------------------------------------------------------- input on the page
  // Clicks and drags on the computer never reach the canvas behind it (where a drag turns your head).
  for (const ev of ['pointerdown', 'mousedown', 'click', 'contextmenu', 'wheel']) screen.addEventListener(ev, e => e.stopPropagation());
  screen.addEventListener('contextmenu', e => e.preventDefault());
  screen.addEventListener('pointermove', e => { if (!scripted) mouse = toLocal(e.clientX, e.clientY); });
  window.addEventListener('keydown', e => {
    if (free && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeFree(); return; }
    // at the desk every key you press is a key on the office keyboard, whatever it does (or does not do)
    if (shown() && layerNow() === 'office' && !e.repeat && game.mode === 'play') sound('office:key');
    if (!task || !inputOK() || !shown() || e.repeat && e.key.length === 1) return;
    if (task.key(e)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  root.addEventListener('pointerdown', e => { if (free && e.target === root) closeFree(); });

  // ---------------------------------------------------------------- tasks
  const ctxFor = name => ({
    round: rounds[name] || 0, stage: stageNow(), screen, toLocal, inputOK,
    play: sound,
    done: message => finishTask(name, message),
  });
  function clearTask(animateOut) {
    if (!task) return;
    const t = task;
    task = null; taskName = null;
    cancelTask(t);
    try { t.destroy(); } catch (e) { console.error('[desktop] task destroy failed', e); }
    if (animateOut) {
      t.el.classList.add('is-leaving');
      setTimeout(() => t.el.remove(), 260);
    } else t.el.remove();
  }
  function startTask(name) {
    pending = -1;
    clearTask(true);
    hideWord();
    let t;
    try { t = makeTask(name, ctxFor(name)); }
    catch (e) { console.error('[desktop] task ' + name + ' failed to start', e); return null; }
    task = t; taskName = name;
    order = T.TASKS.indexOf(name);
    t.el.classList.add('is-opening');
    apps.append(t.el);
    setTimeout(() => t.el.classList.remove('is-opening'), 400);
    drawTodo();
    emit('desktop:task', { name, done: false });
    return t;
  }
  function finishTask(name, message) {
    if (taskName !== name) return;
    history.push({ name, text: T.todoLine(name, rounds[name] || 0) });
    rounds[name] = (rounds[name] || 0) + 1;
    todoMore += T.TODO_MORE_STEP;
    drawTodo(name);
    emit('desktop:task', { name, done: true, message });
    pending = NEXT_DELAY;
  }
  function nextTask(name) {
    if (!isOpen) open();
    const pick = name && T.TASKS.includes(name) ? name : T.TASKS[(order + 1) % T.TASKS.length];
    return startTask(pick);
  }
  function ensureTask(name) { return taskName === name && task ? task : startTask(name); }

  // The "Today" list: what was just done, what is being done, what is next, and the pile behind it.
  function drawTodo(justDone) {
    const rows = [];
    for (const d of history.slice(-1)) rows.push({ n: d.name, text: d.text, state: 'done' });
    const cur = taskName && taskName !== justDone ? taskName : null;
    if (cur) rows.push({ n: cur, state: 'now' });
    let k = cur ? T.TASKS.indexOf(cur) : order;
    while (rows.length < 5) { k = (k + 1) % T.TASKS.length; rows.push({ n: T.TASKS[k], state: 'next' }); }
    todoList.replaceChildren(...rows.map(r => h('li.dk-todo-row', { dataset: { state: r.state } },
      h('i.dk-todo-box', { html: r.state === 'done' ? CHECK_SVG : '' }), h('span', null, r.text || T.todoLine(r.n, rounds[r.n] || 0)))));
    todoMoreEl.textContent = T.todoMore(todoMore);
  }

  // ---------------------------------------------------------------- the line in grey type
  function showWord(text) {
    word.textContent = text;
    word.classList.remove('is-on'); void word.offsetWidth; word.classList.add('is-on');
  }
  function hideWord() { word.classList.remove('is-on'); }

  // ---------------------------------------------------------------- the Memory Game window
  let painted = false;
  function paintOnce() {
    if (painted) return;
    painted = true;
    try { paintIsland(paint, W, Math.round(W / 1.6), 1.8); } catch (e) { console.error('[desktop] painting the window failed', e); }
  }
  // paint in an idle moment after boot, so the first window shows at once
  (window.requestIdleCallback || (f => setTimeout(f, 400)))(() => paintOnce());

  // Window rectangles in page coordinates.
  const rectFor = variant => {
    const top = BAR, avail = Hh - top;
    if (variant === 'full') return { x: 0, y: 0, w: W, h: Hh };
    if (variant === 'first') { const w = 318, hh = 226; return { x: W - w - 16, y: Hh - hh - 16, w, h: hh }; }
    const w = 470, hh = Math.min(316, avail - 36);
    return { x: Math.round((W - w) / 2) + 16, y: Math.round(top + (avail - hh) / 2), w, h: hh };
  };
  function place(r) {
    gwin.style.left = r.x + 'px'; gwin.style.top = r.y + 'px';
    gwin.style.width = r.w + 'px'; gwin.style.height = r.h + 'px';
  }
  function setGame(state, variant) {
    gw.state = state; gw.variant = variant || gw.variant;
    gwin.hidden = state === 'hidden';
    gwin.dataset.state = state;
    gwin.dataset.variant = gw.variant || '';
    syncShown();
  }
  function setDim(v, seconds = 0.8) {
    dim.style.transitionDuration = seconds + 's';
    dim.style.opacity = String(v);
    dim.classList.toggle('is-on', v > 0);
  }
  function resetEffects() {
    stripes.classList.remove('is-on');
    drips.classList.remove('is-on');
    gwin.classList.remove('is-reveal', 'is-bars', 'is-max', 'is-opening');
    gwin.style.clipPath = '';
    closeBtn.style.transform = '';
    gBar.classList.remove('is-shown');
  }

  async function showGameWindow(variant = 'first') {
    if (!VARIANTS.has(variant)) variant = 'first';
    const my = ++seq;
    const still = () => my === seq;
    if (!isOpen) open();
    paintOnce();
    hideWord();
    pending = -1;
    resetEffects();
    unbloom();
    gw.breathe = 0;
    playBtn.classList.remove('is-breathing');
    if (gw.state !== 'hidden' && variant !== 'final') setGame('hidden');
    const r = rectFor(variant);

    if (variant === 'first') {
      // Halfway through the inbox an email arrives with no subject. The screen dims; a small window opens in
      // the corner, in full colour.
      const inbox = ensureTask('inbox');
      await wait(0.5); if (!still()) return;
      if (inbox && inbox.arrive) await inbox.arrive();
      if (!still()) return;
      await wait(1.2); if (!still()) return;
      setDim(0.62, 1.4);
      await wait(1.3); if (!still()) return;
      place(r); setGame('windowed', variant); emit('desktop:opening', { variant });
      gwin.classList.add('is-opening');
      await done(animate(gwin, [{ opacity: 0, transform: 'translateY(14px) scale(0.94)' }, { opacity: 1, transform: 'none' }], { duration: 900, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' }));
    } else if (variant === 'blinds') {
      // Warm light from the blinds falls across the screen in stripes; when you turn back, the window is open.
      stripes.classList.add('is-on');
      setDim(0.4, 1.6);
      await wait(0.6); if (!still()) return;
      place(r); setGame('windowed', variant); emit('desktop:opening', { variant });
      await done(animate(gwin, [{ opacity: 0, filter: 'brightness(1.4) saturate(0.6)' }, { opacity: 1, filter: 'none' }], { duration: 1600, easing: 'ease-out' }));
    } else if (variant === 'spreadsheet') {
      // The zeros fill with colour on their own until the grid is a little picture of a tree and a sheep,
      // then the window opens out of the spreadsheet.
      const sheet = ensureTask('sheet');
      await wait(0.7); if (!still()) return;
      if (sheet && sheet.paint) await sheet.paint();
      if (!still()) return;
      await wait(0.8); if (!still()) return;
      const from = sheet && sheet.gridRect ? sheet.gridRect() : r;
      setDim(0.42, 1);
      place(r); setGame('windowed', variant); emit('desktop:opening', { variant });
      const sx = from.w / r.w, sy = from.h / r.h;
      const tx = from.x - r.x, ty = from.y - r.y;
      gwin.style.transformOrigin = '0 0';
      await done(animate(gwin, [
        { transform: 'translate(' + tx + 'px,' + ty + 'px) scale(' + sx + ',' + sy + ')', opacity: 0.2 },
        { transform: 'none', opacity: 1 },
      ], { duration: 1100, easing: 'cubic-bezier(0.3, 0.7, 0.2, 1)' }));
      gwin.style.transformOrigin = '';
    } else if (variant === 'drips') {
      // Night in the office: paint drips from the bottom of the screen, the progress bar runs backwards to
      // zero, and the window opens as if painted from the top down.
      const sync = ensureTask('sync');
      await wait(0.6); if (!still()) return;
      for (const d of drips.querySelectorAll('.dk-drip')) { d.style.animationName = 'none'; void d.offsetWidth; d.style.animationName = ''; }
      drips.classList.add('is-on');
      if (sync && sync.rewind) await sync.rewind(3.4);
      if (!still()) return;
      await wait(0.5); if (!still()) return;
      setDim(0.5, 1);
      place(r); setGame('windowed', variant); emit('desktop:opening', { variant });
      await done(animate(gwin, [{ clipPath: 'inset(0 0 100% 0 round 8px)' }, { clipPath: 'inset(0 0 0% 0 round 8px)' }], { duration: 1500, easing: 'cubic-bezier(0.4, 0.1, 0.3, 1)' }));
    } else if (layerNow() === 'game') {
      // 'final' over the live game: the window is simply there, ready to refuse to close.
      place(rectFor('full'));
      setGame('full', variant);
      cover = true; coverUntilOffice = true; gBar.classList.add('is-shown');
    } else {
      // 'final' in the office: after the night, nothing calls it; the window opens by itself, unhurried.
      await wait(0.4); if (!still()) return;
      setDim(0.45, 1.6);
      await wait(0.9); if (!still()) return;
      place(r); setGame('windowed', variant); emit('desktop:opening', { variant });
      await done(animate(gwin, [{ opacity: 0, transform: 'scale(0.86)' }, { opacity: 1, transform: 'scale(1.015)', offset: 0.75 }, { opacity: 1, transform: 'none' }], { duration: 1400, easing: 'cubic-bezier(0.25, 0.8, 0.3, 1)' }));
    }
    if (!still()) return;
    gwin.classList.remove('is-opening');
    emit('desktop:window', { variant, open: true });
  }

  function hideGameWindow() {
    seq++;
    scripted = false;
    resetEffects();
    setDim(0, 0.4);
    setGame('hidden');
    hideCursor();
    playBtn.classList.remove('is-breathing');
  }

  // Play: the window grows to fill the screen (the camera dollies in meanwhile), then the game takes over.
  playBtn.addEventListener('click', () => {
    if (gw.state !== 'windowed' || scripted) return;
    sound('office:click');
    playBtn.classList.remove('is-breathing');
    emit('desktop:play', { variant: gw.variant });
    maximise();
  });
  function maximise() {
    const from = { x: gwin.offsetLeft, y: gwin.offsetTop, w: gwin.offsetWidth, h: gwin.offsetHeight };
    const to = rectFor('full');
    place(to);
    setGame('full');
    gwin.classList.add('is-max');
    animate(gwin, [
      { left: from.x + 'px', top: from.y + 'px', width: from.w + 'px', height: from.h + 'px' },
      { left: to.x + 'px', top: to.y + 'px', width: to.w + 'px', height: to.h + 'px' },
    ], { duration: 850, easing: 'cubic-bezier(0.5, 0, 0.2, 1)' });
  }

  // ---------------------------------------------------------------- the cursor that moves by itself
  let cur = { x: W / 2, y: Hh / 2 }, cursorAnim = null;
  function showCursor(at) {
    cur = { x: at.x, y: at.y };
    cursor.style.transform = 'translate(' + cur.x + 'px,' + cur.y + 'px)';
    cursor.classList.add('is-on');
    screen.classList.add('is-scripted');
  }
  function hideCursor() {
    cursor.classList.remove('is-on', 'is-down');
    screen.classList.remove('is-scripted');
    if (cursorAnim) { try { cursorAnim.cancel(); } catch (e) { /* gone */ } cursorAnim = null; }
  }
  // A hand on a mouse: a slight arc, quick in the middle, careful at the end.
  function glide(to, seconds) {
    const from = { ...cur };
    const dx = to.x - from.x, dy = to.y - from.y, dist = Math.hypot(dx, dy) || 1;
    const bend = Math.min(60, dist * 0.18);
    const nx = -dy / dist * bend, ny = dx / dist * bend;
    const frames = [];
    const N = 28;
    for (let i = 0; i <= N; i++) {
      const k = i / N, e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      const arc = Math.sin(e * Math.PI) * 0.5;
      frames.push({ transform: 'translate(' + (from.x + dx * e + nx * arc).toFixed(1) + 'px,' + (from.y + dy * e + ny * arc).toFixed(1) + 'px)' });
    }
    cur = { x: to.x, y: to.y };
    cursor.style.transform = frames[N].transform;
    if (cursorAnim) { try { cursorAnim.cancel(); } catch (e) { /* replaced */ } }
    cursorAnim = animate(cursor, frames, { duration: seconds * 1000, easing: 'linear' });
    return cursorAnim ? done(cursorAnim) : wait(seconds);
  }
  // The close button's centre in page coordinates, the arrow's tip a little inside it.
  // (layout only: a dodging button's slide is added by the caller)
  const closeAt = () => { const r = localRect(closeBtn, screen); return { x: r.x + r.w / 2 - 2, y: r.y + r.h / 2 - 3 }; };
  const toward = (p, k) => ({ x: cur.x + (p.x - cur.x) * k, y: cur.y + (p.y - cur.y) * k });
  const cursorStart = () => (mouse && layerNow() !== 'game' ? { ...mouse } : { x: W * 0.5, y: Hh * 0.56 });
  async function press(el) {
    cursor.classList.add('is-down');
    if (el) el.classList.add('is-down');
    sound('office:click');
    await wait(0.14);
    cursor.classList.remove('is-down');
    if (el) el.classList.remove('is-down');
  }

  // Make sure the game window is up for a close: full over the live game, or as it is on the monitor.
  function ensureWindowForClose() {
    paintOnce();
    resetEffects();
    if (layerNow() === 'game') {
      cover = true;
      if (gw.state !== 'full') { place(rectFor('full')); setGame('full', gw.variant || 'final'); }
    } else if (gw.state === 'hidden') {
      place(rectFor('blinds')); setGame('windowed', gw.variant || 'final');
      setDim(0.45, 0.3);
    }
    syncShown();
    fit(true);
  }

  async function autoClose() {
    const my = ++seq;
    scripted = true; pending = -1;
    if (!isOpen) open();
    hideWord();
    unbloom();
    ensureWindowForClose();
    if (layerNow() === 'game') coverUntilOffice = true;
    if (gw.state === 'full') { gBar.classList.add('is-shown'); await wait(0.45); }
    if (my !== seq) return;
    showCursor(cursorStart());
    await wait(0.25);
    await glide(closeAt(), 1.15);
    if (my !== seq) return;
    closeBtn.classList.add('is-hover');
    await wait(0.38);
    await press(closeBtn);
    closeBtn.classList.remove('is-hover');
    if (my !== seq) return;
    // the game is gone at once, the way a window closes; the grey desktop is under it
    clearTask(false);
    setDim(0, 0.2);
    const out = animate(gwin, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(0.97)' }], { duration: 200, easing: 'ease-in' });
    syncShownAfterClose();
    await done(out);
    gw.closing = false;
    setGame('hidden');
    resetEffects();
    await wait(0.25);
    cursor.classList.remove('is-on');
    showWord(T.BACK_TO_WORK);
    emit('desktop:window', { variant: gw.variant, open: false });
    await wait(AFTER_WORD);
    if (my !== seq) return;
    hideCursor();
    scripted = false;
    pending = 0.6;
  }
  // Closing over the live game: the hole closes before the window fades, so the island never shows through.
  function syncShownAfterClose() { gw.closing = true; screen.classList.remove('is-live'); }

  async function refuseClose() {
    const my = ++seq;
    scripted = true; pending = -1;
    if (!isOpen) open();
    hideWord();
    unbloom();
    ensureWindowForClose();
    if (layerNow() === 'game') coverUntilOffice = true;
    if (gw.state === 'full') { gBar.classList.add('is-shown'); await wait(0.45); }
    if (my !== seq) return;
    showCursor(cursorStart());
    await wait(0.25);
    // reach for it; it slides away along the title bar, twice
    const base = closeAt();
    await glide(toward(base, 0.84), 0.95);
    if (my !== seq) return;
    dodge(-150);
    await wait(0.16);
    await glide(toward({ x: base.x - 150, y: base.y }, 0.82), 0.62);
    if (my !== seq) return;
    dodge(-270);
    await wait(0.2);
    await glide({ x: base.x - 270, y: base.y }, 0.55);
    if (my !== seq) return;
    closeBtn.classList.add('is-hover');
    await wait(0.3);
    await press(closeBtn);
    closeBtn.classList.remove('is-hover');
    // it blooms instead
    closeBtn.classList.add('is-bloom');
    sound('unlock');
    await glide({ x: cur.x - 70, y: cur.y + 90 }, 0.9);
    cursor.classList.remove('is-on');
    await wait(1.1);
    if (my !== seq) return;
    hideCursor();
    scripted = false;
    emit('desktop:window', { variant: 'final', open: true, bloomed: true });
  }
  function dodge(dx) { closeBtn.style.transform = 'translateX(' + dx + 'px)'; sound('ui:close'); }
  function unbloom() { closeBtn.classList.remove('is-bloom', 'is-hover', 'is-down'); closeBtn.style.transform = ''; }

  // ---------------------------------------------------------------- the free desktop after the ending
  function freeRow(isNew, minutesAgo = 0) {
    const [from, subject] = T.MAIL[(freeI++ * 5) % T.MAIL.length];
    const li = h('li.dk-mail-row.is-unread', null, h('i.dk-unread', { 'aria-hidden': 'true' }), h('span.dk-from', null, from), h('span.dk-subj', null, subject), h('time.dk-time', null, realClock(minutesAgo)));
    if (isNew) li.classList.add('is-new');
    return li;
  }
  function openFree() {
    seq++;
    free = true; scripted = false; pending = -1;
    clearTask(false); hideWord(); hideCursor(); resetEffects(); setDim(0, 0);
    setGame('hidden');
    freeList.replaceChildren();
    for (let i = 0; i < 12; i++) freeList.append(freeRow(false, i * 3 + (i * 7) % 4));
    freeCount.textContent = 'Inbox (' + T.freeCount(freeN) + ')';
    freeWin.hidden = false;
    screen.classList.add('is-free');
    root.dataset.free = 'true';
    // the overlay mode releases the pointer so the mouse can use the computer (main.js openOverlay)
    if (game.mode === 'play' && typeof game.openOverlay === 'function') { try { game.openOverlay('desktop'); } catch (e) { /* the caller manages modes */ } }
    open();
    return new Promise(resolve => { freeResolve = resolve; });
  }
  function closeFree() {
    if (!free) return;
    free = false;
    freeWin.hidden = true;
    screen.classList.remove('is-free');
    delete root.dataset.free;
    close();
    // inside the click or key press, so the game can take the pointer back
    if (game.mode === 'desktop' && typeof game.closeOverlay === 'function') { try { game.closeOverlay(); } catch (e) { /* caller */ } }
    emit('desktop:closed', { free: true });
    const r = freeResolve; freeResolve = null;
    if (r) r();
  }
  freeClose.addEventListener('click', () => { sound('ui:close'); closeFree(); });
  function tickFree(dt) {
    if ((freeT += dt) < FREE_EVERY) return;
    freeT = 0;
    freeN += 1 + (freeN % 3 === 0 ? 1 : 0);
    freeCount.textContent = 'Inbox (' + T.freeCount(freeN) + ')';
    freeList.prepend(freeRow(true));
    while (freeList.children.length > 14) freeList.lastChild.remove();
  }
  // After the ending the menu bar clock is just the time again.
  function realClock(minutesAgo = 0) { const d = new Date(Date.now() - minutesAgo * 60000); return d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0'); }

  // ---------------------------------------------------------------- open / close / update
  function open() {
    if (!isOpen) {
      isOpen = true;
      if (!task && !free && gw.state === 'hidden' && !scripted) startTask(T.TASKS[(order + 1) % T.TASKS.length]);
    }
    syncShown();
  }
  function close() {
    isOpen = false;
    cover = false; coverUntilOffice = false;
    syncShown();
  }

  function update(dt) {
    const t0 = performance.now();
    syncShown();
    if (!shown()) return;
    fit(false);
    if (free) {
      tickFree(dt);
      if ((clockT -= dt) <= 0) { clockT = 5; clock.textContent = 'Tue ' + realClock(); }
    } else if (clock.textContent !== T.MENU.clock) clock.textContent = T.MENU.clock;
    if (task) { try { task.update(dt); } catch (e) { console.error('[desktop] task update failed', e); } }
    // the next task comes on its own a moment after the last one (or after "Back to work.")
    if (pending >= 0 && !scripted && gw.state === 'hidden' && !free && layerNow() !== 'game' && !(game.cinema && game.cinema.active)) {
      if ((pending -= dt) <= 0) startTask(T.TASKS[(order + 1) % T.TASKS.length]);
    }
    // nobody misses the Play button: after a while it breathes
    if (gw.state === 'windowed' && !scripted && (gw.breathe += dt) > 5 && !playBtn.classList.contains('is-breathing')) playBtn.classList.add('is-breathing');
    frameMs = performance.now() - t0;
  }

  drawTodo();

  return {
    open, close, nextTask, showGameWindow, hideGameWindow, autoClose, refuseClose, openFree, update,
    get isOpen() { return isOpen; },
    get covering() { return shown() && (cover || free) && layerNow() === 'game'; },
    get task() { return taskName ? { name: taskName, round: rounds[taskName] || 0 } : null; },
    get gameWindow() { return gw.state; },
    get el() { return root; },
    get frameMs() { return frameMs; },
    setStage(n) { stage = Math.max(0, Math.min(5, n | 0)); stageSet = true; },
    setMonitor(m) { monitorPin = m || null; lastQ = null; },
    setQuad(q) { quadPin = q || null; lastQ = null; if (shown()) fit(true); },
    debug: {
      finishTask() { if (task && taskName) finishTask(taskName, 'debug'); },
      pressPlay() { playBtn.click(); },
      get current() { return task; },
      get screen() { return screen; },
      toLocal,
    },
  };
}
