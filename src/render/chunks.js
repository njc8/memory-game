// Chunk meshes: one solid, water and glass mesh per 16 x 16 column within view distance.
// Columns are built nearest-first (with a bias toward what the camera faces) under a per-frame time budget;
// edits and relit columns jump the queue; far columns are disposed. Cells that are popping into place are
// meshed as empty until the pop ends (hide / unhide); hide(x, y, z, {open: true}) also lights what the
// hidden cell exposes as open sky (the office's peel).
import * as THREE from 'three';
import { meshChunk } from './mesher.js';
import { geometryFromMesh } from './materials.js';

const PASSES = ['solid', 'water', 'glass'];

export function createChunks(game, scene, mats) {
  const { world } = game;
  const CS = world.chunk, NX = world.cx, NZ = world.cz;
  const R = game.config.render.viewChunks;
  const entries = new Map();       // key -> { key, cx, cz, solid, water, glass, lights, dirty }
  const urgent = new Set();        // keys to rebuild before anything else
  const hidden = new Map();        // "x,y,z" -> [x, y, z, open]
  const stats = { built: 0, lastMs: 0, maxMs: 0, frameMs: 0, pending: 0, vertices: 0, meshes: 0 };
  let lightsVersion = 0;
  const fwd = new THREE.Vector3();

  function entry(key) {
    let e = entries.get(key);
    if (!e) {
      const { cx, cz } = world.chunkOfKey(key);
      e = { key, cx, cz, solid: null, water: null, glass: null, lights: null, dirty: true, verts: 0 };
      entries.set(key, e);
    }
    return e;
  }

  function hideList(cx, cz) {
    if (!hidden.size) return null;
    const x0 = cx * CS - 1, x1 = cx * CS + CS, z0 = cz * CS - 1, z1 = cz * CS + CS, out = [];
    for (const c of hidden.values()) if (c[0] >= x0 && c[0] <= x1 && c[2] >= z0 && c[2] <= z1) out.push(c);
    return out.length ? out : null;
  }

  function build(key) {
    const t0 = performance.now();
    const e = entry(key);
    const hide = hideList(e.cx, e.cz);
    const r = meshChunk(world, game.light, e.cx, e.cz, hide ? { hide } : undefined);
    const bounds = { x0: e.cx * CS, z0: e.cz * CS, x1: e.cx * CS + CS, z1: e.cz * CS + CS };
    let verts = 0;
    for (const pass of PASSES) {
      const m = r[pass];
      if (!m) { drop(e, pass); continue; }
      verts += m.vertexCount;
      const geo = geometryFromMesh(m, bounds);
      if (e[pass]) { e[pass].geometry.dispose(); e[pass].geometry = geo; continue; }
      const mesh = new THREE.Mesh(geo, mats[pass]);
      mesh.matrixAutoUpdate = false;
      mesh.receiveShadow = true;
      if (pass === 'solid') mesh.castShadow = true;
      if (pass === 'water') mesh.renderOrder = 1;
      if (pass === 'glass') mesh.renderOrder = 2;
      mesh.userData.chunk = key;
      scene.add(mesh);
      e[pass] = mesh;
    }
    stats.vertices += verts - e.verts;
    e.verts = verts;
    e.lights = r.lights;
    e.dirty = false;
    lightsVersion++;
    stats.built++;
    const ms = performance.now() - t0;
    stats.lastMs = ms;
    if (ms > stats.maxMs) stats.maxMs = ms;
    return ms;
  }

  function drop(e, pass) {
    if (!e[pass]) return;
    scene.remove(e[pass]);
    e[pass].geometry.dispose();
    e[pass] = null;
  }
  function dispose(e) {
    for (const pass of PASSES) drop(e, pass);
    stats.vertices -= e.verts;
    if (e.lights && e.lights.length) lightsVersion++;
    entries.delete(e.key);
    urgent.delete(e.key);
  }

  const inWorld = (cx, cz) => cx >= 0 && cz >= 0 && cx < NX && cz < NZ;

  // Mark the column holding x, z and every column whose border cells see it (faces, AO and ink edges
  // reach one cell across), plus the columns the light grid says changed.
  function markDirty(x, y, z, lightKeys, isUrgent = true) {
    const set = new Set();
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const cx = Math.floor((x + dx) / CS), cz = Math.floor((z + dz) / CS);
      if (inWorld(cx, cz)) set.add(world.chunkKey(cx, cz));
    }
    if (lightKeys) for (const k of lightKeys) set.add(k);
    for (const k of set) {
      const e = entries.get(k);
      if (!e) continue;            // not built yet: it will be meshed fresh when it comes into range
      e.dirty = true;
      if (isUrgent) urgent.add(k);
    }
  }

  // opts.open: the hidden cell counts as open to the sky (mesher.js opts.hide); without it, exactly a cell
  // meshed as empty with the light it had.
  function hide(x, y, z, opts) { hidden.set(x + ',' + y + ',' + z, [x, y, z, opts && opts.open ? 1 : 0]); markDirty(x, y, z, null); }
  function unhide(x, y, z) { if (hidden.delete(x + ',' + y + ',' + z)) markDirty(x, y, z, null); }

  // Called every frame with the camera; builds what fits in budgetMs.
  function update(camera, budgetMs) {
    const t0 = performance.now();
    const px = camera.position.x, pz = camera.position.z;
    const pcx = Math.floor(px / CS), pcz = Math.floor(pz / CS);
    // drop columns that fell out of range
    const far = (R + 1.5) * (R + 1.5);
    for (const e of entries.values()) {
      const dx = e.cx - pcx, dz = e.cz - pcz;
      if (dx * dx + dz * dz > far) dispose(e);
    }
    // edits and relighting first, with a generous budget so a placed block never waits
    for (const k of urgent) {
      urgent.delete(k);
      const e = entries.get(k);
      if (e && e.dirty) build(k);
      if (performance.now() - t0 > Math.max(budgetMs, 12)) break;
    }
    // then the nearest missing or stale columns, favouring the ones in front of the camera
    camera.getWorldDirection(fwd);
    const fl = Math.hypot(fwd.x, fwd.z) || 1, fx = fwd.x / fl, fz = fwd.z / fl;
    const queue = [];
    const rr = (R + 0.5) * (R + 0.5);
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      if (dx * dx + dz * dz > rr) continue;
      const cx = pcx + dx, cz = pcz + dz;
      if (!inWorld(cx, cz)) continue;
      const key = world.chunkKey(cx, cz), e = entries.get(key);
      if (e && !e.dirty) continue;
      const ox = (cx + 0.5) * CS - px, oz = (cz + 0.5) * CS - pz, d = Math.hypot(ox, oz);
      const facing = d > 1 ? (ox * fx + oz * fz) / d : 1;
      queue.push({ key, score: d - 14 * Math.max(0, facing) });
    }
    stats.pending = queue.length;
    if (queue.length) {
      queue.sort((a, b) => a.score - b.score);
      for (const q of queue) {
        if (performance.now() - t0 > budgetMs) break;
        build(q.key);
        stats.pending--;
      }
    }
    stats.frameMs = performance.now() - t0;
    stats.meshes = 0;
    for (const e of entries.values()) for (const pass of PASSES) if (e[pass]) stats.meshes++;
  }

  // Build everything within `radius` columns of a point now (boot: a painted view before the first frame).
  function warm(x, z, radius) {
    const pcx = Math.floor(x / CS), pcz = Math.floor(z / CS), rr = (radius + 0.5) * (radius + 0.5);
    const list = [];
    for (let dz = -radius; dz <= radius; dz++) for (let dx = -radius; dx <= radius; dx++) {
      if (dx * dx + dz * dz > rr || !inWorld(pcx + dx, pcz + dz)) continue;
      list.push([dx * dx + dz * dz, world.chunkKey(pcx + dx, pcz + dz)]);
    }
    list.sort((a, b) => a[0] - b[0]);
    for (const [, k] of list) build(k);
  }

  // Emissive models (lanterns, torches) of every built column, [x, y, z, type] * n.
  function forEachLight(fn) {
    for (const e of entries.values()) {
      const L = e.lights;
      if (!L) continue;
      for (let i = 0; i < L.length; i += 4) fn(L[i], L[i + 1], L[i + 2], L[i + 3]);
    }
  }

  return {
    update, warm, markDirty, hide, unhide, forEachLight, stats, entries,
    get lightsVersion() { return lightsVersion; },
    get pending() { return stats.pending; },
  };
}
