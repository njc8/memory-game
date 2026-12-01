// The kid's old mine (docs/STORY.md, chapter 5): off the cave mouth nearest the meadow, a cramped tunnel
// a child dug by hand. One block wide and two high, square turns, steps down where they dug deeper (the
// lower cell of every step has the extra block of headroom a body needs to walk it, so no jumping), an
// uneven ceiling where they over-dug, a dead end where they changed their mind, torches stuck in notches
// in the walls in a wobbly line, iron showing in the walls on the way, and at the end a little room: a
// chest, a sign that says DONT TELL ANYONE, and one diamond in the wall that needs an iron pickaxe.
// Eleven years on its doorway has fallen in: two blocks of cobblestone fill it (mine.rubble), which the
// wooden pickaxe from chapter 2 breaks. The way in (mine.route) still runs through them.
//
// Runs after the ores (the tunnel cuts through their veins, and its one diamond stays the only one in
// view) and before the plants. The whole mine is planned first and checked, then dug: it hangs off a
// part of the cave you can walk to from the meadow and back, and it is dug only into solid rock, so it
// never breaks into another cave, the sky or water. Plans that do not fit are retried from another
// doorway (or another mouth), all from one seeded stream, so every seed gets the same mine every time.
import { BLOCKS } from './blocks.js';
import { YARD_FROM_CABIN } from './gen-places.js';

// What the sign says, and its byline (the notes overlay reads it as "written by you").
export const MINE_NOTE = 'DONT TELL ANYONE';
export const MINE_NOTE_BY = 'you';
// The mouth the mine hangs off is at most this far from the meadow's centre.
export const MINE_REACH = 40;
// Diamond ore lies below y 22 everywhere on the island (docs/lanes/G.md); the room's diamond sits one
// above the room floor, so the floor is at most this.
const ROOM_FLOOR_MAX = 20;
// The doorway is this far (horizontally) into the cave from the mouth: inside, under the roof or down in
// the pit well below the grass, close enough that its first torch shows from the way down.
const DOOR_NEAR = 3, DOOR_FAR = 14, DOOR_BEST = 6;
// How far past the yard and the mouth the walk is explored.
const WALK_BOX = 30;
// The ground in front of the doorway is a real part of the cave: this much air in the 5 x 5 x 3 above it.
const DOOR_ROOM = 20;
// The tunnel (doorway to the room) is at least this many cells long, with at least MIN_TORCHES torches
// along it.
const MIN_TUNNEL = 22, MIN_TORCHES = 4;
// Torches stand at most this many cells apart, the first within two of the doorway.
const TORCH_GAP = 7;
// Nothing burns near the old house (docs/STORY.md): no torch of the mine within this many blocks of its
// walls, from this far under its yard up.
const HOUSE_DARK = 8;

// Headings +x, +z, -x, -z: turning is one step around the list, so left and right never need trig.
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const N26 = [];
for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (dx || dy || dz) N26.push([dx, dy, dz]);
const N6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

const SOLID = new Uint8Array(256);
for (const b of BLOCKS) if (b && b.solid) SOLID[b.id] = 1;

export function digMine(ctx) {
  const { L } = ctx, M = L.meadow, rand = ctx.rand(90);
  const mouths = ctx.info.mouths
    .map(m => ({ m, d: Math.sqrt((m.x - M.x) * (m.x - M.x) + (m.z - M.z) * (m.z - M.z)) }))
    .filter(o => o.d <= MINE_REACH)
    .sort((a, b) => a.d - b.d || a.m.x - b.m.x || a.m.z - b.m.z);
  const walk = walkFrom(ctx);
  let mine = null;
  // strict: a full block of rock around every dug cell; then, if a seed has no such spot, the six faces only
  for (let strict = 1; strict >= 0 && !mine; strict--) {
    let tries = 0;
    for (const { m } of mouths) {
      for (const door of doorways(ctx, m, walk, rand)) {
        for (let k = 0; k < 6 && !mine && tries < 900; k++, tries++) {
          const plan = planMine(ctx, door, rand);
          if (plan && fits(ctx, plan, strict)) mine = dig(ctx, plan, m, walk);
        }
        if (mine || tries >= 900) break;
      }
      if (mine) break;
    }
  }
  if (!mine && typeof console !== 'undefined') console.warn('[gen] no spot for the old mine on this seed');
  (ctx.info.story || (ctx.info.story = {})).mine = mine;
}

