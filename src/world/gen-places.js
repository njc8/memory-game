// Places: the yard where the story puts you (open, level grass with room to build your own house: there is
// no cabin on the island any more, docs/STORY.md "Your own house"), its garden and the worn path to the
// lake, stone outcrops with ore near the yard, and the yard point looking over the yard (the island's
// spawn, where the story first puts you). The kid's old chest is set down in the yard last of all
// (gen-story.js placeOldChest), after the plants, so nothing it does reshuffles the island.
// ctx.info.cabin is the yard's middle {x, z, y} (gen-terrain.js levels the yard round it; the name is the
// old cabin's, and gen-terrain, gen-caves and gen-ores still read it as L.cabin).
// The generated world holds no lanterns and no written words but the kid's sign, and no torch near the yard.
import { clamp } from './noise.js';

// The yard point, as an offset from the yard's middle: 9 blocks south, 4 east, so the view from it looks
// north-west over the open yard to the kid's chest, the hay and the pumpkins.
export const YARD_FROM_CABIN = { dx: 4, dz: 9 };
// The yard's cleared pad round its middle (blocks): nothing above the grass, solid ground under it.
export const YARD_PAD = 5;

const set = (ctx, x, y, z, id) => ctx.world.setRaw(x, y, z, id);
const get = (ctx, x, y, z) => ctx.world.get(x, y, z);

// Highest non-air block in the column (structures and terrain; plants are not grown yet).
function groundY(ctx, x, z) {
  for (let y = ctx.sy - 1; y > 0; y--) if (get(ctx, x, y, z) !== 0) return y;
  return 0;
}
// The terrain surface: the highest block at or below the terrain height, ignoring anything built above it.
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
  const yard = clearYard(ctx);
  reserve(ctx, yard.x + YARD_FROM_CABIN.dx, yard.z + YARD_FROM_CABIN.dz, 1);
  buildGarden(ctx, yard);
  layPath(ctx, yard);
  placeBoulders(ctx, yard);
}

// The yard: a clear, solid pad of grass round its middle, nothing above it and solid ground under it, kept
// clear of trees and flowers within four blocks of the middle (the plants keep further off still).
function clearYard(ctx) {
  const { B } = ctx, c = ctx.info.cabin, hb = c.y, X = c.x, Z = c.z, r = YARD_PAD;
  for (let z = Z - r; z <= Z + r; z++) for (let x = X - r; x <= X + r; x++) {
    for (let y = hb + 1; y <= hb + 9; y++) set(ctx, x, y, z, 0);
    for (let y = hb - 3; y < hb; y++) if (get(ctx, x, y, z) === 0) set(ctx, x, y, z, B.dirt);
    if (get(ctx, x, hb, z) === 0) set(ctx, x, hb, z, B.grass);
  }
  reserve(ctx, X, Z, 4);
  // (the garden and the path keep the places they had beside the kid's cabin: cx0 .. cx1 is its old footprint)
  return { x: X, z: Z, y: hb, cx0: X - 2, cx1: X + 2, cz0: Z - 2, cz1: Z + 2 };
}

// Hay bales stacked at the yard's west side, and a small pumpkin plot beyond them.
function buildGarden(ctx, yard) {
  const { B } = ctx, hb = yard.y, wx = yard.cx0 - 1;
  set(ctx, wx, hb + 1, yard.cz1, B.hay_bale);
  set(ctx, wx, hb + 1, yard.cz1 - 1, B.hay_bale);
  set(ctx, wx, hb + 2, yard.cz1, B.hay_bale);
  const px = yard.cx0 - 4;
  for (let z = yard.z - 2; z <= yard.z; z++) for (let x = px; x <= px + 1; x++) set(ctx, x, hb, z, B.dirt);
  set(ctx, px + 1, hb + 1, yard.z - 2, B.pumpkin);
  set(ctx, px, hb + 1, yard.z - 1, B.pumpkin);
  set(ctx, px + 1, hb + 1, yard.z, B.pumpkin);
  reserve(ctx, px, yard.z - 1, 2);
}

// A worn path from the yard down to the lake shore (the prototype's walk).
function layPath(ctx, yard) {
  const { B, sea } = ctx, rand = ctx.rand(70), lake = ctx.L.lake;
  let px = yard.cx1 + 1, pz = yard.z;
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

function placeBoulders(ctx, yard) {
  const { B, sx, sea } = ctx, rand = ctx.rand(71), nB = ctx.noise(71);
  const spx = yard.x + YARD_FROM_CABIN.dx, spz = yard.z + YARD_FROM_CABIN.dz;
  const want = 3 + (rand() < 0.5 ? 1 : 0), placed = [];
  for (const [ox, oz] of BOULDER_SITES) {
    if (placed.length >= want) break;
    let site = null;
    for (let t = 0; t < 8 && !site; t++) {
      const x = spx + ox + Math.round(rand.range(-2, 2)), z = spz + oz + Math.round(rand.range(-2, 2));
      const d = Math.sqrt((x - spx) ** 2 + (z - spz) ** 2);
      if (d > 28 || d < 7 || Math.sqrt((x - yard.x) ** 2 + (z - yard.z) ** 2) < 12) continue;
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

// The yard point: on the yard, south of its middle, two clear blocks for the body, looking over the yard
// toward the kid's old chest (or the yard's middle, before there is one). It is the island's spawn and the
// place the story first puts you (and wakes you).
export function placeYard(ctx) {
  const c = ctx.info.cabin, x = c.x + YARD_FROM_CABIN.dx, z = c.z + YARD_FROM_CABIN.dz;
  const g = ctx.world.topY(x, z);
  set(ctx, x, g + 1, z, 0);
  set(ctx, x, g + 2, z, 0);
  const chest = ctx.info.story && ctx.info.story.oldChest;
  const px = x + 0.5, pz = z + 0.5, ax = (chest ? chest.x : c.x) + 0.5, az = (chest ? chest.z : c.z) + 0.5;
  // forward = (-sin yaw, 0, -cos yaw) must point at the chest (yaw only orients the camera, not the world)
  const yaw = Math.atan2(-(ax - px), -(az - pz));
  return { x: px, y: g + 1, z: pz, yaw };
}
