// The parkour course kit: the parts every parkour level is built from (src/world/gen-parkour-levels.js lists
// the levels; gen-parkour.js, the painted island, is the first of them). A level shapes its own land, then
// lays its course here stone by stone, places it, and hands back the course the game plays.
//
//   const kit = createCourseKit(ctx, { floor, sea })
//     floor   the y of the ground's top block (grass on the island): stacks and columns reach down to it, and
//             the course's `ground` (where your feet are on it) is floor + 1
//     sea     the water level of this level's world (world.sea)
//   Everything is in local coordinates round the middle of the world (x east, z south; ctx.L.cx, ctx.L.cz).
//
//   kit.section(n)                         the stones that follow belong to section n (1, 2, ...)
//   kit.stone(x0, z0, x1, z1, top, id, o)  a standing place: its top layer of `id` at top - 1 over the inclusive
//                                          cells x0..x1, z0..z1, pushed onto the path. o:
//       move   how you get onto it from the stone before: 'jump' (default), 'walk' (a step or a step up),
//              'sprint' (a sprint jump), 'swim' (out of the water before), 'start' (the first stone)
//       hold   what holds it up: 'float' (nothing, default), 'stack' (the same block down to the floor),
//              'column' (`base` down to the floor), 'pond' (`base` down to floor - 2)
//       base   the block of a column or a pond's stack (default: id)
//       floor  where this stone's stack or column stops (default: the kit's floor); kit.groundAt(x, z) gives
//              the land under a cell
//       under  a block placed right under the top layer (top - 2)
//       via    [[x, z], ...] points (metres, local) the move onto this stone curves through: round a wall (a neo
//              jump: the wall is yours to kit.put), or by a bounce pad (the bot and the tests steer through them)
//       wait   { mover, from, to }: standing on this stone, wait until that mover's own time (src/parkour/
//              movers.js localTime) is in [from, to) before the move on: the timed moves (a piston bridge
//              that is out, a ride that has arrived). The tests check the whole window works
//   Stones that are not blocks (stone() with id null lays nothing):
//       box    { x0, x1, z0, z1 } a standing area smaller than the cells (metres, local): a post's top
//       mover  a moving part's id: the stone is that mover's top, wherever it is (kit.ride makes these)
//   kit.mover(id, box, path, { phase, period, look, solid })   a moving part (src/parkour/movers.js says the
//                                          paths: 'still', 'line', 'piston', 'circle' (a big wheel or, axis 'y', a
//                                          carousel; give it a period)): a box, solid unless solid: false, metres,
//                                          {x0, y0, z0, x1, y1, z1} at rest; look { cells: [{x, y, z, id}] }
//                                          (blocks inside it, from its min corner) or { block: id } (stretched)
//   kit.post(x, z, top, { w, block, floor, id })   a still post w metres square (default 0.3) in the middle of
//                                          cell (x, z), from floor + 1 up to `top`: a fence post, a pole
//   kit.postStone(x, z, top, o)            a post and the stone on its top (o: the post's and the stone's options)
//   kit.ride(id, o)                        the stone on top of mover `id` (at rest), with the stone options o
//   kit.pad(x0, z0, x1, z1, top, [px, pz], o)  a checkpoint pad: a stone of stone bricks with a lantern on a post
//                                          at (px, pz) beside it; the first stone of every section is one
//   kit.raw(stone)                         push a stone made by hand (the island's water: {.., water: true})
//   kit.trophy(x, z, top)                  the golden trophy on its 3 x 3 pedestal, standing on `top` (the
//                                          pedestal is the layer at y = top): returns {x, z, top}
//   kit.summit(x0, z0, x1, z1, top)        the summit's standing place, the last stone of the path
//   kit.put(x, y, z, id)                   a block placed with the course, after the sky is cleared
//   kit.set(x, y, z, id), kit.get(x, y, z) the world, now
//   kit.groundAt(x, z)                     the y of the highest solid block in the column (0 when none)
//   kit.place()                            clear the sky round every stone and along every jump, then place
//                                          every put block. Decorate after this (it is the world as played).
//   kit.result({ sections, trophy, summitR, tube })  the course in world coordinates (see buildParkour in
//                                          gen-parkour.js for its shape), with the checkpoints worked out:
//                                          one per pad, in order, facing the stone after it
//   kit.path                               the stones so far (local coordinates)
//
// The clearing: PARKOUR_SKY blocks are kept clear above every stone (but water stones, moving parts and the
// summit), and a tube of that height about 1.4 blocks wide along the straight line between the middles of each
// two stones in a row (but into, out of or across water, and onto or off a moving part: where a mover goes,
// and what it passes, is the level's to keep clear). Anything a level puts with kit.put is placed after the clearing,
// so the course's own blocks always stand; land, trees and anything kit.set before place() can be cut.
import { BLOCKS } from './blocks.js';