// ---------------------------------------------------------------- walking

const solidAt = (ctx, x, y, z) => y < 0 || (y < ctx.sy && SOLID[ctx.data[y * ctx.plane + z * ctx.sx + x]] === 1);
// Feet in this cell: ground under it and room for a 1.8-block body, not swimming.
function standAt(ctx, x, y, z) {
  if (y < 1 || y + 1 >= ctx.sy) return false;
  const id = ctx.data[y * ctx.plane + z * ctx.sx + x];
  return solidAt(ctx, x, y - 1, z) && !SOLID[id] && id !== ctx.B.water && !solidAt(ctx, x, y + 1, z);
}

// Every feet cell you can walk to from the yard (where the story puts you on the island), and back: level
// moves, or one block up or down where the lower cell is clear three high (the controller steps up a
// block when there is room for the body above). Explored over the meadow and every mouth near enough
// to hold the mine. Returns Map(cell index -> the index it was reached from, -1 at the yard): following
// it back from a cell gives the shortest walk there.
function walkFrom(ctx) {
  const { sx, sy, sz, plane, data, L } = ctx, c = ctx.info.cabin, M = L.meadow;
  const parent = new Map(), queue = [];
  const yx = c.x + YARD_FROM_CABIN.dx, yz = c.z + YARD_FROM_CABIN.dz;
  let yy = sy - 1;
  while (yy > 0 && data[yy * plane + yz * sx + yx] === 0) yy--;
  const R = MINE_REACH + DOOR_FAR + 4;
  const x0 = Math.max(1, M.x - R), x1 = Math.min(sx - 2, M.x + R), z0 = Math.max(1, M.z - R), z1 = Math.min(sz - 2, M.z + R);
  const start = (yy + 1) * plane + yz * sx + yx;
  parent.set(start, -1); queue.push(start);
  for (let q = 0; q < queue.length; q++) {
    const k = queue[q], x = k % sx, z = Math.floor(k / sx) % sz, y = Math.floor(k / plane);
    for (const [dx, dz] of DIRS) {
      const nx = x + dx, nz = z + dz;
      if (nx < x0 || nx > x1 || nz < z0 || nz > z1) continue;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy, nk = ny * plane + nz * sx + nx;
        if (parent.has(nk) || !standAt(ctx, nx, ny, nz)) continue;
        if (dy === 1 && solidAt(ctx, x, y + 2, z)) continue;
        if (dy === -1 && solidAt(ctx, nx, ny + 2, nz)) continue;
        parent.set(nk, k);
        queue.push(nk);
      }
    }
  }
  return parent;
}

// How many steps back along its walk a cell last stood on the ground round the mouth (within 6 of it, at
// about its height: a hill mouth is often walked up to from below), looking at most `most` steps back;
// -1 if not that close (it came in another way).
function stepsFromRim(ctx, walk, k, m, most) {
  const { sx, sz, plane } = ctx;
  for (let s = 0; s <= most && k >= 0; s++, k = walk.get(k)) {
    const x = k % sx, z = Math.floor(k / sx) % sz, y = Math.floor(k / plane);
    if (Math.abs(x - m.x) <= 6 && Math.abs(z - m.z) <= 6 && y >= m.y - 3) return s;
  }
  return -1;
}

// ---------------------------------------------------------------- the doorway

