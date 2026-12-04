// The moving parts of a parkour course, the pure part (no DOM, no three.js; tests/parkour-movers.test.js, and
// tests/parkour-sim.mjs runs them under the climbing bot): platforms that ride back and forth, piston heads
// that punch out and pull back, cars on a big wheel, and posts too thin to be blocks. Each is one solid box the
// physics already knows (world.boxes, src/player/physics.js), placed every frame by a pure function of the
// course clock, so every climb meets the same machine and node can run it exactly as a page does.
// movers-view.js draws them.
//
// A mover (course.movers[i], laid by the kit, src/world/parkour-kit.js):
//   { id, box: {x0, y0, z0, x1, y1, z1}   the box at rest (world units, min and max corners)
//     path: { kind, ... }, period (s), phase (s: where in its cycle it is when the clock reads 0),
//     look: { cells: [{x, y, z, id}] } (blocks drawn inside the box, cells from its min corner) or
//           { block: id } (one block stretched over the whole box: a post, a rail) }
// Path kinds: the box's offset from rest as a function of its own time u = (clock + phase) mod period
//   'still'   no motion (a post); period 1
//   'line'    { to: {x, y, z}, hold, travel }   rest for `hold`, ease over to `to` in `travel`, stay `hold`,
//             ease back in `travel`. period = 2 * (hold + travel)
//   'piston'  { to: {x, y, z}, rest, out, travel }   rest for `rest`, punch out to `to` in `travel` (straight,
//             quick), stay out for `out`, pull back in `travel`. period = rest + out + 2 * travel
//   'circle'  { r, axis: 'x' | 'y' | 'z' }   once round a circle of radius r per period, the box kept upright:
//             axis 'z' or 'x' a big wheel (the vertical plane across that axis; u = 0 is the bottom of the circle
//             and it turns toward +x, or +z, first), axis 'y' a carousel (flat; u = 0 is the circle's north
//             side, its middle r to the south, and it turns toward +x first). `box` is where it is at u = 0.
//
// createMoverSet(movers, { clock }) -> set
//   set.boxes     the boxes now, one per mover in order: { id, x0..z1, solid }
//   set.solids    the solid ones (the same objects): put this array in world.boxes
//   set.clock     seconds
//   set.step(dt, bodies)   advance the clock and move every box; a body standing on a box rides it (moved by
//                  the box's move, unless that would put it inside a block), and a body a box moves into is
//                  pushed out along the box's move. bodies: physics bodies (src/player/physics.js).
//   set.seek(clock)        put every box where it is at `clock`, carrying nobody (a restart, a test)
//   set.phase(id)          a mover's own time u now; set.get(id) the mover; set.boxOf(id) its box now
import { hitsWorld } from '../player/physics.js';

export const STAND = 0.04;      // m: how close feet must be to a box's top to count as standing on it
const ease = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const mod = (a, n) => ((a % n) + n) % n;

export function periodOf(m) {
  const p = m.path || {};
  if (p.kind === 'line') return 2 * (p.hold + p.travel);
  if (p.kind === 'piston') return p.rest + p.out + 2 * p.travel;
  if (p.kind === 'circle') return m.period;
  return 1;
}

// How far along its move (0 at rest, 1 at `to`) a line or piston is at its own time u.
export function along(m, u) {
  const p = m.path;
  if (p.kind === 'line') {
    if (u < p.hold) return 0;
    if (u < p.hold + p.travel) return ease((u - p.hold) / p.travel);
    if (u < 2 * p.hold + p.travel) return 1;
    return 1 - ease((u - 2 * p.hold - p.travel) / p.travel);
  }
  if (p.kind === 'piston') {
    if (u < p.rest) return 0;
    if (u < p.rest + p.travel) return (u - p.rest) / p.travel;
    if (u < p.rest + p.travel + p.out) return 1;
    return Math.max(0, 1 - (u - p.rest - p.travel - p.out) / p.travel);
  }
  return 0;
}

// The box's offset from rest at its own time u.
export function offsetAt(m, u, out = { x: 0, y: 0, z: 0 }) {
  const p = m.path || { kind: 'still' };
  if (p.kind === 'line' || p.kind === 'piston') {
    const k = along(m, u);
    out.x = p.to.x * k; out.y = p.to.y * k; out.z = p.to.z * k;
  } else if (p.kind === 'circle') {
    const a = (u / m.period) * Math.PI * 2, s = Math.sin(a) * p.r, c = p.r - Math.cos(a) * p.r;
    if (p.axis === 'y') { out.x = s; out.y = 0; out.z = c; }
    else if (p.axis === 'x') { out.x = 0; out.y = c; out.z = s; }
    else { out.x = s; out.y = c; out.z = 0; }
  } else { out.x = 0; out.y = 0; out.z = 0; }
  return out;
}

export const localTime = (m, clock) => mod(clock + (m.phase || 0), periodOf(m));

