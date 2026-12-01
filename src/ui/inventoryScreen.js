// The satchel screen: two tabs over one paper card.
//   Satchel     the 27 satchel slots, a "Let it go" drop target and the things ready to craft.
//   Remembered  every item: remembered, craftable (Craft badge, one click) or not remembered yet (lock).
// The 9 hotbar slots sit at the bottom of both tabs. Every change goes through game.authority
// (setSlot, selectSlot, craft); the screen re-renders on inventory:changed / item:unlocked.
// main.js opens it with game.openInventory(tab) and closes it with game.closeOverlay() (E and Esc).
//
// The same card also shows a chest (openChest(x, y, z)): the chest's shelf above, your satchel and hotbar
// below. A chest is a shelf of things to share (docs/STORY.md, "Clicks, the satchel and chests"): a click
// on the shelf takes a thing (authority.chestTake), a click on one of yours leaves a copy (chestPut). The
// shelf redraws on chest:changed, whoever changed it, and the screen closes if the chest's block goes.
//
// highlight(key) circles one item in crayon wherever the open screen shows it (the story's hint).
import { items, CATEGORIES } from '../items/items.js';
import { iconURL } from '../items/icons.js';
import { HOTBAR_SIZE, SLOT_COUNT } from '../items/inventory.js';
import { CHEST_SLOTS } from '../world/world.js';

const ICON_PX = 128;
const LOCK_SVG = '<svg class="inv-lock" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.6 7.2V5.4a3.4 3.4 0 0 1 6.8 0v1.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M3.2 7.3h9.6l-.3 6.6H3.5z" fill="var(--paper)" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><circle cx="8" cy="10.4" r="1.1" fill="currentColor"/></svg>';
const CLOSE_SVG = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.6 4.9 15.2 15.3M15.4 4.6 4.8 15.1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const SEARCH_SVG = '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.6" cy="8.4" r="5.4" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="m12.7 12.6 4.4 4.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>';
const LETGO_SVG = '<svg viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M39 6C27 8 17.5 17 15.5 32.5 25 30.5 35 21.5 39 6Z" stroke-width="1.9"/><path d="M9 41.5 31 15.5" stroke-width="1.9"/><path d="M22.5 23.5l-4.6.6M26.5 19.5l-3.4-.2M19.5 28l-3.4 1.8" stroke-width="1.4"/><path d="M28 37.5c3-2 7-2 10 0M33 43c2.4-1.4 5.4-1.4 7.8 0" stroke-width="1.6" stroke-dasharray="3 3.2"/></svg>';

// What the two lines beside a chest's grids say: what a click does, in plain words.
const CHEST_WORDS = {
  take: ['Click to take.', 'It goes into your satchel, and you remember it.'],
  bare: ['The shelf is empty.', 'Leave a copy of something for whoever opens it next.'],
  leave: ['Click to leave a copy.', 'You keep yours. Nothing runs out.'],
  none: ['Nothing to leave yet.', 'Things you carry show up here.'],
};
const HELP = {
  satchel: 'Drag to move things. Hover and press <kbd>1</kbd>-<kbd>9</kbd> to put one in your hotbar. Right click empties a slot.',
  chest: 'A chest is a shelf of things to share. Things in your hotbar can be left too. <kbd>E</kbd> or <kbd>Esc</kbd> closes it.',
};
const RING_PAD = 8;                 // CSS px a crayon ring may reach past its tile (styles/inventory.css: .inv-ring)
const RING_SEEDS = [11, 23, 37];    // three drawings of one ring, shown in turn (the seeds lane J's world ring uses)

