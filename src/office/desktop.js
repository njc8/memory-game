// The grey computer on the office desk, and the Memory Game window that keeps opening on it. Lane D.
//
// createDesktop(game) -> desktop
//   open() / close() / isOpen      show or hide the desktop (a DOM page fitted onto the monitor)
//   nextTask(name?)                start the next useless task now (or the named one); work never runs out.
//                                  Names: the round (desktop-words.js TASKS), the staged tasks, and the two
//                                  errands, 'print' (a print dialog with a Print button) and 'shred', which
//                                  only finishTask ends (src/office/errand.js does, in the room).
//   finishTask(name?)              complete the current task from outside (an errand done in the room). With a
//                                  name, only if that task is the one that is up. Returns whether it did.
//   showBreak() / hideBreak()      the mandatory movement break: a system pop-up nobody can dismiss
//   dot(on)                        the screen black with one small dot of colour in the middle
//   blackout(on)                   the screen fully dark, cursor included
//   showGameWindow(variant)        Memory Game arrives: 'first' | 'pages' | 'spreadsheet' | 'drips' | 'final'
//                                  ('blinds' is taken as 'pages'). Colour soaks through the screen until the
//                                  whole screen is a window on the island, then the title writes itself and
//                                  Play appears (Promise, resolves when Play can be clicked).
//   hideGameWindow()               take it away at once: the grey desktop is back
//   autoClose()                    the cursor glides to the close button by itself, the colour drains from
//                                  the screen and "Back to work." appears (Promise). Works over the live game
//                                  (layer 'game') and inside the office monitor.
//   refuseClose()                  the ending: the close button slides away twice, then blooms into a flower
//                                  (Promise). The window stays open.
//   openFree()                     after the ending: a quiet desktop where the inbox only counts up and
//                                  nothing is asked of you. Close (button, Esc or a click beside it) returns
//                                  to the game. Promise resolves when it closes.
//   update(dt)                     per frame: the fit, the task timers
// Extras: setStage(n) (0..5, how strange the office has become), setMonitor(rect | null), setQuad(points | null)
// (pin the page to four screen points, for tests), covering (the desktop hides the 3D view), task
// ({name, round}), gameWindow ('hidden' | 'opening' | 'windowed' | 'full'), breakOpen, away (you are on your
// feet: the computer ignores you), dark ('off' | 'dot' | 'dark' | 'black'), screenMode ('work' | 'dot' | 'dark' |
// 'island': what the screen is showing, for whoever draws its stand-in in the room), debug helpers.
// Events: desktop:task {name, done, message?}, desktop:play {variant}, desktop:window {variant, open, bloomed?},
//         desktop:closed {free}, desktop:break {open}, desktop:sync {below} (the Sync bar has passed zero),
//         desktop:print {file} (Print was clicked in the print dialog: the job waits at the printer),
//         desktop:opening {variant} (the moment an arrival's colour first shows: the story starts its music),
//         desktop:screen {mode} (whenever screenMode changes, and once when the desktop is made),
//         desktop:soak {seconds, u, v, variant, kind} (the moment an arrival's soak starts to move: its length
//         and where on the screen it starts, u from the left and v from the bottom, 0..1).
//
// The page is W x H logical pixels (H follows the monitor's aspect) mapped onto the four projected corners of
// game.office.monitor with one CSS matrix3d (desktop-fit.js); in the 'game' layer, while it covers the live
// game, it is mapped onto the whole viewport instead.
//
// The page has two parts. The cover is everything the grey computer draws (wallpaper, menu bar, tasks, the
// break, and the black of a dark screen). Over it sit the Memory Game window's own things (a thin title bar
// with its close button, the handwritten title, the crayon Play) and the cursor that moves by itself. When
// the game arrives the cover soaks away (desktop-soak.js) and the page is a hole: what shows is the monitor
// in the 3D scene behind the page, where lane H renders the island, live. When the game is closed the colour
// drains and the cover soaks back.
//
// Sitting and standing: the page is for whoever is sitting at it. It is DOM, drawn over the canvas, so nothing
// in the room can stand in front of it; while game.walker says you are standing (or the last office:posture
// did) it is not drawn at all. It fades out as you get up and in as you sit (about a quarter of a second),
// and meanwhile the monitor in the 3D scene shows a stand-in the room occludes properly: lane R's mesh for
// the grey work, the dot and the dark, lane H's live quad for the island. They follow desktop:screen {mode}
// and desktop:soak (desktop-screen.js). Unseen, everything carries on exactly as it would: tasks, arrivals,
// their Promises and their events. The page is also inert to the pointer while you stand (a press where it
// was reaches the canvas, so you can look and use things), it takes no key, and nothing new starts on it.
// The keys that stand you up (W, A, S, D, Space) are never taken by the computer at all. The game's own
// things (its title bar, its name, Play) wait for you to sit down: the name is written as you do.
// Cost: update() projects four points and writes one transform only when a corner moved; tasks touch the
// DOM only when something changes. An arrival's soak runs on its own frames. Measured in
// tests/desktop-smoke.eval.js.
import { h, uiRoot, play as playSound } from '../ui/hud-dom.js';
import * as T from './desktop-words.js';
import { monitorCorners, homography, invert, apply, cssMatrix, usable, moved, rectQuad, projectPoint, bounds, NEAR_EYE } from './desktop-fit.js';
import { ICON_SVG, CHROME_SVG, CHECK_SVG, CURSOR_SVG, TITLE_STROKE_SVG, MOUSE_SVG, flowerSvg, paintIsland, paintPlay } from './desktop-art.js';
import { makeTask, chrome, localRect, breakable } from './desktop-tasks.js';
import { createSoak, SOAK } from './desktop-soak.js';
import { screenModeOf, soakOrigin } from './desktop-screen.js';