// Places in the cave wall where a 1 x 2 doorway can be cut straight into rock: you stand on a walkable
// cell under the cave roof (or down in the open pit, two or more below the grass round it; deeper is
// better, shallow only where the pit cannot be walked any deeper) and face a flat wall (the door cell, its floor, lintel and both jambs are
// rock, and so is the rock two blocks beyond), in a roomy part of the cave, not a crack off it. The walk
// there from the mouth must be about as direct as the cave allows (not a detour in by another mouth and
// back up). Best first: about DOOR_BEST in.
function doorways(ctx, m, walk, rand) {
  const { sx, sz, sy, plane, data } = ctx, out = [];
  const rock = (x, y, z) => solidAt(ctx, x, y, z);
  for (const k of walk.keys()) {
    const x = k % sx, z = Math.floor(k / sx) % sz, y = Math.floor(k / plane);
    const hd = Math.sqrt((x - m.x) * (x - m.x) + (z - m.z) * (z - m.z));
    if (hd < DOOR_NEAR || hd > DOOR_FAR || stepsFromRim(ctx, walk, k, m, Math.floor(2 * hd + 10)) < 0) continue;
    let roofed = false;
    for (let yy = y + 2; yy < sy && !roofed; yy++) roofed = rock(x, yy, z);
    const shallow = !roofed && y > m.y - 4;
    if (!roofed && y > m.y - 2) continue;
    let room = 0;
    for (let dy = 0; dy <= 2; dy++) for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (data[(y + dy) * plane + (z + dz) * sx + x + dx] === 0) room++;
    if (room < DOOR_ROOM) continue;
    for (let d = 0; d < 4; d++) {
      const [fx, fz] = DIRS[d], [px, pz] = DIRS[(d + 1) & 3], ex = x + fx, ez = z + fz;
      if (ex < 4 || ez < 4 || ex >= sx - 4 || ez >= sz - 4) continue;
      let ok = rock(ex, y - 1, ez) && rock(ex, y + 2, ez);
      for (let h = 0; h <= 1 && ok; h++) {
        ok = rock(ex, y + h, ez) && rock(ex + px, y + h, ez + pz) && rock(ex - px, y + h, ez - pz)
          && rock(ex + fx, y + h, ez + fz) && rock(ex + 2 * fx, y + h, ez + 2 * fz);
      }
      if (ok) out.push({ x: ex, y, z: ez, d, from: k, score: Math.abs(hd - DOOR_BEST) + 3 * rand() + (shallow ? 20 : 0) });
    }
  }
  out.sort((a, b) => a.score - b.score || a.from - b.from || a.d - b.d);
  return out;
}

// ---------------------------------------------------------------- the plan

