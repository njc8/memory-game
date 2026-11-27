// World generation: one island remembered by a child, or the flat lawn multiplayer builds on.
// Pure JS (no three.js, no DOM).
//
// The geography is fixed (LAYOUT below) so every playthrough and every gallery visitor walks the same
// island; the seed only changes the detail: exact shapes, tree spots, cave paths, ore veins.
// Saves regenerate the world from the seed and replay edits on top, so generation is deterministic
// and engine-independent (see noise.js).
//
// Phases, each in its own module and each with its own random streams (changing one phase never
// reshuffles another):
//   terrain  heightmap, regions, the cabin yard, soil, stone, water
//   caves    spaghetti tunnels, caverns, entrance tunnels near spawn
//   ores     veins by depth, cliff-face coal and iron, diamonds in cave walls
//   places   the cabin, garden, path, boulders with ore, the yard point
//   story    the prologue: the desk and its paper, the lamp, the red flower by the door
//   plants   trees, pumpkins, flowers, tall grass
// The flat world (gen-flat.js) has its own phases: layers, pond, plants.
import { BLOCK } from './blocks.js';
import { makeNoise, mixSeed, rng } from './noise.js';
import { shapeTerrain, fillTerrain } from './gen-terrain.js';
import { carveCaves } from './gen-caves.js';
import { placeOres } from './gen-ores.js';
import { buildPlaces, placeYard } from './gen-places.js';
import { furnishPrologue, placeStorySpawn } from './gen-story.js';
import { growPlants } from './gen-plants.js';
import { FLAT, fillFlat, digPond, plantFlat, placeFlatSpawn } from './gen-flat.js';

// Offsets in blocks from the world centre; +x is east, -z is north.
export const LAYOUT = {
  meadow: { dx: 0, dz: 0, r: 22 },
  lake: { dx: 28, dz: -26, rx: 13, rz: 9 },
  forest: { dx: -34, dz: 28, r: 26 },
  grove: { dx: 36, dz: 30, r: 20 },
  highlands: { dx: -46, dz: -42, r: 40 },
  coastR: 108,
  cabin: { dx: 0, dz: -10 },
  sea: 26,          // the island's heights are shaped around this water level
};

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function createContext(world, seed) {
  const sx = world.sx, sz = world.sz, cx = Math.floor(sx / 2), cz = Math.floor(sz / 2);
  const B = {};
  for (const key in BLOCK) B[key] = BLOCK[key].id;
  const abs = o => Object.assign({}, o, { x: cx + o.dx, z: cz + o.dz });
  const L = { cx, cz, coastR: LAYOUT.coastR };
  for (const k of ['meadow', 'lake', 'forest', 'grove', 'highlands', 'cabin']) L[k] = abs(LAYOUT[k]);
  const noises = new Map();
  const n = sx * sz;
  return {
    world, seed, sx, sy: world.sy, sz, sea: world.sea, plane: sx * sz, data: world.data, B, L,
    // Seeded noise generator and random stream, each keyed by a salt so phases stay independent.
    noise(salt) { if (!noises.has(salt)) noises.set(salt, makeNoise(mixSeed(seed, salt))); return noises.get(salt); },
    rand(salt) { return rng(mixSeed(seed, 0x51ed + salt)); },
    hashSeed(salt) { return mixSeed(seed, 0x7a11 + salt) | 0; },
    H: new Int16Array(n),          // terrain height (top solid block of the base terrain) per column
    meadow: new Float32Array(n),   // region weights 0..1
    forest: new Float32Array(n),
    grove: new Float32Array(n),
    high: new Float32Array(n),     // highlands: 0 at the edge, 1 at the mountain heart
    land: new Float32Array(n),     // 1 on the island, 0 out at sea
    lakeD: new Float32Array(n),    // normalised distance from the lake centre (1 = water's edge)
    maxCarve: new Int16Array(n),   // caves may not carve above this y in the column
    reserved: new Uint8Array(n),   // 1 = keep clear of trees and flowers (cabin yard, path, posts, mouths)
    info: { mouths: [] },
  };
}

// generate(world, seed, { mode }) builds the world for a launch mode:
//   'story' (default): the island with the prologue in the cabin.
//     -> { spawn, notes: [], desk, cabin: {x0, z0, x1, z1}, flower, papers, yard, info }
//     spawn   {x, y, z, yaw, pitch} at the desk, facing it, looking a little down (also world.spawn)
//     desk    {x, y, z} the table the paper stands on
//     papers  [{x, y, z}] the paper stack blocks on the desk
//     cabin   the footprint, walls included, inclusive block coordinates
//     flower  {x, y, z} the red flower beside the doorstep
//     yard    {x, y, z, yaw} a wake point on the yard, looking at the cabin
//   'flat': the multiplayer lawn. -> { spawn, notes: [], info }
// Each mode sets world.sea to its water level (island 26, flat 30: the pond lies level with the grass).
// The generated world plants no written notes; players write their own on signs.
export function generate(world, seed, { mode = 'story' } = {}) {
  if (mode !== 'story' && mode !== 'flat') throw new Error('generate: unknown world mode ' + mode);
  const t0 = now();
  world.sea = mode === 'flat' ? FLAT.ground : LAYOUT.sea;
  const ctx = createContext(world, seed | 0);
  ctx.data.fill(0);
  const ms = {};
  const phase = (name, fn) => { const t = now(); fn(ctx); ms[name] = Math.round(now() - t); };
  const finish = (spawn, what) => {
    world.spawn = spawn;
    const total = Math.round(now() - t0);
    ctx.info.mode = mode;
    ctx.info.ms = total;
    ctx.info.phases = ms;
    // Read by tests, the smoke run and the story (game.world.genInfo); not part of the saved world.
    world.genInfo = ctx.info;
    if (typeof console !== 'undefined' && console.info) console.info('[gen] ' + what + ' generated in ' + total + ' ms', JSON.stringify(ms));
  };
  if (mode === 'flat') {
    phase('layers', fillFlat);
    phase('pond', digPond);
    phase('plants', plantFlat);
    phase('tops', () => world.recomputeTops());
    const spawn = placeFlatSpawn(ctx);
    finish(spawn, 'flat world');
    return { spawn, notes: [], info: ctx.info };
  }
  phase('shape', shapeTerrain);
  phase('fill', fillTerrain);
  phase('caves', carveCaves);
  phase('ores', placeOres);
  phase('places', buildPlaces);
  phase('story', furnishPrologue);
  phase('plants', growPlants);
  phase('tops', () => world.recomputeTops());
  const yard = placeYard(ctx);
  const spawn = placeStorySpawn(ctx);
  finish(spawn, 'island');
  const { desk, papers, cabin, flower } = ctx.info.story;
  return { spawn, notes: [], desk, cabin, flower, papers, yard, info: ctx.info };
}
