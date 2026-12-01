// Lane H: the haunt's plans, as pure JS (no three.js, no DOM), so node tests can run all of it.
// haunt.js and the haunt-*.js helpers turn these into paint, meshes and motion.
//
//   readRoom(office)            what the haunt needs to know about the room, in island coordinates, from lane
//                               R's game.office (bounds, desks, spots, ground), with stand-ins worked out from
//                               the phase 3 office (seat, monitor, world, placement) for anything missing
//   findPath(bounds, boxes, from, to)   a way across the floor that walks round the furniture
//   roundPath(), resample(), pathLength(), along()   polyline helpers
//   STAGES, stageOf(n)          what each arrival leaves in the room for good
//   bleedPlan(room)             the stain: stamps over the desk top, threads off its edge, a pool on the carpet
//   grassPlan(room)             where the grass and the flowers come up, and in what order
//   pagePlan(room, seconds)     the printer's pages: when each is printed, where it blows, where it ends
//   restingPages(room)          the handful of those that stay on the carpet and the walls for good
//   sheepStop(room), sheepBed(room), sheepExit(room), wanderSpot(room, rand)   where the sheep goes
//   screenRule(s), soakReach(u, v, aspect)   when the live island shows on your own screen, and how much

export const clamp01 = v => Math.min(1, Math.max(0, Number(v) || 0));
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// A small seeded generator: every plan is the same on every run, so a restored room matches a played one.
export function rng(seed) { let a = seed >>> 0; return function () { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const fin = (...v) => v.every(Number.isFinite);
const pt = p => (p && fin(p.x, p.z) ? { x: p.x, y: Number.isFinite(p.y) ? p.y : 0, z: p.z } : null);

// ---------------------------------------------------------------- the room
// The walls: which side of the bounds a point is nearest to, the way into the room from it, the way along
// it and its length.
export function wallOf(b, p) {
  const sides = [
    { d: Math.abs(p.x - b.x0), nx: 1, nz: 0, at: b.x0, len: b.z1 - b.z0 },
    { d: Math.abs(p.x - b.x1), nx: -1, nz: 0, at: b.x1, len: b.z1 - b.z0 },
    { d: Math.abs(p.z - b.z0), nx: 0, nz: 1, at: b.z0, len: b.x1 - b.x0 },
    { d: Math.abs(p.z - b.z1), nx: 0, nz: -1, at: b.z1, len: b.x1 - b.x0 },
  ];
  let s = sides[0];
  for (const q of sides) if (q.d < s.d) s = q;
  // the wall's middle, and the point on it nearest p
  const mid = s.nx ? { x: s.at, z: (b.z0 + b.z1) / 2 } : { x: (b.x0 + b.x1) / 2, z: s.at };
  const foot = s.nx ? { x: s.at, z: Math.min(b.z1, Math.max(b.z0, p.z)) } : { x: Math.min(b.x1, Math.max(b.x0, p.x)), z: s.at };
  return { nx: s.nx, nz: s.nz, tx: s.nz ? 1 : 0, tz: s.nx ? 1 : 0, len: s.len, mid, foot };
}
// The wall met by going from p in a direction (dx, dz).
function wallToward(b, p, dx, dz) {
  const far = Math.abs(dx) >= Math.abs(dz) ? { x: dx > 0 ? b.x1 : b.x0, z: p.z } : { x: p.x, z: dz > 0 ? b.z1 : b.z0 };
  return wallOf(b, far);
}

// The interior of the phase 3 office, found by walking its voxel world out from the chair.
function boundsFromWorld(o, seat) {
  const w = o.world, pl = o.placement;
  if (!w || !pl || typeof w.get !== 'function' || typeof pl.toLocal !== 'function' || typeof pl.toWorld !== 'function') return null;
  const s = pl.toLocal({ x: seat.x, y: seat.y, z: seat.z });
  const cx = Math.floor(s.x), cz = Math.floor(s.z), cy = Math.floor(s.y);
  const open = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < w.sx && y < w.sy && z < w.sz && w.get(x, y, z) === 0;
  if (!open(cx, cy, cz)) return null;
  let fy = cy, ty = cy;
  while (open(cx, fy - 1, cz)) fy--;
  while (open(cx, ty + 1, cz)) ty++;
  let ax = cx, bx = cx, az = cz, bz = cz;
  while (open(ax - 1, fy, cz)) ax--;
  while (open(bx + 1, fy, cz)) bx++;
  while (open(cx, fy, az - 1)) az--;
  while (open(cx, fy, bz + 1)) bz++;
  const a = pl.toWorld({ x: ax, y: fy, z: az }), c = pl.toWorld({ x: bx + 1, y: ty + 1, z: bz + 1 });
  return { x0: Math.min(a.x, c.x), z0: Math.min(a.z, c.z), x1: Math.max(a.x, c.x), z1: Math.max(a.z, c.z), floorY: a.y, ceilY: c.y };
}

export function readRoom(office) {
  const o = office || {};
  const mine = Array.isArray(o.desks) ? o.desks.find(d => d && d.mine) : null;
  const rawSeat = o.seat || (mine && mine.seat) || { x: 0.5, y: 2.18, z: 0.5, yaw: 0 };
  const seat = { x: rawSeat.x, y: rawSeat.y, z: rawSeat.z, yaw: rawSeat.yaw || 0 };
  // forward from the chair (toward the screen), snapped to an axis: the room is axis-aligned in the island
  const q = Math.round(seat.yaw / (Math.PI / 2));
  const fwd = { x: -Math.round(Math.sin(q * Math.PI / 2)) || 0, z: -Math.round(Math.cos(q * Math.PI / 2)) || 0 };
  const right = { x: -fwd.z || 0, z: fwd.x };

  let bounds = o.bounds && fin(o.bounds.x0, o.bounds.z0, o.bounds.x1, o.bounds.z1) ? { ...o.bounds } : boundsFromWorld(o, seat);
  if (!bounds) bounds = { x0: seat.x - 3.5, z0: seat.z - 2.5, x1: seat.x + 3.5, z1: seat.z + 2.5 };
  if (!Number.isFinite(bounds.floorY)) bounds.floorY = seat.y - 1.18;
  if (!Number.isFinite(bounds.ceilY)) bounds.ceilY = bounds.floorY + 3;
  const floorY = bounds.floorY;
  const inset = (p, by) => ({ x: Math.min(bounds.x1 - by, Math.max(bounds.x0 + by, p.x)), y: p.y, z: Math.min(bounds.z1 - by, Math.max(bounds.z0 + by, p.z)) });

  // the screen: its centre, size and axes (normal toward the chair)
  const m = o.monitor || (mine && mine.monitor);
  const monitor = m && fin(m.x, m.y, m.z)
    ? { x: m.x, y: m.y, z: m.z, w: m.w || 0.96, h: m.h || 0.6, normal: m.normal || { x: -fwd.x, y: 0, z: -fwd.z }, right: m.right || { x: right.x, y: 0, z: right.z }, up: m.up || { x: 0, y: 1, z: 0 } }
    : { x: seat.x + fwd.x * 0.9, y: floorY + 1.2, z: seat.z + fwd.z * 0.9, w: 0.96, h: 0.6, normal: { x: -fwd.x, y: 0, z: -fwd.z }, right: { x: right.x, y: 0, z: right.z }, up: { x: 0, y: 1, z: 0 } };
  const deskTop = mine && Number.isFinite(mine.top) ? mine.top : floorY + 0.76;

  // the furniture, and which box of it is my desk: the one the screen stands on (lane R's box is as tall as
  // the computer, so only its footprint is used; the desk top is `deskTop`)
  const given = o.ground && Array.isArray(o.ground.boxes) ? o.ground.boxes.filter(b => b && fin(b.x0, b.z0, b.x1, b.z1)) : null;
  let deskBox = null;
  if (given) {
    let best = Infinity;
    for (const b of given) {
      const dx = Math.max(b.x0 - monitor.x, 0, monitor.x - b.x1), dz = Math.max(b.z0 - monitor.z, 0, monitor.z - b.z1);
      const d = Math.hypot(dx, dz);
      if (d < best) { best = d; deskBox = b; }
    }
    if (best > 0.3) deskBox = null;
  }
  if (!deskBox) {
    // 2.2 m along the screen, 1.13 m front to back, the screen over its middle (the phase 3 desk)
    const hx = Math.abs(monitor.right.x) * 1.1 + Math.abs(monitor.normal.x) * 0.565, hz = Math.abs(monitor.right.z) * 1.1 + Math.abs(monitor.normal.z) * 0.565;
    deskBox = { x0: monitor.x - hx, y0: floorY, z0: monitor.z - hz, x1: monitor.x + hx, y1: deskTop, z1: monitor.z + hz };
  }
  const boxes = given && given.length ? given : [deskBox];

  const spots = o.spots || {};
  const chair = { x: seat.x, y: floorY, z: seat.z };
  // the printer's tray, the aisle from it to the chair, the gap the sheep comes out of, the wall that glows
  const door = pt(spots.door);
  let tray = pt(spots.tray);
  if (!tray) {
    const from = door || { x: seat.x - fwd.x * 2 + right.x * 3, y: 0, z: seat.z - fwd.z * 2 + right.z * 3 };
    const w = wallOf(bounds, from);
    tray = { x: w.foot.x + w.nx * 0.55, y: floorY + 0.8, z: w.foot.z + w.nz * 0.55 };
  }
  let gap = pt(spots.gap);
  if (!gap) gap = inset({ x: seat.x - fwd.x * 9 - right.x * 9, y: floorY, z: seat.z - fwd.z * 9 - right.z * 9 }, 0.6);   // the back corner on the left
  gap.y = floorY;
  const gapInside = pt(spots.gapInside);
  const fw = pt(spots.farWall);
  const farSide = fw ? wallOf(bounds, fw) : wallToward(bounds, seat, -right.x, -right.z);
  const farWall = { x: farSide.mid.x, y: (floorY + bounds.ceilY) / 2, z: farSide.mid.z, nx: farSide.nx, nz: farSide.nz, tx: farSide.tx, tz: farSide.tz, len: farSide.len, height: bounds.ceilY - floorY };
  const bl = pt(o.blinds) || pt(spots.blinds);
  const blSide = bl ? wallOf(bounds, bl) : wallToward(bounds, seat, -fwd.x, -fwd.z);
  const blinds = { x: bl ? bl.x : blSide.mid.x, y: bl ? bl.y : floorY + 1.5, z: bl ? bl.z : blSide.mid.z, nx: blSide.nx, nz: blSide.nz, tx: blSide.tx, tz: blSide.tz, width: 3.2 };
  let aisle = Array.isArray(spots.aisle) ? spots.aisle.map(pt).filter(Boolean) : [];
  if (aisle.length < 2) aisle = findPath(bounds, boxes, tray, chair, { clear: 0.35 });
  aisle = aisle.map(p => ({ x: p.x, y: floorY, z: p.z }));

  const others = Array.isArray(o.desks) ? o.desks.filter(d => d && !d.mine && d.monitor && fin(d.monitor.x, d.monitor.y, d.monitor.z)).map(d => ({ ...d.monitor, i: d.i })) : [];
  return { bounds, floorY, seat, chair, fwd, right, monitor, deskTop, deskBox, boxes, tray, aisle, gap, gapInside, farWall, blinds, others, real: !!(o.bounds && o.ground) };
}

// ---------------------------------------------------------------- a way across the floor
const inBox = (b, x, z, by) => x > b.x0 - by && x < b.x1 + by && z > b.z0 - by && z < b.z1 + by;
export const blockedAt = (bounds, boxes, x, z, clear = 0.4, wall = 0.3) =>
  x < bounds.x0 + wall || x > bounds.x1 - wall || z < bounds.z0 + wall || z > bounds.z1 - wall || boxes.some(b => inBox(b, x, z, clear));

// From `from` to `to` ({x, z}) on a grid of `cell` metres, keeping `clear` away from every box and `wall`
// away from the walls; corners are not cut. Returns [{x, z}, ...] from `from` to `to` with as few bends as
// the furniture allows (a straight line when there is no way, or nothing in the way).
export function findPath(bounds, boxes, from, to, opts = {}) {
  const cell = opts.cell || 0.25, clear = opts.clear == null ? 0.4 : opts.clear, wall = opts.wall == null ? 0.3 : opts.wall;
  const straight = [{ x: from.x, z: from.z }, { x: to.x, z: to.z }];
  const nx = Math.max(1, Math.ceil((bounds.x1 - bounds.x0) / cell)), nz = Math.max(1, Math.ceil((bounds.z1 - bounds.z0) / cell)), n = nx * nz;
  if (n > 400000) return straight;
  const cx = i => bounds.x0 + (i + 0.5) * cell, cz = j => bounds.z0 + (j + 0.5) * cell;
  const blocked = new Uint8Array(n);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (blockedAt(bounds, boxes, cx(i), cz(j), clear, wall)) blocked[j * nx + i] = 1;
  // the nearest free cell to a point (the chair sits inside the desk's clearance)
  const snap = p => {
    const pi = Math.min(nx - 1, Math.max(0, Math.floor((p.x - bounds.x0) / cell))), pj = Math.min(nz - 1, Math.max(0, Math.floor((p.z - bounds.z0) / cell)));
    let best = -1, bd = Infinity;
    for (let r = 0; r < Math.max(nx, nz) && best < 0; r++) {
      for (let j = pj - r; j <= pj + r; j++) for (let i = pi - r; i <= pi + r; i++) {
        if (i < 0 || j < 0 || i >= nx || j >= nz || (Math.abs(i - pi) !== r && Math.abs(j - pj) !== r) || blocked[j * nx + i]) continue;
        const d = Math.hypot(cx(i) - p.x, cz(j) - p.z);
        if (d < bd) { bd = d; best = j * nx + i; }
      }
    }
    return best;
  };
  const s = snap(from), g = snap(to);
  if (s < 0 || g < 0) return straight;
  // A* over 8 neighbours
  const G = new Float32Array(n).fill(Infinity), came = new Int32Array(n).fill(-1), closed = new Uint8Array(n);
  const gi = g % nx, gj = Math.floor(g / nx);
  const h = k => { const dx = Math.abs((k % nx) - gi), dz = Math.abs(Math.floor(k / nx) - gj); return (Math.max(dx, dz) + 0.4142 * Math.min(dx, dz)); };
  // the open set is a binary heap on F (cost so far plus the straight-line guess), so a search across the
  // whole floor stays well under a millisecond
  const F = new Float32Array(n).fill(Infinity), heap = [s];
  const push = k => { let i = heap.length; heap.push(k); while (i > 0) { const up = (i - 1) >> 1; if (F[heap[up]] <= F[k]) break; heap[i] = heap[up]; i = up; } heap[i] = k; };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      let i = 0;
      for (;;) { let c = i * 2 + 1; if (c >= heap.length) break; if (c + 1 < heap.length && F[heap[c + 1]] < F[heap[c]]) c++; if (F[heap[c]] >= F[last]) break; heap[i] = heap[c]; i = c; }
      heap[i] = last;
    }
    return top;
  };
  G[s] = 0; F[s] = h(s);
  let found = false;
  while (heap.length) {
    const cur = pop();
    if (cur === g) { found = true; break; }
    if (closed[cur]) continue;
    closed[cur] = 1;
    const ci = cur % nx, cj = Math.floor(cur / nx);
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const i = ci + di, j = cj + dj;
      if (i < 0 || j < 0 || i >= nx || j >= nz) continue;
      const k = j * nx + i;
      if (blocked[k] || closed[k]) continue;
      if (di && dj && (blocked[cj * nx + i] || blocked[j * nx + ci])) continue;
      const cost = G[cur] + (di && dj ? 1.4142 : 1);
      if (cost < G[k]) { G[k] = cost; F[k] = cost + h(k); came[k] = cur; push(k); }
    }
  }
  if (!found) return straight;
  const cells = [];
  for (let k = g; k >= 0; k = came[k]) cells.push({ x: cx(k % nx), z: cz(Math.floor(k / nx)) });
  cells.reverse();
  // pull the string tight: keep only the cells where the line of sight breaks
  const sees = (a, b) => {
    const d = Math.hypot(b.x - a.x, b.z - a.z), steps = Math.max(1, Math.ceil(d / (cell * 0.5)));
    for (let k = 1; k < steps; k++) {
      const x = a.x + (b.x - a.x) * k / steps, z = a.z + (b.z - a.z) * k / steps;
      const i = Math.floor((x - bounds.x0) / cell), j = Math.floor((z - bounds.z0) / cell);
      if (i < 0 || j < 0 || i >= nx || j >= nz || blocked[j * nx + i]) return false;
    }
    return true;
  };
  const out = [cells[0]];
  for (let a = 0; a < cells.length - 1;) {
    let b = cells.length - 1;
    while (b > a + 1 && !sees(cells[a], cells[b])) b--;
    out.push(cells[b]);
    a = b;
  }
  const path = [{ x: from.x, z: from.z }];
  for (const p of out) if (Math.hypot(p.x - path[path.length - 1].x, p.z - path[path.length - 1].z) > cell * 0.75) path.push(p);
  const last = path[path.length - 1];
  if (Math.hypot(to.x - last.x, to.z - last.z) > cell * 0.75) path.push({ x: to.x, z: to.z }); else path[path.length - 1] = { x: to.x, z: to.z };
  if (path.length < 2) path.push({ x: to.x, z: to.z });
  return path;
}