export const PARKOUR_SKY = 4;      // blocks kept clear above every stone and along every jump

export function createCourseKit(ctx, { floor, sea, sky = PARKOUR_SKY } = {}) {
  if (!Number.isFinite(floor) || !Number.isFinite(sea)) throw new Error('createCourseKit: floor and sea are numbers');
  const { B, world } = ctx, { cx, cz } = ctx.L, G = floor;
  const set = (x, y, z, id) => world.setRaw(cx + x, y, cz + z, id);
  const get = (x, y, z) => world.get(cx + x, y, cz + z);
  const path = [];
  const later = [];        // blocks placed after the clearing (the stones themselves, posts, towers)
  const put = (x, y, z, id) => later.push([x, y, z, id]);
  let section = 1, placed = false;

  function stone(x0, z0, x1, z1, top, id, { move = 'jump', hold = 'float', base = id, cp = false, under = null, floor: f = G, via = null, wait = null, box = null, mover = null } = {}) {
    const s = { x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1), top, section, move };
    if (via && via.length) s.via = via.map(([x, z]) => ({ x, z }));
    if (wait) s.wait = { mover: wait.mover, from: wait.from, to: wait.to };
    if (box) s.box = { x0: box.x0, x1: box.x1, z0: box.z0, z1: box.z1 };
    if (mover != null) s.mover = mover;
    if (id != null) for (let z = s.z0; z <= s.z1; z++) for (let x = s.x0; x <= s.x1; x++) {
      put(x, top - 1, z, id);
      if (hold === 'stack' || hold === 'column') for (let y = top - 2; y > f - 1; y--) put(x, y, z, hold === 'stack' ? id : base);
      else if (hold === 'pond') for (let y = top - 2; y >= f - 2; y--) put(x, y, z, base);
      if (under) put(x, top - 2, z, under);
    }
    if (cp) s.cp = true;
    path.push(s);
    return s;
  }

  function pad(x0, z0, x1, z1, top, post, opts = {}) {
    const s = stone(x0, z0, x1, z1, top, B.stone_bricks, { ...opts, cp: true });
    const [px, pz] = post, f = opts.floor ?? G;
    put(px, top - 1, pz, B.stone_bricks);
    if (opts.hold === 'column' || opts.hold === 'stack') for (let y = top - 2; y > f - 1; y--) put(px, y, pz, B.stone_bricks);
    put(px, top, pz, B.pine_log);
    put(px, top + 1, pz, B.pine_log);
    put(px, top + 2, pz, B.lantern);
    s.post = { x: px, z: pz };
    return s;
  }

  // ---- moving parts and posts (src/parkour/movers.js)
  const movers = [];
  function mover(id, box, path = { kind: 'still' }, { phase = 0, period = 1, look = null, solid = true } = {}) {
    if (id == null || movers.some(m => m.id === id)) throw new Error('kit.mover: every mover needs its own id (' + id + ')');
    const m = { id, box: { x0: box.x0, y0: box.y0, z0: box.z0, x1: box.x1, y1: box.y1, z1: box.z1 }, path, period, phase, look: look || {}, solid };
    movers.push(m);
    return m;
  }
  function post(x, z, top, { w = 0.3, block = B.pine_log, floor: f = G, id = 'post ' + x + ' ' + z + ' ' + top } = {}) {
    const h = w / 2;
    return mover(id, { x0: x + 0.5 - h, x1: x + 0.5 + h, z0: z + 0.5 - h, z1: z + 0.5 + h, y0: f + 1, y1: top }, { kind: 'still' }, { look: { block } });
  }
  function postStone(x, z, top, o = {}) {
    const m = post(x, z, top, o);
    return stone(x, z, x, z, top, null, { ...o, box: { x0: m.box.x0, x1: m.box.x1, z0: m.box.z0, z1: m.box.z1 } });
  }
  function ride(id, o = {}) {
    const m = movers.find(q => q.id === id);
    if (!m) throw new Error('kit.ride: no mover ' + id);
    const r = m.box;
    return stone(Math.floor(r.x0), Math.floor(r.z0), Math.ceil(r.x1) - 1, Math.ceil(r.z1) - 1, r.y1, null, { ...o, mover: id });
  }

  function raw(s) { const t = { ...s, section: s.section ?? section }; path.push(t); return t; }

  // A 3 x 3 pedestal right under the cup, so nothing overhangs: you touch its side, and can fly straight up.
  function trophy(x, z, top) {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) put(x + dx, top, z + dz, B.stone_bricks);
    put(x, top + 1, z, B.gold_block);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) put(x + dx, top + 2, z + dz, dx || dz ? B.gold_block : B.lantern);
    return { x, z, top };
  }

  function summit(x0, z0, x1, z1, top) {
    const s = { x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1), top, section: section + 1, move: 'jump', summit: true };
    path.push(s);
    return s;
  }

  function groundAt(x, z) {
    for (let y = ctx.sy - 1; y > 0; y--) if (BLOCKS[get(x, y, z)].solid) return y;
    return 0;
  }

  function place() {
    if (placed) throw new Error('kit.place: already placed');
    placed = true;
    const clear = (x, y, z) => { if (y > G && y < ctx.sy) set(x, y, z, 0); };
    for (const s of path) {
      if (s.water || s.summit || s.mover != null) continue;
      for (let y = s.top; y < s.top + sky; y++) for (let z = s.z0; z <= s.z1; z++) for (let x = s.x0; x <= s.x1; x++) clear(x, y, z);
    }
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i];
      if (a.water || b.water || b.move === 'swim' || a.mover != null || b.mover != null) continue;
      const ax = (a.x0 + a.x1 + 1) / 2, az = (a.z0 + a.z1 + 1) / 2, bx = (b.x0 + b.x1 + 1) / 2, bz = (b.z0 + b.z1 + 1) / 2;
      const n = Math.ceil(Math.hypot(bx - ax, bz - az) * 3) + 1, y0 = Math.max(a.top, b.top);
      for (let k = 0; k <= n; k++) {
        const t = k / n, px = ax + (bx - ax) * t, pz = az + (bz - az) * t;
        for (let y = y0; y < y0 + sky; y++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
          if (Math.hypot(dx * 0.7, dz * 0.7) > 1) continue;
          clear(Math.floor(px + dx * 0.7), y, Math.floor(pz + dz * 0.7));
        }
      }
    }
    for (const [x, y, z, id] of later) set(x, y, z, id);
  }

  // The course in world coordinates. sections: [{n, key, name}]; trophy: what kit.trophy returned;
  // summitR: the summit garden's radius; tube: the island's water tower (local cells), or none.
  function result({ sections, trophy: t, summitR, tube = null }) {
    if (!placed) throw new Error('kit.result: place() first');
    const W0 = s => ({
      ...s, x0: s.x0 + cx, x1: s.x1 + cx, z0: s.z0 + cz, z1: s.z1 + cz,
      ...(s.post ? { post: { x: s.post.x + cx, z: s.post.z + cz } } : {}),
      ...(s.box ? { box: { x0: s.box.x0 + cx, x1: s.box.x1 + cx, z0: s.box.z0 + cz, z1: s.box.z1 + cz } } : {}),
      ...(s.via ? { via: s.via.map(v => ({ x: v.x + cx, z: v.z + cz })) } : {}),
    });
    const wpath = path.map(W0);
    const mid = s => ({ x: (s.x0 + s.x1 + 1) / 2, z: (s.z0 + s.z1 + 1) / 2 });
    const checkpoints = [];
    wpath.forEach((s, i) => {
      if (!s.cp) return;
      const next = wpath[i + 1], m = mid(s), to = next.via ? next.via[0] : next.box ? { x: (next.box.x0 + next.box.x1) / 2, z: (next.box.z0 + next.box.z1) / 2 } : mid(next);
      checkpoints.push({ n: checkpoints.length + 1, x: m.x, y: s.top, z: m.z, yaw: Math.atan2(-(to.x - m.x), -(to.z - m.z)), pad: s, index: i });
    });
    const tx = cx + t.x, tz = cz + t.z, TS = t.top;
    const course = {
      ground: G + 1, sea,
      sections: sections.map(s => ({ ...s })),
      path: wpath, checkpoints,
      trophy: { x0: tx - 1, y0: TS, z0: tz - 1, x1: tx + 2, y1: TS + 3, z1: tz + 2, x: tx + 0.5, y: TS + 1.5, z: tz + 0.5 },
      summit: { x: tx + 0.5, y: TS, z: tz + 0.5, r: summitR },
    };
    if (movers.length) {
      course.movers = movers.map(m => ({
        ...m, box: { x0: m.box.x0 + cx, y0: m.box.y0, z0: m.box.z0 + cz, x1: m.box.x1 + cx, y1: m.box.y1, z1: m.box.z1 + cz },
        path: { ...m.path, ...(m.path.to ? { to: { ...m.path.to } } : {}) },
        look: { ...m.look, ...(m.look.cells ? { cells: m.look.cells.map(c => ({ ...c })) } : {}) },
      }));
    }
    if (tube) course.tube = { x0: tube.x0 + cx, z0: tube.z0 + cz, x1: tube.x1 + cx, z1: tube.z1 + cz, y0: tube.y0, y1: tube.y1 };
    return course;
  }

  return {
    B, path, movers, put, set, get, stone, pad, raw, trophy, summit, groundAt, place, result, mover, post, postStone, ride,
    section(n) { section = n; },
    get floor() { return G; },
    get sea() { return sea; },
  };
}