// 800 logical px across: from the chair the monitor is about 620 screen px wide, so body text lands near 11 px.
export const W = 800;
const VARIANTS = new Set(['first', 'pages', 'spreadsheet', 'drips', 'final']);
const ALIAS = { blinds: 'pages' };   // phase 3's name for the second arrival, until the story says 'pages'
const NEXT_DELAY = 1.3;          // seconds between finishing a task and the next one opening
const AFTER_WORD = 1.6;          // "Back to work." stays this long before the next task
const FREE_EVERY = 2.6;          // the free inbox gets a new email this often
const SAVED_FOR = 2.8;           // "Saved." stays this long
const DRAIN = 1.0;               // the colour drains from the screen in about a second
const WRITE = 1.75;              // the title writes itself and Play appears (styles/office.css: dk-write, dk-play-in)
// How long each arrival takes from the call until Play can be clicked, roughly (for whoever sequences them).
export const ARRIVAL_SECONDS = { first: 5.3, pages: 5.2, spreadsheet: 9.7, drips: 11.5, final: 5.1 };
// The keys that get you out of the chair and walk you (lane C's walker). The computer never takes them.
const WALK_CODES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space']);
const wait = s => new Promise(r => setTimeout(r, s * 1000));
const animate = (el, frames, opts) => { try { return el.animate(frames, opts); } catch (e) { return null; } };
const done = a => (a && a.finished ? a.finished.catch(() => {}) : Promise.resolve());
const until = (fn, seconds) => new Promise(resolve => {
  const end = performance.now() + seconds * 1000;
  (function poll() { if (fn()) resolve(true); else if (performance.now() >= end) resolve(false); else setTimeout(poll, 40); })();
});
// How much pigment runs ahead of the soaking front: a tint over the grey desktop, a solid band over black.
const ON_GREY = 1.4, ON_BLACK = 2.4;
// Paint soaks slowly at first, runs, then creeps into the last corners.
const easeSoak = k => { const e = k * k * (3 - 2 * k); return 0.3 * k + 0.7 * e; };