export function pathLength(points) {
  let d = 0;
  for (let i = 1; i < points.length; i++) d += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
  return d;
}
// Corners cut round (Chaikin), ends kept.
export function roundPath(points, passes = 2) {
  let p = points;
  for (let k = 0; k < passes && p.length > 2; k++) {
    const q = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], b = p[i + 1];
      if (i > 0) q.push({ x: a.x + (b.x - a.x) * 0.25, z: a.z + (b.z - a.z) * 0.25 });
      if (i < p.length - 2) q.push({ x: a.x + (b.x - a.x) * 0.75, z: a.z + (b.z - a.z) * 0.75 });
    }
    q.push(p[p.length - 1]);
    p = q;
  }
  return p;
}
// The point `d` metres along a polyline, and the way it heads there.
export function along(points, d) {
  let left = Math.max(0, d);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], l = Math.hypot(b.x - a.x, b.z - a.z);
    if (left <= l || i === points.length - 1) {
      const t = l > 1e-9 ? Math.min(1, left / l) : 1;
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, dx: l > 1e-9 ? (b.x - a.x) / l : 0, dz: l > 1e-9 ? (b.z - a.z) / l : 0 };
    }
    left -= l;
  }
  const p = points[0] || { x: 0, z: 0 };
  return { x: p.x, z: p.z, dx: 0, dz: 0 };
}
// Points every `step` metres along a polyline, each with how far along it is (d), ends included.
export function resample(points, step = 0.3) {
  const len = pathLength(points), n = Math.max(1, Math.ceil(len / step)), out = [];
  for (let k = 0; k <= n; k++) { const d = len * k / n, p = along(points, d); out.push({ x: p.x, z: p.z, d }); }
  return out;
}