const TEMPLATE = `
<section class="inv-card" role="dialog" aria-modal="true" aria-label="Satchel" tabindex="-1">
  <header class="inv-head">
    <div class="inv-tabs" role="tablist" aria-label="Satchel views">
      <button class="inv-tab" type="button" role="tab" id="inv-tab-satchel" aria-controls="inv-panel-satchel" data-tab="satchel">Satchel</button>
      <button class="inv-tab" type="button" role="tab" id="inv-tab-remembered" aria-controls="inv-panel-remembered" data-tab="remembered">Remembered</button>
    </div>
    <h2 class="inv-title" hidden><img alt="" draggable="false">Chest</h2>
    <p class="inv-news" aria-live="polite"></p>
    <button class="inv-close" type="button" aria-label="Close the satchel" title="Close (E)">${CLOSE_SVG}</button>
  </header>
  <div class="inv-panel inv-panel--satchel" id="inv-panel-satchel" role="tabpanel" aria-labelledby="inv-tab-satchel">
    <div class="inv-satchel-row">
      <div class="inv-grid inv-grid--satchel" role="group" aria-label="Satchel slots"></div>
      <div class="inv-letgo" data-drop="letgo">
        ${LETGO_SVG}
        <strong>Let it go</strong>
        <span>Drop something here to take it out of your satchel. You will still remember it.</span>
      </div>
    </div>
    <section class="inv-strip">
      <h3 class="inv-eyebrow" id="inv-lately-title">Remembered lately</h3>
      <div class="inv-grid inv-grid--strip inv-grid--lately" role="group" aria-labelledby="inv-lately-title"></div>
      <p class="inv-strip-empty" data-none="Nothing remembered yet. Hold left click on a tree to begin." data-all="Everything you remembered lately is already in your satchel."></p>
    </section>
    <section class="inv-strip">
      <h3 class="inv-eyebrow" id="inv-ready-title">Ready to craft</h3>
      <div class="inv-grid inv-grid--strip inv-grid--ready" role="group" aria-labelledby="inv-ready-title"></div>
      <p class="inv-strip-empty">Nothing is waiting to be crafted. Remember more things and they will show up here.</p>
    </section>
  </div>
  <div class="inv-panel inv-panel--remembered" id="inv-panel-remembered" role="tabpanel" aria-labelledby="inv-tab-remembered" hidden>
    <div class="inv-tools">
      <label class="inv-search">${SEARCH_SVG}<input type="search" placeholder="Search what you remember" aria-label="Search things to remember" autocomplete="off" spellcheck="false"><kbd>/</kbd></label>
      <p class="inv-count" aria-live="polite"></p>
    </div>
    <div class="inv-chips" role="group" aria-label="Show a kind of thing"></div>
    <div class="inv-grid inv-grid--catalog" role="group" aria-label="Everything you can remember"></div>
    <p class="inv-empty" hidden>Nothing by that name yet.</p>
  </div>
  <div class="inv-panel inv-panel--chest" id="inv-panel-chest" role="group" aria-label="Chest" hidden>
    <section class="inv-chest-row">
      <div class="inv-chest-col">
        <h3 class="inv-eyebrow" id="inv-shelf-title">On the shelf</h3>
        <div class="inv-grid inv-grid--shelf" role="group" aria-labelledby="inv-shelf-title"></div>
      </div>
      <p class="inv-say inv-say--shelf"><strong></strong><span></span></p>
    </section>
    <section class="inv-chest-row">
      <div class="inv-chest-col inv-chest-col--mine">
        <h3 class="inv-eyebrow">Your satchel</h3>
      </div>
      <p class="inv-say inv-say--mine"><strong></strong><span></span></p>
    </section>
  </div>
  <footer class="inv-foot">
    <div class="inv-grid inv-grid--hotbar" role="group" aria-label="Hotbar"></div>
    <p class="inv-help">${HELP.satchel}</p>
  </footer>
</section>
<div class="inv-tip" id="inv-tip" role="tooltip" hidden></div>`;

const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const listWords = w => (w.length < 2 ? w.join('') : w.slice(0, -1).join(', ') + ' and ' + w[w.length - 1]);

