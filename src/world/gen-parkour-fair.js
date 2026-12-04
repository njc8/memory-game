// The winter fair, a parkour level (src/parkour/levels.js): gen-parkour-levels.js calls build(ctx, phase) for
// ?mode=parkour&level=fair. The course is laid with the course kit (parkour-kit.js), as every level's is.
//
// A fair on a frozen lake at dusk, the way you remember one from when you were small: lanterns glowing in the
// cold, striped stalls, a bouncy castle, toy boxes with jacks, a carousel, a helter-skelter, swing boats, and
// over it all the big wheel on its snowy hill, which you ride to the trophy at the top. Hard: jumps run near the
// smallest margins the tests allow, landings are often one block, a post's top or ice, and the moving parts
// want timing. Nine sections, then the summit:
//   1 lake      ice floes on piles north across the lake, then a twelve-block ice runway and a jump only an ice
//               run makes (a stone runway that long leaves too little time to press Space)
//   2 stalls    along the market huts' counters and crates: two neos round the huts' walls, two head-hitters
//               under awning beams, then up a pile of crates
//   3 castle    the bouncy castle: bounce off a cushion up onto a turret, along the cushioned wall top to the next,
//               drop into the courtyard and bounce across it, and off a cushion column up to the bunting
//   4 bunting   thin poles of different heights with bunting strung between them below their tops
//   5 boxes     the jack-in-the-boxes: a plank walk with heads punching across it, a jack that lifts you three
//               blocks, and heads that punch out of a box to bridge a gap for a moment
//   6 carousel  ride a horse half way round and jump off
//   7 slide     narrow ice steps up the outside of the helter-skelter, with an ice run and a sprint off it
//   8 swings    two swing boats that swing toward each other: board, hop across, step off
//   9 wheel     board a car of the big wheel at the bottom, ride it up, step off at the top onto the bridge to
//               the trophy on its tower
// The course is fixed: every stone comes from the numbers below, never from the seed, and so does the land (its
// lumps come from noise with a fixed seed). The seed (config.parkour.seed) only scatters the pines, the snowmen
// and the frozen-in boats round the shore, which keep off the course (and the course is cleared round every stone
// and along every jump anyway).
import { createCourseKit, islandTerrain } from './parkour-kit.js';
import { makeNoise, hash2 } from './noise.js';

export const SEA = 20;
export const SECTIONS = [
  { n: 1, key: 'lake', name: 'The frozen lake' },
  { n: 2, key: 'stalls', name: 'The stalls' },
  { n: 3, key: 'castle', name: 'The bouncy castle' },
  { n: 4, key: 'bunting', name: 'The bunting' },
  { n: 5, key: 'boxes', name: 'The jack-in-the-boxes' },
  { n: 6, key: 'carousel', name: 'The carousel' },
  { n: 7, key: 'slide', name: 'The ice slide' },
  { n: 8, key: 'swings', name: 'The swing boats' },
  { n: 9, key: 'wheel', name: 'The big wheel' },
];

const G = 21;                 // the lake's ice and the snowy banks: feet stand at 22 (the course's ground)
const ISLAND_R = 52;
const LAKE = { x: 2, z: 2, rx: 31, rz: 28 };
// The hill the big wheel stands on: a snowy table at HILL.top over the north shore, with a notch cut out of its
// south-west corner for the swing boats to swing over.
const HILL = { top: 42, x0: -12, x1: 21, z0: -50, z1: -31, notchX: -2, notchZ: -37 };
const SHAPE_SEED = 0xfa17;
// The big wheel: its cars ride a circle of radius r round the hub in the plane z0..z1, the frame stands behind
// them (north); a car's top is at `bottom` at the bottom of its turn and bottom + 2r at the top.
const WH = { x: 0, z0: -36, z1: -34, r: 10, period: 36, cars: 8, bottom: 48 };
const HUB = { x: WH.x, y: WH.bottom - 0.25 + WH.r };
const TOP = WH.bottom + 2 * WH.r;           // the summit
const CA = { x: -18, z: -17, r: 4, period: 12, top: 42, n: 6 };    // the carousel
const HS = { x0: -22, x1: -18, z0: -34, z1: -30, top: 55 };       // the helter-skelter's tower

export function build(ctx, phase) {
  let course = null;
  phase('island', c => islandTerrain(c, { floor: G, sea: SEA, r: ISLAND_R, salt: 305, cover: c.B.snow }));
  phase('land', c => shapeLand(c));
  phase('course', c => { course = layCourse(c); });
  const s = course.checkpoints[0];
  return { spawn: { x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: -0.12 }, course };
}

// ---------------------------------------------------------------- the land
const inLake = (x, z, n) => Math.hypot((x + 0.5 - LAKE.x) / LAKE.rx, (z + 0.5 - LAKE.z) / LAKE.rz) + 0.05 * n.n2(x / 7, z / 7) < 1;
function hillHeight(x, z, n) {
  const px = x + 0.5, pz = z + 0.5;
  // a rounded table, its rim wandering in and out
  const RC = 6, qx = Math.max(HILL.x0 + RC - px, 0, px - (HILL.x1 - RC)), qz = Math.max(HILL.z0 + RC - pz, 0, pz - (HILL.z1 - RC));
  let d = Math.hypot(qx, qz) - RC + 1.6 * n.n2(px / 6 + 9, pz / 6) + 0.7 * n.n2(px / 2.3, pz / 2.3);
  if (px < HILL.notchX && pz > HILL.notchZ) d = Math.max(d, Math.min(HILL.notchX - px, pz - HILL.notchZ));
  if (d <= 0) return HILL.top;
  // terraces two blocks high: steep under the rim, easing out lower down
  const fall = d < 3 ? d * 4 : 12 + (d - 3) * 2.6;
  const h = HILL.top - fall + 1.3 * n.n2(px / 4 + 3, pz / 4);
  return h <= G + 1 ? G : 2 * Math.floor(h / 2);
}