export function boxAt(m, clock, out = {}) {
  const o = offsetAt(m, localTime(m, clock));
  out.x0 = m.box.x0 + o.x; out.y0 = m.box.y0 + o.y; out.z0 = m.box.z0 + o.z;
  out.x1 = m.box.x1 + o.x; out.y1 = m.box.y1 + o.y; out.z1 = m.box.z1 + o.z;
  return out;
}

// Is a body with feet at pos standing on box q (on its top, its footprint over it)?
export function standsOnBox(q, pos, hw = 0.3) {
  return Math.abs(pos.y - q.y1) < STAND && pos.x + hw > q.x0 + 1e-3 && pos.x - hw < q.x1 - 1e-3 && pos.z + hw > q.z0 + 1e-3 && pos.z - hw < q.z1 - 1e-3;
}
const overlaps = (q, b) => b.pos.x + b.hw > q.x0 && b.pos.x - b.hw < q.x1 && b.pos.z + b.hw > q.z0 && b.pos.z - b.hw < q.z1 && b.pos.y + b.h > q.y0 && b.pos.y < q.y1;

export function createMoverSet(movers = [], { clock = 0, world = null } = {}) {
  const list = movers.map(m => ({ ...m, period: periodOf(m) }));
  const byId = new Map(list.map(m => [m.id, m]));
  const boxes = list.map(m => ({ id: m.id, solid: m.solid !== false, ...boxAt(m, clock) }));
  const prev = boxes.map(q => ({ ...q }));
  const moving = list.map(m => m.path && m.path.kind && m.path.kind !== 'still');
  const set = {
    boxes, solids: boxes.filter(q => q.solid), clock, movers: list,
    get(id) { return byId.get(id) || null; },
    boxOf(id) { const i = list.findIndex(m => m.id === id); return i < 0 ? null : boxes[i]; },
    phase(id) { const m = byId.get(id); return m ? localTime(m, set.clock) : 0; },
    seek(t) {
      set.clock = t;
      list.forEach((m, i) => boxAt(m, t, boxes[i]));
    },
    step(dt, bodies = []) {
      set.clock += dt;
      // who stands on what, before anything moves
      const riding = bodies.map(b => {
        for (let i = 0; i < boxes.length; i++) if (moving[i] && boxes[i].solid && standsOnBox(boxes[i], b.pos, b.hw)) return i;
        return -1;
      });
      for (let i = 0; i < list.length; i++) {
        if (!moving[i]) continue;
        const q = boxes[i], p = prev[i];
        p.x0 = q.x0; p.y0 = q.y0; p.z0 = q.z0; p.x1 = q.x1; p.y1 = q.y1; p.z1 = q.z1;
        boxAt(list[i], set.clock, q);
      }
      bodies.forEach((b, k) => {
        const i = riding[k];
        if (i >= 0) carry(b, boxes[i], prev[i]);
        for (let j = 0; j < boxes.length; j++) {
          if (j === i || !moving[j] || !boxes[j].solid || !overlaps(boxes[j], b)) continue;
          push(b, boxes[j], prev[j]);
        }
      });
      return set;
    },
  };
  // a rider moves with its box; a wall or a ceiling in the way keeps it where it is (the box slides from under it)
  function carry(b, q, p) {
    const dx = q.x0 - p.x0, dy = q.y1 - p.y1, dz = q.z0 - p.z0;
    const w = world || set.world;
    const nx = b.pos.x + dx, ny = b.pos.y + dy, nz = b.pos.z + dz;
    if (w && hitsWorld(w, nx, ny, nz, b.hw, b.h)) {
      // try the parts of the move that fit: up or down first (the ground), then across
      if (!hitsWorld(w, b.pos.x, ny, b.pos.z, b.hw, b.h)) b.pos.y = ny;
      if (!hitsWorld(w, nx, b.pos.y, b.pos.z, b.hw, b.h)) b.pos.x = nx;
      if (!hitsWorld(w, b.pos.x, b.pos.y, nz, b.hw, b.h)) b.pos.z = nz;
      return;
    }
    b.pos.x = nx; b.pos.y = ny; b.pos.z = nz;
    if (dy !== 0) b.onGround = true;
  }
  // a box that moved into a body puts it just outside, on the side it came from
  function push(b, q, p) {
    const dx = q.x0 - p.x0, dy = q.y0 - p.y0, dz = q.z0 - p.z0, e = 1e-3;
    const ax = Math.abs(dx), ay = Math.abs(dy), az = Math.abs(dz);
    if (ay >= ax && ay >= az && dy > 0) { b.pos.y = q.y1; if (b.vel.y < 0) b.vel.y = 0; b.onGround = true; return; }
    if (ay >= ax && ay >= az && dy < 0) { b.pos.y = q.y0 - b.h - e; if (b.vel.y > 0) b.vel.y = 0; return; }
    if (ax >= az) b.pos.x = dx > 0 ? q.x1 + b.hw + e : q.x0 - b.hw - e;
    else b.pos.z = dz > 0 ? q.z1 + b.hw + e : q.z0 - b.hw - e;
  }
  return set;
}