// ---------------------------------------------------------------- the island on your own screen
// Whether the live quad on your screen is drawn, and how much of it (0..1 from the soak's origin, 1 whole).
//   live    haunt.live(on) is on (the view is being rendered)
//   mode    what lane D says the computer is showing: 'work' | 'dot' | 'dark' | 'island', or null when no
//           computer has ever said (no desktop, or an older one): then it shows whenever live is on
//   seated  the player sits at the desk: lane D's page is drawn over the screen and does the masking
//           itself, so the quad is whole (no walker counts as seated)
//   bloom   {t, dur}: a soak that has started (desktop:soak) and how far through it is, or null
// Standing, the page is not drawn (it would cover the chairs and screens in between), so the quad blooms
// by itself.
export function screenRule({ live, mode = null, seated = true, bloom = null } = {}) {
  if (!live || (mode != null && mode !== 'island')) return { show: false, reveal: 0 };
  if (seated || !bloom || !(bloom.dur > 0)) return { show: true, reveal: 1 };
  return { show: true, reveal: Math.min(1, Math.max(0, bloom.t / bloom.dur)) };
}
// How far a soak has to spread from its origin (u, v in 0..1, v from the bottom) to cover a screen `aspect`
// times as wide as it is high: the distance to the farthest corner, in screen heights.
export function soakReach(u, v, aspect = 1.6) {
  const x = Math.max(u, 1 - u) * aspect, y = Math.max(v, 1 - v);
  return Math.hypot(x, y);
}

