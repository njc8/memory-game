// Fallback implementations of every lane-owned module. main.js uses these when a lane's real module is
// missing or throws while loading, so the game always boots. They are deliberately plain and NOT the
// target behaviour; the contracts they satisfy are in docs/ARCHITECTURE.md. Owned by the orchestrator.
import * as THREE from 'three';
import { BLOCKS, BLOCK, AIR, WATER, breakInfo } from '../world/blocks.js';
import { moveBody } from '../player/physics.js';
import { raycastVoxels } from '../world/raycast.js';

// ---------------------------------------------------------------- world generation
export function generate(world) {
  const B = BLOCK, sea = world.sea;
  for (let z = 0; z < world.sz; z++) for (let x = 0; x < world.sx; x++) {
    const h = Math.round(30 + 4 * Math.sin(x * 0.08) + 3 * Math.cos(z * 0.07));
    for (let y = 0; y <= h; y++) {
      let id = y === h ? (h <= sea + 1 ? B.sand.id : B.grass.id) : y > h - 3 ? B.dirt.id : B.stone.id;
      if (id === B.stone.id && ((x * 7 + y * 13 + z * 3) % 41) === 0) id = B.coal_ore.id;
      if (y === 0) id = B.deep_stone.id;
      world.setRaw(x, y, z, id);
    }
    for (let y = h + 1; y <= sea; y++) world.setRaw(x, y, z, WATER);
    if (h > sea + 1 && x % 13 === 5 && z % 11 === 3) {
      for (let i = 1; i <= 4; i++) world.setRaw(x, h + i, z, B.oak_log.id);
      for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) for (let dy = 3; dy <= 5; dy++) {
        if ((dx || dz || dy > 4) && Math.abs(dx) + Math.abs(dz) < 4) world.setRaw(x + dx, h + dy, z + dz, B.oak_leaves.id);
      }
    }
  }
  world.recomputeTops();
  const cx = Math.floor(world.sx / 2), cz = Math.floor(world.sz / 2);
  world.spawn = { x: cx + 0.5, y: world.topY(cx, cz) + 1, z: cz + 0.5, yaw: 0 };
  return { spawn: world.spawn, notes: [] };
}

// ---------------------------------------------------------------- light
export function createLight() {
  return { computeAll() {}, onBlockChanged() { return []; }, getSky() { return 15; }, getBlock() { return 0; } };
}

