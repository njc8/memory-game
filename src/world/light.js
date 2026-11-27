// Sky light and block light, 0..15 per cell, in two Uint8Arrays indexed like world.data.
// Pure JS (no DOM, no three.js) so node tests can run it. Owned by lane L.
//
// The model (docs/lanes/L.md), one rule for both channels:
//   cost(id)     = 255 if lightBlock, else 1 + lightFilter: what light loses entering a cell from a neighbour.
//   down(id)     = 255 if lightBlock, else lightFilter: what sky light loses falling straight down its column.
//   sky source   = the column value (15 minus every filter at or above the cell, 0 at and under a lightBlock),
//                  and on the world's four side faces also 15 - cost: outside the world is air under open sky,
//                  exactly as world.get() reports it.
//   block source = emit (an emitter is a source even when it is itself a lightBlock, like moonstone ore).
//   light(i)     = max(source(i), max over the 6 neighbours n of light(n) - cost(i))
// so lightBlock cells hold 0 (or their emit) and everything else is the brightest path from any source.
//
// computeAll() solves that fixed point with a bucket queue (one stack per level, 15 down to 2: every step
// loses at least 1, so a cell is final when its level is popped). onBlockChanged() repairs it locally with
// the classic removal-then-refill: cells whose support may have shrunk are lowered to their own source and
// a removal wave follows every strictly darker neighbour; then the wave's lit border, the new sources and
// the edited cell's neighbours refill through the same bucket queue. Every cell written during an edit is
// remembered with its old values, so the returned chunk keys name only chunks whose light really changed.
//
// For the mesher: reading `sky[world.index(x, y, z)]` directly is the fast path; getSky/getBlock add bounds
// handling (sky 15 above and beside the world, 0 below it; block 0 outside).
import { BLOCKS } from './blocks.js';

const MAX = 15;
const OPAQUE = 255;
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

// Growable stack of int32 (no objects per cell, no recursion).
class Stack {
  constructor(cap = 1024) { this.a = new Int32Array(cap); this.n = 0; }
  push(v) {
    if (this.n === this.a.length) { const b = new Int32Array(this.a.length * 2); b.set(this.a); this.a = b; }
    this.a[this.n++] = v;
  }
}