// ---------------------------------------------------------------- stages
// What each arrival leaves behind for good (docs/STORY.md). Cumulative: by the last the office is half
// painted. sheep: null (not here yet), 'idle' (it lives on the floor) or 'sleep' (beside your chair).
// The far wall keeps a little of its glow through the night that follows arrival 4 and loses it to the
// morning; the fireflies thin out in the sunlight.
export const STAGES = [
  { stain: false, pages: false, grass: false, sheep: null, fireflies: 0, wallGlow: 0, sunlight: 0 },      // 0 the grey office
  { stain: true, pages: false, grass: false, sheep: null, fireflies: 0, wallGlow: 0, sunlight: 0 },       // 1 the first colour
  { stain: true, pages: true, grass: false, sheep: null, fireflies: 0, wallGlow: 0, sunlight: 0 },        // 2 the printer
  { stain: true, pages: true, grass: true, sheep: 'idle', fireflies: 0, wallGlow: 0, sunlight: 0 },       // 3 the sheep
  { stain: true, pages: true, grass: true, sheep: 'idle', fireflies: 1, wallGlow: 0.45, sunlight: 0 },    // 4 the dark
  { stain: true, pages: true, grass: true, sheep: 'sleep', fireflies: 0.25, wallGlow: 0, sunlight: 1 },   // 5 the morning
];
export const stageOf = n => STAGES[Math.max(0, Math.min(STAGES.length - 1, Math.round(Number(n) || 0)))];

