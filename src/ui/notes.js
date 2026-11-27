// Words on signs: the handwriting that floats just above a sign, and the card for writing it. Lane U.
// Names (lane J, phase 2): the card for naming a creature (openNameEditor, saved through
// game.authority.nameEntity) and every named creature's name floating above it, like words on a sign.
// Other players' names float the same way (a dot in their scarf colour instead of the heart), so every
// name in the world is written in one hand.
//
// Floating notes: every world.notes entry that sits on a sign within RANGE blocks of the camera, in view
// and not hidden behind an opaque block, shows just above its sign. At most MAX_NODES DOM nodes exist; each keeps its note while it
// stays near so its text is written once, and per frame only transform and opacity change (no layout).
// Writing goes through game.authority.writeNote; nothing here touches the world directly.
import * as THREE from 'three';
import { BLOCKS } from '../world/blocks.js';
import { raycastVoxels } from '../world/raycast.js';
import { h, uiRoot, play, clamp, smooth } from './hud-dom.js';
import { noteLabel } from './hud-words.js';
import { cleanEntityName, nameHeading, ENTITY_NAME_MAX } from './story-words.js';
import { paintDoodle, grain } from './story-crayon.js';

// Floating notes rest while the satchel or the editor is open, so the card is the only writing on screen.
const SHOW = new Set(['play', 'resuming']);
// LIFT: the text's bottom edge sits this far above the sign block's base, just clear of the board.
const MAX_NODES = 12, RANGE = 10, FADE_FROM = 5, LIFT = 1.15, MAX_LEN = 140, FADE_RATE = 5;
// Floating names: seen from farther than signs (a named sheep is someone you look for), and a friend's
// name from farther still, so you can find each other across the lawn.
const NAME_NODES = 16, NAME_RANGE = 22, NAME_FADE_FROM = 12, NAME_LIFT = 0.35;
const FRIEND_RANGE = 48, FRIEND_FADE_FROM = 30;
const HEART_SVG = '<svg viewBox="0 0 12 11" aria-hidden="true"><path d="M6 10.2 C4.6 9.1 1.2 6.8 1.1 4.1 C1 2.3 2.3 1.2 3.7 1.3 C4.8 1.4 5.6 2.1 6 3.1 C6.5 2.1 7.4 1.2 8.5 1.3 C9.9 1.4 11 2.5 10.8 4.2 C10.6 6.8 7.3 9.1 6 10.2 Z"/></svg>';
const opaque = id => { const b = BLOCKS[id]; return !!(b && b.opaque); };
const SIGN = BLOCKS.findIndex(b => b && b.key === 'sign');