// The lake's ice and the hill, straight into the world's data (the island is already snow over soil and stone).
function shapeLand(ctx) {
  const { B, sx, plane, data } = ctx, { cx, cz } = ctx.L;
  const n = makeNoise(SHAPE_SEED);
  const R = ISLAND_R + 4;
  for (let z = -R; z <= R; z++) for (let x = -R; x <= R; x++) {
    const i = (cz + z) * sx + cx + x;
    if (ctx.H[i] !== G) continue;
    if (inLake(x, z, n)) { for (let y = G - 3; y <= G; y++) data[y * plane + i] = B.ice; ctx.meadow[i] = 0; continue; }
    const h = hillHeight(x, z, n);
    if (h > G) {
      for (let y = G - 3; y < h; y++) data[y * plane + i] = y >= h - 3 ? B.snow : hash2(x, z * 7 + y, 9) < 0.2 ? B.cobblestone : B.stone;
      data[h * plane + i] = B.snow;
      ctx.H[i] = h;
    }
  }
}

// ---------------------------------------------------------------- the course and the fair
function layCourse(ctx) {
  const { B } = ctx;
  const kit = createCourseKit(ctx, { floor: G, sea: SEA });
  const { put, stone, pad } = kit;
  // put: the course's own blocks, placed after the sky is cleared (they always stand); deco: scenery, placed now,
  // so the clearing cuts whatever of it is in the way of a jump (`cut` counts what it cut: kept at nothing)
  const fill = (x0, y0, z0, x1, y1, z1, id) => { for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) put(x, y, z, id); };
  const decor = [];
  const deco = (x, y, z, id) => { kit.set(x, y, z, id); decor.push(x, y, z); };
  const decoFill = (x0, y0, z0, x1, y1, z1, id) => { for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) deco(x, y, z, id); };
  const piles = (x0, z0, x1, z1, y1, id = B.pine_log) => { for (const [x, z] of [[x0, z0], [x1, z1], [x0, z1], [x1, z0]]) fill(x, G + 1, z, x, y1, z, id); };
  const lamp = (x, z, top, y0 = kit.groundAt(x, z) + 1) => { decoFill(x, y0, z, x, top - 1, z, B.pine_log); deco(x, top, z, B.lantern); };
  // stripes: two colours a layer (or two) at a time, the fair's paint
  const band = (y, a, b, k = 1) => (Math.floor(y / k) % 2 ? a : b);
  // a checkpoint pad on a striped column, its lantern post a lamp post standing up from the ground beside it
  const padOn = (x0, z0, x1, z1, top, post, a, b, o = {}) => {
    const s = pad(x0, z0, x1, z1, top, post, { ...o, hold: 'float' });
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) for (let y = kit.groundAt(x, z) + 1; y < top - 1; y++) put(x, y, z, band(y, a, b, 2));
    for (let y = kit.groundAt(post[0], post[1]) + 1; y < top - 1; y++) put(post[0], y, post[1], B.pine_log);
    return s;
  };
  const pennants = [];
  // a line of bunting: small flags from (x0, y0, z0) to (x1, y1, z1), sagging in the middle (decoration that moves
  // nowhere and stops nobody: a mover drawn small, solid: false)
  const FLAGS = [B.wool_red, B.wool_yellow, B.wool_blue, B.wool_white, B.wool_green, B.wool_pink];
  const bunting = (x0, y0, z0, x1, y1, z1, sag = 0.7, every = 0.55) => {
    const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(2, Math.round(L / every));
    for (let k = 1; k < n; k++) {
      const t = k / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, y = y0 + (y1 - y0) * t - sag * 4 * t * (1 - t);
      pennants.push({ x, y, z, id: FLAGS[(pennants.length) % FLAGS.length] });
    }
  };

  // ======== 1 the frozen lake: ice floes on piles north across the lake, then a long ice runway and a jump
  // only an ice run makes
  kit.section(1);
  pad(0, 41, 1, 42, 26, [2, 42], { move: 'start', hold: 'column' });
  const floe = (x0, z0, x1, z1, top, o = {}) => { const s = stone(x0, z0, x1, z1, top, B.ice, o); piles(x0, z0, x1, z1, top - 2); return s; };
  stone(0, 36, 1, 37, 26, B.snow, { move: 'sprint', under: B.ice }); piles(0, 36, 1, 37, 24);
  floe(1, 33, 1, 34, 27);
  floe(1, 30, 1, 31, 28);
  floe(1, 17, 1, 28, 29);                                                    // the runway, 12 long
  for (let z = 20; z <= 26; z += 3) fill(1, G + 1, z, 1, 27, z, B.pine_log);
  // five blocks over and two down: from a run on ice, not from stone (tests: the margin only an ice run leaves)
  stone(0, 9, 1, 11, 27, B.snow, { move: 'sprint', under: B.oak_planks }); piles(0, 9, 1, 11, 25);
  // the start: a little jetty off the south bank, lanterns along the runway
  decoFill(-1, G + 1, 43, 2, G + 1, 46, B.oak_planks);
  for (const [x, z] of [[-1, 44], [2, 44], [-1, 46], [2, 46]]) lamp(x, z, G + 3, G + 2);
  for (const z of [18, 22, 26]) { lamp(-1, z, 30); lamp(3, z, 30); }
  lamp(-1, 32, 28); lamp(3, 36, 27); lamp(-2, 13, 28); lamp(3, 7, 28);

  // ======== 2 the stalls: market huts on the ice, their counters, crates and barrels
  kit.section(2);
  padOn(3, 10, 4, 11, 28, [3, 12], B.wool_red, B.wool_white);
  // a hut: plank walls on log corners, a striped roof (two colours, stripe by stripe across it)
  const hut = (x0, z0, x1, z1, roofY, a, b, open = null, eaveW = 1) => {
    for (let y = G + 1; y < roofY; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const edge = x === x0 || x === x1 || z === z0 || z === z1;
      if (!edge) continue;
      const corner = (x === x0 || x === x1) && (z === z0 || z === z1);
      if (open && open(x, y, z)) continue;
      put(x, y, z, corner ? B.pine_log : y === G + 1 || y === roofY - 1 ? B.pine_planks : y % 3 === 0 ? B.wool_white : B.oak_planks);
    }
    for (let z = z0 - 1; z <= z1 + 1; z++) for (let x = x0 - eaveW; x <= x1 + 1; x++) put(x, roofY, z, (x - x0 + 8) % 2 ? a : b);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) put(x, roofY + 1, z, (x - x0 + 8) % 2 ? a : b);
  };
  // hut A, a stall open to the south over its counter and open to the west (the counter runs out past it, in clear
  // view from the pad); its east wall runs out to the counter's line (the first neo)
  hut(9, 4, 12, 9, 32, B.wool_red, B.wool_white, (x, y, z) => (y >= 28 && z === 9 && x < 12) || (y > G + 1 && x === 9 && z > 4), 0);
  stone(8, 10, 11, 10, 28, B.wool_yellow, { move: 'sprint', hold: 'stack' });    // hut A's counter, a yellow cloth on it
  fill(8, G + 1, 10, 11, 26, 10, B.wool_red);
  fill(12, 28, 5, 12, 31, 10, B.pine_planks);                                     // the wall the neo rounds
  stone(14, 11, 14, 11, 28, B.chest, { move: 'sprint', via: [[12.5, 11.9]] });
  // hut B: shut, its awning let down to a beam three over the crates in front of it (the first head-hitter)
  hut(13, 4, 17, 10, 32, B.wool_blue, B.wool_white);
  stone(16, 12, 16, 12, 28, B.chest);
  stone(18, 12, 18, 12, 28, B.chest);
  for (const x of [14, 16, 18]) fill(x, G + 1, x === 14 ? 11 : 12, x, 27, x === 14 ? 11 : 12, B.oak_log);
  fill(15, 31, 11, 19, 31, 12, B.wool_blue); fill(15, 31, 12, 19, 31, 12, B.wool_white);
  // hut C faces west over its counter; its north wall runs out past the counter (the second neo)
  hut(22, 8, 26, 13, 32, B.wool_green, B.wool_white);
  stone(20, 9, 20, 12, 28, B.oak_planks, { hold: 'stack' });
  fill(20, G + 1, 9, 20, 26, 12, B.wool_green); fill(21, G + 1, 9, 21, 26, 12, B.pine_planks); fill(20, 27, 9, 21, 27, 12, B.oak_planks);
  fill(20, 28, 8, 26, 31, 8, B.pine_planks);
  stone(19, 6, 19, 6, 28, B.hay_bale, { move: 'sprint', via: [[19.1, 8.5]] });
  // hut D: shut, its awning a beam over the hay bales (the second head-hitter)
  hut(20, 1, 25, 6, 32, B.wool_yellow, B.wool_red);
  stone(19, 4, 19, 4, 28, B.hay_bale);
  stone(19, 2, 19, 2, 28, B.hay_bale);
  for (const z of [2, 4, 6]) fill(19, G + 1, z, 19, 27, z, B.oak_log);
  fill(18, 31, 1, 19, 31, 5, B.wool_yellow); fill(19, 31, 2, 19, 31, 4, B.wool_red);
  // a pile of crates and pumpkins up to the castle
  const crate = (x0, z0, x1, z1, top, id) => { stone(x0, z0, x1, z1, top, id); for (let y = top - 2; y > G; y--) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) put(x, y, z, (y + x + z) % 3 === 0 ? B.chest : (y + x) % 3 === 1 ? B.oak_planks : B.hay_bale); };
  crate(19, -1, 20, 0, 28, B.oak_planks);
  crate(22, -2, 22, -2, 29, B.pumpkin);
  crate(24, -4, 25, -4, 30, B.oak_planks);
  crate(28, -6, 28, -6, 30, B.hay_bale);
  crate(30, -8, 30, -8, 31, B.pumpkin);
  // lanterns on the huts' corners and torches on their roofs' ridges
  for (const [x, z] of [[6, 3], [12, 3], [17, 2], [27, 14], [27, 7], [26, 0]]) lamp(x, z, 31);
  for (const [x, z] of [[9, 7], [16, 7], [23, 10], [23, 3]]) deco(x, 34, z, B.torch);

  // ======== 3 the bouncy castle: pink cushions you bounce off (Shift lands softly), wool turrets to land on
  kit.section(3);
  padOn(32, -9, 33, -8, 32, [34, -8], B.wool_yellow, B.wool_red);
  const C3 = { x0: 23, x1: 34, z0: -27, z1: -14, floor: 31 };                    // its courtyard's cushion at y 31
  fill(C3.x0, C3.floor - 2, C3.z0, C3.x1, C3.floor - 2, C3.z1, B.oak_planks);    // the stage
  fill(C3.x0, C3.floor - 1, C3.z0, C3.x1, C3.floor, C3.z1, B.bounce);
  for (let z = C3.z0; z <= C3.z1; z += 3) for (let x = C3.x0; x <= C3.x1; x += 3) fill(x, G + 1, z, x, C3.floor - 3, z, B.pine_log);
  for (const [x, z] of [[C3.x1, C3.z0], [C3.x0, C3.z1], [C3.x1, C3.z1]]) fill(x, G + 1, z, x, C3.floor - 3, z, B.pine_log);
  fill(32, G + 1, -11, 32, 31, -11, B.pine_log); fill(33, G + 1, -11, 33, 31, -11, B.pine_log);
  fill(32, 32, -11, 33, 32, -11, B.bounce);                                       // the front step: a cushion on stilts
  const turret = (x0, z0, top, a, b) => { for (let y = C3.floor + 1; y < top; y++) fill(x0, y, z0, x0 + 2, y, z0 + 2, band(y, a, b)); };
  turret(32, -16, 34, B.wool_yellow, B.wool_red);                                  // SE
  turret(32, -27, 36, B.wool_red, B.wool_white);                                   // NE
  turret(23, -27, 35, B.wool_blue, B.wool_yellow);                                 // NW
  turret(23, -16, 37, B.wool_green, B.wool_white);                                 // SW, the tall one with the flag
  fill(33, 32, -24, 34, 34, -18, B.bounce);                                       // the east wall, cushions on top (35)
  fill(26, 32, -27, 31, 33, -27, B.bounce);                                       // the north wall
  fill(23, 32, -24, 24, 33, -17, B.bounce);                                       // the west wall
  fill(26, 32, -14, 28, 33, -14, B.bounce); fill(31, 32, -14, 31, 33, -14, B.bounce); fill(29, 33, -14, 30, 33, -14, B.bounce);  // the south wall, a gate
  for (const [x, z] of [[26, -14], [28, -14], [31, -14], [23, -23], [23, -21], [23, -19], [23, -17]]) put(x, 34, z, B.bounce);   // its cushions' bumps
  stone(32, -16, 34, -15, 34, B.wool_yellow, { via: [[32.9, -10.5]] });
  stone(32, -27, 34, -25, 36, B.wool_red, { via: [[34, -19.5], [34, -22.5]] });
  stone(23, -27, 25, -25, 35, B.wool_blue, { via: [[29.5, -25]] });
  fill(21, G + 1, -26, 21, 35, -26, B.bounce);                                    // a cushion column outside the NW turret
  // a flag on the SE turret you bounce up onto, the SW turret's cap and flag, lanterns on the turrets' outer corners
  deco(34, 33, -13, B.wool_yellow); deco(34, 32, -13, B.wool_red);
  decoFill(35, G + 1, -13, 35, 38, -13, B.pine_log); deco(36, 38, -13, B.wool_yellow); deco(36, 37, -13, B.wool_red); deco(37, 38, -13, B.wool_red);
  for (const [x, z] of [[23, -16], [25, -16], [23, -14], [25, -14]]) deco(x, 37, z, B.wool_white);
  decoFill(24, 37, -15, 24, 41, -15, B.pine_log); deco(25, 41, -15, B.wool_red); deco(25, 40, -15, B.wool_red); deco(26, 41, -15, B.wool_red);
  for (const [x, z, y] of [[35, -14, 34], [35, -27, 36], [22, -27, 35], [22, -14, 37], [35, -21, 35], [22, -21, 34]]) deco(x, y, z, B.lantern);

  // ======== 4 the bunting: poles of different heights with flags strung between them
  kit.section(4);
  padOn(18, -27, 19, -26, 37, [18, -28], B.wool_red, B.wool_white, { via: [[21.5, -25.5]] });
  const POLES = [[15, -25, 37], [13, -23, 37], [11, -21, 37], [10, -20, 36], [8, -18, 36, 'm'], [6, -16, 37], [4, -18, 37], [6, -20, 37], [8, -22, 37], [6, -24, 37], [4, -22, 37], [2, -24, 36, 0.5]];
  const maypole = (x, z, top) => { stone(x, z, x, z, top, B.wool_white, { hold: 'column', base: B.wool_red }); for (let y = G + 1; y < top - 1; y++) put(x, y, z, band(y, B.wool_red, B.wool_white)); };
  const poleTops = [], caps = [];
  for (const p of POLES) {
    const [x, z, top, kind] = p;
    if (kind === 'm') { maypole(x, z, top); poleTops.push([x + 0.5, top - 1, z + 0.5]); continue; }
    const pw = kind || 0.4;
    kit.postStone(x, z, top, { w: pw, block: B.birch_log, floor: kit.groundAt(x, z) });
    caps.push([x, z, top, pw]);
    poleTops.push([x + 0.5, top, z + 0.5]);
  }
  // the flags hang two below the poles' tops, from pole to pole, out of every jump's way
  poleTops.unshift([19, 36, -26]);
  for (let k = 1; k < poleTops.length; k++) {
    const [ax, ay, az] = poleTops[k - 1], [bx, by, bz] = poleTops[k];
    bunting(ax, ay - 2, az, bx, by - 2, bz, 0.5, 0.42);
  }

  // ======== 5 the jack-in-the-boxes: heads that punch out of toy boxes
  kit.section(5);
  const head = (id, box, to, rest, out, travel, phase, look, solid = true) => kit.mover(id, box, { kind: 'piston', to, rest, out, travel }, { phase, solid, look: { block: look } });
  // a toy block tower: stacked blocks two high, in two colours
  const toy = (x0, z0, x1, z1, top, a, b, from = G + 1) => {
    for (let y = from; y < top; y++) fill(x0, y, z0, x1, y, z1, (Math.floor((y - from) / 2) % 2 ? a : b));
  };
  // (c) the pusher run: a plank walk with two heads punching across it from the toy boxes to the north, a wave
  head('pusher-1', { x0: -1, y0: 38, z0: -28, x1: 0, y1: 40, z1: -27 }, { x: 0, y: 0, z: 1 }, 2.2, 0.5, 0.15, 0.5, B.wool_red);
  head('pusher-2', { x0: -2, y0: 38, z0: -28, x1: -1, y1: 40, z1: -27 }, { x: 0, y: 0, z: 1 }, 2.2, 0.5, 0.15, 0.1, B.wool_blue);
  head('pusher-1-arm', { x0: -0.75, y0: 38.7, z0: -29, x1: -0.25, y1: 39.3, z1: -28 }, { x: 0, y: 0, z: 1 }, 2.2, 0.5, 0.15, 0.5, B.iron_block, false);
  head('pusher-2-arm', { x0: -1.75, y0: 38.7, z0: -29, x1: -1.25, y1: 39.3, z1: -28 }, { x: 0, y: 0, z: 1 }, 2.2, 0.5, 0.15, 0.1, B.iron_block, false);
  toy(-5, -30, 0, -29, 41, B.wool_yellow, B.wool_purple, kit.groundAt(-2, -30) + 1);
  for (const x of [-5, -4, -3, 0]) toy(x, -28, x, -28, 41, B.wool_yellow, B.wool_purple, 37);
  fill(-5, 37, -28, 0, 37, -28, B.wool_purple);
  padOn(1, -27, 2, -26, 37, [3, -27], B.wool_blue, B.wool_yellow, { wait: { mover: 'pusher-1', from: 0.1, to: 0.9 } });
  stone(-2, -27, 0, -27, 38, B.oak_planks, { move: 'walk' });
  // (a) the jack lift: stand on the head and it punches you up three blocks to the ledge
  stone(-7, -27, -7, -27, 37, B.wool_green, { move: 'sprint', wait: { mover: 'lift', from: 0.0, to: 1.2 } });
  toy(-7, -27, -7, -27, 36, B.wool_green, B.wool_blue);
  head('lift', { x0: -10, y0: 37, z0: -28, x1: -8, y1: 38, z1: -26 }, { x: 0, y: 3, z: 0 }, 2.4, 2.2, 0.25, 0, B.pumpkin);
  head('lift-spring', { x0: -9.4, y0: 34, z0: -27.4, x1: -8.6, y1: 37, z1: -26.6 }, { x: 0, y: 3, z: 0 }, 2.4, 2.2, 0.25, 0, B.iron_block, false);
  toy(-10, -28, -9, -27, 37, B.wool_red, B.wool_yellow);
  fill(-10, 37, -29, -9, 38, -29, B.wool_yellow);                                 // the box's lid, flung open
  kit.ride('lift', { wait: { mover: 'lift', from: 2.75, to: 4.0 } });
  // (b) the piston bridge: two heads punch out of the box to the west and span the gap for a moment
  head('bridge-1', { x0: -14, y0: 40, z0: -26, x1: -12, y1: 41, z1: -24 }, { x: 2, y: 0, z: 0 }, 2.0, 2.6, 0.2, 0, B.wool_purple);
  head('bridge-2', { x0: -14, y0: 40, z0: -24, x1: -12, y1: 41, z1: -22 }, { x: 2, y: 0, z: 0 }, 2.0, 2.6, 0.2, 0, B.wool_yellow);
  toy(-16, -26, -15, -23, 44, B.wool_blue, B.wool_pink, kit.groundAt(-16, -26) + 1);
  toy(-14, -26, -13, -23, 40, B.wool_blue, B.wool_pink);
  fill(-14, 41, -26, -13, 43, -23, B.wool_pink);
  stone(-12, -28, -11, -27, 41, B.wool_blue, { move: 'walk', wait: { mover: 'bridge-1', from: 2.3, to: 2.9 } });
  toy(-12, -28, -11, -27, 40, B.wool_blue, B.wool_red);
  kit.ride('bridge-1', { move: 'walk' });
  kit.ride('bridge-2', { move: 'walk' });
  stone(-12, -22, -11, -21, 41, B.wool_red, { move: 'walk' });
  toy(-12, -22, -11, -21, 40, B.wool_red, B.wool_green);
  for (const [x, z, y] of [[3, -29, 39], [-8, -29, 39], [-13, -29, 42], [-10, -21, 42]]) lamp(x, z, y);

  // ======== 6 the carousel: six horses round a pole under a striped canopy; ride half way round
  kit.section(6);
  const HORSE = [B.wool_white, B.gold_block, B.wool_pink, B.wool_white, B.gold_block, B.wool_pink];
  for (let k = 0; k < CA.n; k++) {
    const cells = [];
    for (const [x, z] of [[0, 0], [1, 0], [0, 1], [1, 1]]) cells.push({ x, y: 0, z, id: (x + z) % 2 ? HORSE[k] : B.wool_red });
    const at = { phase: k * CA.period / CA.n, period: CA.period };
    kit.mover('horse-' + k, { x0: CA.x - 1, y0: CA.top - 1, z0: CA.z - CA.r - 1, x1: CA.x + 1, y1: CA.top, z1: CA.z - CA.r + 1 },
      { kind: 'circle', r: CA.r, axis: 'y' }, { ...at, look: { cells } });
    kit.mover('horse-' + k + '-pole', { x0: CA.x - 0.08, y0: CA.top, z0: CA.z - CA.r - 0.95, x1: CA.x + 0.08, y1: CA.top + 4, z1: CA.z - CA.r - 0.79 },
      { kind: 'circle', r: CA.r, axis: 'y' }, { ...at, solid: false, look: { block: B.gold_block } });
  }
  padOn(-12, -19, -11, -18, 42, [-10, -18], B.wool_red, B.wool_white, { wait: { mover: 'horse-0', from: 0.4, to: 1.4 } });
  kit.ride('horse-0', { wait: { mover: 'horse-0', from: 7.6, to: 9.4 } });
  stone(-26, -18, -25, -17, 43, B.wool_yellow, { hold: 'column', base: B.wool_white });
  for (let y = G + 1; y < 42; y++) fill(-26, y, -18, -25, y, -17, band(y, B.wool_yellow, B.wool_white, 2));
  for (let y = G + 1; y <= CA.top + 6; y++) fill(-19, y, -18, -18, y, -17, band(y, B.wool_red, B.wool_white, 2));   // the pole
  for (let z = -24; z <= -10; z++) for (let x = -25; x <= -11; x++) {
    const d = Math.hypot(x + 0.5 - CA.x, z + 0.5 - CA.z), a = Math.atan2(z + 0.5 - CA.z, x + 0.5 - CA.x);
    const stripe = Math.floor(a / (Math.PI / 6) + 12) % 2 ? B.wool_red : B.wool_white;
    if (d < 6.6) put(x, CA.top + 4, z, stripe);
    if (d < 4.6) put(x, CA.top + 5, z, stripe);
    if (d < 2.6) put(x, CA.top + 6, z, stripe);
    if (d < 6.6 && d > 5.6 && Math.floor(a / (Math.PI / 12) + 24) % 2 && Math.abs(x + 11.5) + Math.abs(z + 18.5) > 2.5 && Math.abs(x + 25.5) + Math.abs(z + 17.5) > 2.5) deco(x, CA.top + 3, z, B.lantern);
    if (d < 3.2 && d > 1.4) deco(x, G + 1, z, B.stone_bricks);                       // the plinth round the pole's foot
  }
  deco(-19, CA.top + 7, -18, B.gold_block); deco(-19, CA.top + 8, -18, B.lantern);

  // ======== 7 the ice slide: narrow ice steps up the outside of the helter-skelter
  kit.section(7);
  for (let y = G + 1; y <= HS.top; y++) for (let z = HS.z0; z <= HS.z1; z++) for (let x = HS.x0; x <= HS.x1; x++) {
    const corner = (x === HS.x0 || x === HS.x1) && (z === HS.z0 || z === HS.z1);
    if (!corner) put(x, y, z, band(y, B.wool_red, B.wool_white, 2));
  }
  for (let k = 0; k < 5; k++) for (let z = HS.z0 + k; z <= HS.z1 - k; z++) for (let x = HS.x0 + k; x <= HS.x1 - k; x++) put(x, HS.top + 1 + k, z, (x + z + k) % 2 ? B.wool_red : B.wool_yellow);
  put(-20, HS.top + 6, -32, B.pine_log); put(-20, HS.top + 7, -32, B.pine_log); put(-19, HS.top + 7, -32, B.wool_blue);
  padOn(-26, -21, -25, -20, 44, [-27, -20], B.wool_yellow, B.wool_white);
  const ice = (x0, z0, x1, z1, top, o = {}) => {
    const s = stone(x0, z0, x1, z1, top, B.ice, o);
    for (let y = top - 2; y > G; y--) put(x0, y, z0, band(y, B.wool_red, B.wool_white, 2));
    return s;
  };
  // a wooden ledge one block across on a striped pole
  const ledge = (x, z, top) => { const s = stone(x, z, x, z, top, B.oak_planks); for (let y = top - 2; y > G; y--) put(x, y, z, band(y, B.wool_red, B.wool_white, 2)); return s; };
  ice(-25, -24, -25, -23, 45);
  ice(-26, -32, -26, -27, 45);                                                     // an ice run up the west side
  for (let y = G + 1; y < 44; y++) put(-26, y, -28, band(y, B.wool_red, B.wool_white, 2));
  stone(-26, -38, -25, -37, 44, B.oak_planks, { move: 'sprint' });
  for (let y = G + 1; y < 43; y++) put(-26, y, -38, band(y, B.wool_red, B.wool_white, 2));
  // then up the north side, zig-zag: an ice strip, a ledge two rows over and one up, and so on
  ice(-23, -39, -21, -39, 45);
  ledge(-19, -37, 46);
  ice(-17, -39, -15, -39, 47);
  ledge(-13, -37, 48);
  ledge(-16, -36, 48);
  for (const [x, z, y] of [[-23, -29, 46], [-23, -35, 47], [-18, -35, 49], [-17, -29, 50]]) deco(x, y, z, B.lantern);

  // ======== 8 the swing boats: two boats swing toward each other between the slide and the big wheel's hill
  kit.section(8);
  const BOAT = { y: 47, z0: -33, z1: -31, hold: 1.6, travel: 1.4, beam: 54 };
  const boat = (id, x0, dx, a) => {
    const cells = [];
    for (let x = 0; x < 3; x++) for (let z = 0; z < 2; z++) cells.push({ x, y: 0, z, id: x === 1 ? B.oak_planks : a });
    const path = { kind: 'line', to: { x: dx, y: 1, z: 0 }, hold: BOAT.hold, travel: BOAT.travel };
    kit.mover(id, { x0, y0: BOAT.y, z0: BOAT.z0, x1: x0 + 3, y1: BOAT.y + 1, z1: BOAT.z1 }, path, { look: { cells } });
    for (const [rx, rz] of [[0.1, 0.1], [2.75, 0.1], [0.1, 1.75], [2.75, 1.75]]) {
      kit.mover(id + '-rope-' + rx + '-' + rz, { x0: x0 + rx, y0: BOAT.y + 1, z0: BOAT.z0 + rz, x1: x0 + rx + 0.15, y1: BOAT.beam - 0.5, z1: BOAT.z0 + rz + 0.15 }, path,
        { solid: false, look: { block: B.oak_planks } });
    }
  };
  boat('boat-a', -14, 3, B.wool_blue);
  boat('boat-b', -4, -3, B.wool_red);
  padOn(-17, -33, -16, -32, 48, [-17, -31], B.wool_red, B.wool_white, { wait: { mover: 'boat-a', from: 5.3, to: 1.2 } });
  kit.ride('boat-a', { wait: { mover: 'boat-a', from: 2.6, to: 3.9 } });
  kit.ride('boat-b', { wait: { mover: 'boat-b', from: 5.6, to: 0.9 } });
  fill(-17, BOAT.beam, -32, 2, BOAT.beam, -32, B.pine_log);                         // the beam the boats hang from
  fill(2, kit.groundAt(2, -32) + 1, -32, 2, BOAT.beam - 1, -32, B.pine_log);

  // ======== 9 the big wheel: ride a car from the bottom to the top, step off onto the bridge to the trophy
  kit.section(9);
  const CAR = [B.wool_red, B.wool_yellow, B.wool_blue, B.wool_green, B.wool_pink, B.wool_purple, B.wool_white, B.gold_block];
  for (let k = 0; k < WH.cars; k++) {
    const turn = { kind: 'circle', r: WH.r, axis: 'z' }, at = { period: WH.period, phase: k * WH.period / WH.cars };
    kit.mover('car-' + k, { x0: WH.x - 1, y0: WH.bottom - 0.5, z0: WH.z0, x1: WH.x + 1, y1: WH.bottom, z1: WH.z1 }, turn, { ...at, look: { block: CAR[k] } });
    // the gondola round it, drawn only: a back rail, two posts at the front corners and a little roof
    const deck = (id, x0, y0, z0, x1, y1, z1, block) => kit.mover('car-' + k + '-' + id, { x0, y0: WH.bottom + y0, z0, x1, y1: WH.bottom + y1, z1 }, turn, { ...at, solid: false, look: { block } });
    deck('back', -1, 0, WH.z0, 1, 1.1, WH.z0 + 0.15, CAR[k]);
    deck('post-w', -1, 0, WH.z1 - 0.12, -0.88, 2.5, WH.z1, B.gold_block);
    deck('post-e', 0.88, 0, WH.z1 - 0.12, 1, 2.5, WH.z1, B.gold_block);
    deck('roof', -1.1, 2.5, WH.z0 - 0.05, 1.1, 2.7, WH.z1 + 0.05, B.wool_white);
  }
  padOn(0, -33, 1, -32, 48, [2, -33], B.wool_white, B.wool_red, { wait: { mover: 'car-0', from: 33.6, to: 35.8 } });
  kit.ride('car-0', { wait: { mover: 'car-0', from: 16.4, to: 19.0 } });
  kit.summit(-2, -33, 13, -32, TOP);
  fill(-2, TOP - 1, -33, 11, TOP - 1, -32, B.gold_block);                          // the bridge, braced from the tower
  for (let k = 0; k <= 3; k++) for (const z of [-33, -32]) { put(12 - k, TOP - 5 + k, z, B.gold_block); if (k < 3) put(12 - k, TOP - 6 + k, z, B.gold_block); }
  for (let x = -2; x <= 11; x += 3) { put(x, TOP, -31, B.pine_log); put(x, TOP + 1, -31, B.lantern); put(x, TOP - 1, -31, B.gold_block); }
  // the trophy's tower: stone bricks banded with gold, lanterns up its corners
  for (let z = -34; z <= -30; z++) for (let x = 13; x <= 17; x++) for (let y = kit.groundAt(x, z) + 1; y < TOP - 1; y++) {
    const edge = x === 13 || x === 17 || z === -34 || z === -30;
    if (edge || y <= HILL.top) put(x, y, z, y % 5 === 0 ? B.gold_block : (x === 13 || x === 17) && (z === -34 || z === -30) ? B.stone_bricks : y % 5 === 2 && (x === 15 || z === -32) ? B.glass : B.stone_bricks);
  }
  fill(12, TOP - 1, -35, 18, TOP - 1, -29, B.stone_bricks);
  for (const [x, z] of [[12, -35], [18, -35], [12, -29], [18, -29]]) put(x, TOP - 1, z, B.gold_block);
  for (let y = HILL.top + 3; y < TOP - 2; y += 5) for (const [x, z] of [[12, -35], [18, -35], [12, -29], [18, -29]]) deco(x, y, z, B.lantern);
  for (const [x, z] of [[18, -35], [18, -29], [12, -35]]) { put(x, TOP, z, B.pine_log); put(x, TOP + 1, z, B.lantern); }
  const trophy = kit.trophy(15, -32, TOP);
  wheelFrame(kit, B, deco);

  // ======== the shore: pines with snow, snowmen, lanterns round the lake, frozen-in boats
  scenery(ctx, kit, deco, lamp);

  kit.place();
  // the bunting's flags, drawn small: moving parts that never move and stop nobody
  pennants.forEach((p, k) => kit.mover('flag-' + k, { x0: p.x - 0.17, y0: p.y - 0.45, z0: p.z - 0.17, x1: p.x + 0.17, y1: p.y, z1: p.z + 0.17 }, { kind: 'still' }, { solid: false, look: { block: p.id } }));
  caps.forEach(([x, z, top, pw]) => kit.mover('cap ' + x + ' ' + z, { x0: x + 0.45 - pw / 2, y0: top - 0.2, z0: z + 0.45 - pw / 2, x1: x + 0.55 + pw / 2, y1: top + 0.01, z1: z + 0.55 + pw / 2 }, { kind: 'still' }, { solid: false, look: { block: B.gold_block } }));
  let cut = 0;
  for (let k = 0; k < decor.length; k += 3) if (kit.get(decor[k], decor[k + 1], decor[k + 2]) === 0) cut++;
  ctx.info.cut = cut;
  return kit.result({ sections: SECTIONS, trophy, summitR: 3 });
}