// ---------------------------------------------------------------- the stain (arrival 1)
// Colour runs out of the screen: over the desk top, off its edge in threads, into a pool on the carpet.
// stamps: [{x, z, r, v, at}] with `at` 0..1 through the bleed, nearest the screen first;
// threads: [{x, z, top, at, col, w}] paint falling from the desk's edge to the carpet.
export function bleedPlan(room) {
  const R = rng(4015), D = room.deskBox, m = room.monitor, stamps = [], threads = [];
  const n = { x: Math.sign(Math.round(m.normal.x)), z: Math.sign(Math.round(m.normal.z)) };       // toward the chair
  const t = { x: Math.sign(Math.round(m.right.x)) || (n.x ? 0 : 1), z: Math.sign(Math.round(m.right.z)) };
  const src = { x: m.x + n.x * 0.12, z: m.z + n.z * 0.12 };
  const far = Math.max(Math.hypot(D.x0 - src.x, D.z0 - src.z), Math.hypot(D.x1 - src.x, D.z0 - src.z), Math.hypot(D.x0 - src.x, D.z1 - src.z), Math.hypot(D.x1 - src.x, D.z1 - src.z));
  // over the desk top, staying inside its edge
  for (let z = D.z0 + 0.14; z <= D.z1 - 0.13; z += 0.24) for (let x = D.x0 + 0.14; x <= D.x1 - 0.13; x += 0.24) {
    const d = Math.hypot(x - src.x, z - src.z);
    stamps.push({ x: x + (R() - 0.5) * 0.06, z: z + (R() - 0.5) * 0.06, r: 0.3 + R() * 0.1, v: 0.92 + R() * 0.08, at: 0.02 + 0.5 * (d / far) + (R() - 0.5) * 0.05 });
  }
  // the pool: round the desk's foot, widest on the chair's side
  const cx = (D.x0 + D.x1) / 2, cz = (D.z0 + D.z1) / 2;
  for (let z = D.z0 - 1.5; z <= D.z1 + 1.5; z += 0.3) for (let x = D.x0 - 1.5; x <= D.x1 + 1.5; x += 0.3) {
    const ex = Math.max(D.x0 - x, 0, x - D.x1), ez = Math.max(D.z0 - z, 0, z - D.z1), e = Math.hypot(ex, ez);
    if (e <= 0.02) continue;
    const toward = ((x - cx) * n.x + (z - cz) * n.z) / (Math.hypot(x - cx, z - cz) || 1);
    const reach = 0.3 + 0.95 * Math.max(0, toward) + 0.25 * R();
    if (e > reach) continue;
    stamps.push({ x: x + (R() - 0.5) * 0.1, z: z + (R() - 0.5) * 0.1, r: 0.42 + R() * 0.22, v: 1 - 0.3 * (e / reach), at: 0.56 + 0.38 * (e / reach) + (R() - 0.5) * 0.05 });
  }
  stamps.sort((a, b) => a.at - b.at);
  // threads off the chair-side edge (five) and one off each end
  const half = Math.abs(t.x) * (D.x1 - D.x0) / 2 + Math.abs(t.z) * (D.z1 - D.z0) / 2, deep = Math.abs(n.x) * (D.x1 - D.x0) / 2 + Math.abs(n.z) * (D.z1 - D.z0) / 2;
  const edge = { x: cx + n.x * (deep + 0.006), z: cz + n.z * (deep + 0.006) };
  [-0.82, -0.47, -0.2, 0.33, 0.7].forEach((f, k) => threads.push({ x: edge.x + t.x * f * half, z: edge.z + t.z * f * half, top: room.deskTop, at: 0.34 + 0.08 * ((k * 3) % 5), col: k, w: 0.012 + 0.008 * R() }));
  for (const sgn of [-1, 1]) threads.push({ x: cx + t.x * sgn * (half + 0.006) + n.x * deep * 0.35 * sgn, z: cz + t.z * sgn * (half + 0.006) + n.z * deep * 0.35 * sgn, top: room.deskTop, at: 0.44 + 0.13 * (sgn + 1), col: 5 + (sgn + 1) / 2, w: 0.013 });
  return { stamps, threads, source: src };
}