// Lays out the tunnel from a doorway: the cells, their floors and ceilings, the torch notches, the dead
// end, the iron, and the room with the chest, the sign and the diamond. Returns null if the layout runs
// into itself; fits() then checks it against the world.
function planMine(ctx, door, rand) {
  const { sx, plane } = ctx;
  const y0 = door.y;
  const yr = Math.min(ROOM_FLOOR_MAX, y0 - 3) - rand.int(2);   // the room's floor
  if (yr < 8) return null;
  const drop = y0 - yr;
  // Headings swap axis at every square turn; the last stretch runs along z, so the sign's board (which
  // faces along z) faces you as you walk into the room.
  const segs = (door.d & 1) ? 5 : 4;
  const lens = [];
  let total = 0;
  for (let s = 0; s < segs; s++) { const n = 4 + rand.int(4); lens.push(n); total += n; }
  while (total < Math.max(MIN_TUNNEL, 2 * drop + 8)) { lens[rand.int(segs)]++; total++; }

  // walk the layout: cells {x, z, d (heading into the cell), side (true where the cell is a sideways jog)}
  const cells = [{ x: door.x, z: door.z, d: door.d, side: false }];
  const near = (x, z, upTo) => {
    for (let j = 0; j < upTo; j++) {
      const c = cells[j], gap = cells.length - j;   // index distance from the cell being added
      const cheb = Math.max(Math.abs(c.x - x), Math.abs(c.z - z));
      if (gap >= 3 && cheb < 2) return true;     // a block of rock between parts of the tunnel
      if (gap >= 6 && cheb < 3) return true;     // two blocks between arms that run side by side
    }
    return false;
  };
  let d = door.d, lastTurn = rand() < 0.5 ? 1 : -1;
  for (let s = 0; s < segs; s++) {
    if (s > 0) { const t = rand() < 0.7 ? -lastTurn : lastTurn; d = (d + t + 4) & 3; lastTurn = t; }
    const len = s === 0 ? lens[s] - 1 : lens[s];
    const jogAt = len >= 6 && rand() < 0.35 ? 2 + rand.int(len - 4) : -1, jogSide = rand() < 0.5 ? 1 : 3;
    for (let j = 0; j < len; j++) {
      const prev = cells[cells.length - 1], side = j === jogAt;
      const [mx, mz] = DIRS[side ? (d + jogSide) & 3 : d];
      const x = prev.x + mx, z = prev.z + mz;
      if (near(x, z, cells.length)) return null;
      cells.push({ x, z, d, side });
    }
  }
  const N = cells.length;

  // steps down: runs of one to three, a level cell before and after each run, none in the first three
  // cells (the doorway stays level) or the last two (the room is entered on the level)
  const step = new Uint8Array(N);
  let left = drop;
  for (let guard = 0; left > 0 && guard < 300; guard++) {
    const run = Math.min(left, 1 + rand.int(3)), s = 3 + rand.int(N - 5 - run + 1);
    let free = step[s - 1] === 0 && (s + run >= N || step[s + run] === 0);
    for (let j = s; j < s + run && free; j++) free = step[j] === 0;
    if (!free || s + run > N - 2) continue;
    for (let j = s; j < s + run; j++) step[j] = 1;
    left -= run;
  }
  if (left > 0) return null;
  const ys = new Int16Array(N);
  for (let j = 0, y = y0; j < N; j++) { if (step[j]) y--; ys[j] = y; }

  const carve = new Set();
  const key = (x, y, z) => y * plane + z * sx + x;
  const dig = (x, y, z) => carve.add(key(x, y, z));
  // headroom: two high, three where the floor steps down beside it, sometimes one more where they over-dug
  const tops = new Int16Array(N);
  for (let j = 0; j < N; j++) {
    const before = j === 0 ? y0 : ys[j - 1], after = j === N - 1 ? yr : ys[j + 1];
    let top = Math.max(before, ys[j], after) + 1;
    if (j > 1 && top === ys[j] + 1 && rand() < 0.14) top++;
    tops[j] = top;
    for (let y = ys[j]; y <= top; y++) dig(cells[j].x, y, cells[j].z);
  }

  // where the tunnel runs straight (in and out along one heading), the walls on either side are its own
  const straight = j => j > 0 && j < N - 1 && !cells[j].side && !cells[j + 1].side && cells[j].d === cells[j + 1].d;
  const used = new Set();   // wall cells (as columns) given to a notch or the dead end
  const clearOf = (x, z, host) => {
    for (let j = 0; j < N; j++) {
      if (Math.abs(j - host) <= 1) continue;
      if (Math.max(Math.abs(cells[j].x - x), Math.abs(cells[j].z - z)) < 2) return false;
    }
    return !used.has(z * sx + x);
  };

  // torches in notches cut into the walls, every three to six cells, mostly swapping sides, some at the
  // foot of the wall and some at waist height: a wobbly line
  const torches = [];
  let side = rand() < 0.5 ? 1 : 3;
  for (let t = 1 + rand.int(2); t < N - 1; t += 3 + rand.int(4)) {
    if (rand() < 0.7) side = side === 1 ? 3 : 1;
    const low = rand() < 0.65, after = torches.length ? torches[torches.length - 1].at + 2 : 1;
    // the cell nearest the mark that runs straight and has rock to cut a notch in
    for (const h of [t, t + 1, t - 1, t + 2, t + 3]) {
      if (h < after || h >= N - 1 || !straight(h)) continue;
      let placed = false;
      for (const sd of [side, side === 1 ? 3 : 1]) {
        const [px, pz] = DIRS[(cells[h].d + sd) & 3], x = cells[h].x + px, z = cells[h].z + pz;
        if (!clearOf(x, z, h)) continue;
        const y = low ? ys[h] : ys[h] + 1;
        dig(x, y, z);
        used.add(z * sx + x);
        torches.push({ x, y, z, at: h });
        side = sd; placed = true;
        break;
      }
      if (placed) { t = h; break; }
    }
  }

  // the line lights the whole way and wobbles: close to the doorway, never far apart, on both walls, not
  // evenly spaced (a plan that comes out dark or tidy is dug again)
  if (torches.length < MIN_TORCHES || torches[0].at > 2 || torches[torches.length - 1].at < N - TORCH_GAP) return null;
  for (let k = 1; k < torches.length; k++) if (torches[k].at - torches[k - 1].at > TORCH_GAP) return null;
  const sides = new Set(), gaps = new Set();
  for (let k = 0; k < torches.length; k++) {
    const t = torches[k], c = cells[t.at], [px, pz] = DIRS[(c.d + 1) & 3];
    sides.add((t.x - c.x) * px + (t.z - c.z) * pz);
    if (k) gaps.add(t.at - torches[k - 1].at);
  }
  if (sides.size < 2 || gaps.size < 2) return null;

  // a dead end: one or two cells dug off to the side and given up on
  if (rand() < 0.6) {
    for (let tries = 0; tries < 6; tries++) {
      const h = Math.floor(N / 3) + rand.int(Math.max(1, Math.floor(N / 3)));
      if (!straight(h) || torches.some(t => Math.abs(t.at - h) <= 1)) continue;
      const sd = rand() < 0.5 ? 1 : 3, [px, pz] = DIRS[(cells[h].d + sd) & 3], deep = 1 + rand.int(2);
      let ok = true;
      for (let k = 1; k <= deep && ok; k++) ok = clearOf(cells[h].x + px * k, cells[h].z + pz * k, h);
      if (!ok) continue;
      for (let k = 1; k <= deep; k++) {
        const x = cells[h].x + px * k, z = cells[h].z + pz * k;
        dig(x, ys[h], z); dig(x, ys[h] + 1, z);
        used.add(z * sx + x);
      }
      break;
    }
  }

  // iron in the walls along the middle of the way, at eye height or the foot of the wall, near a torch:
  // one spot of two blocks and one of a single block
  const iron = [];
  for (let tries = 0; tries < 30 && iron.length < 3; tries++) {
    const h = Math.floor(N / 4) + rand.int(Math.max(1, Math.floor(N / 2)));
    if (!straight(h) || !torches.some(t => Math.abs(t.at - h) <= 3)) continue;
    const sd = rand() < 0.5 ? 1 : 3, [px, pz] = DIRS[(cells[h].d + sd) & 3], x = cells[h].x + px, z = cells[h].z + pz;
    if (used.has(z * sx + x) || iron.some(o => Math.abs(o.x - x) + Math.abs(o.z - z) < 3)) continue;
    const two = iron.length === 0, y = two || rand() < 0.6 ? ys[h] + 1 : ys[h];
    iron.push({ x, y, z });
    if (two) iron.push({ x, y: ys[h], z });
    used.add(z * sx + x);
  }
  if (iron.length < 3) return null;

  // the room: three wide and three deep past the last cell, three high down the middle; one front
  // corner is sometimes left in. Back row: the diamond's corner, the chest, the sign.
  const last = cells[N - 1], [fx, fz] = DIRS[last.d], [px, pz] = DIRS[(last.d + 1) & 3];
  const s = rand() < 0.5 ? 1 : -1, keepCorner = rand() < 0.5;
  const at = (f, l) => ({ x: last.x + fx * f + px * l, z: last.z + fz * f + pz * l });
  // the room and the wall behind it keep a block of rock between them and the tunnel before them
  for (let f = 1; f <= 4; f++) for (let l = -1; l <= 1; l++) {
    const c = at(f, l);
    if (used.has(c.z * sx + c.x)) return null;
    for (let j = 0; j < N - 2; j++) if (Math.max(Math.abs(cells[j].x - c.x), Math.abs(cells[j].z - c.z)) < 2) return null;
  }
  for (let f = 1; f <= 3; f++) for (let l = -1; l <= 1; l++) {
    if (keepCorner && f === 1 && l === s) continue;
    const c = at(f, l), top = l === 0 && f <= 2 ? yr + 2 : rand() < 0.2 ? yr + 2 : yr + 1;
    for (let y = yr; y <= top; y++) dig(c.x, y, c.z);
  }
  const chest = { ...at(3, 0), y: yr }, sign = { ...at(3, s), y: yr };
  const lamp = { ...at(1, -s), y: yr };
  const diamond = { ...at(4, -s), y: yr + 1 };
  torches.push({ ...lamp, at: N });

  // the way in, cell by cell (feet positions), up to standing in front of the chest
  const route = cells.map((c, j) => ({ x: c.x, y: ys[j], z: c.z }));
  route.push({ ...at(1, 0), y: yr }, { ...at(2, 0), y: yr });
  // the first cells may run just under the grass (a doorway cut low in the pit's wall); deeper in, two
  // blocks of ground at least
  const shallow = new Set();
  for (let j = 0; j < Math.min(4, N); j++) for (let y = ys[j]; y <= tops[j]; y++) shallow.add(key(cells[j].x, y, cells[j].z));
  for (const t of torches) if (t.at < 4) shallow.add(key(t.x, t.y, t.z));
  return { door, carve, shallow, cells: route, torches, iron, chest, sign, diamond, length: N };
}

