// The heads-up display: crosshair, hotbar, hearts, the always-visible controls panel and its context line,
// toasts, first-minute guidance, the damage wash and the time dial. Lane U, extended by lane D for the story's
// office (game.layer 'office'): there it shows only the office controls panel, which says what the keys do
// while you sit and what they do once you stand (game.walker.posture), and while you stand the crosshair,
// which opens a little over a thing you can use (game.walker.target), with what a click there does under it
// (phase 5: "Collect the printout", "Sit down", or the thing's name). It steps out of the way while the
// desktop covers the game (game.desktop.covering). styles/hud.css holds those rules ("the HUD in the office").
//
// Cost: update(dt) does no DOM work unless something changed (hotbar keys, health, context text, the dial
// every quarter second, toast lifetimes), so a normal frame is a handful of property reads.
import { SUNSET } from '../core/time.js';
import { h, uiRoot, drawIcon } from './hud-dom.js';
import { CROSS_SVG, HEART_SVG, DIAL_SVG, DIAL_R, DIAL_CX, DIAL_CY, paintWash } from './hud-art.js';
import { controlsFor, contextText, hintText, goalText, unlockText, groupText, phaseText, itemName, officeControls, officeUseLabel } from './hud-words.js';
import { clearSpot } from '../office/desktop-fit.js';

const SHOW = new Set(['play', 'inventory', 'note', 'name', 'resuming']);
const TOAST_LIFE = 3, TOAST_OUT = 0.45, TOAST_MAX = 3, TOAST_HURRY = 1.5, BURST = 0.15, NAME_LIFE = 1.5;
const WASH_RISE = 0.08, WASH_FADE = 0.6, LOW_HP = 4, LOW_WASH = 0.3;
const HINT_REPEAT = 4;