// ---------------------------------------------------------------- the grass (arrival 3)
// Tufts and flowers round the chair, thinning out, and a band of them down the aisle.
// tufts: [{x, z, at (0..1 through the growing, the chair's first), h (height), seed, flower: -1 or 0..3}]
export function grassPlan(room) {
  const R = rng(1156), b = room.bounds, c = room.chair, tufts = [];
  const free = (x, z) => x > b.x0 + 0.08 && x < b.x1 - 0.08 && z > b.z0 + 0.08 && z < b.z1 - 0.08 && !room.boxes.some(q => inBox(q, x, z, 0.03));
  const add = (x, z, at, tall) => {
    if (!free(x, z)) return;
    const flower = R() < 0.13 ? Math.floor(R() * 4) : -1;
    tufts.push({ x, z, at: clamp01(at), h: (0.16 + R() * 0.2) * tall, seed: Math.floor(R() * 65536), flower });
  };
  const RAD = 2.3;
  for (let z = c.z - RAD; z <= c.z + RAD; z += 0.21) for (let x = c.x - RAD; x <= c.x + RAD; x += 0.21) {
    const px = x + (R() - 0.5) * 0.19, pz = z + (R() - 0.5) * 0.19, d = Math.hypot(px - c.x, pz - c.z);
    if (d > RAD || R() > 1 - 0.8 * smooth(0.5, RAD, d)) continue;
    add(px, pz, 0.5 * (d / RAD) + R() * 0.06, 1.15 - 0.3 * (d / RAD));
  }
  // down the aisle, from the chair's end back toward the printer
  const way = [...room.aisle].reverse(), len = pathLength(way);
  for (let d = 0.6; d < len; d += 0.24) {
    const p = along(way, d), k = d / len, wide = 0.75 - 0.3 * k;
    for (let s = 0; s < 3; s++) {
      if (R() > 0.8 - 0.45 * k) continue;
      const off = (R() * 2 - 1) * wide, fwd = (R() - 0.5) * 0.24;
      add(p.x - p.dz * off + p.dx * fwd, p.z + p.dx * off + p.dz * fwd, 0.3 + 0.68 * k + R() * 0.04, 0.95 - 0.25 * k);
    }
  }
  tufts.sort((p, q) => p.at - q.at);
  return { tufts };
}