// The big wheel's frame, behind its cars: a red double rim, a yellow ring inside it, sixteen white spokes, the gold
// hub on its axle, and red and white A-frame legs down to the hill; a lantern on the outer rim at every spoke.
function wheelFrame(kit, B, deco) {
  const band = (y, a, b, k) => (Math.floor(y / k) % 2 ? a : b);
  const zr = WH.z0 - 1, zl = WH.z0 - 2;
  const at = (x, y) => Math.hypot(x + 0.5 - HUB.x, y + 0.5 - HUB.y);
  for (let y = Math.floor(HUB.y - WH.r - 3); y <= Math.ceil(HUB.y + WH.r + 3); y++) for (let x = -WH.r - 3; x <= WH.r + 2; x++) {
    const d = at(x, y), a = Math.atan2(y + 0.5 - HUB.y, x + 0.5 - HUB.x);
    const sp = ((a / (Math.PI / 8)) % 1 + 1) % 1, onSpoke = sp < 0.45 / Math.max(d, 1) || sp > 1 - 0.45 / Math.max(d, 1);
    if (Math.abs(d - WH.r) < 0.55 || Math.abs(d - WH.r - 1.3) < 0.5) deco(x, y, zr, B.wool_red);
    else if (d > WH.r && d < WH.r + 1.3 && onSpoke) deco(x, y, zr, B.wool_white);
    else if (Math.abs(d - WH.r * 0.55) < 0.5) deco(x, y, zr, B.wool_yellow);
    else if (d < WH.r && d > 1.2 && onSpoke) deco(x, y, zr, B.wool_white);
  }
  for (let k = 0; k < 16; k++) {
    const a = k * Math.PI / 8, x = Math.floor(HUB.x + Math.cos(a) * (WH.r + 2.3) - 0.5 + 0.5), y = Math.floor(HUB.y + Math.sin(a) * (WH.r + 2.3));
    deco(x, y, zr, B.lantern);
  }
  for (let z = zl - 1; z <= zr; z++) for (const [x, y] of [[-1, 57], [0, 57], [-1, 58], [0, 58]]) deco(x, y, z, B.gold_block);
  // the legs: from the hub out and down to the hill, behind the rim
  for (const side of [-1, 1]) {
    for (let t = 0; t <= 1; t += 0.02) {
      const x = Math.floor(HUB.x + side * (0.5 + t * 8.5) - 0.5), y = Math.floor(HUB.y - t * (HUB.y - HILL.top - 1));
      deco(x, y, zl, band(y, B.wool_red, B.wool_white, 2)); deco(x, y, zl - 1, band(y, B.wool_red, B.wool_white, 2));
      if (t > 0.99) for (let yy = y - 1; yy > kit.groundAt(x, zl); yy--) { deco(x, yy, zl, B.wool_white); deco(x, yy, zl - 1, B.wool_white); }
    }
  }
  for (let x = -6; x <= 5; x++) deco(x, HILL.top + 6, zl - 1, B.wool_red);
}