// ---------------------------------------------------------------- renderer
export function createRenderer(game, canvas) {
  const { world } = game;
  const gl = new THREE.WebGLRenderer({ canvas, antialias: true });
  gl.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#f3eadb');
  scene.fog = new THREE.Fog('#f3eadb', 40, 110);
  const camera = new THREE.PerspectiveCamera(game.config.render.fov, 1, 0.05, 600);
  camera.rotation.order = 'YXZ';
  const handScene = new THREE.Scene(), handCamera = new THREE.PerspectiveCamera(70, 1, 0.01, 10);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x887766, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(0.6, 1, 0.3); scene.add(sun);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const meshes = new Map(), dirty = new Set();
  const col = new THREE.Color(), CS = world.chunk;
  const FACES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  function build(key) {
    const { cx, cz } = world.chunkOfKey(key), pos = [], colr = [], idx = [], nrm = [];
    for (let y = 0; y < world.sy; y++) for (let z = cz * CS; z < cz * CS + CS; z++) for (let x = cx * CS; x < cx * CS + CS; x++) {
      const id = world.get(x, y, z); if (id === AIR) continue;
      const b = BLOCKS[id];
      for (let f = 0; f < 6; f++) {
        const [nx, ny, nz] = FACES[f], nb = BLOCKS[world.get(x + nx, y + ny, z + nz)];
        if (nb.opaque || (id === WATER && nb.key === 'water') || (id === WATER && f !== 2)) continue;
        const shade = [0.8, 0.8, 1, 0.55, 0.9, 0.7][f];
        col.set(f === 2 ? b.colors.top : f === 3 ? b.colors.bottom : b.colors.side).multiplyScalar(shade);
        const ax = nx ? 0 : 1, uax = nx ? [0, 0, 1] : ny ? [1, 0, 0] : [1, 0, 0], vax = ny ? [0, 0, 1] : [0, 1, 0];
        const c = [x + 0.5 + nx * 0.5, y + 0.5 + ny * 0.5, z + 0.5 + nz * 0.5], base = pos.length / 3;
        for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          pos.push(c[0] + (su * uax[0] + sv * vax[0]) * 0.5, c[1] + (su * uax[1] + sv * vax[1]) * 0.5, c[2] + (su * uax[2] + sv * vax[2]) * 0.5);
          colr.push(col.r, col.g, col.b); nrm.push(nx, ny, nz);
        }
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
        void ax;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setIndex(idx);
    let m = meshes.get(key);
    if (!m) { m = new THREE.Mesh(g, mat); m.material.side = THREE.DoubleSide; scene.add(m); meshes.set(key, m); }
    else { m.geometry.dispose(); m.geometry = g; }
  }
  for (let cz = 0; cz < world.cz; cz++) for (let cx = 0; cx < world.cx; cx++) dirty.add(world.chunkKey(cx, cz));
  const noop = () => {};
  return {
    scene, camera, handScene, handCamera, isStub: true,
    resize() { const w = canvas.clientWidth, h = canvas.clientHeight; gl.setSize(w, h, false); camera.aspect = handCamera.aspect = w / h; camera.updateProjectionMatrix(); handCamera.updateProjectionMatrix(); },
    onBlockChanged(x, y, z) {
      for (const dx of [-1, 0, 1]) for (const dz of [-1, 0, 1]) {
        const cx = Math.floor((x + dx) / CS), cz = Math.floor((z + dz) / CS);
        if (cx >= 0 && cz >= 0 && cx < world.cx && cz < world.cz) dirty.add(world.chunkKey(cx, cz));
      }
    },
    update() { let n = 0; for (const k of dirty) { build(k); dirty.delete(k); if (++n > 6) break; } },
    render() { gl.autoClear = true; gl.render(scene, camera); gl.autoClear = false; gl.clearDepth(); gl.render(handScene, handCamera); },
    effects: { burst: noop, setBreaking: noop, popBlock: noop, setHighlight: noop },
    memory: { stamp: noop, toBytes: () => null, fromBytes: noop },
    project(v) { const p = v.clone().project(camera); return { x: (p.x * 0.5 + 0.5) * canvas.clientWidth, y: (-p.y * 0.5 + 0.5) * canvas.clientHeight, visible: p.z < 1 }; },
    lightAt() { return 1; },
  };
}

// ---------------------------------------------------------------- items, memories, inventory
const BLOCK_ITEMS = BLOCKS.filter(b => b.render !== 'none' && b.breakable).map(b => ({ key: b.key, name: b.name, kind: 'block', blockId: b.id, category: b.category }));
export const items = {
  ITEMS: BLOCK_ITEMS,
  get: key => BLOCK_ITEMS.find(i => i.key === key) || null,
  blockOf: key => (key && BLOCK[key] ? BLOCK[key].id : null),
  itemOfBlock: id => BLOCKS[id] ? BLOCKS[id].key : null,
  toolOf: () => null,
  damageOf: () => 1,
};

export function createMemories(game) {
  return {
    collect(p, keys) {
      for (const key of keys) {
        if (!p.unlocked.has(key)) { p.unlocked.add(key); game.bus.emit('item:unlocked', { id: p.id, key, source: 'collect' }); }
        if (!p.inventory.has(key) && game.items.blockOf(key) != null) { p.inventory.add(key); game.bus.emit('inventory:changed', { id: p.id }); }
      }
    },
    craft() { return false; },
    canCraft() { return false; },
    hintFor() { return ''; },
  };
}

export function createInventory() {
  const inv = {
    slots: new Array(36).fill(null), selected: 0,
    get: i => inv.slots[i], set(i, key) { inv.slots[i] = key; },
    has: key => inv.slots.includes(key),
    add(key) { if (inv.has(key)) return inv.slots.indexOf(key); const i = inv.slots.indexOf(null); if (i >= 0) inv.slots[i] = key; return i; },
    remove(i) { inv.slots[i] = null; },
    held: () => inv.slots[inv.selected],
    toJSON: () => ({ slots: inv.slots.slice(), selected: inv.selected }),
    fromJSON(o) { if (o && Array.isArray(o.slots)) { inv.slots = o.slots.slice(0, 36); while (inv.slots.length < 36) inv.slots.push(null); inv.selected = o.selected | 0; } },
  };
  return inv;
}

export function iconFor(key) {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const g = c.getContext('2d'); const b = BLOCK[key];
  g.fillStyle = b && b.colors ? b.colors.side : '#999'; g.fillRect(4, 4, 24, 24);
  return c;
}

// ---------------------------------------------------------------- UI
function overlay(text, button, onClick) {
  const d = document.createElement('div');
  d.style.cssText = 'position:fixed;inset:0;display:grid;place-items:center;z-index:20;background:rgba(243,234,219,.7);font:600 18px system-ui;color:#4f3f35';
  d.innerHTML = '<div style="text-align:center"><p style="font-size:28px;margin:0 0 16px">' + text + '</p><button style="font:600 18px system-ui;padding:10px 22px">' + button + '</button></div>';
  d.querySelector('button').onclick = onClick;
  document.body.appendChild(d);
  return d;
}
export function createMenus(game) {
  let el = null;
  const hide = () => { if (el) { el.remove(); el = null; } };
  return {
    showTitle() { hide(); el = overlay('Memory Game (stub menu)', 'Begin', () => game.start()); },
    showPause() { hide(); el = overlay('Paused', 'Resume', () => game.resume()); },
    showDeath() { hide(); el = overlay('You lost the thread.', 'Wake up', () => game.wake()); },
    showResume() { hide(); el = overlay('', 'Click to continue', () => game.resume()); },
    hideAll: hide,
  };
}
export const createHud = () => ({ update() {}, toast() {} });
// The satchel's card, and the chest it also shows (lane K): no chest opens, nothing is circled.
export const createInventoryScreen = () => ({
  isOpen: false, isChestOpen: false, chestAt: null,
  open() {}, openChest() { return false; }, close() {}, toggle() {}, highlight() {},
});
export const createNotes = () => ({ update() {}, openEditor() {}, isOpen: false });

// ---------------------------------------------------------------- entities, audio
// No creatures: the fight's horde (the story asks for it, lane E2) never comes.
export const createEntities = () => ({
  update() {}, raycast() { return null; }, damage() { return false; }, occupies() { return false; }, list: [],
  horde() { return false; },
});
export const createAudio = () => ({ unlock() {}, play() {}, update() {}, setEnabled() {}, setVolume() {} });

// ---------------------------------------------------------------- player: input, movement, interaction, hand
export function createInput(game, canvas) {
  const input = {
    keys: {}, buttons: { left: false, right: false, middle: false }, edges: new Set(), clicks: new Set(),
    wheel: 0, lookDelta: { x: 0, y: 0 }, locked: false, enabled: false,
    pressed: code => input.edges.has(code), clicked: b => input.clicks.has(b),
    requestLock() { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (e) { /* ignore */ } },
    releaseLock() { if (document.pointerLockElement) document.exitPointerLock(); },
    endFrame() { input.edges.clear(); input.clicks.clear(); input.wheel = 0; input.lookDelta.x = input.lookDelta.y = 0; },
  };
  const names = ['left', 'middle', 'right'];
  document.addEventListener('pointerlockchange', () => { input.locked = document.pointerLockElement === canvas; game.bus.emit('input:lock', { locked: input.locked }); });
  document.addEventListener('keydown', e => { if (!e.repeat) input.edges.add(e.code); input.keys[e.code] = true; if (input.enabled && e.code === 'Space') e.preventDefault(); });
  document.addEventListener('keyup', e => { input.keys[e.code] = false; });
  document.addEventListener('mousemove', e => { if (input.locked) { input.lookDelta.x += e.movementX || 0; input.lookDelta.y += e.movementY || 0; } });
  canvas.addEventListener('mousedown', e => { const n = names[e.button]; if (n) { input.buttons[n] = true; input.clicks.add(n); } });
  document.addEventListener('mouseup', e => { const n = names[e.button]; if (n) input.buttons[n] = false; });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('wheel', e => { e.preventDefault(); input.wheel += Math.sign(e.deltaY); }, { passive: false });
  return input;
}

export function createController(game) {
  const P = game.config.player;
  return {
    update(dt) {
      const p = game.localPlayer, b = p.body, inp = game.input, k = inp.keys;
      p.yaw -= inp.lookDelta.x * 0.0022; p.pitch = Math.max(-1.55, Math.min(1.55, p.pitch - inp.lookDelta.y * 0.0022));
      const f = (k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0), s = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0);
      b.sneak = !!(k.ShiftLeft || k.ShiftRight);
      const sp = b.sneak ? P.sneak : P.walk, sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
      let wx = -sy * f + cy * s, wz = -cy * f - sy * s; const l = Math.hypot(wx, wz) || 1;
      b.vel.x = (wx / l) * sp * (f || s ? 1 : 0); b.vel.z = (wz / l) * sp * (f || s ? 1 : 0);
      if (k.Space && b.onGround) b.vel.y = P.jump;
      if (k.Space && b.inWater) b.vel.y = 3;
      moveBody(game.world, b, dt, { gravity: P.gravity });
      const cam = game.renderer.camera;
      cam.position.set(b.pos.x, b.pos.y + P.eye + b.eyeOffset, b.pos.z);
      cam.rotation.set(p.pitch, p.yaw, 0);
    },
  };
}

export function createInteraction(game) {
  const dir = new THREE.Vector3();
  return {
    update() {
      const p = game.localPlayer, inp = game.input, cam = game.renderer.camera;
      for (let i = 0; i < 9; i++) if (inp.pressed('Digit' + (i + 1))) game.authority.selectSlot(p.id, i);
      if (inp.wheel) game.authority.selectSlot(p.id, p.inventory.selected + inp.wheel);
      cam.getWorldDirection(dir);
      const hit = raycastVoxels(game.world, cam.position, dir, game.config.player.reach);
      if (!hit) return;
      if (inp.clicked('left')) { void breakInfo; game.authority.breakBlock(p.id, hit.x, hit.y, hit.z); }
      if (inp.clicked('right')) { const key = p.inventory.slots[p.inventory.selected]; if (key) game.authority.placeBlock(p.id, hit.px, hit.py, hit.pz, key); }
    },
  };
}

export const createHand = () => ({ update() {}, setHeld() {}, swing() {} });