// ---------------------------------------------------------------- checking and digging

// Every cell to dig is rock now, at least 6 up from the bottom of the world, never above maxCarve (so
// water stays four blocks away), under at least two blocks of ground (one for the first few cells), and
// wrapped in rock: its 26
// neighbours (strict) or its 6 faces, wherever they are not dug themselves, are solid. The doorway's two
// cells are vetted by doorways() instead (floor, lintel and jambs are rock; its back is the cave).
// The diamond and the iron go into rock that stays rock. No torch comes near the old house.
function fits(ctx, plan, strict) {
  const { sx, sz, sy, plane, data, H, maxCarve } = ctx, carve = plan.carve, dr = plan.door, c = ctx.info.cabin;
  for (const t of plan.torches) {
    if (Math.abs(t.x - c.x) <= 2 + HOUSE_DARK && Math.abs(t.z - c.z) <= 2 + HOUSE_DARK && t.y >= c.y - HOUSE_DARK) return false;
  }
  const doorA = dr.y * plane + dr.z * sx + dr.x, doorB = doorA + plane;
  const around = strict ? N26 : N6;
  for (const k of carve) {
    const x = k % sx, z = Math.floor(k / sx) % sz, y = Math.floor(k / plane), i = z * sx + x;
    if (x < 3 || z < 3 || x >= sx - 3 || z >= sz - 3 || y < 6 || y + 3 > sy) return false;
    if (!SOLID[data[k]] || y > maxCarve[i]) return false;
    if (k === doorA || k === doorB) continue;
    if (y + (plan.shallow.has(k) ? 1 : 3) > H[i]) return false;
    for (const [dx, dy, dz] of around) {
      const nk = k + dy * plane + dz * sx + dx;
      if (!carve.has(nk) && !SOLID[data[nk]]) return false;
    }
  }
  for (const o of [plan.diamond, ...plan.iron]) {
    const k = o.y * plane + o.z * sx + o.x;
    if (carve.has(k) || !SOLID[data[k]]) return false;
  }
  return true;
}

