// Places: the cabin from the first night (rebuilt from prototypes/memory-walk.html), its garden and
// the worn path to the lake, stone outcrops with ore near spawn, the example memory lanterns, and
// the spawn point looking at the cabin.
import { clamp } from './noise.js';

const TEXT = {
  door: 'I built my first house before dark and sat inside listening to the rain.',
  lake: 'The music always seemed to start right as the sun went down.',
  cave: 'My cousin and I tried to dig all the way to the bottom of the world.',
  grove: 'We named every sheep. I still remember Biscuit.',
  lookout: 'From up here you could see the whole world we made.',
};

// Spawn column, as an offset from the cabin centre: 9 blocks south, 4 east, so the first view takes in
// the south wall, the door side and the lantern post.
export const SPAWN_FROM_CABIN = { dx: 4, dz: 9 };

const set = (ctx, x, y, z, id) => ctx.world.setRaw(x, y, z, id);
const get = (ctx, x, y, z) => ctx.world.get(x, y, z);

// Highest non-air block in the column (structures and terrain; plants are not grown yet).
function groundY(ctx, x, z) {
  for (let y = ctx.sy - 1; y > 0; y--) if (get(ctx, x, y, z) !== 0) return y;
  return 0;
}
// The terrain surface: the highest block at or below the terrain height, ignoring anything built above
// it (the roof's eave overhangs the door step).
function surfaceY(ctx, x, z) {
  for (let y = ctx.H[z * ctx.sx + x]; y > 0; y--) if (get(ctx, x, y, z) !== 0) return y;
  return 0;
}
function reserve(ctx, x, z, r) {
  for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    const xx = x + dx, zz = z + dz;
    if (xx >= 0 && zz >= 0 && xx < ctx.sx && zz < ctx.sz) ctx.reserved[zz * ctx.sx + xx] = 1;
  }
}

export function buildPlaces(ctx) {
  const cabin = buildCabin(ctx);
  reserve(ctx, cabin.x + SPAWN_FROM_CABIN.dx, cabin.z + SPAWN_FROM_CABIN.dz, 1);
  buildGarden(ctx, cabin);
  const pathEnd = layPath(ctx, cabin);
  placeBoulders(ctx, cabin);
  memoryLanterns(ctx, cabin, pathEnd);
}

function buildCabin(ctx) {
  const { B } = ctx, c = ctx.info.cabin, hb = c.y, X = c.x, Z = c.z;
  const cx0 = X - 2, cx1 = X + 2, cz0 = Z - 2, cz1 = Z + 2;
  // a clear, solid pad: nothing above the yard floor, solid ground under it
  for (let z = cz0 - 3; z <= cz1 + 3; z++) for (let x = cx0 - 3; x <= cx1 + 3; x++) {
    for (let y = hb + 1; y <= hb + 9; y++) set(ctx, x, y, z, 0);
    for (let y = hb - 3; y < hb; y++) if (get(ctx, x, y, z) === 0) set(ctx, x, y, z, B.dirt);
    if (get(ctx, x, hb, z) === 0) set(ctx, x, hb, z, B.grass);
  }
  // plank floor inside
  for (let z = cz0 + 1; z <= cz1 - 1; z++) for (let x = cx0 + 1; x <= cx1 - 1; x++) set(ctx, x, hb, z, B.oak_planks);
  // log corners, plank walls; the door gap faces east, one window in each other wall
  for (let y = hb + 1; y <= hb + 3; y++) for (let z = cz0; z <= cz1; z++) for (let x = cx0; x <= cx1; x++) {
    const ex = x === cx0 || x === cx1, ez = z === cz0 || z === cz1;
    if (!ex && !ez) continue;
    if (x === cx1 && z === Z && y <= hb + 2) continue;
    if (y === hb + 2 && ((z === cz1 && x === X) || (x === cx0 && z === Z) || (z === cz0 && x === X))) continue;
    set(ctx, x, y, z, ex && ez ? B.oak_log : B.oak_planks);
  }
  // the stepped clay roof, four layers
  for (let k = 0; k < 4; k++) {
    const r = 3 - k;
    for (let z = Z - r; z <= Z + r; z++) for (let x = X - r; x <= X + r; x++) set(ctx, x, hb + 4 + k, z, B.clay);
  }
  // inside: the lantern in the corner, a chest under the west window, the crafting table beside it
  set(ctx, X - 1, hb + 1, Z - 1, B.lantern);
  set(ctx, X - 1, hb + 1, Z, B.chest);
  set(ctx, X - 1, hb + 1, Z + 1, B.crafting_table);
  reserve(ctx, X, Z, 4);
  const cabin = { x: X, z: Z, y: hb, cx0, cx1, cz0, cz1, door: { x: cx1, y: hb + 1, z: Z } };
  Object.assign(ctx.info.cabin, { door: cabin.door, lantern: { x: X - 1, y: hb + 1, z: Z - 1 }, table: { x: X - 1, y: hb + 1, z: Z + 1 }, chest: { x: X - 1, y: hb + 1, z: Z } });
  return cabin;
}

