// Voxel storage for the whole (finite) world. Pure JS, no three.js, safe to import from node tests.
// Layout: data[(y * sz + z) * sx + x]. Chunks are 16 x 16 columns over the full height; they are only
// a meshing/lighting unit, storage is one flat array.
import { BLOCKS, AIR, BLOCK } from './blocks.js';

const DEEP = BLOCK.deep_stone.id;

// A chest is a shelf of item keys to share, not a box of counted things: nothing stacks and nothing runs out
// in this game, so a shelf holds each key at most once, in at most this many places.
export const CHEST_SLOTS = 27;

// What a chest may hold, from anything a save or a message hands over: item keys as short strings, each
// once, CHEST_SLOTS at most. (Whether a key is a real item is the item registry's business, not the world's.)
function shelf(items) {
  const out = [];
  for (const k of Array.isArray(items) ? items : []) {
    if (typeof k === 'string' && k && k.length <= 64 && !out.includes(k) && out.length < CHEST_SLOTS) out.push(k);
  }
  return out;
}

export class World {
  constructor({ sx, sy, sz, chunk = 16, sea = 26 }, seed = 1) {
    this.sx = sx; this.sy = sy; this.sz = sz; this.chunk = chunk; this.sea = sea; this.seed = seed;
    this.cx = Math.ceil(sx / chunk); this.cz = Math.ceil(sz / chunk);
    this.data = new Uint8Array(sx * sy * sz);
    this.top = new Int16Array(sx * sz).fill(-1);   // highest non-air, non-decoration block per column
    this.edits = new Map();                         // index -> id, every change made through set()
    this.notes = new Map();                         // "x,y,z" -> { text, by, at } words players wrote on signs
    // "x,y,z" -> { items: [item keys], once } what each chest holds (see "chests" below). A chest block with
    // no entry is an empty chest. In play only the authority changes this (chestTake, chestPut, breaking).
    this.chests = new Map();
    this.spawn = { x: sx / 2 + 0.5, y: sy - 10, z: sz / 2 + 0.5, yaw: 0 };
    this.listeners = [];
    // Solid things that are not blocks, as axis-aligned boxes {x0, y0, z0, x1, y1, z1} (story mode's desk left
    // standing in the meadow). Bodies collide with them (player/physics.js); they are never saved.
    this.boxes = [];
  }

  index(x, y, z) { return (y * this.sz + z) * this.sx + x; }
  inBounds(x, y, z) { return x >= 0 && y >= 0 && z >= 0 && x < this.sx && y < this.sy && z < this.sz; }

  // Out of bounds: below the world is unbreakable deep stone, everything else is air.
  get(x, y, z) {
    if (x < 0 || z < 0 || x >= this.sx || z >= this.sz || y >= this.sy) return AIR;
    if (y < 0) return DEEP;
    return this.data[(y * this.sz + z) * this.sx + x];
  }

  // For world generation and save loading only: no edit record, no listeners, no heightmap update.
  setRaw(x, y, z, id) {
    if (this.inBounds(x, y, z)) this.data[(y * this.sz + z) * this.sx + x] = id;
  }

  // Every gameplay change goes through here (normally via the authority). Returns true if it changed.
  set(x, y, z, id, meta = {}) {
    if (!this.inBounds(x, y, z)) return false;
    const i = (y * this.sz + z) * this.sx + x;
    const prev = this.data[i];
    if (prev === id) return false;
    this.data[i] = id;
    this.edits.set(i, id);
    this.updateTop(x, z);
    for (const fn of this.listeners) {
      try { fn(x, y, z, prev, id, meta); } catch (e) { console.error('[world] listener failed', e); }
    }
    return true;
  }

  // fn(x, y, z, prevId, newId, meta). Returns an unsubscribe function.
  addListener(fn) { this.listeners.push(fn); return () => { this.listeners = this.listeners.filter(f => f !== fn); }; }

  updateTop(x, z) {
    let y = this.sy - 1;
    for (; y >= 0; y--) {
      const id = this.data[(y * this.sz + z) * this.sx + x];
      if (id !== AIR && BLOCKS[id].render !== 'cross') break;
    }
    this.top[z * this.sx + x] = y;
  }

  recomputeTops() { for (let z = 0; z < this.sz; z++) for (let x = 0; x < this.sx; x++) this.updateTop(x, z); }

  // Highest non-air, non-decoration block in the column, or -1.
  topY(x, z) {
    if (x < 0 || z < 0 || x >= this.sx || z >= this.sz) return -1;
    return this.top[z * this.sx + x];
  }

  chunkKey(cx, cz) { return cz * this.cx + cx; }
  chunkOfKey(key) { return { cx: key % this.cx, cz: Math.floor(key / this.cx) }; }

  // Saved form of player edits: parallel arrays of indices and ids.
  serializeEdits() {
    const idx = new Uint32Array(this.edits.size), ids = new Uint8Array(this.edits.size);
    let n = 0;
    for (const [i, id] of this.edits) { idx[n] = i; ids[n] = id; n++; }
    return { idx, ids };
  }

  // Re-apply saved edits on top of a freshly generated world (before lighting and meshing).
  applyEdits({ idx, ids }) {
    for (let n = 0; n < idx.length; n++) { this.data[idx[n]] = ids[n]; this.edits.set(idx[n], ids[n]); }
    this.recomputeTops();
  }

  // ---- chests
  // `once` marks a chest the world filled (the kid's torch, the kid's diamond): a key taken from it is gone
  // from it. An ordinary chest keeps what is taken, because taking only copies.

  // The chest at a cell as { items, once }, or null when nothing was ever put there.
  chestAt(x, y, z) { return this.chests.get(x + ',' + y + ',' + z) || null; }

  // Fill a chest (world generation, loading, a message from the host). Returns the entry it now has.
  setChest(x, y, z, items, once = false) {
    const c = { items: shelf(items), once: !!once };
    this.chests.set(x + ',' + y + ',' + z, c);
    return c;
  }

  // Saved form of every chest: [["x,y,z", { items, once }], ...], plain JSON.
  serializeChests() {
    return [...this.chests].map(([k, c]) => [k, { items: c.items.slice(), once: !!c.once }]);
  }

  // Replace every chest with a saved list (a save, the host's welcome). Anything malformed is left out.
  applyChests(list) {
    this.chests.clear();
    for (const e of Array.isArray(list) ? list : []) {
      if (!Array.isArray(e) || typeof e[0] !== 'string' || !/^-?\d+,-?\d+,-?\d+$/.test(e[0]) || !e[1] || typeof e[1] !== 'object') continue;
      this.chests.set(e[0], { items: shelf(e[1].items), once: !!e[1].once });
    }
  }
}
