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
//   places   the cabin as the kid built it, garden, path, boulders with ore, the yard point
//   story    the cabin's room: the kid's chest under the window, a crafting table
//   mine     the kid's old mine off the cave mouth nearest the meadow (chapter 5), its doorway fallen in
//   meadow   the ending's desk spot: flat meadow grass with the lake in view
//   plants   trees, pumpkins, flowers, tall grass
//   ruin     eleven years of weather on the cabin and its yard: the old house chapter 3 repairs
// The flat world (gen-flat.js) has its own phases: layers, pond, plants.
import { BLOCK } from './blocks.js';
import { makeNoise, mixSeed, rng } from './noise.js';
import { shapeTerrain, fillTerrain } from './gen-terrain.js';
import { carveCaves } from './gen-caves.js';
import { placeOres } from './gen-ores.js';
import { buildPlaces, placeYard } from './gen-places.js';
import { furnishCabin, ruinHouse, storyChests, placeMeadowDesk } from './gen-story.js';
import { digMine, mineNote } from './gen-mine.js';
import { growPlants } from './gen-plants.js';
import { FLAT, fillFlat, digPond, plantFlat, placeFlatSpawn } from './gen-flat.js';
import { PARKOUR, buildParkour } from './gen-parkour.js';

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
//   'story' (default): the island; story mode itself begins in the office (src/office), not here.
//     -> { spawn, notes, cabin: {x0, z0, x1, z1}, house, chests, yard, mine, meadowDesk, info }
//     spawn   {x, y, z, yaw, pitch} the yard point, looking at the cabin (also world.spawn)
//     notes   [{x, y, z, text, by}]: one, the words on the sign in the kid's mine (main.js writes it
//             into world.notes)
//     cabin   the footprint, walls included, inclusive block coordinates
//     house   the cabin as the story finds it, the kid's old house in ruins (gen-story.js ruinHouse):
//               x0, z0, x1, z1      the same footprint
//               floorY              the height your feet are at on its floor
//               door {x, y, z}      the doorway's lower cell
//               chest {x, y, z}     the kid's chest
//               sketch [{x, y, z, id}]  the missing cells (air) and the block each one had; filled in,
//                                   the room is closed: four whole walls and the roof's lowest layer
//                                   whole over the room and the walls
//               inside {x0, y0, z0, x1, y1, z1}  the room's air, inclusive block coordinates
//     chests  [{x, y, z, items: [item keys], once: true}] what the story's chests hold: the house's
//             the kid's torch, the mine's the kid's diamond (main.js loads them into world.chests)
//     yard    {x, y, z, yaw} a wake point on the yard, looking at the cabin
//     mine    the kid's old mine (gen-mine.js), every position a block cell:
//               entrance {x, y, z}  the doorway cut in the cave wall, at feet height (y is the floor + 1)
//               rubble [{x, y, z}]  the two cobblestone blocks that fill the doorway (the entrance cell
//                                   and the one above); a wooden pickaxe breaks them
//               chest {x, y, z}     the chest in the room at the end
//               sign {x, y, z}      the sign beside the chest; world.notes holds its words
//               diamond {x, y, z}   the one diamond ore in the room's back wall (needs an iron pickaxe)
//               iron [{x, y, z}]    iron ore showing in the tunnel walls on the way
//               torches [{x, y, z}] the torches, from the doorway in
//               mouth {x, y, z}     the cave mouth it hangs off (y: the ground there)
//               route [{x, y, z}]   a walk on foot, cell by cell (feet cells): from the yard point
//                                   across the meadow, in at the mouth, through the doorway, to the
//                                   cell in front of the chest; every step is walkable both ways once
//                                   the rubble is out of the doorway
//               tunnel              the tunnel's length in cells
//     meadowDesk {x, y, z, yaw} the ending's desk: the cell it stands in (grass at y - 1, a flat pad
//             around it); forward = (-sin yaw, 0, -cos yaw) looks at the lake
//   'flat': the multiplayer lawn. -> { spawn, notes: [], info }
//   'parkour': the parkour course (gen-parkour.js). -> { spawn, notes, info, ...what buildParkour returns }
// Each mode sets world.sea to its water level (island 26, flat 30: the pond lies level with the grass).
// The only words the island is generated with are on the kid's sign; players write their own on signs.
export function generate(world, seed, { mode = 'story' } = {}) {
  if (mode !== 'story' && mode !== 'flat' && mode !== 'parkour') throw new Error('generate: unknown world mode ' + mode);
  const t0 = now();
  world.sea = mode === 'flat' ? FLAT.ground : mode === 'parkour' ? PARKOUR.sea : LAYOUT.sea;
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
  if (mode === 'parkour') {
    const out = buildParkour(ctx, phase) || {};
    phase('tops', () => world.recomputeTops());
    finish(out.spawn, 'parkour course');
    return { notes: [], ...out, info: ctx.info };
  }
  phase('shape', shapeTerrain);
  phase('fill', fillTerrain);
  phase('caves', carveCaves);
  phase('ores', placeOres);
  phase('places', buildPlaces);
  phase('story', furnishCabin);
  phase('mine', digMine);
  phase('meadow', placeMeadowDesk);
  phase('plants', growPlants);
  phase('ruin', ruinHouse);
  phase('tops', () => world.recomputeTops());
  const yard = placeYard(ctx);
  const spawn = { ...yard, pitch: 0 };
  finish(spawn, 'island');
  const { cabin, house, mine, meadowDesk } = ctx.info.story;
  const notes = mine ? [mineNote(mine)] : [];
  return { spawn, notes, cabin, house, chests: storyChests(house, mine), yard, mine, meadowDesk, info: ctx.info };
}