// A round island in a wide sea, its shore wandering a little: grass at `floor` over soil and stone, a sandy
// shore, and the sea floor falling away to the edges of the world. Fills ctx.H, ctx.land and ctx.meadow as the
// island's own generation does. r: the radius round the middle of the world; salt: the shore's noise.
export function islandTerrain(ctx, { floor, sea, r: R, salt = 301, cover: grassCover = null } = {}) {
  const { sx, sz, plane, data, B } = ctx, { cx, cz } = ctx.L, G = floor;
  const top0 = grassCover ?? B.grass;
  const nShore = ctx.noise(salt);
  for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
    const i = z * sx + x, dx = x + 0.5 - cx, dz = z + 0.5 - cz;
    const r = Math.hypot(dx, dz) / (R * (1 + 0.12 * nShore.fbm2(x / 22, z / 22, 2)));
    let top, cover;
    if (r < 0.86) { top = G; cover = top0; }
    else if (r < 0.93) { top = G; cover = B.sand; }
    else if (r < 1) { top = sea; cover = B.sand; }
    else { top = Math.max(9, Math.round(sea - 1 - (r - 1) * 9)); cover = r < 1.25 ? B.sand : r < 1.6 ? B.gravel : B.clay; }
    data[i] = B.deep_stone;
    for (let y = 1; y < top - 3; y++) data[y * plane + i] = B.stone;
    for (let y = Math.max(1, top - 3); y < top; y++) data[y * plane + i] = cover === top0 ? B.dirt : B.sand;
    data[top * plane + i] = cover;
    for (let y = top + 1; y <= sea; y++) data[y * plane + i] = B.water;
    ctx.H[i] = top;
    ctx.land[i] = top >= G ? 1 : 0;
    ctx.meadow[i] = top >= G && cover === B.grass ? 0.35 : 0;
  }
}