export function createHud(game) {
  const me = () => game.localPlayer;
  const creative = !!(game.config && game.config.creative);
  const mine = id => { const p = me(); return !p || id == null || id === p.id; };
  const toolOf = key => { try { return key && game.items && game.items.toolOf ? game.items.toolOf(key) : null; } catch (e) { return null; } };
  const heldKey = () => { const p = me(); return p && p.inventory ? p.inventory.slots[p.inventory.selected] || null : null; };

  // ---------------------------------------------------------------- DOM
  const wash = h('canvas.lh-wash', { 'aria-hidden': 'true' });
  const cross = h('div.lh-cross', { html: CROSS_SVG, 'aria-hidden': 'true' });
  // in the office, on your feet: under the crosshair, what a click on the thing there does (hud-words.js)
  const useLabel = h('div.lh-use', { 'aria-live': 'polite', hidden: true });

  const keyCell = row => {
    const cell = h('span.lh-keycell');
    row.keys.forEach((k, i) => {
      if (i && row.join) cell.append(h('span.lh-join', null, row.join));
      cell.append(h('kbd.lh-kbd', null, k));
    });
    if (row.tag) cell.append(h('small.lh-tag', null, row.tag));
    return cell;
  };
  const ctxMain = h('span.lh-ctx-main'), ctxSub = h('span.lh-ctx-sub');
  const context = h('div.lh-context', { 'aria-live': 'polite' }, ctxMain, ctxSub);
  const panel = h('aside.lh-panel', { 'aria-label': 'How to play' },
    h('h2.lh-panel-title', null, 'How to play'),
    h('ul.lh-keys', null, controlsFor({ creative }).map(r => h('li', null, keyCell(r), h('span.lh-act', null, r.action)))),
    context);
  const officeKeys = h('ul.lh-keys');
  const officePanel = h('aside.lh-panel.lh-panel--office', { 'aria-label': 'How to play' }, h('h2.lh-panel-title', null, 'How to play'), officeKeys);

  const dialBody = (() => { const d = document.createElement('div'); d.innerHTML = DIAL_SVG; return d.firstChild; })();
  const dayLabel = h('div.lh-day', null, 'Day 1');
  const dial = h('div.lh-dial', { 'aria-hidden': 'true' }, dialBody, dayLabel);
  const dialGlyph = dialBody.querySelector('.d-body');

  const held = h('div.lh-held', { 'aria-live': 'polite' });
  const hearts = h('div.lh-hearts', { role: 'img', 'aria-label': 'Health' });
  const heartEls = [];
  for (let i = 0; i < 10; i++) { const s = h('span.lh-heart', { html: HEART_SVG, dataset: { state: 'full' } }); heartEls.push(s); hearts.append(s); }
  const hotbar = h('div.lh-hotbar', { role: 'list', 'aria-label': 'Hotbar' });
  const slots = [];
  for (let i = 0; i < 9; i++) {
    const c = h('canvas.lh-icon', { width: 64, height: 64 });
    const el = h('div.lh-slot', { role: 'listitem' }, h('span.lh-k', null, String(i + 1)), c);
    slots.push({ el, canvas: c, key: undefined });
    hotbar.append(el);
  }
  const bottom = h('div.lh-bottom', null, held, hearts, hotbar);

  const root = h('div.lh-hud', { hidden: true }, wash, cross, useLabel, panel, dial, bottom, officePanel);
  const stack = h('div.lh-toast-stack', { 'aria-live': 'polite', 'aria-atomic': 'false' });
  const goal = h('div.lh-goal', { hidden: true }, h('span.lh-goal-dot', { 'aria-hidden': 'true' }), h('span.lh-goal-text'));
  const goalTextEl = goal.lastChild;
  const top = h('div.lh-top', { hidden: true }, stack, goal);
  uiRoot().append(root, top);

  // ---------------------------------------------------------------- state
  let mode = game.mode || 'boot', visible = false;
  let selected = -1, heldNow, nameLife = 0;
  let health = -1, washLevel = 0, washTarget = 0, washRising = 0, washShown = -1;
  let ctxText = null, dialTimer = 0, dialDay = -1, dialT = -1;
  let goalNow = null, goalHush = null;
  let layerShown = null, coverShown = null, movingShown = null, postureShown = null, aimShown = null, rowsShown = null, spotShown = null, useShown = '';
  const view = { w: window.innerWidth, h: window.innerHeight }, panelSize = { w: 0, h: 0 };
  window.addEventListener('resize', () => { view.w = window.innerWidth; view.h = window.innerHeight; panelSize.h = 0; });
  let postureHeard = 'seated', aimHeard = false;
  const toasts = [], waiting = [];
  const burst = { keys: [], left: 0 };
  const lastHint = { text: '', at: -99 };

  function setMode(m) {
    mode = m;
    visible = SHOW.has(m);
    root.hidden = !visible;
    top.hidden = !visible;
    root.dataset.mode = top.dataset.mode = m;
    if (visible) { refreshGoal(); dialTimer = 0; pumpToasts(); }
  }

  // ---------------------------------------------------------------- toasts
  function addToast({ text, sub = '', icons = [], kind = 'plain' }) {
    if (!text) return;
    const iconEls = icons.slice(0, 3).map(k => { const c = h('canvas.lh-toast-icon', { width: 64, height: 64 }); drawIcon(game, k, c); return c; });
    const el = h('div.lh-toast', { dataset: { kind } },
      iconEls.length ? h('span.lh-toast-icons', null, iconEls) : null,
      h('span.lh-toast-text', null, h('span.lh-toast-main', null, text), sub ? h('span.lh-toast-sub', null, sub) : null));
    waiting.push({ el, life: TOAST_LIFE + (sub ? 1 : 0), shown: 0, out: false });
    pumpToasts();
  }

  // The stack grows upward from the goal line. A toast is never dropped: one that does not fit waits its
  // turn, and while anything waits the oldest toast steps aside once it has been up for TOAST_HURRY seconds.
  function pumpToasts() {
    const room = stack.clientHeight;
    while (waiting.length && toasts.length < TOAST_MAX) {
      const t = waiting[0];
      stack.append(t.el);
      if (toasts.length) {
        let used = t.el.offsetHeight + 2;
        for (const v of toasts) used += v.el.offsetHeight + 2;
        if (used > room) { t.el.remove(); break; }
      }
      toasts.push(waiting.shift());
    }
  }

  function flushBurst() {
    const keys = burst.keys.splice(0);
    if (!keys.length) return;
    addToast({ text: unlockText(keys.map(k => itemName(k, game.items))), icons: keys, kind: 'unlock' });
  }

  function tickToasts(dt) {
    if (burst.keys.length && (burst.left -= dt) <= 0) flushBurst();
    let freed = false;
    for (let i = toasts.length - 1; i >= 0; i--) {
      const t = toasts[i];
      t.life -= dt; t.shown += dt;
      if (!t.out && t.life <= TOAST_OUT) { t.out = true; t.el.classList.add('is-out'); }
      if (t.life <= 0) { t.el.remove(); toasts.splice(i, 1); freed = true; }
    }
    if (!waiting.length) return;
    if (freed) pumpToasts();
    const oldest = toasts[0];
    if (waiting.length && oldest && !oldest.out && oldest.shown >= TOAST_HURRY) oldest.life = Math.min(oldest.life, TOAST_OUT);
  }

  // ---------------------------------------------------------------- goal line
  // The first-minute goals stay quiet where they would talk over something else: in multiplayer (everything
  // is remembered already), at the story's desk (the work list says what to do) and under its ending card,
  // and in story v2 altogether, whose director draws each chapter's own goal line.
  function hushed() {
    if (creative) return true;
    const st = game.story && game.story.state;
    return !!((st && (st.phase === 'prologue' || 'chapter' in st)) || (game.storyUi && game.storyUi.ending));
  }

  // ---------------------------------------------------------------- the office
  // Which world the HUD speaks for: the office shows only its own panel (and, standing, the crosshair); a
  // desktop covering the game (closing it, the free desktop) hides the HUD; a camera move made for you hides
  // the office panel. Sitting or standing comes from lane C's walker, or from the last office:posture where
  // there is no walker to ask; the same for the thing under the crosshair.
  function tickLayer() {
    const layer = game.layer === 'office' ? 'office' : 'game';
    const d = game.desktop, w = game.walker;
    const cover = !!(d && d.covering);
    const moving = !!(game.cinema && game.cinema.active);
    const posture = layer !== 'office' ? 'seated' : (w && typeof w.posture === 'string' ? w.posture : postureHeard) === 'standing' ? 'standing' : 'seated';
    const aim = posture === 'standing' && (w && 'target' in w ? !!w.target : aimHeard);
    // getting up is offered only while it would work: there is a walker, the story has not locked the chair,
    // and the camera is not being moved for you
    const canStand = !!w && !w.isStub && !w.locked && !moving;
    const rows = posture === 'standing' ? 'standing' : canStand ? 'seated' : 'held';
    if (layer !== layerShown) { layerShown = layer; root.dataset.layer = top.dataset.layer = layer; }
    if (cover !== coverShown) { coverShown = cover; root.dataset.cover = top.dataset.cover = String(cover); }
    if (moving !== movingShown) { movingShown = moving; root.dataset.moving = String(moving); }
    if (posture !== postureShown) { postureShown = posture; root.dataset.posture = posture; }
    if (rows !== rowsShown) {
      rowsShown = rows;
      officeKeys.replaceChildren(...officeControls(posture, canStand).map(r => h('li', null, keyCell(r), h('span.lh-act', null, r.action))));
      panelSize.h = 0;                // a different number of rows: measured again when it is next needed
    }
    if (aim !== aimShown) { aimShown = aim; root.dataset.aim = String(aim); }
    // what a click there does: the chair sits you down, an errand says its action (src/office/errand.js
    // label()), anything else is named
    const thing = aim && w ? w.target : null, errand = game.office && game.office.errand;
    const use = thing ? officeUseLabel(thing, errand && typeof errand.label === 'function' ? errand.label(thing) : '') : '';
    if (use !== useShown) { useShown = use; useLabel.textContent = use; useLabel.hidden = !use; }
    // The office panel never lies over the computer's screen: where the monitor is in the view over the
    // panel's place (you are standing beside the desk, or the window is small) the panel moves to a spot that
    // is clear, and comes back when its own is (desktop-fit.js clearSpot; the rules for each spot are in
    // hud.css). On your feet the page is not drawn, but the screen is still there in the room: monitorRect.
    const page = layer === 'office' && d && !cover ? (d.monitorRect || d.rect) : null;
    let spot = 'left';
    if (page) {
      if (!panelSize.h) { panelSize.w = officePanel.offsetWidth; panelSize.h = officePanel.offsetHeight; }
      if (panelSize.h) spot = clearSpot(panelSize, view, page, spotShown || 'left');
    }
    if (spot !== spotShown) { spotShown = spot; root.dataset.dock = spot || 'none'; }
  }
  function refreshGoal() {
    const p = me();
    goalHush = hushed();
    const text = p && !goalHush ? goalText(p.unlocked) : '';
    if (text === goalNow) return;
    goalNow = text;
    goalTextEl.textContent = text;
    goal.hidden = !text;
    if (text) { goal.classList.remove('is-new'); requestAnimationFrame(() => goal.classList.add('is-new')); }
  }

  // ---------------------------------------------------------------- hearts and the wash
  function paintHearts(hp) {
    for (let i = 0; i < 10; i++) {
      const v = hp - i * 2, state = v >= 2 ? 'full' : v >= 1 ? 'half' : 'empty';
      if (heartEls[i].dataset.state !== state) heartEls[i].dataset.state = state;
    }
    hearts.setAttribute('aria-label', 'Health ' + Math.ceil(hp / 2) + ' of 10 hearts');
    hearts.classList.toggle('is-low', hp > 0 && hp < LOW_HP);
  }
  const animate = (el, frames, opts) => { try { el.animate(frames, opts); } catch (e) { /* old browsers: no shake */ } };
  function hurt() {
    washRising = WASH_RISE;
    animate(hearts, [
      { transform: 'translateX(0)' }, { transform: 'translateX(-4px) rotate(-2deg)' }, { transform: 'translateX(4px) rotate(1.5deg)' },
      { transform: 'translateX(-3px)' }, { transform: 'translateX(2px)' }, { transform: 'translateX(0)' },
    ], { duration: 420, easing: 'ease-out' });
  }
  function healed() {
    animate(hearts, [{ filter: 'drop-shadow(0 0 0 rgba(255, 210, 122, 0))' }, { filter: 'drop-shadow(0 0 7px rgba(255, 210, 122, 0.95))' }, { filter: 'drop-shadow(0 0 0 rgba(255, 210, 122, 0))' }],
      { duration: 700, easing: 'ease-in-out' });
  }
  function sizeWash() {
    const css = getComputedStyle(document.documentElement).getPropertyValue('--hurt').trim() || '#c4574a';
    paintWash(wash, window.innerWidth, window.innerHeight, css);
  }
  sizeWash();
  window.addEventListener('resize', sizeWash);

  function tickWash(dt) {
    if (washRising > 0) { washRising -= dt; washLevel = Math.min(1, washLevel + dt / WASH_RISE); if (washRising <= 0) washLevel = 1; }
    else if (washLevel > washTarget) washLevel = Math.max(washTarget, washLevel - dt / WASH_FADE);
    else washLevel = washTarget;
    if (Math.abs(washLevel - washShown) > 0.004) { washShown = washLevel; wash.style.opacity = washLevel.toFixed(3); }
  }

  // ---------------------------------------------------------------- hotbar
  function tickHotbar(dt) {
    const p = me();
    if (!p || !p.inventory) return;
    const inv = p.inventory;
    for (let i = 0; i < 9; i++) {
      const k = inv.slots[i] || null, s = slots[i];
      if (s.key !== k) {
        s.key = k;
        drawIcon(game, k, s.canvas);
        s.el.classList.toggle('is-empty', !k);
        s.el.setAttribute('aria-label', (k ? itemName(k, game.items) : 'Empty') + ', key ' + (i + 1));
      }
    }
    const sel = inv.selected | 0, hk = inv.slots[sel] || null;
    if (sel !== selected) {
      if (selected >= 0) slots[selected].el.classList.remove('is-selected');
      slots[sel].el.classList.add('is-selected');
      selected = sel;
    }
    if (hk !== heldNow) {
      const first = heldNow === undefined;
      heldNow = hk;
      held.textContent = hk ? itemName(hk, game.items) : '';
      if (!first && hk) { nameLife = NAME_LIFE; held.classList.add('is-on'); }
    }
    if (nameLife > 0 && (nameLife -= dt) <= 0) held.classList.remove('is-on');
  }

  // ---------------------------------------------------------------- context line under the panel
  function tickContext() {
    let text = '';
    if (mode === 'play') {
      const target = game.interaction ? game.interaction.target : null;
      text = contextText(target, toolOf(heldKey()));
    }
    if (text === ctxText) return;
    ctxText = text;
    const cut = text.indexOf(' (');
    ctxMain.textContent = cut > 0 ? text.slice(0, cut) : text;
    ctxSub.textContent = cut > 0 ? text.slice(cut + 1) : '';
    context.classList.toggle('is-on', !!text);
  }

  // ---------------------------------------------------------------- time dial
  function tickDial(dt) {
    const time = game.time;
    if (!time) return;
    if ((dialTimer -= dt) > 0 && time.day === dialDay) return;
    dialTimer = 0.25;
    if (time.day !== dialDay) { dialDay = time.day; dayLabel.textContent = 'Day ' + time.day; }
    const t = time.t;
    if (Math.abs(t - dialT) < 0.0005) return;
    dialT = t;
    // The sun crosses the arc from sunrise to SUNSET, then the moon crosses it until the next sunrise
    // (the same split as time.sunDirection()).
    const moon = t >= SUNSET, p = moon ? (t - SUNSET) / (1 - SUNSET) : t / SUNSET;
    const a = Math.min(1, Math.max(0, p)) * Math.PI;
    const x = DIAL_CX - DIAL_R * Math.cos(a), y = DIAL_CY - DIAL_R * Math.sin(a);
    dialGlyph.setAttribute('transform', 'translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ')');
    dial.dataset.body = moon ? 'moon' : 'sun';
    dial.setAttribute('title', (time.isNight && time.isNight() ? 'Night' : 'Day') + ' ' + time.day);
  }

  // ---------------------------------------------------------------- events
  const bus = game.bus;
  bus.on('mode', e => setMode(e.mode));
  bus.on('item:unlocked', e => {
    if (!mine(e.id)) return;
    refreshGoal();
    if (e.source === 'group') return;                  // the group toast speaks for these
    if (!burst.keys.includes(e.key)) burst.keys.push(e.key);
    burst.left = BURST;
  });
  bus.on('memory:group', e => {
    if (!mine(e.id)) return;
    flushBurst();
    const g = groupText(e.name || e.group);
    addToast({ text: g.text, sub: g.sub, icons: (e.keys || []).slice(0, 3), kind: 'group' });
  });
  bus.on('hint', e => {
    if (!mine(e.playerId)) return;
    const hk = heldKey();
    const text = hintText(e, toolOf(hk), hk ? itemName(hk, game.items) : '');
    const now = game.clock ? game.clock() : 0;
    if (!text || (text === lastHint.text && now - lastHint.at < HINT_REPEAT)) return;
    lastHint.text = text; lastHint.at = now;
    addToast({ text, kind: 'hint' });
  });
  bus.on('time:phase', e => {
    const text = phaseText(e.phase, e.day, { creative });
    if (text) addToast({ text, kind: e.phase === 'day' ? 'day' : 'dusk' });
  });
  bus.on('player:damaged', e => { if (mine(e.id)) hurt(); });
  bus.on('player:healed', e => { if (mine(e.id)) healed(); });
  bus.on('player:respawned', e => { if (mine(e.id)) { washLevel = 0; washRising = 0; } });
  bus.on('office:posture', e => { if (e && e.posture) postureHeard = e.posture; });
  bus.on('office:target', e => { aimHeard = !!(e && e.id != null); });

  setMode(mode);

  return {
    update(dt) {
      if (!visible) return;
      tickLayer();
      if (hushed() !== goalHush) refreshGoal();
      const p = me();
      if (p && p.health !== health) { health = p.health; paintHearts(health); }
      washTarget = p && !p.dead && p.health > 0 && p.health < LOW_HP ? LOW_WASH : 0;
      tickWash(dt);
      tickHotbar(dt);
      tickContext();
      tickToasts(dt);
      tickDial(dt);
    },
    toast(text, iconKey) { addToast({ text, icons: iconKey ? [iconKey] : [] }); },
    get el() { return root; },
  };
}