export function createNotes(game) {
  const { bus } = game;
  const layer = h('div.lh-notes', { 'aria-hidden': 'true' });

  // ---------------------------------------------------------------- floating notes
  const pool = [];
  for (let i = 0; i < MAX_NODES; i++) {
    const text = h('span.lh-note-text'), by = h('small.lh-note-by');
    const el = h('div.lh-note', null, text, by);
    el.style.opacity = '0';
    layer.append(el);
    pool.push({ el, text, by, key: null, body: null, op: 0, shownOp: -1, tx: '', want: 0, alive: false });
  }
  let list = [], dirty = true, hiddenAll = true;
  const v = new THREE.Vector3(), dir = { x: 0, y: 0, z: 0 };
  const near = [];

  function rebuild() {
    list = [];
    for (const [key, note] of game.world.notes) {
      const [x, y, z] = key.split(',').map(Number);
      if (Number.isFinite(x) && note && note.text) list.push({ key, x, y, z, note, d: 0 });
    }
    dirty = false;
    // A node whose note changed text (or vanished) is rewritten on its next use.
    for (const n of pool) n.body = null;
  }
  bus.on('note:changed', () => { dirty = true; });

  function hideAll() {
    if (hiddenAll) return;
    for (const n of pool) { n.op = 0; n.shownOp = 0; n.key = null; n.alive = false; n.el.style.opacity = '0'; }
    hiddenAll = true;
  }

  function updateFloating(dt) {
    const r = game.renderer, cam = r && r.camera;
    if (!cam || !r.project || !SHOW.has(game.mode)) { hideAll(); return; }
    hiddenAll = false;
    if (dirty || list.length !== game.world.notes.size) rebuild();
    const cp = cam.position;

    near.length = 0;
    for (const n of list) {
      const dx = n.x + 0.5 - cp.x, dy = n.y + LIFT - cp.y, dz = n.z + 0.5 - cp.z;
      n.d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      // Words live only on signs: anything else under a key (an old save, a stale entry) stays silent.
      if (n.d < RANGE && game.world.get(n.x, n.y, n.z) === SIGN) near.push(n);
    }
    if (near.length > MAX_NODES) { near.sort((a, b) => a.d - b.d); near.length = MAX_NODES; }

    for (const node of pool) node.alive = false;
    for (const n of near) {
      let node = pool.find(p => p.key === n.key);
      if (!node) node = pool.find(p => !p.alive && p.op <= 0.01) || pool.find(p => !p.alive);
      if (!node) continue;
      node.alive = true;
      if (node.key !== n.key || node.body !== n.note.text) {
        node.key = n.key; node.body = n.note.text;
        node.text.textContent = n.note.text;
        node.by.textContent = noteLabel(n.note, game.localPlayer && game.localPlayer.name);
        node.op = 0;
      }
      v.set(n.x + 0.5, n.y + LIFT, n.z + 0.5);
      const p = r.project(v);
      let want = p && p.visible ? 1 - smooth(FADE_FROM, RANGE, n.d) : 0;
      if (want > 0.01) {
        dir.x = v.x - cp.x; dir.y = v.y - cp.y; dir.z = v.z - cp.z;
        if (raycastVoxels(game.world, cp, dir, Math.max(0, n.d - 0.9), opaque)) want = 0;
      }
      node.want = want;
      if (p && p.visible) {
        const s = clamp(34 - n.d * 1.4, 20, 34) / 34;
        node.tx = 'translate3d(' + p.x.toFixed(1) + 'px,' + p.y.toFixed(1) + 'px,0) translate(-50%,-100%) scale(' + s.toFixed(3) + ')';
      }
    }
    const k = Math.min(1, dt * FADE_RATE);
    for (const node of pool) {
      if (!node.alive) node.want = 0;
      node.op += (node.want - node.op) * k;
      if (node.op < 0.005) node.op = 0;
      if (node.op > 0 && node.tx) node.el.style.transform = node.tx;
      if (Math.abs(node.op - node.shownOp) > 0.004) { node.shownOp = node.op; node.el.style.opacity = node.op.toFixed(3); }
      if (!node.alive && node.op === 0) node.key = null;
    }
  }

  // ---------------------------------------------------------------- floating names
  // Every named creature, and every other player (their model's name) unless they are down.
  const tags = [];
  for (let i = 0; i < NAME_NODES; i++) {
    const text = h('span.lh-name-text'), dot = h('span.lh-name-dot');
    const el = h('div.lh-name', null, h('span.lh-name-heart', { html: HEART_SVG }), dot, text);
    el.style.opacity = '0';
    layer.append(el);
    tags.push({ el, text, dot, id: null, name: null, scarf: null, op: 0, shownOp: -1, tx: '', want: 0, alive: false });
  }
  const named = [];
  let tagsHidden = true;
  const posOf = e => (e.body && e.body.pos) || e;
  const heightOf = e => (e.body && e.body.h) || e.h || 1;

  function hideTags() {
    if (tagsHidden) return;
    for (const t of tags) { t.op = 0; t.shownOp = 0; t.id = null; t.alive = false; t.el.style.opacity = '0'; }
    tagsHidden = true;
  }

  function updateNames(dt) {
    const r = game.renderer, cam = r && r.camera, ents = game.entities && game.entities.list;
    if (!cam || !r.project || !ents || !SHOW.has(game.mode)) { hideTags(); return; }
    tagsHidden = false;
    const cp = cam.position;
    named.length = 0;
    for (const e of ents) {
      if (!e || !e.name || e.dying || e.gone || e.hidden) continue;
      const friend = e.type === 'player';
      const p = posOf(e);
      const dx = p.x - cp.x, dy = p.y + heightOf(e) + NAME_LIFT - cp.y, dz = p.z - cp.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d < (friend ? FRIEND_RANGE : NAME_RANGE)) named.push({ e, d, friend });
    }
    if (named.length > NAME_NODES) { named.sort((a, b) => a.d - b.d); named.length = NAME_NODES; }

    for (const t of tags) t.alive = false;
    for (const { e, d, friend } of named) {
      let t = tags.find(x => x.id === e.id);
      if (!t) t = tags.find(x => !x.alive && x.op <= 0.01) || tags.find(x => !x.alive);
      if (!t) continue;
      t.alive = true;
      if (t.id !== e.id) { t.id = e.id; t.op = 0; t.name = null; t.scarf = null; t.el.classList.toggle('is-friend', friend); }
      if (t.name !== e.name) { t.name = e.name; t.text.textContent = e.name; }
      if (friend && t.scarf !== (e.scarf || null)) { t.scarf = e.scarf || null; t.dot.style.background = t.scarf || ''; }
      const p = posOf(e);
      v.set(p.x, p.y + heightOf(e) + NAME_LIFT, p.z);
      const pr = r.project(v);
      let want = pr && pr.visible ? 1 - (friend ? smooth(FRIEND_FADE_FROM, FRIEND_RANGE, d) : smooth(NAME_FADE_FROM, NAME_RANGE, d)) : 0;
      if (want > 0.01) {
        dir.x = v.x - cp.x; dir.y = v.y - cp.y; dir.z = v.z - cp.z;
        if (raycastVoxels(game.world, cp, dir, Math.max(0, d - 0.9), opaque)) want = 0;
      }
      t.want = want;
      if (pr && pr.visible) {
        const sc = clamp(30 - d * 0.7, 17, 30) / 30;
        t.tx = 'translate3d(' + pr.x.toFixed(1) + 'px,' + pr.y.toFixed(1) + 'px,0) translate(-50%,-100%) scale(' + sc.toFixed(3) + ')';
      }
    }
    const k = Math.min(1, dt * FADE_RATE);
    for (const t of tags) {
      if (!t.alive) t.want = 0;
      t.op += (t.want - t.op) * k;
      if (t.op < 0.005) t.op = 0;
      if (t.op > 0 && t.tx) t.el.style.transform = t.tx;
      if (Math.abs(t.op - t.shownOp) > 0.004) { t.shownOp = t.op; t.el.style.opacity = t.op.toFixed(3); }
      if (!t.alive && t.op === 0) t.id = null;
    }
  }

  // ---------------------------------------------------------------- the editor card
  const area = h('textarea.lh-text', { maxlength: String(MAX_LEN), rows: '3', spellcheck: 'true', placeholder: 'Something you want to remember here', 'aria-label': 'Words on the sign' });
  const count = h('span.lh-count', { 'aria-live': 'polite' }, '0 / ' + MAX_LEN);
  const writeBtn = h('button.lh-go', { type: 'button' }, 'Write it');
  const leaveBtn = h('button.lh-ghost', { type: 'button' }, 'Leave it');
  const heading = h('h2.lh-heading.lh-note-heading', { id: 'lh-note-heading' }, 'Write on this sign');
  const card = h('div.lh-card.lh-card--note', null,
    heading,
    area,
    h('div.lh-note-meta', null, h('span.lh-keys-hint', null, 'Enter writes it. Shift + Enter starts a new line.'), count),
    h('div.lh-btns', null, writeBtn, leaveBtn));
  const editor = h('section.lh-editor', { hidden: true, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'lh-note-heading' }, card);
  editor.addEventListener('mousedown', e => e.stopPropagation());
  editor.addEventListener('contextmenu', e => e.preventDefault());

  let at = null;
  const paintCount = () => {
    const n = area.value.length;
    count.textContent = n + ' / ' + MAX_LEN;
    count.classList.toggle('is-near', n >= MAX_LEN - 15);
  };
  area.addEventListener('input', paintCount);
  area.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); write(); }
  });
  writeBtn.addEventListener('click', e => { e.stopPropagation(); write(); });
  leaveBtn.addEventListener('click', e => { e.stopPropagation(); play(game, 'ui:click'); leave(); });

  function write() {
    if (!at) return;
    const p = game.localPlayer;
    const text = area.value.slice(0, MAX_LEN);
    const ok = p ? game.authority.writeNote(p.id, at.x, at.y, at.z, text) : false;
    if (ok && text.trim()) play(game, 'note:write');
    leave();
  }
  function leave() {
    if ((game.mode === 'note' || game.mode === 'name') && game.closeOverlay) game.closeOverlay();
    else { close(); closeNamer(); }
  }

  function openEditor(x, y, z) {
    closeNamer();
    at = { x, y, z };
    const existing = game.world.notes.get(x + ',' + y + ',' + z);
    area.value = existing && existing.text ? existing.text : '';
    paintCount();
    editor.hidden = false;
    requestAnimationFrame(() => {
      if (editor.hidden) return;
      area.focus({ preventScroll: true });
      const end = area.value.length; area.setSelectionRange(end, end);
    });
  }
  function close() {
    if (editor.hidden) return;
    editor.hidden = true;
    at = null;
    if (document.activeElement === area) area.blur();
  }

  // ---------------------------------------------------------------- the name card
  const nameInput = h('input.lh-text.lh-name-input', {
    type: 'text', maxlength: String(ENTITY_NAME_MAX), spellcheck: 'false', autocomplete: 'off',
    placeholder: 'A name', 'aria-labelledby': 'lh-name-heading',
  });
  const nameBtn = h('button.lh-go', { type: 'button' }, 'Name it');
  const nameLeave = h('button.lh-ghost', { type: 'button' }, 'Leave it');
  const nameHead = h('h2.lh-heading.lh-note-heading', { id: 'lh-name-heading' }, 'Name this sheep');
  const doodle = sheepDoodle();
  const nameCard = h('div.lh-card.lh-card--note.lh-card--name', null,
    h('div.lh-name-top', null, nameHead, doodle),
    nameInput,
    h('div.lh-note-meta', null, h('span.lh-keys-hint', null, 'Enter names it. It floats above them from now on.')),
    h('div.lh-btns', null, nameBtn, nameLeave));
  const namer = h('section.lh-editor.lh-namer', { hidden: true, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'lh-name-heading' }, nameCard);
  namer.addEventListener('mousedown', e => e.stopPropagation());
  namer.addEventListener('contextmenu', e => e.preventDefault());
  nameInput.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); saveName(); }
  });
  nameBtn.addEventListener('click', e => { e.stopPropagation(); saveName(); });
  nameLeave.addEventListener('click', e => { e.stopPropagation(); play(game, 'ui:click'); leave(); });

  let naming = null;
  const entityById = id => {
    const ents = game.entities;
    if (!ents) return null;
    if (typeof ents.get === 'function') { const e = ents.get(id); if (e) return e; }
    return (ents.list || []).find(e => e && e.id === id) || null;
  };

  function saveName() {
    if (!naming) return;
    const p = game.localPlayer, name = cleanEntityName(nameInput.value);
    if (name && name !== naming.was && p && game.authority && typeof game.authority.nameEntity === 'function') {
      if (game.authority.nameEntity(p.id, naming.id, name) !== false) play(game, 'note:write');
    }
    leave();
  }

  // Called by entities.interact (lane V2) right after game.openOverlay('name'). If the overlay is not open
  // yet (a direct call during play), it opens it here, so the card never shows over a live game.
  function openNameEditor(entityId) {
    const e = entityById(entityId);
    if (!e) return false;
    if (game.mode === 'play' && game.openOverlay) game.openOverlay('name');
    if (!editor.hidden) close();
    naming = { id: entityId, was: e.name || '' };
    nameHead.textContent = nameHeading(e.type);
    doodle.hidden = e.type !== 'sheep';
    nameInput.value = e.name || '';
    namer.hidden = false;
    requestAnimationFrame(() => {
      if (namer.hidden) return;
      nameInput.focus({ preventScroll: true });
      nameInput.select();
    });
    return true;
  }
  function closeNamer() {
    if (namer.hidden) return;
    namer.hidden = true;
    naming = null;
    if (document.activeElement === nameInput) nameInput.blur();
  }

  uiRoot().append(layer, editor, namer);

  return {
    update(dt) { updateFloating(dt); updateNames(dt); },
    openEditor,
    openNameEditor,
    close() { close(); closeNamer(); },
    get isOpen() { return !editor.hidden || !namer.hidden; },
  };
}

// The notebook's sheep-with-a-heart, drawn small on the name card: naming one is what the doodle asks.
function sheepDoodle() {
  const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1)), w = 84, hgt = 59;
  const mk = () => { const c = h('canvas', { width: Math.round(w * dpr), height: Math.round(hgt * dpr) }); c.style.width = w + 'px'; c.style.height = hgt + 'px'; return c; };
  const colour = mk(), ink = mk();
  try {
    paintDoodle('name_sheep', colour.getContext('2d'), ink.getContext('2d'), dpr, { x: 0, y: 0, scale: w / 100 });
    grain(colour.getContext('2d'), dpr, 0.5);
    grain(ink.getContext('2d'), dpr, 0.3);
  } catch (e) { /* a missing doodle leaves the card plain */ }
  const mask = h('i.lh-name-ink', { 'aria-hidden': 'true' });
  const url = 'url(' + ink.toDataURL() + ')';
  mask.style.webkitMaskImage = url; mask.style.maskImage = url;
  return h('div.lh-name-doodle', { 'aria-hidden': 'true' }, colour, mask);
}