// ---------------------------------------------------------------- the printer's pages (arrival 2)
// The handful that stay: flat on the carpet along the aisle and stuck to the walls beside it.
// [{x, y, z, nx, ny, nz (the way the painted side faces), roll, pic, on: 'floor' | 'wall'}]
export function restingPages(room) {
  const R = rng(2156), a = room.aisle, len = pathLength(a), b = room.bounds, out = [];
  [0.16, 0.36, 0.55, 0.74, 0.9].forEach((f, k) => {
    let p = along(a, len * f), x = p.x, z = p.z;
    for (let tries = 0; tries < 6; tries++) {
      const off = (R() * 2 - 1) * 0.7;
      x = p.x - p.dz * off + (R() - 0.5) * 0.4; z = p.z + p.dx * off + (R() - 0.5) * 0.4;
      if (!blockedAt(b, room.boxes, x, z, 0.12, 0.2)) break;
      x = p.x; z = p.z;
    }
    out.push({ x, y: room.floorY + 0.006 + k * 0.0012, z, nx: 0, ny: 1, nz: 0, roll: R() * 6.283, pic: k % 3, on: 'floor' });
  });
  [0.3, 0.68, 1].forEach((f, k) => {
    const p = along(a, len * f), w = wallOf(b, p);
    const slide = (R() - 0.5) * 1.6, x = w.foot.x + w.tx * slide, z = w.foot.z + w.tz * slide;
    out.push({
      x: Math.min(b.x1 - 0.3, Math.max(b.x0 + 0.3, x)) * Math.abs(w.tx) + w.foot.x * Math.abs(w.nx) + w.nx * 0.012,
      y: room.floorY + 0.75 + R() * 0.95,
      z: Math.min(b.z1 - 0.3, Math.max(b.z0 + 0.3, z)) * Math.abs(w.tz) + w.foot.z * Math.abs(w.nz) + w.nz * 0.012,
      nx: w.nx, ny: 0, nz: w.nz, roll: (R() - 0.5) * 0.7, pic: (k + 1) % 3, on: 'wall',
    });
  });
  return out;
}

// Every page of arrival 2. Times are seconds from the start; the last page lands on your screen at `seconds`.
//   emit   when it comes out of the tray (faster and faster)
//   lift   when the wind takes it off the floor by the printer
//   land   when it slaps onto what it is heading for
//   reach  how far down the aisle it flies (0..1) before it turns to its target
//   role   'floor' | 'wall' (these stay: `end` is one of restingPages), 'monitor' (slaps onto another
//          desk's screen, holds, then flutters down to `rest`), 'gone' (blown on past and away),
//          'screen' (the last one: flat onto your own screen)
//   end {x, y, z, nx, ny, nz, roll}, rest (monitor pages only: where on the carpet they finish)
export function pagePlan(room, seconds = 8) {
  const R = rng(733), T = Math.max(2.5, Number(seconds) || 8), a = room.aisle, len = pathLength(a), rest = restingPages(room);
  const speed = Math.max(4.5, len / (T * 0.3)), flight = f => 0.55 + (len * f) / speed;
  const pages = [];
  const frac = p => { let best = 0, bd = Infinity; for (let k = 0; k <= 40; k++) { const q = along(a, len * k / 40), d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd) { bd = d; best = k / 40; } } return { f: best, d: bd }; };
  for (const e of rest) pages.push({ role: e.on, end: e, reach: frac(e).f, pic: e.pic, stays: true });
  // other desks' screens near the aisle, in the order the wind passes them
  const near = room.others.map(mo => ({ mo, ...frac(mo) })).filter(q => q.d < 3.4).sort((p, q) => p.f - q.f).slice(0, 5);
  near.forEach((q, k) => {
    const mo = q.mo, n = mo.normal || { x: 0, y: 0, z: 1 };
    const end = { x: mo.x + n.x * 0.006, y: mo.y, z: mo.z + n.z * 0.006, nx: n.x, ny: 0, nz: n.z, roll: (R() - 0.5) * 0.5 };
    const fx = mo.x + n.x * (0.75 + R() * 0.5) + (R() - 0.5) * 0.5, fz = mo.z + n.z * (0.75 + R() * 0.5) + (R() - 0.5) * 0.5;
    pages.push({ role: 'monitor', end, reach: q.f, pic: k % 3, hold: 1.1 + R() * 0.6, rest: { x: fx, y: room.floorY + 0.008 + k * 0.001, z: fz, nx: 0, ny: 1, nz: 0, roll: R() * 6.283 }, stays: false });
  });
  for (let k = 0; k < 3; k++) {
    const p = along(a, len), out = 2.2 + R() * 1.5, side = (R() - 0.5) * 2.4;
    pages.push({ role: 'gone', end: { x: p.x + p.dx * out - p.dz * side, y: room.floorY + 1.3 + R() * 0.9, z: p.z + p.dz * out + p.dx * side, nx: -p.dx, ny: 0.3, nz: -p.dz, roll: R() * 3 }, reach: 1, pic: k % 3, stays: false });
  }
  // shuffled, so the first pages are not all the nearest ones
  for (let i = pages.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); const t = pages[i]; pages[i] = pages[j]; pages[j] = t; }
  const m = room.monitor;
  pages.push({ role: 'screen', end: { x: m.x + m.normal.x * 0.008, y: m.y, z: m.z + m.normal.z * 0.008, nx: m.normal.x, ny: 0, nz: m.normal.z, roll: 0.06 }, reach: 1, pic: 0, stays: false });
  // the printer runs faster and faster; the wind rises a third of the way in; the last page lands at T
  const N = pages.length, lastFlight = flight(1), lastEmit = Math.max(0.6, T - lastFlight - 0.75), wind = Math.min(lastEmit, T * 0.34);
  pages.forEach((p, k) => {
    p.i = k;
    p.emit = k === N - 1 ? lastEmit : 0.35 + (lastEmit - 0.6) * Math.pow(k / Math.max(1, N - 1), 0.62);
    p.lift = Math.max(p.emit + 0.75, wind + R() * 0.5);
    p.land = p.lift + flight(p.reach) * (0.9 + R() * 0.25);
    p.seed = Math.floor(R() * 65536);
  });
  const last = pages[N - 1];
  last.lift = last.emit + 0.75; last.land = T;
  for (const p of pages) if (p !== last && p.land > T - 0.25) { const over = p.land - (T - 0.25 - R() * 0.5); p.lift = Math.max(p.emit + 0.4, p.lift - over); p.land = Math.max(p.lift + 0.6, p.land - over); }
  return { pages, seconds: T, wind, printerOff: lastEmit + 0.4 };
}