export function createLight(world) {
  const { sx, sy, sz } = world;
  const CS = world.chunk;
  const layer = sx * sz, N = sx * sy * sz;
  const sxm = sx - 1, sym = sy - 1, szm = sz - 1;
  if (N >= 2 ** 27) throw new Error('[light] world too large: removal entries pack index << 4');

  // Per block id lookups. Ids missing from the registry block light.
  const COST = new Uint8Array(256).fill(OPAQUE), DOWN = new Uint8Array(256).fill(OPAQUE), EMIT = new Uint8Array(256);
  for (const b of BLOCKS) {
    if (!b) continue;
    const f = Math.max(0, Math.min(MAX, b.lightFilter | 0));
    COST[b.id] = b.lightBlock ? OPAQUE : 1 + f;
    DOWN[b.id] = b.lightBlock ? OPAQUE : f;
    EMIT[b.id] = Math.max(0, Math.min(MAX, b.emit | 0));
  }

  const sky = new Uint8Array(N), block = new Uint8Array(N);
  const skySrc = new Uint8Array(N);          // sky source per cell (column value, side-face inflow)
  const mark = new Uint8Array(N);            // 1 while a cell is in the touched list of the current edit
  const bucket = [];                         // bucket[level]: cells to spread from at that level
  for (let l = 0; l <= MAX; l++) bucket.push(new Stack(l >= 2 ? 4096 : 1));
  const rem = new Stack(4096);               // removal wave: (index << 4) | old level
  const tIdx = new Stack(4096), tOld = new Stack(4096);   // touched cells and their (sky << 4 | block) before the edit
  const chunkSeen = new Uint8Array(world.cx * world.cz);
  let data = world.data;
  let track = false;
  const stats = { computeAllMs: 0, lastEditMs: 0, lastEditCells: 0, maxEditMs: 0, edits: 0 };

  function touch(i) {
    mark[i] = 1;
    tIdx.push(i);
    tOld.push((sky[i] << 4) | block[i]);
  }

  // Spread from every queued cell, highest level first.
  function propagate(L) {
    const d = data;
    for (let lv = MAX; lv >= 2; lv--) {
      const st = bucket[lv];
      while (st.n > 0) {
        const i = st.a[--st.n];
        if (L[i] !== lv) continue;               // stale: raised again or lowered since it was queued
        const x = i % sx, r = (i - x) / sx, z = r % sz, y = (r - z) / sz;
        if (x > 0) relax(L, d, i - 1, lv);
        if (x < sxm) relax(L, d, i + 1, lv);
        if (z > 0) relax(L, d, i - sx, lv);
        if (z < szm) relax(L, d, i + sx, lv);
        if (y > 0) relax(L, d, i - layer, lv);
        if (y < sym) relax(L, d, i + layer, lv);
      }
    }
  }
  function relax(L, d, n, lv) {
    const v = lv - COST[d[n]];
    if (v > L[n]) {
      if (track && mark[n] === 0) touch(n);
      L[n] = v;
      if (v >= 2) bucket[v].push(n);
    }
  }

  // Removal wave: every neighbour strictly darker than the removed level may have been lit through it, so
  // it drops to its own source and the wave continues from it. Brighter (or purely self-lit) neighbours
  // are independent and go to the refill buckets.
  function unlight(L, isSky) {
    const d = data;
    while (rem.n > 0) {
      const e = rem.a[--rem.n];
      const i = e >>> 4, ov = e & 15;
      const x = i % sx, r = (i - x) / sx, z = r % sz, y = (r - z) / sz;
      if (x > 0) unlightNb(L, d, i - 1, ov, isSky);
      if (x < sxm) unlightNb(L, d, i + 1, ov, isSky);
      if (z > 0) unlightNb(L, d, i - sx, ov, isSky);
      if (z < szm) unlightNb(L, d, i + sx, ov, isSky);
      if (y > 0) unlightNb(L, d, i - layer, ov, isSky);
      if (y < sym) unlightNb(L, d, i + layer, ov, isSky);
    }
  }
  function unlightNb(L, d, n, ov, isSky) {
    const nl = L[n];
    if (nl === 0) return;
    if (nl < ov) {
      const s = isSky ? skySrc[n] : EMIT[d[n]];
      if (nl > s) { lower(L, n, s); return; }
    }
    if (nl >= 2) bucket[nl].push(n);
  }
  // Drop a cell to `s` (its own source) and start a removal wave from its old level.
  function lower(L, i, s) {
    if (mark[i] === 0) touch(i);
    rem.push((i << 4) | L[i]);
    L[i] = s;
    if (s >= 2) bucket[s].push(i);
  }
  function raise(L, i, s) {
    if (mark[i] === 0) touch(i);
    L[i] = s;
    if (s >= 2) bucket[s].push(i);
  }
  function queueNeighbours(L, i, x, y, z) {
    if (x > 0) queueLit(L, i - 1);
    if (x < sxm) queueLit(L, i + 1);
    if (z > 0) queueLit(L, i - sx);
    if (z < szm) queueLit(L, i + sx);
    if (y > 0) queueLit(L, i - layer);
    if (y < sym) queueLit(L, i + layer);
  }
  function queueLit(L, n) { const l = L[n]; if (l >= 2) bucket[l].push(n); }

  // Recompute the sky sources of the edited column at and below y; seed lowers and raises where they moved.
  function updateColumn(x, y, z, prevId) {
    const d = data, c = z * sx + x;
    let v = MAX;
    for (let yy = sym, i = sym * layer + c; yy > y && v > 0; yy--, i -= layer) v -= DOWN[d[i]];
    if (v < 0) v = 0;
    const edge = x === 0 || z === 0 || x === sxm || z === szm;
    let vOld = v, vNew = v;
    for (let yy = y, i = y * layer + c; yy >= 0; yy--, i -= layer) {
      const id = d[i];
      if (vOld > 0) { vOld -= DOWN[yy === y ? prevId : id]; if (vOld < 0) vOld = 0; }
      if (vNew > 0) { vNew -= DOWN[id]; if (vNew < 0) vNew = 0; }
      if (yy < y && vOld === vNew) break;      // same column value and same blocks from here down
      let s = vNew;
      if (edge) { const inflow = MAX - COST[id]; if (inflow > s) s = inflow; }
      const old = skySrc[i];
      if (s === old) continue;
      skySrc[i] = s;
      if (s < old) { if (sky[i] > s) lower(sky, i, s); }
      else if (s > sky[i]) raise(sky, i, s);
    }
  }

  // Chunk keys whose meshes can see a changed cell: its own chunk, plus the chunk one cell across any
  // border it sits on (diagonals included, for corner-averaged vertex light).
  function addChunks(i, keys) {
    const x = i % sx, z = ((i - x) / sx) % sz;
    const cx = (x / CS) | 0, cz = (z / CS) | 0, lx = x - cx * CS, lz = z - cz * CS;
    const x0 = lx === 0 && cx > 0 ? cx - 1 : cx, x1 = lx === CS - 1 && cx < world.cx - 1 ? cx + 1 : cx;
    const z0 = lz === 0 && cz > 0 ? cz - 1 : cz, z1 = lz === CS - 1 && cz < world.cz - 1 ? cz + 1 : cz;
    for (let b = z0; b <= z1; b++) for (let a = x0; a <= x1; a++) {
      const key = world.chunkKey(a, b);
      if (chunkSeen[key] === 0) { chunkSeen[key] = 1; keys.push(key); }
    }
  }
  function finish() {
    const keys = [];
    const ti = tIdx.a, to = tOld.a, n = tIdx.n;
    for (let k = 0; k < n; k++) {
      const i = ti[k], o = to[k];
      mark[i] = 0;
      if (sky[i] !== (o >> 4) || block[i] !== (o & 15)) addChunks(i, keys);
    }
    for (const key of keys) chunkSeen[key] = 0;
    stats.lastEditCells = n;
    tIdx.n = 0; tOld.n = 0;
    return keys;
  }
  function clearQueues() {
    rem.n = 0;
    for (const st of bucket) st.n = 0;
  }

  function computeAll() {
    const t0 = now();
    data = world.data;
    const d = data;
    track = false;
    clearQueues();
    sky.fill(0); block.fill(0);

    // 1. Sky columns, top down. hTop = highest cell that blocks or filters (above it the column is 15).
    const hTop = new Int16Array(layer);
    for (let c = 0; c < layer; c++) {
      let v = MAX, ht = -1;
      for (let i = sym * layer + c; i >= 0; i -= layer) {
        const dn = DOWN[d[i]];
        if (dn !== 0) { if (ht < 0) ht = (i - c) / layer; v -= dn; if (v <= 0) break; }
        sky[i] = v;
      }
      hTop[c] = ht;
    }
    // 2. Open sky beside the world flows in through the four side faces.
    for (let z = 0; z < sz; z++) {
      const step = z === 0 || z === szm || sxm === 0 ? 1 : sxm;
      for (let x = 0; x < sx; x += step) {
        for (let i = z * sx + x; i < N; i += layer) {
          const v = MAX - COST[d[i]];
          if (v > sky[i]) sky[i] = v;
        }
      }
    }
    skySrc.set(sky);

    // 3. Seed every lit cell that can brighten a neighbour.
    for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
      const c = z * sx + x;
      if (x === 0 || z === 0 || x === sxm || z === szm) {
        // Side faces: inflow can light cells below the column, so check the whole height, all 6 neighbours.
        for (let y = 0, i = c; y < sy; y++, i += layer) {
          const v = sky[i];
          if (v < 2) continue;
          if ((x > 0 && v - COST[d[i - 1]] > sky[i - 1]) || (x < sxm && v - COST[d[i + 1]] > sky[i + 1]) ||
              (z > 0 && v - COST[d[i - sx]] > sky[i - sx]) || (z < szm && v - COST[d[i + sx]] > sky[i + sx]) ||
              (y > 0 && v - COST[d[i - layer]] > sky[i - layer]) || (y < sym && v - COST[d[i + layer]] > sky[i + layer])) {
            bucket[v].push(i);
          }
        }
        continue;
      }
      // Interior: above every neighbour's hTop the neighbours are already 15; the column itself only loses
      // light going down, so only the 4 sideways neighbours, and only up to the highest neighbour hTop.
      let hi = hTop[c - 1];
      if (hTop[c + 1] > hi) hi = hTop[c + 1];
      if (hTop[c - sx] > hi) hi = hTop[c - sx];
      if (hTop[c + sx] > hi) hi = hTop[c + sx];
      for (let i = hi * layer + c; i >= 0; i -= layer) {
        const v = sky[i];
        if (v === 0) break;
        if (v < 2) continue;
        if (v - COST[d[i - 1]] > sky[i - 1] || v - COST[d[i + 1]] > sky[i + 1] ||
            v - COST[d[i - sx]] > sky[i - sx] || v - COST[d[i + sx]] > sky[i + sx]) {
          bucket[v].push(i);
        }
      }
    }
    propagate(sky);

    // 4. Block light from every emitter.
    for (let i = 0; i < N; i++) {
      const e = EMIT[d[i]];
      if (e !== 0) { block[i] = e; if (e >= 2) bucket[e].push(i); }
    }
    propagate(block);

    stats.computeAllMs = now() - t0;
  }

  function onBlockChanged(x, y, z, prevId, newId) {
    if (!world.inBounds(x, y, z)) return [];
    data = world.data;
    const p = world.index(x, y, z);
    if (newId == null) newId = data[p];
    if (prevId == null) prevId = newId;
    const cPrev = COST[prevId], cNew = COST[newId], ePrev = EMIT[prevId], eNew = EMIT[newId];
    if (cPrev === cNew && ePrev === eNew) return [];     // e.g. air <-> tall grass or glass: light unaffected

    const t0 = now();
    clearQueues();
    track = true;
    let keys;
    try {
      // Sky: the column under the edit, then the edited cell itself if it got more opaque.
      updateColumn(x, y, z, prevId);
      if (cNew > cPrev && sky[p] > skySrc[p]) lower(sky, p, skySrc[p]);
      unlight(sky, true);
      if (cNew < cPrev) queueNeighbours(sky, p, x, y, z);
      propagate(sky);

      // Block: the edited cell is the only source that can change.
      if ((cNew > cPrev || eNew < ePrev) && block[p] > eNew) lower(block, p, eNew);
      else if (eNew > block[p]) raise(block, p, eNew);
      unlight(block, false);
      if (cNew < cPrev) queueNeighbours(block, p, x, y, z);
      propagate(block);
    } finally {
      track = false;
      clearQueues();
      keys = finish();
    }
    const ms = now() - t0;
    stats.lastEditMs = ms;
    if (ms > stats.maxEditMs) stats.maxEditMs = ms;
    stats.edits++;
    return keys;
  }

  function getSky(x, y, z) {
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    if (x < 0 || z < 0 || x >= sx || z >= sz || y >= sy) return MAX;
    if (y < 0) return 0;
    return sky[(y * sz + z) * sx + x];
  }
  function getBlock(x, y, z) {
    x = Math.floor(x); y = Math.floor(y); z = Math.floor(z);
    if (x < 0 || y < 0 || z < 0 || x >= sx || y >= sy || z >= sz) return 0;
    return block[(y * sz + z) * sx + x];
  }

  return { sky, block, stats, computeAll, onBlockChanged, getSky, getBlock };
}