// The shore round the lake: snowy pines on the banks, a few snowmen, lantern posts round the ice, frozen-in boats.
// From the seed (config.parkour.seed), all kept off the course's corner of the island.
function scenery(ctx, kit, deco, lamp) {
  const { B } = ctx, rand = ctx.rand(350);
  const busy = (x, z, r) => {
    for (const s of kit.path) if (Math.hypot(Math.max(s.x0 - x, 0, x - s.x1), Math.max(s.z0 - z, 0, z - s.z1)) < r) return true;
    return false;
  };
  const snowAt = (x, z) => kit.get(x, G, z) === B.snow && kit.get(x, G + 1, z) === 0;
  // lantern posts round the lake's edge
  for (let k = 0; k < 40; k++) {
    const a = k / 40 * Math.PI * 2, x = Math.floor(LAKE.x + Math.cos(a) * (LAKE.rx + 2)), z = Math.floor(LAKE.z + Math.sin(a) * (LAKE.rz + 2));
    if (snowAt(x, z) && !busy(x, z, 5)) lamp(x, z, G + 4);
  }
  // pines
  let trees = 0;
  for (let k = 0; k < 1400 && trees < 70; k++) {
    const a = rand() * Math.PI * 2, r = 0.9 + rand() * 0.75;
    const x = Math.floor(LAKE.x + Math.cos(a) * LAKE.rx * r), z = Math.floor(LAKE.z + Math.sin(a) * LAKE.rz * r);
    if (Math.hypot(x, z) > ISLAND_R - 9 || !snowAt(x, z) || busy(x, z, 8)) continue;
    if (pine(ctx, kit, x, z, rand(), rand)) trees++;
  }
  ctx.info.trees = trees;
  // snowmen on the banks, and frozen-in boats on the ice
  let snowmen = 0;
  for (let k = 0; k < 300 && snowmen < 6; k++) {
    const a = rand() * Math.PI * 2, x = Math.floor(LAKE.x + Math.cos(a) * (LAKE.rx + 5)), z = Math.floor(LAKE.z + Math.sin(a) * (LAKE.rz + 5));
    if (!snowAt(x, z) || busy(x, z, 6)) continue;
    deco(x, G + 1, z, B.snow); deco(x, G + 2, z, B.snow); deco(x, G + 3, z, B.pumpkin);
    snowmen++;
  }
  // the hill: a worn path from the boarding deck to the wheel, drifts of snow, lanterns along its rim, small pines
  // on its terraces and behind the wheel
  const hillAt = (x, z) => { const g = kit.groundAt(x, z); return g > G + 1 ? g : 0; };
  for (let z = -38; z <= -34; z++) for (let x = 0; x <= 1; x++) if (hillAt(x, z) === HILL.top) deco(x, HILL.top, z, B.path);
  const clearOfFair = (x, z) => !(Math.abs(x) <= 13 && z >= -41 && z <= -30) && !(x >= 11 && x <= 19 && z >= -37 && z <= -27) && !busy(x, z, 5);
  for (let k = 0; k < 60; k++) {
    const x = Math.floor(-12 + rand() * 34), z = Math.floor(-49 + rand() * 18);
    if (hillAt(x, z) === HILL.top && kit.get(x, HILL.top + 1, z) === 0 && clearOfFair(x, z) && Math.abs(x) > 3) deco(x, HILL.top + 1, z, B.snow);
  }
  for (let x = -12; x <= 21; x += 4) for (let z = -30; z >= -36; z--) {
    if (hillAt(x, z) !== HILL.top) continue;
    if (Math.abs(x - 1) > 4 && !(x >= 11 && x <= 19) && !busy(x, z, 3)) lamp(x, z, HILL.top + 3, HILL.top + 1);
    break;
  }
  let hillPines = 0;
  for (let k = 0; k < 500 && hillPines < 16; k++) {
    const x = Math.floor(-18 + rand() * 44), z = Math.floor(-54 + rand() * 30), g = hillAt(x, z);
    if (!g || g < G + 6 || !clearOfFair(x, z) || busy(x, z, 7) || kit.get(x, g, z) !== B.snow) continue;
    if (pine(ctx, kit, x, z, rand() * 0.5, rand, g)) hillPines++;
  }
  ctx.info.hillPines = hillPines;
  let boats = 0;
  for (let k = 0; k < 300 && boats < 3; k++) {
    const x = Math.floor(LAKE.x + (rand() * 2 - 1) * LAKE.rx * 0.8), z = Math.floor(LAKE.z + (rand() * 2 - 1) * LAKE.rz * 0.8);
    if (kit.get(x, G, z) !== B.ice || busy(x, z, 7)) continue;
    const along = rand() < 0.5;
    for (let k2 = -2; k2 <= 2; k2++) {
      const bx = along ? x + k2 : x, bz = along ? z : z + k2, end = Math.abs(k2) === 2;
      deco(bx, G + 1, bz, end ? B.oak_planks : B.pine_planks);
      if (!end) { deco(along ? bx : bx - 1, G + 1, along ? bz - 1 : bz, B.oak_planks); deco(along ? bx : bx + 1, G + 1, along ? bz + 1 : bz, B.oak_planks); }
      if (k2 === 0) deco(bx, G + 2, bz, B.snow);
    }
    boats++;
  }
}