export function createInventoryScreen(game) {
  const host = document.getElementById('ui') || document.body;
  const root = el('div', 'inv-backdrop', TEMPLATE);
  root.hidden = true;
  host.appendChild(root);
  const $ = s => root.querySelector(s);
  const card = $('.inv-card'), tip = $('.inv-tip'), news = $('.inv-news'), count = $('.inv-count');
  const search = $('.inv-search input'), chipsBox = $('.inv-chips'), catalog = $('.inv-grid--catalog'), empty = $('.inv-empty');
  const readyBox = $('.inv-grid--ready'), latelyBox = $('.inv-grid--lately');
  const STRIP_MAX = 14;
  const panels = { satchel: $('#inv-panel-satchel'), remembered: $('#inv-panel-remembered') };
  const tabs = { satchel: $('#inv-tab-satchel'), remembered: $('#inv-tab-remembered') };
  const tabsBox = $('.inv-tabs'), title = $('.inv-title'), help = $('.inv-help'), closeBtn = $('.inv-close');
  const chestPanel = $('#inv-panel-chest'), shelfBox = $('.inv-grid--shelf');
  const satchelGrid = $('.inv-grid--satchel'), satchelHome = $('.inv-satchel-row'), satchelAway = $('.inv-chest-col--mine');
  const sayShelf = $('.inv-say--shelf'), sayMine = $('.inv-say--mine');

  const me = () => game.localPlayer;
  const inv = () => me().inventory;
  const play = name => { try { game.audio.play(name); } catch (e) { /* audio is optional */ } };
  const mem = game.memories || {};
  const stateOf = key => (mem.state ? mem.state(me(), key) : me().unlocked.has(key) ? 'unlocked' : 'locked');
  const setSlot = (i, key) => game.authority.setSlot(me().id, i, key);

  let open = false, tab = 'satchel', category = 'all', query = '', built = false, dirty = true;
  let hoverEl = null, tipEl = null, newsTimer = 0, suppressClick = false;
  let press = null, drag = null, overEl = null;     // pointer drag state (see "drag and drop")
  let downOnBackdrop = false;
  let chest = null;                                 // {x, y, z} of the chest this card is showing, or null
  let popKey = null, popShelfKey = null;            // a thing just taken / just left: its place pops when it shows
  let ringKey = null, crayon = null, crayonAsked = false;   // highlight(): the circled item and lane J's crayon

  // ------------------------------------------------------------ building
  const slotEls = [];
  function makeSlot(i) {
    const b = el('button', 'inv-slot' + (i < HOTBAR_SIZE ? ' inv-slot--hot' : ''));
    b.type = 'button';
    b.dataset.slot = String(i);
    b.tabIndex = -1;
    if (i < HOTBAR_SIZE) b.appendChild(el('span', 'inv-num', String(i + 1)));
    const img = el('img'); img.alt = ''; img.draggable = false; img.hidden = true;
    b.appendChild(img);
    slotEls[i] = b;
    return b;
  }

  function makeItem(it) {
    const b = el('button', 'inv-item');
    b.type = 'button';
    b.dataset.key = it.key;
    b.tabIndex = -1;
    const img = el('img'); img.alt = ''; img.draggable = false; img.src = iconURL(it.key, ICON_PX);
    b.append(img, el('span', 'inv-badge', 'Craft'));
    b.insertAdjacentHTML('beforeend', LOCK_SVG);
    return b;
  }

  // One place on a chest's shelf. A filled place carries its item in data-key.
  const shelfEls = [];
  function makeShelfPlace(i) {
    const b = el('button', 'inv-slot inv-slot--shelf');
    b.type = 'button';
    b.dataset.shelf = String(i);
    b.tabIndex = i ? -1 : 0;
    const img = el('img'); img.alt = ''; img.draggable = false; img.hidden = true;
    b.appendChild(img);
    shelfEls[i] = b;
    return b;
  }

  const itemEls = new Map();
  function build() {
    const sat = satchelGrid, hot = $('.inv-grid--hotbar');
    for (let i = HOTBAR_SIZE; i < SLOT_COUNT; i++) sat.appendChild(makeSlot(i));
    for (let i = 0; i < HOTBAR_SIZE; i++) hot.appendChild(makeSlot(i));
    for (let i = 0; i < CHEST_SLOTS; i++) shelfBox.appendChild(makeShelfPlace(i));
    title.firstChild.src = iconURL('chest', ICON_PX);
    for (const it of items.ITEMS) { const b = makeItem(it); itemEls.set(it.key, b); catalog.appendChild(b); }
    const cats = [{ key: 'all', name: 'All' }, ...CATEGORIES];
    for (const c of cats) {
      const b = el('button', 'inv-chip', c.name);
      b.type = 'button'; b.dataset.cat = c.key; b.setAttribute('aria-pressed', String(c.key === category));
      chipsBox.appendChild(b);
    }
    for (const g of [sat, hot, catalog]) g.firstElementChild.tabIndex = 0;
    built = true;
  }

  // ------------------------------------------------------------ rendering
  function setIcon(b, key) {
    const img = b.querySelector('img');
    if (b.dataset.k === (key || '')) return;
    b.dataset.k = key || '';
    if (key) { img.src = iconURL(key, ICON_PX); img.hidden = false; } else { img.removeAttribute('src'); img.hidden = true; }
  }

  function renderSlots() {
    const v = inv();
    for (let i = 0; i < SLOT_COUNT; i++) {
      const b = slotEls[i], key = v.get(i), name = key ? items.nameOf(key) : '';
      setIcon(b, key);
      b.classList.toggle('is-filled', !!key);
      const where = i < HOTBAR_SIZE ? 'Hotbar slot ' + (i + 1) : 'Satchel slot ' + (i - HOTBAR_SIZE + 1);
      const sel = i === v.selected;
      b.classList.toggle('is-selected', sel);
      if (i < HOTBAR_SIZE) b.setAttribute('aria-pressed', String(sel));
      b.setAttribute('aria-label', where + ': ' + (name || 'empty') + (sel ? ', in hand' : ''));
    }
    if (popKey && v.has(popKey)) { pop(v.indexOf(popKey)); popKey = null; }
  }

  // ------------------------------------------------------------ a chest's shelf
  const shelfKeys = () => {
    const c = chest && game.world.chestAt ? game.world.chestAt(chest.x, chest.y, chest.z) : null;
    return c ? c.items.filter(k => items.has(k)).slice(0, CHEST_SLOTS) : [];
  };
  const chestBlockThere = () => !!chest && game.world.get(chest.x, chest.y, chest.z) === items.blockOf('chest');
  const setWords = (p, [line, more]) => { p.firstElementChild.textContent = line; p.lastElementChild.textContent = more; };

  function renderShelf() {
    if (!chest) return;
    const keys = shelfKeys();
    for (let i = 0; i < CHEST_SLOTS; i++) {
      const b = shelfEls[i], key = keys[i] || null;
      setIcon(b, key);
      if (key) b.dataset.key = key; else delete b.dataset.key;
      b.classList.toggle('is-filled', !!key);
      b.setAttribute('aria-label', 'Shelf place ' + (i + 1) + ': ' + (key ? items.nameOf(key) : 'empty'));
    }
    setWords(sayShelf, keys.length ? CHEST_WORDS.take : CHEST_WORDS.bare);
    setWords(sayMine, inv().slots.some(Boolean) ? CHEST_WORDS.leave : CHEST_WORDS.none);
    if (popShelfKey && keys.includes(popShelfKey)) { popEl(shelfEls[keys.indexOf(popShelfKey)]); popShelfKey = null; }
    if (tipEl && tipEl.isConnected) showTip(tipEl);
    applyRing();
  }

  // Why a thing of yours cannot be left on the shelf right now, in words, or '' when it can.
  function cannotLeave(key) {
    const keys = shelfKeys();
    if (keys.includes(key)) return 'Already on the shelf.';
    if (keys.length >= CHEST_SLOTS) return 'The shelf is full.';
    return '';
  }

  function takeFromShelf(b) {
    const key = b.dataset.key;
    if (!key) return;
    if (game.authority.chestTake(me().id, chest.x, chest.y, chest.z, key)) play('ui:click');
    else nope(b);
  }

  function leaveCopy(i) {
    const key = inv().get(i);
    if (!key) return;
    popShelfKey = key;                                // its place on the shelf pops when the shelf shows it
    if (game.authority.chestPut(me().id, chest.x, chest.y, chest.z, key)) play('ui:click');
    else { popShelfKey = null; nope(slotEls[i]); showTip(slotEls[i]); }
  }

  function describe(key, st) {
    const name = items.nameOf(key);
    if (st === 'unlocked') return name + ', remembered';
    if (st === 'craftable') return name + ', ready to craft from ' + needsText(key);
    return name + ', not remembered yet';
  }
  const needsText = key => listWords((mem.needsFor ? mem.needsFor(key) : []).map(k => items.nameOf(k)));

  function renderCatalog() {
    let remembered = 0;
    const ready = [];
    for (const it of items.ITEMS) {
      const b = itemEls.get(it.key), st = stateOf(it.key);
      if (st === 'unlocked') remembered++;
      if (st === 'craftable') ready.push(it);
      if (b.dataset.state !== st) {
        b.dataset.state = st;
        b.classList.toggle('is-locked', st === 'locked');
        b.classList.toggle('is-craftable', st === 'craftable');
      }
      b.setAttribute('aria-label', describe(it.key, st));
    }
    count.textContent = 'Remembered ' + remembered + ' of ' + items.ITEMS.length;
    // The Satchel tab's strips: what was remembered most recently but is not carried, and what is
    // ready to craft. player.unlocked keeps insertion order (and saves restore it), newest last.
    const lately = [...me().unlocked].reverse().filter(k => items.has(k) && !inv().has(k)).slice(0, STRIP_MAX);
    fillStrip(latelyBox, lately);
    fillStrip(readyBox, ready.slice(0, STRIP_MAX).map(it => it.key));
  }

  function fillStrip(box, keys) {
    const want = keys.join(',');
    if (box.dataset.keys !== want) {
      const focused = box.contains(document.activeElement) ? document.activeElement.dataset.key : null;
      box.dataset.keys = want;
      box.textContent = '';
      for (const key of keys) box.appendChild(makeItem(items.get(key)));
      const again = focused && box.querySelector('[data-key="' + focused + '"]');
      (again || box.firstElementChild || {}).tabIndex = 0;
      if (again) again.focus({ preventScroll: true });
    }
    for (const b of box.children) {
      const st = stateOf(b.dataset.key);
      b.dataset.state = st;
      b.classList.toggle('is-craftable', st === 'craftable');
      b.setAttribute('aria-label', describe(b.dataset.key, st));
    }
    const note = box.nextElementSibling;
    note.hidden = keys.length > 0;
    if (note.dataset.none) note.textContent = me().unlocked.size ? note.dataset.all : note.dataset.none;
  }

  function applyFilter() {
    if (tipEl && tipEl.parentElement === catalog) hideTip();
    const q = query.trim().toLowerCase();
    let shown = 0;
    for (const it of items.ITEMS) {
      const ok = (category === 'all' || it.category === category) && (!q || it.name.toLowerCase().includes(q));
      itemEls.get(it.key).hidden = !ok;
      if (ok) shown++;
    }
    empty.hidden = shown > 0;
    empty.textContent = category === 'all' || !q ? 'Nothing by that name yet.' : 'Nothing by that name here. Try All.';
    const first = [...catalog.children].find(c => !c.hidden);
    if (first && ![...catalog.children].some(c => !c.hidden && c.tabIndex === 0)) {
      for (const c of catalog.children) c.tabIndex = -1;
      first.tabIndex = 0;
    }
    applyRing();                                      // the circled tile may have come into view, or gone
  }

  function render() {
    if (!built) build();
    renderSlots();
    renderCatalog();
    applyFilter();
    dirty = false;
    if (tipEl && tipEl.isConnected) showTip(tipEl); else hideTip();
    if (chest) renderShelf();
  }
  const refresh = () => { if (open) render(); else dirty = true; };

  // ------------------------------------------------------------ tabs, search, chips
  function showTab(name, { focus = true } = {}) {
    tab = name === 'remembered' ? 'remembered' : 'satchel';
    for (const k of Object.keys(tabs)) {
      const on = k === tab;
      tabs[k].setAttribute('aria-selected', String(on));
      tabs[k].tabIndex = on ? 0 : -1;
      panels[k].hidden = !on;
    }
    hideTip();
    applyRing();
    if (focus && tab === 'remembered') search.focus({ preventScroll: true });
  }

  // The card as a satchel (its two tabs) or as a chest (the shelf, with the satchel's own grid moved under it).
  function showView(asChest) {
    card.classList.toggle('is-chest', asChest);
    card.setAttribute('aria-label', asChest ? 'Chest' : 'Satchel');
    closeBtn.setAttribute('aria-label', asChest ? 'Close the chest' : 'Close the satchel');
    tabsBox.hidden = asChest; title.hidden = !asChest; chestPanel.hidden = !asChest;
    help.innerHTML = asChest ? HELP.chest : HELP.satchel;
    if (asChest) {
      satchelAway.appendChild(satchelGrid);
      panels.satchel.hidden = panels.remembered.hidden = true;
      hideTip();
    } else {
      satchelHome.prepend(satchelGrid);
      showTab(tab, { focus: false });
    }
  }

  function setCategory(cat) {
    category = cat;
    for (const c of chipsBox.children) c.setAttribute('aria-pressed', String(c.dataset.cat === cat));
    applyFilter();
  }

  search.addEventListener('input', () => { query = search.value; applyFilter(); });
  catalog.addEventListener('scroll', hideTip, { passive: true });
  search.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); const f = [...catalog.children].find(c => !c.hidden); if (f) f.focus(); }
    else if (e.key === 'Enter') {
      const visible = [...catalog.children].filter(c => !c.hidden);
      if (visible.length === 1 || (visible.length && query.trim())) { e.preventDefault(); activateItem(visible[0]); }
    }
  });

  // ------------------------------------------------------------ actions
  function nope(b) {
    if (!b) return;
    b.classList.remove('is-nope'); void b.offsetWidth; b.classList.add('is-nope');
  }
  function popEl(b) {
    if (!b) return;
    b.classList.remove('is-pop'); void b.offsetWidth; b.classList.add('is-pop');
  }
  const pop = i => popEl(slotEls[i]);

  // Bring a remembered item into the hotbar: hold it if it is already there; otherwise use the slot in
  // hand when it is empty, else the first empty hotbar slot; with a full hotbar the thing in hand moves
  // to the satchel to make room. The item ends up in hand.
  function toHotbar(key) {
    const v = inv(), at = v.indexOf(key);
    if (at >= 0 && at < HOTBAR_SIZE) { game.authority.selectSlot(me().id, at); pop(at); return true; }
    let target = v.get(v.selected) == null ? v.selected : v.firstEmpty(0, HOTBAR_SIZE);
    if (target < 0) {
      target = v.selected;
      if (at < 0) { const spare = v.firstEmpty(HOTBAR_SIZE, SLOT_COUNT); if (spare >= 0) setSlot(spare, v.get(target)); }
    }
    if (!setSlot(target, key)) return false;
    game.authority.selectSlot(me().id, target);
    pop(target);
    return true;
  }

  function toSatchel(i) {
    const v = inv(), key = v.get(i), spare = v.firstEmpty(HOTBAR_SIZE, SLOT_COUNT);
    if (!key || spare < 0) { nope(slotEls[i]); return false; }
    setSlot(spare, key);
    pop(spare);
    return true;
  }

  function sparkle(b) {
    const s = el('span', 'inv-sparkle', '<svg viewBox="0 0 60 60" aria-hidden="true">' +
      [0, 1, 2, 3, 4, 5, 6, 7].map(i => { const a = (i / 8) * Math.PI * 2 + 0.2, r0 = i % 2 ? 19 : 17, r1 = i % 2 ? 25 : 29; return '<path d="M' + (30 + Math.cos(a) * r0).toFixed(1) + ' ' + (30 + Math.sin(a) * r0).toFixed(1) + 'L' + (30 + Math.cos(a) * r1).toFixed(1) + ' ' + (30 + Math.sin(a) * r1).toFixed(1) + '"/>'; }).join('') + '</svg>');
    b.appendChild(s);
    setTimeout(() => s.remove(), 800);
  }

  function activateItem(b) {
    const key = b.dataset.key, st = stateOf(key);
    if (st === 'craftable') {
      if (game.authority.craft(me().id, key)) {
        const cell = itemEls.get(key), at = inv().indexOf(key);
        if (tab === 'remembered' && cell && !cell.hidden) sparkle(cell);
        if (at >= 0 && (at < HOTBAR_SIZE || tab === 'satchel')) { sparkle(slotEls[at]); pop(at); }
      } else nope(b);
    } else if (st === 'unlocked') {
      if (toHotbar(key)) play('ui:click'); else nope(b);
    } else {
      nope(b);
      showTip(b);
    }
  }

  function activateSlot(i, shift) {
    const key = inv().get(i);
    if (i < HOTBAR_SIZE) {
      if (shift && key) { if (toSatchel(i)) play('ui:click'); }
      else { game.authority.selectSlot(me().id, i); play('ui:click'); }
    } else if (key) { if (toHotbar(key)) play('ui:click'); }
  }

  // ------------------------------------------------------------ tooltip
  function keyOf(b) {
    if (!b) return null;
    if (b.dataset.key) return b.dataset.key;
    if (b.dataset.slot != null) return inv().get(+b.dataset.slot);
    return null;
  }

  function showTip(b) {
    const key = keyOf(b);
    if (!key || !open || drag) { hideTip(); return; }
    const it = items.get(key);
    let st = stateOf(key), status, body = '';
    if (chest) {
      // In a chest every thing is simply itself: what matters is what a click does with it.
      status = items.categoryName(it.category);
      if (b.dataset.shelf != null) body = inv().has(key) ? 'Already in your satchel.' : st === 'unlocked' ? 'Click to take.' : 'Click to take. You will remember it.';
      else body = cannotLeave(key) || 'Click to leave a copy.';
      st = 'unlocked';
    } else if (st === 'locked') { status = 'Not remembered yet.'; body = mem.hintFor ? mem.hintFor(key, me()) : ''; }
    else if (st === 'craftable') { status = 'Ready to craft'; body = 'Made from ' + needsText(key) + '. Click to craft it.'; }
    else if (b.dataset.key) { status = items.categoryName(it.category); body = inv().has(key) ? 'In your satchel. Click to hold it.' : 'Click to put it in your hotbar.'; }
    else { status = items.categoryName(it.category); body = ''; }
    tip.innerHTML = '';
    tip.append(el('strong', 'inv-tip-name', ''), el('span', 'inv-tip-status', ''));
    tip.firstChild.textContent = it.name;
    tip.children[1].textContent = status;
    if (st === 'locked') tip.children[1].insertAdjacentHTML('afterbegin', LOCK_SVG);
    if (body) { const p = el('span', 'inv-tip-body'); p.textContent = body; tip.appendChild(p); }
    tip.dataset.state = st;
    tip.hidden = false;
    tipEl = b;
    b.setAttribute('aria-describedby', 'inv-tip');
    const r = b.getBoundingClientRect(), t = tip.getBoundingClientRect();
    let x = r.left + r.width / 2 - t.width / 2, y = r.top - t.height - 8;
    if (y < 8) y = r.bottom + 8;
    x = Math.max(8, Math.min(innerWidth - t.width - 8, x));
    tip.style.transform = 'translate(' + Math.round(x) + 'px, ' + Math.round(y) + 'px)';
  }
  function hideTip() {
    if (tipEl) tipEl.removeAttribute('aria-describedby');
    tipEl = null;
    tip.hidden = true;
  }

  root.addEventListener('pointerover', e => {
    const b = e.target.closest('.inv-slot, .inv-item');
    if (b === hoverEl) return;
    hoverEl = b;
    if (b && e.pointerType !== 'touch') showTip(b); else if (!b) hideTip();
  });
  root.addEventListener('pointerleave', () => { hoverEl = null; hideTip(); });
  root.addEventListener('focusin', e => {
    const b = e.target.closest('.inv-slot, .inv-item');
    if (b) {
      const grid = b.parentElement;
      for (const c of grid.children) if (c !== b) c.tabIndex = -1;
      b.tabIndex = 0;
      if (b.matches(':focus-visible')) showTip(b);
    }
  });
  root.addEventListener('focusout', e => { if (tipEl && tipEl === e.target && hoverEl !== tipEl) hideTip(); });

  // ------------------------------------------------------------ clicks
  root.addEventListener('click', e => {
    if (suppressClick) { suppressClick = false; return; }
    if (e.target === root) { if (downOnBackdrop) game.closeOverlay(); return; }
    const t = e.target;
    const tabBtn = t.closest('.inv-tab');
    if (tabBtn) { if (tabBtn.dataset.tab !== tab) { showTab(tabBtn.dataset.tab); play('ui:click'); } return; }
    if (t.closest('.inv-close')) { game.closeOverlay(); return; }
    const chip = t.closest('.inv-chip');
    if (chip) { setCategory(chip.dataset.cat); play('ui:click'); return; }
    const slot = t.closest('.inv-slot');
    if (slot && chest) { if (slot.dataset.shelf != null) takeFromShelf(slot); else leaveCopy(+slot.dataset.slot); return; }
    if (slot) { activateSlot(+slot.dataset.slot, e.shiftKey); return; }
    const item = t.closest('.inv-item');
    if (item) activateItem(item);
  });

  root.addEventListener('contextmenu', e => {
    e.preventDefault();
    if (chest) return;                                // in a chest a click takes or leaves; nothing is emptied
    const slot = e.target.closest('.inv-slot');
    if (slot && inv().get(+slot.dataset.slot)) { setSlot(+slot.dataset.slot, null); play('ui:click'); }
  });

  // ------------------------------------------------------------ keyboard
  function gridMove(b, key) {
    const grid = b.parentElement, list = [...grid.children].filter(c => !c.hidden);
    const i = list.indexOf(b);
    if (i < 0) return false;
    const top = list[0].offsetTop;
    let cols = list.findIndex(c => c.offsetTop !== top);
    if (cols < 0) cols = list.length;
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols, Home: -i, End: list.length - 1 - i }[key];
    if (step == null) return false;
    const next = list[i + step];
    if (key === 'ArrowUp' && !next && grid === catalog) { search.focus(); return true; }
    if (next) next.focus();
    return true;
  }

  root.addEventListener('keydown', e => {
    if (!open) return;
    const inInput = e.target === search;
    const b = e.target.closest && e.target.closest('.inv-slot, .inv-item');
    if (e.key === 'Tab') { trapTab(e); return; }
    if (inInput) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (chest) { if (b && gridMove(b, e.key)) e.preventDefault(); return; }   // arrows walk a grid; Enter clicks
    if (/^Digit[1-9]$/.test(e.code)) {
      const target = (hoverEl && hoverEl.isConnected ? hoverEl : null) || b;
      const key = keyOf(target);
      if (key && stateOf(key) === 'unlocked') {
        e.preventDefault();
        const to = +e.code.slice(5) - 1;
        if (setSlot(to, key)) { pop(to); play('ui:click'); }
      } else if (target) nope(target);
      return;
    }
    if (e.key === '/') { e.preventDefault(); showTab('remembered'); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && b && b.dataset.slot != null) {
      e.preventDefault();
      if (inv().get(+b.dataset.slot)) { setSlot(+b.dataset.slot, null); play('ui:click'); }
      return;
    }
    const tabBtn = e.target.closest && e.target.closest('.inv-tab');
    if (tabBtn && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      const next = tab === 'satchel' ? 'remembered' : 'satchel';
      showTab(next, { focus: false }); tabs[next].focus(); play('ui:click');
      return;
    }
    if (b && gridMove(b, e.key)) e.preventDefault();
  });

  function trapTab(e) {
    const focusables = [...card.querySelectorAll('button, input')].filter(x => x.tabIndex >= 0 && !x.disabled && x.offsetParent !== null);
    if (!focusables.length) return;
    const first = focusables[0], last = focusables[focusables.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === card)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  // ------------------------------------------------------------ drag and drop (pointer events: mouse, pen, touch)
  const ghost = el('div', 'inv-ghost', '<img alt="" draggable="false">');
  ghost.hidden = true;
  root.appendChild(ghost);

  root.addEventListener('pointerdown', e => {
    downOnBackdrop = e.target === root;
    if (e.button !== 0 || drag || chest) return;      // nothing is dragged in a chest: a click takes or leaves
    const b = e.target.closest('.inv-slot, .inv-item');
    const key = keyOf(b);
    if (!key || stateOf(key) !== 'unlocked') return;
    press = { b, key, from: b.dataset.slot != null ? +b.dataset.slot : -1, x: e.clientX, y: e.clientY, id: e.pointerId };
  });

  function dropTargetAt(x, y) {
    const t = document.elementFromPoint(x, y);
    if (!t || !root.contains(t)) return null;
    return t.closest('.inv-slot, [data-drop="letgo"], .inv-grid--catalog');
  }

  function setOver(t) {
    if (t === overEl) return;
    if (overEl) overEl.classList.remove('is-over');
    overEl = t;
    if (t && !(t.classList.contains('inv-grid--catalog') && drag.from < 0)) t.classList.add('is-over');
  }

  window.addEventListener('pointermove', e => {
    if (!press || e.pointerId !== press.id) return;
    if (!drag) {
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < 6) return;
      drag = { key: press.key, from: press.from, src: press.b };
      ghost.firstChild.src = iconURL(drag.key, ICON_PX);
      ghost.hidden = false;
      press.b.classList.add('is-lifting');
      root.classList.add('is-dragging');
      hideTip();
    }
    ghost.style.transform = 'translate(' + (e.clientX - 30) + 'px, ' + (e.clientY - 30) + 'px) rotate(-7deg)';
    setOver(dropTargetAt(e.clientX, e.clientY));
  });

  function endDrag(e, commit) {
    if (!press || (e && e.pointerId !== press.id)) return;
    if (drag) {
      const t = commit ? dropTargetAt(e.clientX, e.clientY) : null;
      if (t && t.classList.contains('inv-slot')) {
        const to = +t.dataset.slot;
        if (to !== drag.from && setSlot(to, drag.key)) { pop(to); play('ui:click'); }
      } else if (t && drag.from >= 0) {
        setSlot(drag.from, null);                     // let it go (onto the target or back into the catalog)
        play('ui:click');
      }
      setOver(null);
      drag.src.classList.remove('is-lifting');
      root.classList.remove('is-dragging');
      ghost.hidden = true;
      drag = null;
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 0);
    }
    press = null;
  }
  window.addEventListener('pointerup', e => endDrag(e, true));
  window.addEventListener('pointercancel', e => endDrag(e, false));

  // ------------------------------------------------------------ news ("You remember ...") while open
  function say(text) {
    if (!open) return;
    news.textContent = text;
    news.classList.add('is-on');
    clearTimeout(newsTimer);
    newsTimer = setTimeout(() => news.classList.remove('is-on'), 3800);
  }

  // ------------------------------------------------------------ the crayon ring (highlight)
  // The same ring the story draws round things in the world (lane J's ringLoop: three drawings of one loop,
  // shown in turn so the line boils). Its module is fetched only when a ring is first asked for (multiplayer
  // never asks). Until it is here, or if it cannot load, the ring is one plain rough loop: a hint must
  // never take the satchel down with it.
  function askCrayon() {
    crayonAsked = true;
    import('./story-crayon.js').then(m => {
      if (typeof m.ringLoop !== 'function' || typeof m.svgPath !== 'function') return;
      crayon = m;
      for (const r of root.querySelectorAll('.inv-ring')) r.remove();
      applyRing();
    }).catch(() => { /* keep the plain ring */ });
  }

  // The plain ring: a loop the way a hand draws one, radius about 1, run on a little past its own start.
  function plainLoop(seed) {
    const pts = [], a0 = -2.4 + (seed % 5) * 0.1;
    for (let i = 0; i <= 48; i++) { const t = i / 48, a = a0 + t * Math.PI * 2.16, k = 1.04 - 0.07 * t; pts.push([Math.cos(a) * k, Math.sin(a) * k]); }
    return 'M' + pts.map(q => q[0].toFixed(3) + ' ' + q[1].toFixed(3)).join('L');
  }

  // A ring for a tile `size` CSS px wide: an svg that reaches RING_PAD past the tile on every side.
  function makeRing(size, seed) {
    const half = size / 2 + RING_PAD, scale = 'scale(' + (size / 2 + 2) + ' ' + (size / 2 + 1.5) + ')';
    const stroke = (cls, d) => '<path class="' + cls + '" transform="' + scale + '" d="' + d + '"/>';
    let inner;
    if (crayon) {
      inner = RING_SEEDS.map(n => {
        const [main, second] = crayon.ringLoop(n + (seed % 97));
        const d = crayon.svgPath(main, 3);
        return '<g>' + stroke('inv-ring-under', d) + stroke('inv-ring-main', d) + stroke('inv-ring-second', crayon.svgPath(second, 3)) + '</g>';
      }).join('');
    } else {
      const d = plainLoop(seed);
      inner = '<filter id="inv-rough" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="2" seed="' + (seed % 90) + '"/><feDisplacementMap in="SourceGraphic" scale="3"/></filter>'
        + '<g filter="url(#inv-rough)">' + stroke('inv-ring-under', d) + stroke('inv-ring-main', d) + '</g>';
    }
    const ring = el('span', 'inv-ring' + (crayon ? '' : ' inv-ring--plain'),
      '<svg viewBox="' + [-half, -half, half * 2, half * 2].join(' ') + '" aria-hidden="true">' + inner + '</svg>');
    ring.style.setProperty('--inv-crayon', (crayon && crayon.TICK_COLOUR) || '#dc4a3d');
    return ring;
  }

  // Every place the open screen shows the circled item right now: its Remembered tile, a strip, the
  // chest's shelf, the slot that carries it.
  function ringTargets() {
    if (!ringKey || !built) return [];
    const list = [itemEls.get(ringKey), slotEls[inv().indexOf(ringKey)]];
    for (const b of [...latelyBox.children, ...readyBox.children, ...(chest ? shelfEls : [])]) if (b.dataset.key === ringKey) list.push(b);
    return list.filter(b => b && b.offsetWidth > 0);
  }

  // Put a ring on every target that lacks one and take the others away. Cheap, and safe to call any time.
  function applyRing() {
    if (!open) return;
    const want = new Set(ringTargets());
    for (const r of root.querySelectorAll('.inv-ring')) {
      const b = r.parentElement;
      if (want.has(b) && +r.dataset.size === b.offsetWidth) want.delete(b);
      else { r.remove(); b.classList.remove('has-ring'); }
    }
    if (!want.size) return;
    let seed = 11;
    for (let i = 0; i < ringKey.length; i++) seed = (seed * 31 + ringKey.charCodeAt(i)) >>> 0;
    for (const b of want) {
      const r = makeRing(b.offsetWidth, seed);
      r.dataset.size = String(b.offsetWidth);
      b.appendChild(r);
      b.classList.add('has-ring');
    }
  }
  window.addEventListener('resize', () => { if (open && ringKey) applyRing(); });

  const mine = e => e && e.id === (me() && me().id);
  game.bus.on('inventory:changed', e => { if (mine(e)) refresh(); });
  game.bus.on('inventory:selected', e => { if (mine(e)) refresh(); });
  game.bus.on('item:unlocked', e => {
    if (!mine(e)) return;
    refresh();
    if (e.source === 'craft' || (e.source === 'chest' && chest)) say('You remember ' + items.nameOf(e.key) + '.');
  });
  game.bus.on('memory:group', e => { if (mine(e)) say('You remember ' + e.name + '.'); });
  // Anything that takes the game out of the inventory mode (death, a menu) closes the screen.
  game.bus.on('mode', ({ mode }) => { if (open && mode !== 'inventory') screen.close(); });

  // The chest on show: its shelf redraws whoever changed it, and the card closes if its block is gone.
  const here = e => !!chest && !!e && e.x === chest.x && e.y === chest.y && e.z === chest.z;
  // Closing from inside (not E or Esc): leave main.js's overlay mode too, so the game is not left waiting.
  function dismiss() {
    if (!open) return;
    if (game.mode !== 'play' && typeof game.closeOverlay === 'function') game.closeOverlay();
    if (open) screen.close();
  }
  game.bus.on('chest:changed', e => { if (open && here(e)) { if (chestBlockThere()) renderShelf(); else dismiss(); } });
  game.bus.on('block:broken', e => { if (open && here(e)) dismiss(); });
  game.bus.on('chest:taken', e => {
    if (!open || !here(e) || e.by !== me().id) return;
    const at = inv().indexOf(e.key);
    if (at >= 0) pop(at); else popKey = e.key;        // in multiplayer the satchel arrives a moment later
  });

  // Draw every icon in idle time after boot so the first open is instant.
  const idle = window.requestIdleCallback || (fn => setTimeout(() => fn({ timeRemaining: () => 8 }), 60));
  let warm = 0;
  (function prewarm(deadline) {
    while (warm < items.ITEMS.length && deadline.timeRemaining() > 3) iconURL(items.ITEMS[warm++].key, ICON_PX);
    if (warm < items.ITEMS.length) idle(prewarm);
  })({ timeRemaining: () => 0 });

  const screen = {
    get isOpen() { return open; },
    get isChestOpen() { return open && !!chest; },
    // The chest on show as {x, y, z}, or null.
    get chestAt() { return open && chest ? { ...chest } : null; },
    open(which) {
      const wasOpen = open;
      open = true;
      chest = null;
      if (dirty || !built) render();
      root.hidden = false;
      if (which) tab = which === 'remembered' ? 'remembered' : 'satchel';
      showView(false);
      if (!wasOpen) play('ui:open');
      if (tab === 'remembered') search.focus({ preventScroll: true });
      else card.focus({ preventScroll: true });
    },
    // Show the chest at x,y,z: its shelf above, your satchel and hotbar below. Returns false (and shows
    // nothing) when there is no chest block in that cell.
    openChest(x, y, z) {
      if (![x, y, z].every(Number.isInteger) || game.world.get(x, y, z) !== items.blockOf('chest')) return false;
      const wasOpen = open;
      open = true;
      chest = { x, y, z };
      popKey = popShelfKey = null;
      root.hidden = false;
      showView(true);
      render();
      if (!wasOpen) play('ui:open');
      card.focus({ preventScroll: true });
      return true;
    },
    close() {
      if (!open) return;
      open = false;
      chest = null;
      popKey = popShelfKey = null;
      if (press) endDrag(null, false);
      hideTip();
      news.classList.remove('is-on');
      root.hidden = true;
      if (root.contains(document.activeElement)) document.activeElement.blur();
      play('ui:close');
    },
    // Circle one item in wobbly crayon wherever the open screen shows it (its Remembered tile, a strip, a
    // chest's shelf, the slot that carries it). null clears. The story's hint: "click the planks".
    highlight(key) {
      key = typeof key === 'string' && key ? key : null;
      if (key === ringKey) return;
      ringKey = key;
      if (key && !crayonAsked) askCrayon();
      applyRing();
    },
    toggle() {
      if (open) game.closeOverlay(); else game.openInventory(tab);
    },
    // For tests and debugging.
    root,
  };
  return screen;
}
