// The painted path: the way to a chapter's goal, found by walking the world, so the story can paint it a
// few blocks ahead of the player (docs/STORY.md: "the ground toward the goal brightens into colour").
// Pure JS (no DOM): node tests build small worlds and walk them.
//
//   createRouteSearch(world, from, target, opts)  an A* walk over the cells a body can stand in (two free
//       cells over a solid floor, or water), stepping up 1, dropping up to 3, no corner cutting. It runs a
//       budget of nodes per call to step(), so a long search never stalls a frame. If the goal cannot be
//       reached (a cliff, a closed cave) it returns the walk to the closest point it reached, then a straight
//       line on to the goal: the paint still points the right way.
//   nearestBlock(world, from, ids, opts)  the closest block of a kind (a log, coal showing on a rock face).
//   nearestOnRoute(path, pos, hint)       where along a route the player is now.
//   joinWalk(world, cells, pos, opts)      where to join a walk found earlier (lane W's way into the mine) from
//       where you are: past any stretch of it a body no longer fits through (a house built across it).
//   clearSight(world, from, to)            nothing solid on the straight line between two points.
import { BLOCKS, BLOCK, WATER } from '../world/blocks.js';

export const ROUTE = {
  maxNodes: 60000,      // a search gives up (and goes partial) after this many cells
  drop: 3,              // the furthest step down a walk takes
  near: 2,              // the goal is reached within this many cells (horizontally) of the target
  nearY: 3,             // ... and this many vertically
  climbCost: 0.6, dropCost: 0.2, waterCost: 3,
};

const solid = (world, x, y, z) => { const b = BLOCKS[world.get(x, y, z)]; return !!(b && b.solid); };
const isWater = (world, x, y, z) => world.get(x, y, z) === WATER;
// A body stands at x,y,z (feet in that cell): two free cells, and a floor (or water to swim in).
export function standable(world, x, y, z) {
  if (!world.inBounds(x, y, z) || solid(world, x, y, z) || solid(world, x, y + 1, z)) return false;
  return solid(world, x, y - 1, z) || isWater(world, x, y, z);
}

const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];

// A small binary heap of [f, key] pairs (min f first).
function createHeap() {
  const f = [], k = [];
  return {
    get size() { return f.length; },
    push(fv, kv) {
      let i = f.length;
      f.push(fv); k.push(kv);
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (f[p] <= fv) break;
        f[i] = f[p]; k[i] = k[p]; i = p;
      }
      f[i] = fv; k[i] = kv;
    },
    pop() {
      const top = k[0], lf = f.pop(), lk = k.pop();
      if (f.length) {
        let i = 0;
        const n = f.length;
        for (;;) {
          const l = 2 * i + 1, r = l + 1;
          let m = i, mf = lf;
          if (l < n && f[l] < mf) { m = l; mf = f[l]; }
          if (r < n && f[r] < mf) { m = r; mf = f[r]; }
          if (m === i) break;
          f[i] = f[m]; k[i] = k[m]; i = m;
        }
        f[i] = lf; k[i] = lk;
      }
      return top;
    },
  };
}

// The cell a body at `pos` stands in (feet), settled down onto a floor when it is mid-jump.
export function footCell(world, pos) {
  const x = Math.floor(pos.x), z = Math.floor(pos.z);
  let y = Math.floor(pos.y + 0.01);
  for (let k = 0; k < 4; k++) if (standable(world, x, y - k, z)) return { x, y: y - k, z };
  return { x, y, z };
}