// A pine with snow on its rings: a pine log trunk and stacked rings of needles, wide at the bottom and shrinking
// to a point, a block of snow on the top of each ring's edge.
function pine(ctx, kit, x, z, size, rand, g = G) {
  const { B } = ctx, th = 6 + Math.floor(size * 5);
  for (let y = g + 1; y <= g + th + 2; y++) if (kit.get(x, y, z) !== 0) return false;
  for (let k = 1; k <= th; k++) kit.set(x, g + k, z, B.pine_log);
  const top = g + th;
  const leaf = (lx, ly, lz, id = B.pine_leaves) => { if (kit.get(lx, ly, lz) === 0) kit.set(lx, ly, lz, id); };
  leaf(x, top + 1, z); leaf(x, top + 2, z, B.snow);
  const rings = th - 2;
  for (let k = 0; k < rings; k++) {
    let r = Math.min(3, 0.8 + k * (2.6 + size) / rings);
    if (k % 2 === 1) r *= 0.72;
    const ri = Math.ceil(r);
    for (let dz = -ri; dz <= ri; dz++) for (let dx = -ri; dx <= ri; dx++) {
      if (!dx && !dz) continue;
      if (dx * dx + dz * dz > r * r + (rand() < 0.25 ? 0.8 : 0)) continue;
      leaf(x + dx, top - k, z + dz);
      if (k % 2 === 0 && dx * dx + dz * dz > (r - 1) * (r - 1)) leaf(x + dx, top - k + 1, z + dz, B.snow);
    }
  }
  return true;
}