export function createDesktop(game) {
  const bus = game.bus;
  const emit = (name, e) => { try { if (bus) bus.emit(name, e); } catch (err) { console.error('[desktop] ' + name + ' listener failed', err); } };
  const sound = name => playSound(game, name);
  const layerNow = () => game.layer || 'game';

  // ---------------------------------------------------------------- DOM: the cover (the grey computer)
  const clock = h('span.dk-clock', null, T.MENU.clock);
  const menuRight = h('span.dk-menu-right', null, h('span.dk-next', null, T.MENU.next), clock);
  const bar = h('header.dk-bar', null,
    h('span.dk-logo', { 'aria-hidden': 'true' }), h('strong.dk-app', null, T.MENU.app),
    ...T.MENU.menus.map(m => h('span.dk-menu', null, m)), menuRight);
  const icons = h('div.dk-icons', null, T.ICONS.map(ic => h('div.dk-icon', null, h('i.dk-icon-art', { html: ICON_SVG[ic.id] }), h('span.dk-icon-name', null, breakable(ic.label)))));
  const todoList = h('ol.dk-todo-list'), todoMoreEl = h('p.dk-todo-more');
  const savedEl = h('p.dk-todo-saved', { role: 'status', 'aria-live': 'polite' });
  const todo = h('aside.dk-todo', { 'aria-label': T.TODO_TITLE }, h('h3.dk-todo-title', null, T.TODO_TITLE), todoList, todoMoreEl, savedEl);
  const apps = h('div.dk-apps');
  const word = h('p.dk-word', { role: 'status', 'aria-live': 'polite' });

  // the mandatory movement break: over everything on the computer, and it has no way out
  const breakNote = h('span.dk-break-note', { role: 'status', 'aria-live': 'polite' });
  const breakClose = h('button.dk-cb.dk-close', { type: 'button', 'aria-label': T.BREAK.dismiss, html: CHROME_SVG.close });
  const breakBtn = h('button.dk-btn', { type: 'button' }, T.BREAK.dismiss);
  const breakWin = h('section.dk-win.dk-break-win', { role: 'alertdialog', 'aria-label': T.BREAK.head },
    h('header.dk-win-bar', null, h('span.dk-win-title', null, T.BREAK.title), chrome(breakClose)),
    h('div.dk-win-body', null,
      h('div.dk-break-top', null, h('i.dk-break-icon', { html: ICON_SVG.walk, 'aria-hidden': 'true' }),
        h('div.dk-break-words', null, h('strong', null, T.BREAK.head), h('span', null, T.BREAK.text))),
      h('div.dk-break-keys', null,
        h('div.dk-break-how', null, h('span.dk-wasd', null, T.BREAK.keys.map(k => h('kbd.dk-key', null, k))), h('span.dk-break-do', null, T.BREAK.walk)),
        h('div.dk-break-how', null, h('i.dk-mouse', { html: MOUSE_SVG, role: 'img', 'aria-label': T.BREAK.mouse }), h('span.dk-break-do', null, T.BREAK.look))),
      h('div.dk-break-foot', null, breakNote, breakBtn)));
  const breakEl = h('div.dk-break', { hidden: true }, breakWin);

  // what an arrival puts on the screen before the island shows: a painted page, a dark screen and its dot,
  // paint running down the lower part of the screen into a pool along its bottom edge
  const pageArt = h('canvas.dk-page-art');
  const pageEl = h('div.dk-page', { 'aria-hidden': 'true' }, pageArt);
  const dotEl = h('i.dk-dot');
  const black = h('div.dk-black', { 'aria-hidden': 'true', dataset: { mode: 'off' } }, dotEl);
  const pool = h('div.dk-pool', { 'aria-hidden': 'true' });
  const drips = h('div.dk-drips', { 'aria-hidden': 'true' }, pool);
  for (let i = 0; i < 11; i++) {
    const d = h('i.dk-drip');
    d.style.left = (4 + i * 8.7 + ((i * 37) % 5)) + '%';
    d.style.top = (52 + ((i * 29) % 30)) + '%';
    d.style.width = (6 + ((i * 13) % 6)) + 'px';
    d.style.setProperty('--d', ((i * 0.41) % 1.2).toFixed(2) + 's');
    d.style.setProperty('--s', (1.5 + ((i * 17) % 10) / 9).toFixed(2) + 's');
    d.style.setProperty('--c', ['#6fae5b', '#f3c75a', '#ee8f7e', '#86b8d6', '#8cc46e', '#e8965a', '#a4d07a', '#9cc4e4', '#f2a3a0', '#f3c75a', '#6fae5b'][i]);
    drips.append(d);
  }

  // the quiet free desktop after the ending
  const freeCount = h('strong.dk-mail-head');
  const freeList = h('ol.dk-mail-list');
  const freeClose = h('button.dk-cb.dk-close', { type: 'button', 'aria-label': T.FREE_CLOSE, html: CHROME_SVG.close });
  const freeWin = h('section.dk-win.dk-mail.dk-free', { role: 'dialog', 'aria-label': T.INBOX_TITLE, hidden: true },
    h('header.dk-win-bar', null, h('span.dk-win-title', null, T.INBOX_TITLE), chrome(freeClose)),
    h('div.dk-win-body', null, h('div.dk-tools', null, freeCount), freeList));

  const cover = h('div.dk-cover', null, h('div.dk-wall'), bar, icons, todo, apps, word, freeWin, breakEl, pageEl, black, drips);

  // ---------------------------------------------------------------- DOM: Memory Game's own things
  // A thin grey title bar with a close button that works like any other (until the very end), and on the
  // island itself the title in handwriting and a crayon Play. The window has no body: it is the island.
  const closeBtn = h('button.dk-cb.dk-close', { type: 'button', 'aria-label': 'Close Memory Game', html: CHROME_SVG.close });
  const flower = h('i.dk-flower', { html: flowerSvg(), 'aria-hidden': 'true' });
  closeBtn.append(flower);
  const gBar = h('header.dk-win-bar.dk-gbar', null, h('span.dk-gicon', { 'aria-hidden': 'true' }), h('span.dk-win-title', null, T.GAME_TITLE), chrome(closeBtn));
  const playArt = h('canvas.dk-play-art', { 'aria-hidden': 'true' });
  const playBtn = h('button.dk-play', { type: 'button' }, playArt, h('span.dk-play-word', null, T.PLAY));
  const gTitle = h('div.dk-gtitle', null, h('span.dk-gname', null, T.GAME_TITLE), h('i.dk-gstroke', { html: TITLE_STROKE_SVG }), playBtn);
  const gwin = h('section.dk-game', { role: 'dialog', 'aria-label': T.GAME_TITLE, hidden: true, dataset: { state: 'hidden' } }, gBar, gTitle);
  const cursor = h('i.dk-cursor', { html: CURSOR_SVG, 'aria-hidden': 'true' });

  const screen = h('div.dk-screen', null, cover, gwin, cursor);
  // under the page: for the second the colour takes to drain, what shows through the page is turned grey
  const drainEl = h('div.dk-drain', { 'aria-hidden': 'true', hidden: true });
  const root = h('div.dk', { hidden: true }, drainEl, screen);
  uiRoot().append(root);

  // ---------------------------------------------------------------- state
  let isOpen = false, overGame = false, coverUntilOffice = false, free = false, freeResolve = null;
  let Hh = 500, shownLayer = null, hiddenFit = true, lastQ = null, pageBox = null, matrix = null, inverse = null;
  let quadPin = null, monitorPin = null, stage = 0, stageSet = false;
  let task = null, taskName = null, taskDone = false, lastStarted = null, lastRound = null, pending = -1;
  let scripted = false, arriving = false, seq = 0;
  let todoMore = T.TODO_MORE_START, savedTimer = 0;
  let breakOpen = false, posture = 'seated', awayShown = false, draining = false, drainAnim = null;
  const rounds = {}, history = [];          // history: [{name, text}] of finished tasks
  const gw = { state: 'hidden', variant: null, breathe: 0, written: false, far: false };
  const dark = { blackout: false, dot: false, hold: false, endedAt: -1e9 };
  let islandOn = false, modeShown = null;   // the screen is (becoming) the island; the mode last said on desktop:screen
  let mouse = null, freeT = 0, freeN = 1204, freeI = 0, clockT = 0;
  let frameMs = 0;

  const soak = createSoak(cover, uiRoot(), () => ({ w: W, h: Hh }));

  const stageNow = () => {
    if (stageSet) return stage;
    const o = game.office;
    return o && Number.isFinite(o.stage) ? o.stage : 0;
  };
  // On your feet in the office the computer is just a thing on a desk: it takes no mouse and no keys.
  const away = () => posture === 'standing' && !free && layerNow() === 'office';
  const darkMode = () => (dark.blackout ? 'black' : dark.dot ? 'dot' : dark.hold ? 'dark' : 'off');
  // Input reaches the tasks only on the office computer, from the chair, with nothing in the way.
  const inputOK = () => isOpen && !scripted && !arriving && !free && !breakOpen && gw.state === 'hidden'
    && layerNow() !== 'game' && !away() && darkMode() === 'off';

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
      // behind the eye, or so nearly in its plane that the corner projects off toward infinity
      if (!s || !s.visible || s.w < NEAR_EYE) return null;
      q.push({ x: s.x, y: s.y });
    }
    return q;
  }
  // The page is drawn only on a quad that is really in view (desktop-fit.js usable): on screen, facing you,
  // not edge-on, no corner flung far outside. Anything else hides it, whatever it is in the middle of (an
  // arrival's soak carries on unseen), and the sheet under it that drains the colour goes with it.
  function fit(force) {
    const q = targetQuad();
    vp.aspect = W / Hh;
    const ok = !!q && usable(q, vp);
    if (ok !== !hiddenFit) { hiddenFit = !ok; screen.style.visibility = drainEl.style.visibility = ok ? '' : 'hidden'; }
    if (!ok) return;
    if (!force && moved(q, lastQ) < 0.05) return;
    const m = homography(W, Hh, q);
    if (!m) return;
    lastQ = q.map(p => ({ x: p.x, y: p.y }));
    pageBox = bounds(lastQ);
    matrix = m; inverse = invert(m);
    screen.style.transform = cssMatrix(m);
    if (draining) placeDrain();
  }
  window.addEventListener('resize', () => { vp.w = window.innerWidth; vp.h = window.innerHeight; lastQ = null; if (shown()) fit(true); });
  // Screen point -> page point (the inverse of the fit), for dragging files.
  function toLocal(cx, cy) {
    if (!inverse) return { x: cx, y: cy };
    return apply(inverse, cx, cy);
  }

  // The page is drawn while it is open on the office computer, or while it covers the live game (a close,
  // the free desktop). Leaving the office for the game hides it unless one of those is running.
  const shown = () => isOpen && (layerNow() !== 'game' || overGame || free);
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
      if (layer !== 'game' && coverUntilOffice) { coverUntilOffice = false; overGame = false; }
      lastQ = null;
    }
    const off = away();
    // on your feet the page is not drawn (styles/office.css fades it out and in), and takes no pointer
    if (off !== awayShown) { awayShown = off; screen.classList.toggle('is-away', off); root.classList.toggle('is-away', off); }
    // the open window's own things are for whoever is sitting at it: on your feet the screen is only the
    // island, and its name is written when you sit down
    const far = off && gw.state === 'windowed';
    if (far !== gw.far) { gw.far = far; gwin.classList.toggle('is-far', far); }
    if (gw.state === 'windowed' && !off && !gw.written) write();
    // whatever the pointer holds on a task (a file mid-drag) is let go once input stops reaching the tasks:
    // a game window or a scripted move over them, the break, the free desktop, the game layer, standing up
    if (task && !inputOK()) cancelTask(task);
  }
  function cancelTask(t) { try { t.cancel(); } catch (e) { console.error('[desktop] task cancel failed', e); } }

  // ---------------------------------------------------------------- sitting and standing
  function setPosture(p) {
    p = p === 'standing' ? 'standing' : 'seated';
    if (p === posture) return;
    posture = p;
    syncShown();
  }
  if (bus && typeof bus.on === 'function') bus.on('office:posture', e => { if (e && e.posture) setPosture(e.posture); });
  function readPosture() {
    const w = game.walker;
    if (w && typeof w.posture === 'string') setPosture(w.posture);
  }

  // ---------------------------------------------------------------- input on the page
  // Clicks and drags on the computer never reach the canvas behind it (where a drag turns your head).
  for (const ev of ['pointerdown', 'mousedown', 'click', 'contextmenu', 'wheel']) screen.addEventListener(ev, e => e.stopPropagation());
  screen.addEventListener('contextmenu', e => e.preventDefault());
  // nothing on the computer keeps the keyboard's focus after a click (Space would press it again, and Space
  // is one of the keys that stand you up)
  screen.addEventListener('mousedown', e => e.preventDefault());
  screen.addEventListener('pointermove', e => { if (!scripted) mouse = toLocal(e.clientX, e.clientY); });
  window.addEventListener('keydown', e => {
    if (free && e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeFree(); return; }
    if (away()) return;                    // on your feet the keys walk
    // at the desk every key you press is a key on the office keyboard, whatever it does (or does not do)
    if (shown() && layerNow() === 'office' && !e.repeat && game.mode === 'play') sound('office:key');
    // W, A, S, D and Space stand you up: they go on untouched, whatever is on the screen (no task has a
    // text field that could want them)
    if (WALK_CODES.has(e.code)) return;
    if (!task || !inputOK() || !shown() || e.repeat && e.key.length === 1) return;
    if (task.key(e)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  root.addEventListener('pointerdown', e => { if (free && e.target === root) closeFree(); });

  // ---------------------------------------------------------------- tasks
  const ctxFor = name => ({
    round: rounds[name] || 0, stage: stageNow(), screen, toLocal, inputOK,
    play: sound,
    done: message => finishTask(name, message),
    tell: (event, payload) => emit(event, payload),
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
    task = t; taskName = name; taskDone = false;
    lastStarted = name;
    if (T.TASKS.includes(name)) lastRound = name;
    t.el.classList.add('is-opening');
    apps.append(t.el);
    setTimeout(() => t.el.classList.remove('is-opening'), 400);
    drawTodo();
    emit('desktop:task', { name, done: false });
    return t;
  }
  // Finished: one flat line, the list grows by two, and the next task is on its way. Nothing else changes.
  function finishTask(name, message) {
    if (!task || taskDone || (name && taskName !== name)) return false;
    const n = taskName;
    taskDone = true;
    if (typeof task.finished === 'function') { try { task.finished(); } catch (e) { console.error('[desktop] task finished() failed', e); } }
    history.push({ name: n, text: T.todoLine(n, rounds[n] || 0) });
    rounds[n] = (rounds[n] || 0) + 1;
    todoMore += T.TODO_MORE_STEP;
    drawTodo(n);
    showSaved();
    emit('desktop:task', { name: n, done: true, message: message || task.message });
    pending = NEXT_DELAY;
    return true;
  }
  const nextName = () => T.taskAfter(lastStarted, lastRound);
  function nextTask(name) {
    if (!isOpen) open();
    return startTask(name && T.isTask(name) ? name : nextName());
  }
  function ensureTask(name) { return taskName === name && task && !taskDone ? task : startTask(name); }

  // The "Today" list: what was just done, what is being done, what is next, and the pile behind it.
  function drawTodo(justDone) {
    const rows = [];
    for (const d of history.slice(-1)) rows.push({ n: d.name, text: d.text, state: 'done' });
    const cur = taskName && taskName !== justDone ? taskName : null;
    if (cur) rows.push({ n: cur, state: 'now' });
    let k = lastStarted, round = lastRound;
    while (rows.length < 5) {
      k = T.taskAfter(k, round);
      if (T.TASKS.includes(k)) round = k;
      rows.push({ n: k, state: 'next' });
    }
    todoList.replaceChildren(...rows.map(r => h('li.dk-todo-row', { dataset: { state: r.state } },
      h('i.dk-todo-box', { html: r.state === 'done' ? CHECK_SVG : '' }), h('span', null, r.text || T.todoLine(r.n, rounds[r.n] || 0)))));
    todoMoreEl.textContent = T.todoMore(todoMore);
  }
  function showSaved() {
    savedEl.textContent = T.SAVED + ' ' + T.savedMore(T.TODO_MORE_STEP);
    savedEl.classList.add('is-on');
    animate(todoMoreEl, [{ backgroundColor: 'rgba(52, 58, 66, 0.2)' }, { backgroundColor: 'rgba(52, 58, 66, 0)' }], { duration: 1400, easing: 'ease-out' });
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => savedEl.classList.remove('is-on'), SAVED_FOR * 1000);
  }

  // ---------------------------------------------------------------- the line in grey type
  function showWord(text) {
    word.textContent = text;
    word.classList.remove('is-on'); void word.offsetWidth; word.classList.add('is-on');
  }
  function hideWord() { word.classList.remove('is-on'); }

  // ---------------------------------------------------------------- the mandatory movement break
  function showBreak() {
    if (breakOpen) return;
    if (!isOpen) open();
    breakOpen = true;
    breakNote.textContent = '';
    breakEl.hidden = false;
    breakWin.classList.add('is-opening');
    setTimeout(() => breakWin.classList.remove('is-opening'), 400);
    // nothing keeps the keyboard: W A S D are for walking now
    const a = document.activeElement;
    if (a && a !== document.body && typeof a.blur === 'function' && (root.contains(a) || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) a.blur();
    syncShown();
    emit('desktop:break', { open: true });
  }
  function hideBreak() {
    if (!breakOpen) return;
    breakOpen = false;
    breakEl.hidden = true;
    emit('desktop:break', { open: false });
  }
  // Every way out says the same thing.
  function breakRefuses() {
    if (!breakOpen || away()) return;
    sound('office:click');
    breakNote.textContent = T.BREAK.no;
    animate(breakWin, [{ transform: 'none' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(4px)' }, { transform: 'translateX(-2px)' }, { transform: 'none' }], { duration: 320, easing: 'ease-out' });
  }
  breakBtn.addEventListener('click', breakRefuses);
  breakClose.addEventListener('click', breakRefuses);

  // ---------------------------------------------------------------- a dark screen: the dot, the blackout
  function syncDark() {
    const m = darkMode();
    if (black.dataset.mode !== m) {
      black.dataset.mode = m;
      screen.classList.toggle('is-dark', m !== 'off');
    }
    syncMode();
  }
  // What the screen is showing, in one word, for whoever draws its stand-in in the room (desktop-screen.js).
  // Said on desktop:screen whenever it changes, and once when the desktop is made.
  function syncMode() {
    const m = screenModeOf({ island: islandOn, blackout: dark.blackout, dot: dark.dot, hold: dark.hold });
    if (m === modeShown) return;
    modeShown = m;
    emit('desktop:screen', { mode: m });
  }
  function clearDark() {
    dark.blackout = false; dark.dot = false; dark.hold = false;
    dotEl.classList.remove('is-swell');
    syncDark();
  }
  function dot(on) {
    on = !!on;
    if (on && !isOpen) open();
    if (on) hideBreak();
    dark.dot = on;
    syncDark(); syncShown();
  }
  function blackout(on) {
    on = !!on;
    if (on === dark.blackout) return;
    if (on && !isOpen) open();
    dark.blackout = on;
    if (!on) dark.endedAt = performance.now();
    syncDark(); syncShown();
  }

  // ---------------------------------------------------------------- the Memory Game window
  let painted = false;
  function paintOnce() {
    if (painted) return;
    painted = true;
    try { paintIsland(pageArt, 276, 178, 2); } catch (e) { console.error('[desktop] painting the page failed', e); }
    try { paintPlay(playArt, 176, 70, 2); } catch (e) { console.error('[desktop] drawing Play failed', e); }
  }
  // paint in an idle moment after boot, and have the first soak map ready, so the first arrival starts at once
  (window.requestIdleCallback || (f => setTimeout(f, 400)))(() => { paintOnce(); soak.prepare('first', { kind: 'bloom' }); });

  // The game's name writes itself across the island, is underlined, and Play is drawn (styles/office.css).
  function write() {
    gw.written = true;
    gwin.classList.remove('is-writing'); void gwin.offsetWidth; gwin.classList.add('is-writing');
  }
  function setGame(state, variant) {
    if (state !== 'windowed' || gw.state === 'hidden' || gw.state === 'opening') gw.written = state === 'full';
    gw.state = state;
    if (variant) gw.variant = variant;
    gwin.hidden = state === 'hidden' || state === 'opening';
    gwin.dataset.state = state;
    gwin.dataset.variant = gw.variant || '';
    syncShown();
  }
  // The cover is there (the grey computer), or gone (the page is a hole onto the island).
  function coverBack() { soak.clear(); cover.classList.remove('is-gone'); islandOn = false; syncMode(); }
  function coverAway() { soak.clear(); cover.classList.add('is-gone'); islandOn = true; syncMode(); }
  // An arrival's soak. At the moment its front starts to move the screen counts as the island, and the soak
  // is announced: how long it takes and where on the screen it starts (u from the left, v from the bottom),
  // so the island on the monitor in the room can be revealed with the same timing for someone standing.
  // (The mode is said first, the soak second: whoever shows the island on 'island' then starts its reveal.)
  const soakIn = opts => soak.run({
    ...opts,
    onStart: () => {
      islandOn = true; syncMode();
      emit('desktop:soak', { seconds: opts.seconds, ...soakOrigin(opts.spec), variant: gw.variant, kind: (opts.spec && opts.spec.kind) || 'bloom' });
    },
  });
  function resetEffects() {
    drips.classList.remove('is-on');
    pageEl.classList.remove('is-on');
    gwin.classList.remove('is-writing', 'is-closing');
    gBar.classList.remove('is-shown');
    closeBtn.style.transform = '';
    drainOff();
  }

  async function showGameWindow(variant = 'first') {
    variant = ALIAS[variant] || variant;
    if (!VARIANTS.has(variant)) variant = 'first';
    const my = ++seq;
    const still = () => my === seq;
    if (!isOpen) open();
    paintOnce();
    hideWord(); hideBreak(); hideCursor();
    pending = -1; scripted = false;
    resetEffects();
    unbloom();
    gw.breathe = 0;
    playBtn.classList.remove('is-breathing');

    if (variant === 'final' && layerNow() === 'game') {
      // over the live game the window is simply there, ready to refuse to close
      arriving = false;
      clearDark(); coverAway();
      overGame = true; coverUntilOffice = true;
      setGame('full', variant);
      gBar.classList.add('is-shown');
      fit(true);
      emit('desktop:window', { variant, open: true });
      return;
    }

    arriving = true;
    setGame('hidden', variant);         // a window that was up goes first: every arrival starts from the cover
    coverBack();
    // the moment colour first shows: the story starts the music on it, and the window counts as coming
    const colour = () => { setGame('opening', variant); emit('desktop:opening', { variant }); };
    let ok = true;

    if (variant === 'first') {
      // From the dot. Your screen is black with one small dot of colour (the story's dot(true); if nobody
      // asked for it, it comes now). The dot swells, and watercolour soaks outward from it.
      soak.prepare('first', { kind: 'bloom' });
      const had = dark.dot;
      dark.dot = true; dark.hold = true; syncDark();
      await wait(had ? 0.35 : 1.3); if (!still()) return;
      dotEl.classList.add('is-swell');
      colour();
      ok = await soakIn({ key: 'first', spec: { kind: 'bloom' }, seconds: 3.2, ease: easeSoak, stain: ON_BLACK });
    } else if (variant === 'pages') {
      // A painted page slaps flat onto the screen, a little crooked (lane H's last page lands on the monitor
      // at the same moment), and its paint soaks out of it into the rest of the screen.
      const spec = { kind: 'bloom', x: 0.5, y: 0.52, w: 0.1, h: 0.08, rough: 0.38 };
      soak.prepare('pages', spec);
      pageEl.classList.add('is-on');
      colour();
      await done(animate(pageEl, [
        { opacity: 0, transform: 'translate(46px, -70px) rotate(15deg) scale(1.7)' },
        { opacity: 1, transform: 'rotate(-6.4deg) scale(0.965)', offset: 0.72 },
        { opacity: 1, transform: 'rotate(-4.5deg) scale(1)' },
      ], { duration: 270, easing: 'cubic-bezier(0.3, 0.9, 0.4, 1)' }));
      await wait(0.6); if (!still()) return;
      ok = await soakIn({ key: 'pages', spec, seconds: 2.6, ease: easeSoak, stain: ON_GREY });
    } else if (variant === 'spreadsheet') {
      // The zeros fill with colour on their own until the grid is a little picture of a tree and a sheep,
      // then the island grows out of the grid.
      const sheet = ensureTask('sheet');
      await wait(0.7); if (!still()) return;
      const g = sheet && sheet.gridRect ? sheet.gridRect() : null;
      const spec = g && g.w > 0 ? { kind: 'bloom', x: (g.x + g.w / 2) / W, y: (g.y + g.h / 2) / Hh, w: (g.w / W) * 0.55, h: (g.h / Hh) * 0.55, rough: 0.36 } : { kind: 'bloom' };
      const key = 'sheet:' + [spec.x, spec.y, spec.w, spec.h].map(v => (v || 0).toFixed(2)).join(',');
      soak.prepare(key, spec);
      colour();
      if (sheet && sheet.paint) await sheet.paint();
      if (!still()) return;
      await wait(0.7); if (!still()) return;
      ok = await soakIn({ key, spec, seconds: 2.6, ease: easeSoak, stain: ON_GREY });
    } else if (variant === 'drips') {
      // The Sync bar runs backwards to zero and keeps going below it. Then the dark: the story blacks the
      // whole building out for two seconds (blackout) and the screen stays dark after it; if no blackout
      // comes, the screen goes dark by itself. In the dark, paint runs down the screen, and the island
      // comes through it from the top down.
      soak.prepare('drips', { kind: 'streaks' });
      const justDark = dark.blackout || performance.now() - dark.endedAt < 1500;
      if (!justDark) {
        const sync = ensureTask('sync');
        await wait(0.5); if (!still()) return;
        if (sync && sync.rewind) sync.rewind(2.4, { below: true }).then(() => { if (still()) emit('desktop:sync', { below: true }); });
        // the bar reaches zero after 2.4 s and keeps falling; the blackout is the story's to call
        await until(() => dark.blackout || !still(), 5.2); if (!still()) return;
      }
      const came = dark.blackout || justDark;
      dark.hold = true; syncDark();
      await until(() => !dark.blackout || !still(), 6); if (!still()) return;
      await wait(came ? 0.35 : 1.1); if (!still()) return;
      for (const d of drips.querySelectorAll('.dk-drip')) { d.style.animationName = 'none'; void d.offsetWidth; d.style.animationName = ''; }
      drips.classList.add('is-on');
      colour();
      await wait(1.4); if (!still()) return;
      ok = await soakIn({ key: 'drips', spec: { kind: 'streaks' }, seconds: 2.6, wash: 'night', stain: ON_BLACK, ease: k => 0.5 * k + 0.5 * k * k * (3 - 2 * k) });
    } else {
      // 'final' in the office: the morning after the night. Nothing calls it; it opens by itself, unhurried.
      soak.prepare('final', { kind: 'even' });
      await wait(0.5); if (!still()) return;
      colour();
      ok = await soakIn({ key: 'final', spec: { kind: 'even' }, seconds: 2.8, ease: easeSoak, stain: ON_GREY });
    }
    if (!ok || !still()) return;
    // the whole screen is the island now. If you are sitting at it, its name writes itself and Play is
    // drawn; if you are on your feet they wait until you sit down (syncShown).
    coverAway();
    clearDark();
    drips.classList.remove('is-on'); pageEl.classList.remove('is-on');
    clearTask(false);
    setGame('windowed', variant);
    if (gw.written) { await wait(WRITE); if (!still()) return; }
    arriving = false;
    syncShown();
    emit('desktop:window', { variant, open: true });
  }

  function hideGameWindow() {
    seq++;
    scripted = false; arriving = false;
    resetEffects();
    clearDark();
    coverBack();
    setGame('hidden');
    hideCursor();
    playBtn.classList.remove('is-breathing');
    // a window taken away with no "Back to work." (the story moved on) still leaves work to do
    if (!task && pending < 0 && isOpen && !free) pending = 0.6;
  }

  // Play: the title and the button let go of the picture (the camera dives into it meanwhile), then the game
  // takes over.
  playBtn.addEventListener('click', () => {
    if (gw.state !== 'windowed' || scripted || away()) return;
    sound('office:click');
    playBtn.classList.remove('is-breathing');
    emit('desktop:play', { variant: gw.variant });
    setGame('full');
  });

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

  // Make sure the game window is up for a close: the page a hole onto the island, with its title bar.
  function ensureWindowForClose() {
    arriving = false;
    paintOnce();
    resetEffects();
    if (layerNow() === 'game') overGame = true;
    if (gw.state === 'hidden' || gw.state === 'opening') {
      clearDark(); coverAway();
      setGame(layerNow() === 'game' ? 'full' : 'windowed', gw.variant || 'final');
    }
    syncShown();
    fit(true);
  }

  // The colour drains from the screen: what shows through the page turns grey, and the grey desktop soaks
  // back over it from the edges in. About a second.
  function placeDrain() {
    drainEl.style.width = W + 'px'; drainEl.style.height = Hh + 'px';
    drainEl.style.transform = screen.style.transform;
  }
  function drainOff() {
    if (!draining) return;
    draining = false;
    drainEl.hidden = true;
  }
  async function drain() {
    draining = true;
    placeDrain();
    drainEl.hidden = false;
    if (drainAnim) { try { drainAnim.cancel(); } catch (e) { /* gone */ } }
    drainAnim = animate(drainEl, [{ backdropFilter: 'grayscale(0) brightness(1)' }, { backdropFilter: 'grayscale(1) brightness(0.94)' }], { duration: DRAIN * 620, easing: 'ease-in', fill: 'forwards' });
    gwin.classList.add('is-closing');
    const ok = await soak.run({
      key: 'first', spec: { kind: 'bloom' }, from: SOAK.T1, to: SOAK.T0, seconds: DRAIN, stain: 0,
      ease: k => k * k * (3 - 2 * k), onReady: () => cover.classList.remove('is-gone'),
    });
    if (ok) { coverBack(); drainOff(); }
    return ok;
  }

  async function autoClose() {
    const my = ++seq;
    scripted = true; pending = -1;
    if (!isOpen) open();
    hideWord(); hideBreak();
    unbloom();
    ensureWindowForClose();
    if (layerNow() === 'game') coverUntilOffice = true;
    gBar.classList.add('is-shown');
    if (gw.state === 'full') await wait(0.45);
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
    // the game closes: its colour drains to grey, and the grey desktop is what is left
    clearTask(false);
    cursor.classList.remove('is-on');
    const ok = await drain();
    if (!ok || my !== seq) return;
    setGame('hidden');
    resetEffects();
    await wait(0.15);
    if (my !== seq) return;
    showWord(T.BACK_TO_WORK);
    emit('desktop:window', { variant: gw.variant, open: false });
    await wait(AFTER_WORD);
    if (my !== seq) return;
    hideCursor();
    scripted = false;
    pending = 0.6;
  }

  async function refuseClose() {
    const my = ++seq;
    scripted = true; pending = -1;
    if (!isOpen) open();
    hideWord(); hideBreak();
    unbloom();
    ensureWindowForClose();
    if (layerNow() === 'game') coverUntilOffice = true;
    gBar.classList.add('is-shown');
    if (gw.state === 'full') await wait(0.45);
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
    free = true; scripted = false; arriving = false; pending = -1;
    clearTask(false); hideWord(); hideCursor(); hideBreak();
    resetEffects(); clearDark(); coverBack();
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
  // Nothing new starts on the computer while you are away from it, the break is up or the screen is dark.
  const mayStart = () => !scripted && !arriving && gw.state === 'hidden' && !free && !breakOpen && !away() && darkMode() === 'off';
  function open() {
    if (!isOpen) {
      isOpen = true;
      if (!task && !scripted && !arriving && gw.state === 'hidden' && !free) startTask(nextName());
    }
    syncShown();
  }
  function close() {
    isOpen = false;
    overGame = false; coverUntilOffice = false;
    syncShown();
  }

  function update(dt) {
    const t0 = performance.now();
    readPosture();
    syncShown();
    if (!shown()) return;
    fit(false);
    if (free) {
      tickFree(dt);
      if ((clockT -= dt) <= 0) { clockT = 5; clock.textContent = 'Tue ' + realClock(); }
    } else if (clock.textContent !== T.MENU.clock) clock.textContent = T.MENU.clock;
    if (task) { try { task.update(dt); } catch (e) { console.error('[desktop] task update failed', e); } }
    // the next task comes on its own a moment after the last one (or after "Back to work."), once you are
    // sitting at it
    if (pending >= 0 && mayStart() && layerNow() !== 'game' && !(game.cinema && game.cinema.active)) {
      if ((pending -= dt) <= 0) startTask(nextName());
    }
    // nobody misses the Play button: after a while it breathes
    if (gw.state === 'windowed' && gw.written && !scripted && !arriving && !away() && (gw.breathe += dt) > 5 && !playBtn.classList.contains('is-breathing')) playBtn.classList.add('is-breathing');
    frameMs = performance.now() - t0;
  }

  drawTodo();
  syncMode();                      // 'work', said once so whoever mirrors the screen starts from the truth

  return {
    open, close, nextTask, showGameWindow, hideGameWindow, autoClose, refuseClose, openFree, update,
    showBreak, hideBreak, dot, blackout,
    finishTask(name) { return name != null && !T.isTask(name) ? false : finishTask(name || null); },
    get isOpen() { return isOpen; },
    get covering() { return shown() && (overGame || free) && layerNow() === 'game'; },
    // the task on the computer: its name and round; done once it is finished (the next one is on its way);
    // sent for the print dialog once Print was clicked (the job waits at the printer)
    get task() { return taskName ? { name: taskName, round: rounds[taskName] || 0, done: taskDone, sent: !!(task && task.sent) } : null; },
    get gameWindow() { return gw.state; },
    get breakOpen() { return breakOpen; },
    get away() { return away(); },
    get dark() { return darkMode(); },
    // what the screen is showing: 'work' | 'dot' | 'dark' | 'island' (desktop-screen.js; also desktop:screen)
    get screenMode() { return modeShown; },
    get el() { return root; },
    get frameMs() { return frameMs; },
    // the box round the page where it is drawn on screen ({x0, y0, x1, y1} in pixels), or null while it is not
    // drawn (closed, the monitor not in view, or you are on your feet)
    get rect() { return shown() && !hiddenFit && !away() ? pageBox : null; },
    // ... and the box round the monitor's screen in the view whether or not the page is drawn on it (null
    // when the monitor is not in view): the HUD keeps its office panel clear of the screen either way
    get monitorRect() { return shown() && !hiddenFit ? pageBox : null; },
    setStage(n) { stage = Math.max(0, Math.min(5, n | 0)); stageSet = true; },
    setMonitor(m) { monitorPin = m || null; lastQ = null; },
    setQuad(q) { quadPin = q || null; lastQ = null; if (shown()) fit(true); },
    debug: {
      finishTask() { if (task && taskName) finishTask(taskName, 'debug'); },
      finish() { if (task && taskName) finishTask(taskName, 'debug'); },   // the name docs/PHASE5.md uses
      pressPlay() { playBtn.click(); },
      get current() { return task; },
      get screen() { return screen; },
      get soaking() { return soak.active; },
      toLocal,
    },
  };
}