// target: {x, y, z} (a block to walk up to). opts: {near, nearY, maxNodes}.
export function createRouteSearch(world, from, target, opts = {}) {
  const near = opts.near ?? ROUTE.near, nearY = opts.nearY ?? ROUTE.nearY, maxNodes = opts.maxNodes ?? ROUTE.maxNodes;
  const SX = world.sx, SZ = world.sz, plane = SX * SZ;
  const key = (x, y, z) => (y * SZ + z) * SX + x;
  const unkey = k => { const y = Math.floor(k / plane), r = k - y * plane; return [r % SX, y, Math.floor(r / SX)]; };
  const tx = Math.floor(target.x), ty = Math.floor(target.y), tz = Math.floor(target.z);
  const h = (x, y, z) => Math.hypot(x - tx, (y - ty) * 0.7, z - tz);
  const isGoal = (x, y, z) => Math.max(Math.abs(x - tx), Math.abs(z - tz)) <= near && Math.abs(y - ty) <= nearY;

  const start = footCell(world, from);
  const g = new Map(), parent = new Map(), closed = new Set(), heap = createHeap();
  const k0 = key(start.x, start.y, start.z);
  g.set(k0, 0); parent.set(k0, -1); heap.push(h(start.x, start.y, start.z), k0);
  let best = k0, bestH = h(start.x, start.y, start.z), expanded = 0;
  const search = { status: 'searching', path: null, partial: false, expanded: 0 };

  function finish(endKey, partial) {
    const cells = [];
    for (let k = endKey; k !== -1; k = parent.get(k)) { const [x, y, z] = unkey(k); cells.push({ x, y, z }); }
    cells.reverse();
    if (partial) {
      // on from the closest point, straight at the goal, one point per block
      const last = cells[cells.length - 1], d = Math.hypot(tx - last.x, tz - last.z), n = Math.floor(d);
      for (let i = 1; i <= n; i++) {
        const x = Math.round(last.x + ((tx - last.x) * i) / d), z = Math.round(last.z + ((tz - last.z) * i) / d);
        const y = Math.round(last.y + ((ty - last.y) * i) / d);
        const prev = cells[cells.length - 1];
        if (prev.x !== x || prev.z !== z) cells.push({ x, y, z });
      }
    }
    search.status = partial ? 'partial' : 'found';
    search.partial = partial;
    search.path = cells;
    search.expanded = expanded;
    return search.status;
  }

  // Up to `budget` cells expanded; returns the status ('searching' | 'found' | 'partial').
  search.step = (budget = Infinity) => {
    if (search.status !== 'searching') return search.status;
    let n = 0;
    while (heap.size && n < budget) {
      const k = heap.pop();
      if (closed.has(k)) continue;
      closed.add(k);
      n++; expanded++;
      const [x, y, z] = unkey(k);
      if (isGoal(x, y, z)) return finish(k, false);
      const hk = h(x, y, z);
      if (hk < bestH) { bestH = hk; best = k; }
      if (expanded >= maxNodes) return finish(best, true);
      const gk = g.get(k);
      const swim = isWater(world, x, y, z);
      for (const [dx, dz, cost] of DIRS) {
        const nx = x + dx, nz = z + dz;
        if (nx < 0 || nz < 0 || nx >= SX || nz >= SZ) continue;
        // no squeezing between two blocks on a diagonal
        if (dx && dz && (solid(world, x + dx, y, z) || solid(world, x, y, z + dz) || solid(world, x + dx, y + 1, z) || solid(world, x, y + 1, z + dz))) continue;
        let ny = -1, extra = 0;
        if (standable(world, nx, y, nz)) ny = y;
        else if (!solid(world, x, y + 2, z) && standable(world, nx, y + 1, nz)) { ny = y + 1; extra = ROUTE.climbCost; }
        else if (!solid(world, nx, y + 1, nz)) {
          // walk off the edge: the column must be open down to the floor
          for (let d = 1; d <= ROUTE.drop; d++) {
            if (solid(world, nx, y - d + 1, nz)) break;
            if (standable(world, nx, y - d, nz)) { ny = y - d; extra = ROUTE.dropCost * d; break; }
          }
        }
        if (ny < 0) continue;
        const nk = key(nx, ny, nz);
        if (closed.has(nk)) continue;
        const wet = swim || isWater(world, nx, ny, nz) ? ROUTE.waterCost : 0;
        const ng = gk + cost + extra + wet;
        const old = g.get(nk);
        if (old !== undefined && old <= ng) continue;
        g.set(nk, ng); parent.set(nk, k);
        heap.push(ng + h(nx, ny, nz), nk);
      }
    }
    if (!heap.size) return finish(best, true);
    return 'searching';
  };
  return search;
}

// The closest block of one of `ids` to `from`, within `radius` columns and `below` / `above` cells of
// from.y. exposed: only blocks with a free neighbour (ore you can see on a rock face, not buried ore).
// Returns {x, y, z, id} or null. One scan of about radius^2 * (below + above) cells.
export function nearestBlock(world, from, ids, { radius = 40, below = 8, above = 12, exposed = false } = {}) {
  const want = new Set(ids.map(k => (typeof k === 'string' ? (BLOCK[k] ? BLOCK[k].id : -1) : k)));
  const fx = Math.floor(from.x), fy = Math.floor(from.y), fz = Math.floor(from.z);
  let best = null, bd = Infinity;
  const open = (x, y, z) => !solid(world, x + 1, y, z) || !solid(world, x - 1, y, z) || !solid(world, x, y + 1, z) || !solid(world, x, y - 1, z) || !solid(world, x, y, z + 1) || !solid(world, x, y, z - 1);
  for (let z = fz - radius; z <= fz + radius; z++) for (let x = fx - radius; x <= fx + radius; x++) {
    const dh = Math.hypot(x - fx, z - fz);
    if (dh > radius || dh >= bd) continue;
    for (let y = fy - below; y <= fy + above; y++) {
      if (!want.has(world.get(x, y, z))) continue;
      if (exposed && !open(x, y, z)) continue;
      const d = Math.hypot(x - fx, (y - fy) * 1.5, z - fz);
      if (d < bd) { bd = d; best = { x, y, z, id: world.get(x, y, z) }; }
    }
  }
  return best;
}

