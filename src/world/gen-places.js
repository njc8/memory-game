// Places: the cabin as the kid built it (rebuilt from prototypes/memory-walk.html), its garden and the worn
// path to the lake, stone outcrops with ore near the yard, and the yard point looking at the cabin (the
// island's spawn, where the story first puts you).
// The cabin is built whole here; gen-story.js furnishes it and then ages it eleven years into the ruin the
// story finds (ruinHouse, a later phase, so the walk to the mine and the meadow desk are worked out on the
// same island as before).
// The generated world holds no lanterns and no written words but the kid's sign, and no torch near the house.
import { clamp } from './noise.js';

// The yard point, as an offset from the cabin centre: 9 blocks south, 4 east, so the view from it takes in
// the south wall, the door side and the corner between them.
export const YARD_FROM_CABIN = { dx: 4, dz: 9 };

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
  reserve(ctx, cabin.x + YARD_FROM_CABIN.dx, cabin.z + YARD_FROM_CABIN.dz, 1);
  buildGarden(ctx, cabin);
  doorLog(ctx, cabin);
  layPath(ctx, cabin);
  placeBoulders(ctx, cabin);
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
  // the stepped roof, four layers of terracotta bricks (the prototype's clay tiles)
  for (let k = 0; k < 4; k++) {
    const r = 3 - k;
    for (let z = Z - r; z <= Z + r; z++) for (let x = X - r; x <= X + r; x++) set(ctx, x, hb + 4 + k, z, B.bricks);
  }
  // the room inside is furnished by gen-story.js, which then lets the weather at all of it (ruinHouse)
  reserve(ctx, X, Z, 4);
  const cabin = { x: X, z: Z, y: hb, cx0, cx1, cz0, cz1, door: { x: cx1, y: hb + 1, z: Z } };
  ctx.info.cabin.door = cabin.door;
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

// A single oak log lying just outside the door. It used to hold a torch; nothing burns near the house now.
// (Story mode's ruin, gen-story.js, moves it to the fallen corner's foot, off the walk to the door.)
function doorLog(ctx, cab) {
  const { B } = ctx, x = cab.cx1 + 2, z = cab.z + 2;
  set(ctx, x, cab.y + 1, z, B.oak_log);
  ctx.info.cabin.log = { x, y: cab.y + 1, z };
}

// A worn path from the door down to the lake shore (the prototype's walk).
function layPath(ctx, cab) {
  const { B, sea } = ctx, rand = ctx.rand(70), lake = ctx.L.lake;
  let px = cab.cx1 + 1, pz = cab.z;
  for (let s = 0; s < 90; s++) {
    const t = surfaceY(ctx, px, pz), id = get(ctx, px, t, pz);
    if (t <= sea + 1 || id === B.sand || id === B.water) break;
    if (id === B.grass || id === B.dirt) set(ctx, px, t, pz, B.path);
    ctx.reserved[pz * ctx.sx + px] = 1;
    const dx = lake.x - px, dz = lake.z - pz;
    if (Math.abs(dx) * (0.75 + rand() * 0.55) > Math.abs(dz)) px += Math.sign(dx); else pz += Math.sign(dz);
  }
}

// 3-4 small stone outcrops within 30 blocks of spawn, with coal and iron showing on their faces.
const BOULDER_SITES = [[8, 15], [-20, -8], [21, 9], [-6, 25], [25, -3], [-24, 12], [14, 22]];
const BOULDER_ORES = [['coal_ore', 'coal_ore', 'iron_ore'], ['coal_ore', 'iron_ore'], ['coal_ore', 'coal_ore'], ['iron_ore', 'coal_ore']];

function placeBoulders(ctx, cab) {
  const { B, sx, sea } = ctx, rand = ctx.rand(71), nB = ctx.noise(71);
  const spx = cab.x + YARD_FROM_CABIN.dx, spz = cab.z + YARD_FROM_CABIN.dz;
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

// The yard point: on the cabin yard south of the cabin, two clear blocks for the body, looking at the
// cabin. It is the island's spawn and the place the story first puts you (and wakes you).
export function placeYard(ctx) {
  const c = ctx.info.cabin, x = c.x + YARD_FROM_CABIN.dx, z = c.z + YARD_FROM_CABIN.dz;
  const g = ctx.world.topY(x, z);
  set(ctx, x, g + 1, z, 0);
  set(ctx, x, g + 2, z, 0);
  const px = x + 0.5, pz = z + 0.5, ax = c.x + 0.5, az = c.z + 0.5;
  // forward = (-sin yaw, 0, -cos yaw) must point at the cabin (yaw only orients the camera, not the world)
  const yaw = Math.atan2(-(ax - px), -(az - pz));
  return { x: px, y: g + 1, z: pz, yaw };
}