// Hay bales stacked against the west wall's south end, and a small pumpkin plot beyond them.
function buildGarden(ctx, cab) {
  const { B } = ctx, hb = cab.y, wx = cab.cx0 - 1;
  set(ctx, wx, hb + 1, cab.cz1, B.hay_bale);
  set(ctx, wx, hb + 1, cab.cz1 - 1, B.hay_bale);
  set(ctx, wx, hb + 2, cab.cz1, B.hay_bale);
  const px = cab.cx0 - 4;
  for (let z = cab.z - 2; z <= cab.z; z++) for (let x = px; x <= px + 1; x++) set(ctx, x, hb, z, B.dirt);
  set(ctx, px + 1, hb + 1, cab.z - 2, B.pumpkin);
  set(ctx, px, hb + 1, cab.z - 1, B.pumpkin);
  set(ctx, px + 1, hb + 1, cab.z, B.pumpkin);
  reserve(ctx, px, cab.z - 1, 2);
}

// A worn path from the door down to the lake shore (the prototype's walk). Returns its last cell.
function layPath(ctx, cab) {
  const { B, sea } = ctx, rand = ctx.rand(70), lake = ctx.L.lake;
  let px = cab.cx1 + 1, pz = cab.z, end = { x: px, z: pz };
  for (let s = 0; s < 90; s++) {
    const t = surfaceY(ctx, px, pz), id = get(ctx, px, t, pz);
    if (t <= sea + 1 || id === B.sand || id === B.water) break;
    if (id === B.grass || id === B.dirt) set(ctx, px, t, pz, B.path);
    ctx.reserved[pz * ctx.sx + px] = 1;
    end = { x: px, z: pz };
    const dx = lake.x - px, dz = lake.z - pz;
    if (Math.abs(dx) * (0.75 + rand() * 0.55) > Math.abs(dz)) px += Math.sign(dx); else pz += Math.sign(dz);
  }
  return end;
}

// 3-4 small stone outcrops within 30 blocks of spawn, with coal and iron showing on their faces.
const BOULDER_SITES = [[8, 15], [-20, -8], [21, 9], [-6, 25], [25, -3], [-24, 12], [14, 22]];
const BOULDER_ORES = [['coal_ore', 'coal_ore', 'iron_ore'], ['coal_ore', 'iron_ore'], ['coal_ore', 'coal_ore'], ['iron_ore', 'coal_ore']];