function dig(ctx, plan, m, walk) {
  const { sx, plane, data, B } = ctx, at = o => o.y * plane + o.z * sx + o.x;
  for (const k of plan.carve) data[k] = 0;
  for (const t of plan.torches) data[at(t)] = B.torch;
  for (const o of plan.iron) data[at(o)] = B.iron_ore;
  data[at(plan.diamond)] = B.diamond_ore;
  data[at(plan.chest)] = B.chest;
  data[at(plan.sign)] = B.sign;
  // the doorway has fallen in: its two cells (the doorway is level, one wide and two high) hold rubble
  const door = plan.cells[0], rubble = [{ x: door.x, y: door.y, z: door.z }, { x: door.x, y: door.y + 1, z: door.z }];
  for (const o of rubble) data[at(o)] = B.cobblestone;
  // one diamond, and only one, shows in the mine: any other the veins left in its walls goes back to stone
  const mineDiamond = at(plan.diamond);
  for (const k of plan.carve) for (const [dx, dy, dz] of N6) {
    const nk = k + dy * plane + dz * sx + dx;
    if (data[nk] === B.diamond_ore && nk !== mineDiamond) data[nk] = B.stone;
  }
  // the walk in from the ground by the mouth to the doorway, then through the tunnel
  const lead = [];
  for (let k = plan.door.from; k >= 0; k = walk.get(k)) lead.push({ x: k % sx, y: Math.floor(k / plane), z: Math.floor(k / sx) % ctx.sz });
  lead.reverse();
  // no tree grows over the open part of the walk (its leaves would take the headroom of a step)
  for (const c of lead) {
    let open = true;
    for (let y = c.y + 2; y < ctx.sy && open; y++) open = data[y * plane + c.z * sx + c.x] === 0;
    if (!open) continue;
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) {
      const x = c.x + dx, z = c.z + dz;
      if (x >= 0 && z >= 0 && x < sx && z < ctx.sz) ctx.reserved[z * sx + x] |= 2;
    }
  }
  const xyz = o => ({ x: o.x, y: o.y, z: o.z });
  return {
    mouth: { x: m.x, y: m.y, z: m.z },
    entrance: xyz(plan.cells[0]),
    rubble,
    chest: xyz(plan.chest),
    sign: xyz(plan.sign),
    diamond: xyz(plan.diamond),
    iron: plan.iron.map(xyz),
    torches: plan.torches.map(xyz),
    route: lead.concat(plan.cells),
    tunnel: plan.length,
  };
}

// The sign's words as a generated note (gen.js returns it in `notes`; main.js writes it to world.notes).
export function mineNote(mine) {
  return { x: mine.sign.x, y: mine.sign.y, z: mine.sign.z, text: MINE_NOTE, by: MINE_NOTE_BY };
}
