// Words on signs: the handwriting that floats just above a sign, and the card for writing it. Lane U.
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

// Floating notes rest while the satchel or the editor is open, so the card is the only writing on screen.
const SHOW = new Set(['play', 'resuming']);
// LIFT: the text's bottom edge sits this far above the sign block's base, just clear of the board.
const MAX_NODES = 12, RANGE = 10, FADE_FROM = 5, LIFT = 1.15, MAX_LEN = 140, FADE_RATE = 5;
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
    if (game.mode === 'note' && game.closeOverlay) game.closeOverlay();
    else close();
  }

  function openEditor(x, y, z) {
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

  uiRoot().append(layer, editor);

  return {
    update: updateFloating,
    openEditor,
    close,
    get isOpen() { return !editor.hidden; },
  };
}