// The closest tree to `from`: a trunk of natural logs (never placed) with leaves within `crown` cells above
// its top, so a log post under a roof (a roof over it, not leaves) never counts. Returns the trunk's
// lowest log {x, y, z, id}, the one you punch from the ground, or null.
export function nearestTree(world, from, { radius = 40, below = 6, above = 10, crown = 3 } = {}) {
  const logs = new Set(['oak_log', 'birch_log', 'pine_log'].filter(k => BLOCK[k]).map(k => BLOCK[k].id));
  const leaves = new Set(['oak_leaves', 'birch_leaves', 'pine_leaves'].filter(k => BLOCK[k]).map(k => BLOCK[k].id));
  const natural = (x, y, z) => !world.edits.has(world.index(x, y, z));
  const fx = Math.floor(from.x), fy = Math.floor(from.y), fz = Math.floor(from.z);
  let best = null, bd = Infinity;
  for (let z = fz - radius; z <= fz + radius; z++) for (let x = fx - radius; x <= fx + radius; x++) {
    const dh = Math.hypot(x - fx, z - fz);
    if (dh > radius || dh >= bd || !world.inBounds(x, 0, z)) continue;
    for (let y = fy - below; y <= fy + above; y++) {
      // a trunk's lowest log: a log with no log under it
      if (!logs.has(world.get(x, y, z)) || logs.has(world.get(x, y - 1, z)) || !natural(x, y, z)) continue;
      let top = y;
      while (logs.has(world.get(x, top + 1, z)) && top - y < 24) top++;
      let crowned = false;
      for (let k = 1; k <= crown && !crowned; k++) {
        if (leaves.has(world.get(x, top + k, z))) crowned = true;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (leaves.has(world.get(x + dx, top + k - 1, z + dz))) crowned = true;
      }
      if (!crowned) continue;
      const d = Math.hypot(x - fx, (y - fy) * 1.5, z - fz);
      if (d < bd) { bd = d; best = { x, y, z, id: world.get(x, y, z) }; }
      break;
    }
  }
  return best;
}

// The route point nearest the player. `hint` is the last index found: the search looks around it first
// (cheap), and over the whole route only when the player is far from that stretch.
export function nearestOnRoute(path, pos, hint = 0) {
  if (!path || !path.length) return { i: -1, d: Infinity };
  const dist = p => Math.hypot(p.x + 0.5 - pos.x, (p.y - pos.y) * 0.5, p.z + 0.5 - pos.z);
  let bi = -1, bd = Infinity;
  const from = Math.max(0, hint - 8), to = Math.min(path.length - 1, hint + 40);
  for (let i = from; i <= to; i++) { const d = dist(path[i]); if (d < bd) { bd = d; bi = i; } }
  if (bd > 4) for (let i = 0; i < path.length; i++) { const d = dist(path[i]); if (d < bd) { bd = d; bi = i; } }
  return { i: bi, d: bd };
}

// Where to join a walk someone found earlier from `pos`: {k, on, i, d}. i, d: the walk's nearest step and how
// far it is. k: the step to walk to (and follow the walk on from), a couple ahead of the nearest so the join
// runs forward, and past the last step ahead that a body no longer fits in (a house of yours built across
// the walk; opts.open(c) says a cell is meant to be shut, such as the rubble in the mine's doorway, and is
// not counted). on: you stand on the walk with the way ahead clear, so it can be followed from k = i as it
// is. k is -1 for an empty walk.
export function joinWalk(world, cells, pos, { ahead = 2, on = 1.2, open = null } = {}) {
  const n = nearestOnRoute(cells, pos, 0);
  if (n.i < 0) return { k: -1, on: false, i: -1, d: Infinity };
  let blocked = -1;
  for (let i = n.i; i < cells.length; i++) {
    const c = cells[i];
    if (open && open(c)) continue;
    if (!standable(world, c.x, c.y, c.z)) blocked = i;
  }
  if (blocked < 0 && n.d <= on) return { k: n.i, on: true, i: n.i, d: n.d };
  const k = Math.min(cells.length - 1, Math.max(n.i + ahead, blocked + 1 + ahead));
  return { k, on: false, i: n.i, d: n.d };
}

// Nothing solid on the straight line from `from` to `to` (points in metres), looked at every quarter metre.
export function clearSight(world, from, to) {
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, n = Math.ceil(Math.hypot(dx, dy, dz) / 0.25);
  for (let i = 1; i < n; i++) {
    const k = i / n;
    if (solid(world, Math.floor(from.x + dx * k), Math.floor(from.y + dy * k), Math.floor(from.z + dz * k))) return false;
  }
  return true;
}