// ---------------------------------------------------------------- the sheep (arrival 3)
// Where it stops to look at you: on its way from the gap to the chair, about 2 m short.
export function sheepWalk(room) {
  const way = roundPath(findPath(room.bounds, room.boxes, room.gap, room.chair, { clear: 0.5, wall: 0.45 }), 2);
  const len = pathLength(way);
  let stop = len;
  for (let d = 0; d <= len; d += 0.1) { const p = along(way, d); if (Math.hypot(p.x - room.chair.x, p.z - room.chair.z) <= 2) { stop = d; break; } }
  const pts = resample(way, 0.2).filter(p => p.d <= stop + 1e-6);
  if (pts.length < 2) pts.push({ ...along(way, stop), d: stop });
  // it starts a step inside the gap, out of sight, when the room says where that is
  const head = room.gapInside ? [{ x: room.gapInside.x, z: room.gapInside.z }] : [];
  return { way: [...head, ...pts.map(p => ({ x: p.x, z: p.z }))], from: { x: room.gap.x, z: room.gap.z }, stop: pts[pts.length - 1] };
}
// Beside the chair, on whichever side is clear (the left first), a little behind it.
export function sheepBed(room) {
  const c = room.chair, r = room.right, f = room.fwd;
  for (const side of [-1, 1]) for (const out of [0.95, 1.2, 1.5]) {
    const x = c.x + r.x * side * out - f.x * 0.25, z = c.z + r.z * side * out - f.z * 0.25;
    if (!blockedAt(room.bounds, room.boxes, x, z, 0.45, 0.5)) return { x, z, yaw: Math.atan2(-(f.x * 0.9 - r.x * side * 0.45), -(f.z * 0.9 - r.z * side * 0.45)) };
  }
  return { x: c.x - f.x * 1.2, z: c.z - f.z * 1.2, yaw: Math.atan2(-f.x, -f.z) };
}
// Out toward the lake: round the desk, through where the front wall was, and on over the meadow.
export function sheepExit(room, from) {
  const f = room.fwd, r = room.right, D = room.deskBox, b = room.bounds;
  const side = ((from.x - room.chair.x) * r.x + (from.z - room.chair.z) * r.z) >= 0 ? 1 : -1;
  const half = Math.abs(r.x) * (D.x1 - D.x0) / 2 + Math.abs(r.z) * (D.z1 - D.z0) / 2 + 0.75;
  const cx = (D.x0 + D.x1) / 2, cz = (D.z0 + D.z1) / 2;
  const beside = { x: cx + r.x * side * half, z: cz + r.z * side * half };
  const wall = wallToward(b, beside, f.x, f.z);
  const gate = { x: Math.abs(f.x) ? wall.foot.x : beside.x, z: Math.abs(f.z) ? wall.foot.z : beside.z };
  const out = { x: gate.x + f.x * 14 - r.x * side * 2.5, z: gate.z + f.z * 14 - r.z * side * 2.5 };
  const inside = findPath(b, room.boxes, from, { x: gate.x - f.x * 0.6, z: gate.z - f.z * 0.6 }, { clear: 0.5, wall: 0.4 });
  return roundPath([...inside, gate, out], 1);
}
// Somewhere free on the floor to wander to, not on top of you.
export function wanderSpot(room, rand, from) {
  const b = room.bounds;
  for (let k = 0; k < 30; k++) {
    const x = b.x0 + 0.8 + rand() * (b.x1 - b.x0 - 1.6), z = b.z0 + 0.8 + rand() * (b.z1 - b.z0 - 1.6);
    if (blockedAt(b, room.boxes, x, z, 0.6, 0.6)) continue;
    if (Math.hypot(x - room.chair.x, z - room.chair.z) < 1.3) continue;
    if (from && Math.hypot(x - from.x, z - from.z) < 1.2) continue;
    return { x, z };
  }
  return null;
}