function placeBoulders(ctx, cab) {
  const { B, sx, sea } = ctx, rand = ctx.rand(71), nB = ctx.noise(71);
  const spx = cab.x + SPAWN_FROM_CABIN.dx, spz = cab.z + SPAWN_FROM_CABIN.dz;
  const want = 3 + (rand() < 0.5 ? 1 : 0), placed = [];
  for (const [ox, oz] of BOULDER_SITES) {
    if (placed.length >= want) break;
    let site = null;
    for (let t = 0; t < 8 && !site; t++) {
      const x = spx + ox + Math.round(rand.range(-2, 2)), z = spz + oz + Math.round(rand.range(-2, 2));
      const d = Math.sqrt((x - spx) ** 2 + (z - spz) ** 2);
      if (d > 28 || d < 7 || Math.sqrt((x - cab.x) ** 2 + (z - cab.z) ** 2) < 12) continue;
      if (ctx.info.mouths.some(m => (m.x - x) ** 2 + (m.z - z) ** 2 < 64)) continue;
      let fine = true;
      for (let dz = -3; dz <= 3 && fine; dz++) for (let dx = -3; dx <= 3; dx++) {
        const i = (z + dz) * sx + x + dx, g = groundY(ctx, x + dx, z + dz);
        if (ctx.reserved[i] || g <= sea + 2 || get(ctx, x + dx, g, z + dz) !== B.grass || Math.abs(g - ctx.H[i]) > 0) { fine = false; break; }
      }
      if (fine) site = { x, z };
    }
    if (!site) continue;
    const base = groundY(ctx, site.x, site.z), cells = [];
    for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
      const x = site.x + dx, z = site.z + dz;
      const d = Math.sqrt(dx * dx + dz * dz) + 0.6 * nB.n2(x / 2.3, z / 2.3);
      const h = clamp(Math.round(2.7 - 0.9 * d + 0.5 * rand()), 0, 3);
      if (h <= 0) continue;
      const g = groundY(ctx, x, z);
      set(ctx, x, g, z, B.stone);                 // the outcrop pushes up through the turf
      for (let y = g + 1; y <= base + h; y++) { set(ctx, x, y, z, B.stone); cells.push(x, y, z); }
    }
    // ore on faces open to the air
    const ores = BOULDER_ORES[placed.length % BOULDER_ORES.length], open = [];
    for (let c = 0; c < cells.length; c += 3) {
      const x = cells[c], y = cells[c + 1], z = cells[c + 2];
      if (get(ctx, x + 1, y, z) === 0 || get(ctx, x - 1, y, z) === 0 || get(ctx, x, y, z + 1) === 0 || get(ctx, x, y, z - 1) === 0 || get(ctx, x, y + 1, z) === 0) open.push(x, y, z);
    }
    for (let k = 0; k < ores.length && open.length; k++) {
      const j = rand.int(open.length / 3) * 3;
      set(ctx, open[j], open[j + 1], open[j + 2], B[ores[k]]);
      open.splice(j, 3);
    }
    reserve(ctx, site.x, site.z, 3);
    placed.push({ x: site.x, z: site.z, y: base });
  }
  ctx.info.boulders = placed;
}

// A memory lantern: an oak log post of 1-2 blocks with a lantern on top, holding a written memory.
function post(ctx, x, z, height, key) {
  const { B } = ctx, g = groundY(ctx, x, z);
  for (let k = 1; k <= height; k++) set(ctx, x, g + k, z, B.oak_log);
  const y = g + height + 1;
  set(ctx, x, y, z, B.lantern);
  set(ctx, x, y + 1, z, 0);
  reserve(ctx, x, z, 3);
  ctx.notes.push({ x, y, z, text: TEXT[key] });
  return { x, y, z };
}

// Is the column whole ground (not a cave mouth, not water, not a structure) at about this height?
function goodGround(ctx, x, z) {
  const { B, sx, sea } = ctx, g = groundY(ctx, x, z), id = get(ctx, x, g, z);
  return g > sea && g === ctx.H[z * sx + x] && (id === B.grass || id === B.dirt || id === B.sand || id === B.stone || id === B.snow)
    && get(ctx, x, g - 1, z) !== 0 && !ctx.reserved[z * sx + x];
}

function memoryLanterns(ctx, cab, pathEnd) {
  const { sx, sz, L } = ctx;
  // 1. by the cabin door
  post(ctx, cab.cx1 + 2, cab.z + 2, 2, 'door');

  // 2. the lake shore at the end of the path: beside the last path cell, toward the water
  {
    const lake = L.lake, opts = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]
      .map(([dx, dz]) => ({ x: pathEnd.x + dx, z: pathEnd.z + dz }))
      .filter(p => goodGround(ctx, p.x, p.z))
      .sort((a, b) => ((a.x - lake.x) ** 2 + (a.z - lake.z) ** 2) - ((b.x - lake.x) ** 2 + (b.z - lake.z) ** 2));
    const p = opts[0] || { x: pathEnd.x, z: pathEnd.z + 1 };
    post(ctx, p.x, p.z, 1, 'lake');
  }

  // 3. the cave mouth nearest spawn: on whole ground a few steps from the opening, on the spawn side
  {
    const m = ctx.info.mouths.slice().sort((a, b) => a.d - b.d)[0];
    if (m) {
      const spx = cab.x + SPAWN_FROM_CABIN.dx, spz = cab.z + SPAWN_FROM_CABIN.dz;
      const ux = (spx - m.x) / (m.d || 1), uz = (spz - m.z) / (m.d || 1);
      // whole ground 3-7 blocks from the opening; prefer the spawn side and the mouth's own height
      let spot = null;
      for (let dz = -7; dz <= 7; dz++) for (let dx = -7; dx <= 7; dx++) {
        const r = Math.sqrt(dx * dx + dz * dz);
        if (r < 3 || r > 7 || !goodGround(ctx, m.x + dx, m.z + dz)) continue;
        const score = r * 0.4 - (dx * ux + dz * uz) / r * 2 + Math.abs(groundY(ctx, m.x + dx, m.z + dz) - m.y);
        if (!spot || score < spot.score) spot = { x: m.x + dx, z: m.z + dz, score };
      }
      if (spot) { const p = post(ctx, spot.x, spot.z, 1, 'cave'); m.lantern = { x: p.x, y: p.y, z: p.z }; }
    }
  }

  // 4. the birch grove: the flattest whole ground near its heart
  {
    const g = L.grove;
    let best = null;
    for (let z = g.z - 8; z <= g.z + 8; z++) for (let x = g.x - 8; x <= g.x + 8; x++) {
      if (x < 2 || z < 2 || x >= sx - 2 || z >= sz - 2 || !goodGround(ctx, x, z)) continue;
      const h = groundY(ctx, x, z);
      let rough = 0;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) rough += Math.abs(groundY(ctx, x + dx, z + dz) - h);
      const score = rough * 3 + Math.sqrt((x - g.x) ** 2 + (z - g.z) ** 2) * 0.3;
      if (!best || score < best.score) best = { x, z, score };
    }
    if (best) post(ctx, best.x, best.z, 2, 'grove');
  }

  // 5. the lookout ledge high on the mountain
  {
    const lk = ctx.info.lookout;
    post(ctx, lk.x, lk.z, 1, 'lookout');
  }
}

// Spawn: on the cabin yard south of the cabin, two clear blocks for the body, looking at the cabin.
export function placeSpawn(ctx) {
  const c = ctx.info.cabin, x = c.x + SPAWN_FROM_CABIN.dx, z = c.z + SPAWN_FROM_CABIN.dz;
  const g = ctx.world.topY(x, z);
  set(ctx, x, g + 1, z, 0);
  set(ctx, x, g + 2, z, 0);
  const px = x + 0.5, pz = z + 0.5, ax = c.x + 0.5, az = c.z + 0.5;
  // forward = (-sin yaw, 0, -cos yaw) must point at the cabin (yaw only orients the camera, not the world)
  const yaw = Math.atan2(-(ax - px), -(az - pz));
  return { x: px, y: g + 1, z: pz, yaw };
}
