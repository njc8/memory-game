// Lane R (phase 4; lane O in phase 3): what the office is made of, as pure JS (no three.js, no DOM), so node
// tests can run all of it. officeWorld.js turns this into meshes and animates it.
//
//   ROOM, WINDOW, DESKS, MINE, SEAT, SCREEN, SPOTS   the layout, in the office's own block coordinates (x east,
//                                       y up, z south; every chair faces -z, toward the front wall)
//   COOLER, PRINTER, SHREDDER, ...      the fixtures round the edge of the floor
//   SOLIDS, THINGS, STAND, AISLE        what a walking body cannot pass, what can be used, where you stand up,
//                                       the way from the printer to your chair
//   buildOfficeWorld()                  the room as a small voxel World: floor, walls, ceiling, the window hole
//   officeLight(world, sources)         block light from point sources (a lamp, a monitor, a row of strip
//                                       lights, the window), shaped like lane L's grid so the mesher reads it
//   createBuilder(light)                small props in the mesher's own vertex layout (render/mesher.js), so
//                                       the memory material draws them like the island's blocks: ink edges,
//                                       patterns, the light grid; tiled faces keep line weights even
//   build*(b, ...)                      every prop. A desk's own parts (desk, chair, computer, lamp, cup,
//                                       paper, drips) are written round HOME; translateMesh() stands a built
//                                       desk where it belongs (DESKS[i].dx, .dz)
//   splitShell(mesh)                    the mesher's room mesh cut into the six paper panels that peel
//   PANELS, peelVertex(), floorSink()   the peel: walls and ceiling roll up like paper and vanish, the floor
//                                       sinks under the meadow from the walls inward
//   STAGES                              what the room looks like after each of the five arrivals
//   placement(spot)                     where the office stands in the island: your desk on the meadow desk
//                                       cell (places.meadowDesk), facing its yaw (snapped to a quarter turn)
import { World } from '../world/world.js';
import { BLOCK, BLOCKS } from '../world/blocks.js';
import { FACES } from '../render/mesher.js';

// ---------------------------------------------------------------- layout (office block coordinates)
// The interior is the cells x0..x1-1, y0..y1-1, z0..z1-1 (20 wide, 3 high, 14 deep); the shell is one cell
// thick around it. Front wall: z0. Back wall (the window): z1. West wall: x0. East wall (the door): x1.
export const ROOM = { sx: 24, sy: 6, sz: 18, x0: 2, x1: 22, y0: 1, y1: 4, z0: 2, z1: 16 };
// The window: a hole through the back wall, behind the chairs.
export const WINDOW = { x0: 9, x1: 15, y0: 2, y1: 3, z: ROOM.z1 };
export const FLOOR_Y = ROOM.y0;                // the floor's top surface
export const SEATED_EYE = 1.18;                // metres from the floor to the eye (lane C's SEATED_EYE)
export const DESK_TOP = FLOOR_Y + 0.76;
const F = FLOOR_Y;

// Twelve identical desks, three rows of four, all facing the front wall. Each stands on a block column
// (x, z its centre) with its chair on the column behind. A desk is 2.2 wide and 1.13 deep, so the rows leave
// 1.8 m between desks (the middle one is the centre aisle), a wide west aisle for the cabinets, an east aisle
// to the door, two cross aisles, and the open strip along the back wall where the cooler and the printer are.
export const DESK_COLS = [6.5, 10.5, 14.5, 18.5], DESK_ROWS = [2.5, 6.5, 10.5];
// The frame a desk's parts are written in: a desk on the column whose centre is HOME.
export const HOME = { x: 5.5, z: 2.5 };
export const DESKS = DESK_ROWS.flatMap((z, row) => DESK_COLS.map((x, col) => ({ i: row * DESK_COLS.length + col, row, col, mine: row === 0 && col === 1, x, z, dx: x - HOME.x, dz: z - HOME.z })));
// Yours: the front row, second from the left as you sit (west is on your left).
export const MINE = DESKS.find(d => d.mine);
const moved = (p, d) => ({ ...p, x: p.x + d.dx, z: p.z + d.dz });

// The chair's eye and the screen (its front face, facing +z toward the chair), in the home frame and for
// any desk. The eye is the centre of a block column, so the office lines up with the island's grid.
const HOME_SEAT = { x: HOME.x, y: FLOOR_Y + SEATED_EYE, z: HOME.z + 1, yaw: 0, pitch: -0.03 };
export const BEZEL_Z = 2.6;                    // home frame
const HOME_SCREEN = { x: HOME.x, y: 2.2, z: BEZEL_Z - 0.0015, w: 0.96, h: 0.6 };
export const seatOf = d => moved(HOME_SEAT, d);
export const screenOf = d => moved(HOME_SCREEN, d);
export const SEAT = seatOf(MINE);
export const SCREEN = screenOf(MINE);
// The centre of the block column your desk stands on (what places.meadowDesk names in the island).
export const DESK_CELL = { x: MINE.x, z: MINE.z };
// A desk's parts as boxes (home frame): what is solid, what a click lands on.
const HOME_BOXES = {
  computer: { min: [HOME_SCREEN.x - HOME_SCREEN.w / 2 - 0.04, DESK_TOP, 2.28], max: [HOME_SCREEN.x + HOME_SCREEN.w / 2 + 0.04, HOME_SCREEN.y + HOME_SCREEN.h / 2 + 0.04, 2.86] },
  desk: { min: [4.4, FLOOR_Y, 2.02], max: [6.6, DESK_TOP, 3.15] },
  chair: { min: [5.2, FLOOR_Y, 3.36], max: [5.8, FLOOR_Y + 1.0, 3.98] },
};
const partBox = (part, d) => { const b = HOME_BOXES[part]; return { part, min: [b.min[0] + d.dx, b.min[1], b.min[2] + d.dz], max: [b.max[0] + d.dx, b.max[1], b.max[2] + d.dz] }; };

// The window's blinds, the wall clock (it never moves: 11:56), the door and what hangs by it.
export const BLINDS = { x0: WINDOW.x0 - 0.1, x1: WINDOW.x1 + 0.1, top: 3.12, bottom: 1.9, z: ROOM.z1 - 0.07 };
export const CLOCK = { x: 12, y: 3.05, z: ROOM.z0, r: 0.22, time: { h: 11, m: 56, s: 37 } };
export const DOOR = { x: ROOM.x1, z0: 8.5, z1: 9.5, top: F + 2.05 };
export const READER = { x: ROOM.x1, y: F + 1.22, z: 8.2 };                       // the badge reader
export const BOARD = { x: ROOM.x1, z0: 10.1, z1: 11.4, y0: F + 1.05, y1: F + 1.95 };   // the noticeboard
export const PLANT = { x: 21.5, z: 7.4, r: 0.24, h: 1.36 };
// Round the edge: the cooler in the back west corner, the printer against the back wall on the east side
// (its tray faces the room), the shredder on the west wall near the front, and the filing cabinets: a row
// along the west wall standing one block off it, so there is a gap behind them (the sheep comes out of its
// back end, toward the cooler's corner).
export const COOLER = { x0: 2.08, z0: 15.42, x1: 2.58, z1: 15.92, h: 1.32 };
export const PRINTER = { x0: 17.2, z0: 15.3, x1: 18.3, z1: 15.95, h: 1.02, tray: { x0: 17.36, x1: 18.14, y: F + 0.6, z0: 15.04 } };
export const SHREDDER = { x0: 2.04, z0: 4.1, x1: 2.56, z1: 4.7, h: 0.78 };
export const CABINETS = { x0: 3.0, x1: 3.6, z0: 7.5, w: 0.9, n: 5, h: 1.36 };
export const cabinetBox = k => ({ x0: CABINETS.x0, y0: F, z0: CABINETS.z0 + k * CABINETS.w, x1: CABINETS.x1, y1: F + CABINETS.h, z1: CABINETS.z0 + (k + 1) * CABINETS.w });
// Five rows of strip lights across the ceiling, parallel to the desk rows: four fittings a row, one over
// each column of desks. Row 0 is the one over your desk.
export const STRIPS = { z: [3.4, 6.2, 9.0, 11.8, 14.6], x: DESK_COLS, len: 3.0, wide: 0.34, level: 13 };
export const BLOCKS_USED = { wall: 'clay', floor: 'sand', ceiling: 'clay' };

// Points other lanes turn to, walk to or start things from (office coordinates). gap: the floor just outside
// the back end of the gap behind the cabinets (gapInside: a step inside it, out of sight); tray: where the
// printer's pages come out; farWall: the middle of the west wall at eye height.
export const SPOTS = {
  screen: { x: SCREEN.x, y: SCREEN.y, z: SCREEN.z },
  blinds: { x: (BLINDS.x0 + BLINDS.x1) / 2, y: (BLINDS.top + BLINDS.bottom) / 2, z: BLINDS.z },
  lamp: { x: MINE.x - 0.55, y: 2.1, z: 2.72 },
  cup: { x: MINE.x + 0.75, y: DESK_TOP + 0.12, z: 2.45 },
  keyboard: { x: MINE.x, y: DESK_TOP + 0.03, z: 2.71 },
  clock: { x: CLOCK.x, y: CLOCK.y, z: CLOCK.z + 0.03 },
  door: { x: DOOR.x - 0.02, y: F + 1.0, z: (DOOR.z0 + DOOR.z1) / 2 },
  chair: { x: MINE.x, y: F + 0.46, z: 3.64 },
  cooler: { x: (COOLER.x0 + COOLER.x1) / 2, y: F + 0.9, z: (COOLER.z0 + COOLER.z1) / 2 },
  printer: { x: (PRINTER.x0 + PRINTER.x1) / 2, y: F + 0.7, z: (PRINTER.z0 + PRINTER.z1) / 2 },
  tray: { x: (PRINTER.tray.x0 + PRINTER.tray.x1) / 2, y: PRINTER.tray.y + 0.03, z: PRINTER.tray.z0 + 0.1 },
  shredder: { x: (SHREDDER.x0 + SHREDDER.x1) / 2, y: F + 0.5, z: (SHREDDER.z0 + SHREDDER.z1) / 2 },
  cabinets: { x: (CABINETS.x0 + CABINETS.x1) / 2, y: F + 0.7, z: CABINETS.z0 + CABINETS.n * CABINETS.w / 2 },
  gap: { x: ROOM.x0 + 0.5, y: F, z: CABINETS.z0 + CABINETS.n * CABINETS.w + 0.5 },
  gapInside: { x: ROOM.x0 + 0.5, y: F, z: CABINETS.z0 + CABINETS.n * CABINETS.w - 0.6 },
  plant: { x: PLANT.x, y: F + 0.75, z: PLANT.z },
  board: { x: BOARD.x - 0.03, y: (BOARD.y0 + BOARD.y1) / 2, z: (BOARD.z0 + BOARD.z1) / 2 },
  farWall: { x: ROOM.x0, y: F + 1.62, z: (ROOM.z0 + ROOM.z1) / 2 },
};
// The way the printer's pages blow: floor points from under its tray, along the back of the room, down the
// centre aisle between the desks and round to your chair.
export const AISLE = [[SPOTS.tray.x, 14.7], [15.5, 13.7], [12.5, 13.2], [12.5, 9.0], [12.5, 5.2], [11.5, 4.4], [MINE.x, 3.9]].map(([x, z]) => ({ x, y: F, z }));
// Where your feet are when you stand up: beside your chair on the centre aisle's side, facing the desk.
export const STAND = { x: MINE.x + 0.74, y: F, z: 3.74, yaw: 0 };

// Light sources (cells, level 0..15). Each row of strip lights lights the floor beneath it clean; your lamp
// and a lit screen make a small pool; the window lights the back of the room while the blinds glow.
export const LIGHTS = {
  lamp: { x: Math.floor(MINE.x - 1.5), y: 2, z: 2, level: 11 },
  monitor: { level: 6 },
  window: { level: 7 },
  strip: { level: STRIPS.level },
};
export const monitorSource = (d, level = LIGHTS.monitor.level) => ({ x: Math.floor(d.x), y: 2, z: Math.floor(d.z), level });
// One row of strip lights: a line of cells just below the ceiling, from wall to wall.
export function stripSources(row, level = LIGHTS.strip.level) {
  const out = [], z = Math.floor(STRIPS.z[row]), y = ROOM.y1 - 1;
  for (let x = ROOM.x0; x < ROOM.x1; x++) out.push({ x, y, z, level });
  return out;
}

export const inInterior = (x, y, z) => x >= ROOM.x0 && x < ROOM.x1 && y >= ROOM.y0 && y < ROOM.y1 && z >= ROOM.z0 && z < ROOM.z1;
export const inWindow = (x, y, z) => z === WINDOW.z && x >= WINDOW.x0 && x < WINDOW.x1 && y >= WINDOW.y0 && y < WINDOW.y1;

// ---------------------------------------------------------------- what is solid, what can be used
// Boxes {x0, y0, z0, x1, y1, z1} in office coordinates. SOLIDS: every desk with its computer, the cabinets,
// the cooler, the printer (with its tray), the shredder, the plant. Chairs are not solid. Every box is at
// least SOLID_MIN tall, so a walking body can never step up onto a low thing (physics.js steps up one block).
export const SOLID_MIN = 1.2;
const solid = (what, x0, z0, x1, z1, h) => ({ what, x0, y0: F, z0, x1, y1: F + Math.max(SOLID_MIN, h), z1 });
const deskSolid = d => { const a = partBox('desk', d), c = partBox('computer', d); return solid('desk-' + d.i, a.min[0], a.min[2], a.max[0], a.max[2], c.max[1] - F); };
export const SOLIDS = [
  ...DESKS.map(deskSolid),
  ...Array.from({ length: CABINETS.n }, (_, k) => { const c = cabinetBox(k); return solid('cabinet-' + k, c.x0, c.z0, c.x1, c.z1, CABINETS.h); }),
  solid('cooler', COOLER.x0, COOLER.z0, COOLER.x1, COOLER.z1, COOLER.h),
  solid('printer', PRINTER.x0, PRINTER.tray.z0, PRINTER.x1, PRINTER.z1, PRINTER.h),
  solid('shredder', SHREDDER.x0, SHREDDER.z0, SHREDDER.x1, SHREDDER.z1, SHREDDER.h),
  solid('plant', PLANT.x - PLANT.r, PLANT.z - PLANT.r, PLANT.x + PLANT.r, PLANT.z + PLANT.r, PLANT.h),
];
// The printer and the shredder are waist high and the eye is 1.62 m up: what a click on either lands on
// reaches up to USE_TOP, so from where you stand in front of one the crosshair finds it with the head turned
// only a little down (phase 5's errands send you to both).
export const USE_TOP = F + 1.3;
// THINGS: what a click can use, with unique ids. `desk` is each of the eleven other desks (desk-<i>, i its
// index in DESKS); `chair` is only your own.
const thing = (id, kind, x0, y0, z0, x1, y1, z1) => ({ id, kind, x0, y0, z0, x1, y1, z1 });
export const THINGS = [
  thing('door', 'door', DOOR.x - 0.1, F, DOOR.z0 - 0.06, DOOR.x, DOOR.top + 0.06, DOOR.z1 + 0.06),
  thing('clock', 'clock', CLOCK.x - CLOCK.r - 0.03, CLOCK.y - CLOCK.r - 0.03, CLOCK.z, CLOCK.x + CLOCK.r + 0.03, CLOCK.y + CLOCK.r + 0.03, CLOCK.z + 0.07),
  thing('blinds', 'blinds', BLINDS.x0 - 0.03, BLINDS.bottom - 0.03, BLINDS.z - 0.06, BLINDS.x1 + 0.03, BLINDS.top + 0.02, ROOM.z1),
  thing('cooler', 'cooler', COOLER.x0, F, COOLER.z0, COOLER.x1, F + COOLER.h, COOLER.z1),
  thing('printer', 'printer', PRINTER.x0, F, PRINTER.tray.z0, PRINTER.x1, USE_TOP, PRINTER.z1),
  thing('shredder', 'shredder', SHREDDER.x0, F, SHREDDER.z0 - 0.08, SHREDDER.x1, USE_TOP, SHREDDER.z1 + 0.08),
  ...DESKS.filter(d => !d.mine).map(d => { const s = deskSolid(d), c = partBox('computer', d); return thing('desk-' + d.i, 'desk', s.x0, F, s.z0, s.x1, c.max[1], s.z1); }),
  ...Array.from({ length: CABINETS.n }, (_, k) => { const c = cabinetBox(k); return thing('cabinet-' + k, 'cabinet', c.x0, c.y0, c.z0, c.x1, c.y1, c.z1); }),
  thing('plant', 'plant', PLANT.x - PLANT.r, F, PLANT.z - PLANT.r, PLANT.x + PLANT.r, F + PLANT.h, PLANT.z + PLANT.r),
  thing('board', 'board', BOARD.x - 0.05, BOARD.y0, BOARD.z0, BOARD.x, BOARD.y1, BOARD.z1),
  (() => { const c = partBox('chair', MINE); return thing('chair', 'chair', c.min[0], c.min[1], c.min[2], c.max[0], c.max[1], c.max[2]); })(),
];

// ---------------------------------------------------------------- the room as a voxel world
export function buildOfficeWorld(blocks = BLOCKS_USED) {
  const { sx, sy, sz, x0, x1, y0, y1, z0, z1 } = ROOM;
  // one chunk holds the whole room, so the mesher meshes it in one call
  const world = new World({ sx, sy, sz, chunk: 32, sea: 0 }, 1);
  const id = k => BLOCK[k].id;
  const wall = id(blocks.wall), floor = id(blocks.floor), ceil = id(blocks.ceiling);
  for (let z = z0 - 1; z <= z1; z++) for (let x = x0 - 1; x <= x1; x++) {
    world.setRaw(x, y0 - 1, z, floor);
    world.setRaw(x, y1, z, ceil);
    for (let y = y0; y < y1; y++) {
      const edge = x === x0 - 1 || x === x1 || z === z0 - 1 || z === z1;
      if (edge && !inWindow(x, y, z)) world.setRaw(x, y, z, wall);
    }
  }
  world.recomputeTops();
  world.spawn = { x: SEAT.x, y: FLOOR_Y, z: SEAT.z, yaw: 0 };
  return world;
}

// The window's light enters from the cells just inside the opening.
export function windowSources(level = LIGHTS.window.level) {
  const out = [];
  for (let x = WINDOW.x0; x < WINDOW.x1; x++) for (let y = WINDOW.y0; y < WINDOW.y1; y++) out.push({ x, y, z: WINDOW.z - 1, level });
  return out;
}

// ---------------------------------------------------------------- light
// Block light from point sources with lane L's rule (src/world/light.js): entering a cell costs
// 1 + lightFilter, light-blocking cells stay dark. No sky reaches into the room. The returned object is the
// shape the mesher reads ({sky, block} as Uint8Arrays of the world's size) plus getters.
export function officeLight(world, sources) {
  const { sx, sy, sz, data } = world, n = sx * sy * sz, plane = sx * sz;
  const sky = new Uint8Array(n), block = new Uint8Array(n);
  const buckets = Array.from({ length: 16 }, () => []);
  for (const s of sources) {
    if (!world.inBounds(s.x, s.y, s.z) || !(s.level > 0)) continue;
    const i = world.index(s.x, s.y, s.z), lv = Math.min(15, s.level | 0);
    if (lv > block[i]) { block[i] = lv; buckets[lv].push(i); }
  }
  const cost = id => { const b = BLOCKS[id]; return !b || b.lightBlock ? 255 : 1 + (b.lightFilter | 0); };
  for (let lv = 15; lv >= 2; lv--) {
    const st = buckets[lv];
    while (st.length) {
      const i = st.pop();
      if (block[i] !== lv) continue;
      const x = i % sx, z = Math.floor(i / sx) % sz, y = Math.floor(i / plane);
      const nb = [x > 0 ? i - 1 : -1, x < sx - 1 ? i + 1 : -1, z > 0 ? i - sx : -1, z < sz - 1 ? i + sx : -1, y > 0 ? i - plane : -1, y < sy - 1 ? i + plane : -1];
      for (const j of nb) {
        if (j < 0) continue;
        const l = lv - cost(data[j]);
        if (l > block[j]) { block[j] = l; buckets[l].push(j); }
      }
    }
  }
  const idx = (x, y, z) => (world.inBounds(x, y, z) ? world.index(x, y, z) : -1);
  return {
    sky, block,
    getSky: (x, y, z) => { const i = idx(x, y, z); return i < 0 ? 0 : sky[i]; },
    getBlock: (x, y, z) => { const i = idx(x, y, z); return i < 0 ? 0 : block[i]; },
  };
}

// Light at a point for props: the cells around it (trilinear), skipping light-blocking cells the way the
// mesher's corner smoothing does, so a clock on the wall is not darkened by the wall. Bytes 0..255.
// createFieldSampler(world) -> (block, x, y, z) => byte, for any array of levels shaped like world.data: the
// cells that pass light are worked out once, so many points can be sampled in many fields cheaply.
export function createFieldSampler(world) {
  const { sx, sy, sz, data } = world, pass = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) { const b = BLOCKS[data[i]]; pass[i] = b && b.lightBlock ? 0 : 1; }
  return function (block, x, y, z) {
    const fx = x - 0.5, fy = y - 0.5, fz = z - 0.5;
    const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
    const tx = fx - ix, ty = fy - iy, tz = fz - iz;
    let s = 0, w = 0;
    for (let c = 0; c < 8; c++) {
      const cx = ix + (c & 1), cy = iy + ((c >> 1) & 1), cz = iz + (c >> 2);
      if (cx < 0 || cy < 0 || cz < 0 || cx >= sx || cy >= sy || cz >= sz) continue;
      const i = (cy * sz + cz) * sx + cx;
      if (!pass[i]) continue;
      const k = ((c & 1) ? tx : 1 - tx) * ((c & 2) ? ty : 1 - ty) * ((c & 4) ? tz : 1 - tz);
      s += block[i] * k; w += k;
    }
    return w > 1e-6 ? Math.max(0, Math.min(255, Math.round((s / w) * 17))) : 0;
  };
}
// The builder's light function for one grid: (x, y, z) => [sky byte, block byte].
export function lightSampler(world, grid) {
  const f = createFieldSampler(world), out = [0, 0];
  return function (x, y, z) { out[1] = f(grid.block, x, y, z); return out; };
}
// Light from several sets of sources at once is, cell by cell, the brightest of each set alone (the flood
// fill is a shortest path). So every switch in the room has its own field, worked out once, and any state
// of the switches is a max of fields. Returns a new field (or writes `out`).
export function maxField(fields, n, out = new Uint8Array(n)) {
  out.fill(0);
  for (const f of fields) for (let i = 0; i < n; i++) if (f[i] > out[i]) out[i] = f[i];
  return out;
}
// The cells a field reaches, as a box of points (a cell lights the points within one block of its centre).
export function fieldReach(world, block) {
  const { sx, sz } = world, plane = sx * sz, r = { x0: Infinity, y0: Infinity, z0: Infinity, x1: -Infinity, y1: -Infinity, z1: -Infinity };
  for (let i = 0; i < block.length; i++) {
    if (!block[i]) continue;
    const x = i % sx, z = Math.floor(i / sx) % sz, y = Math.floor(i / plane);
    if (x < r.x0) r.x0 = x; if (y < r.y0) r.y0 = y; if (z < r.z0) r.z0 = z;
    if (x + 1 > r.x1) r.x1 = x + 1; if (y + 1 > r.y1) r.y1 = y + 1; if (z + 1 > r.z1) r.z1 = z + 1;
  }
  r.x0 -= 0.5; r.y0 -= 0.5; r.z0 -= 0.5; r.x1 += 0.5; r.y1 += 0.5; r.z1 += 0.5;
  return r;
}

// ---------------------------------------------------------------- the prop builder
// Emits quads in the mesher's vertex layout (see render/mesher.js): position f32 x3, normal i8 x4,
// colour u8 x4 (sRGB), accent u8 x4, face u8 x4 (u * 255, v * 255, pattern kind, ink edge bits), light u8 x4
// (sky, block, ambient occlusion, emit). Materials:
//   { color: '#rrggbb', accent?, kind?: n | {top, side, bottom}, emit?: 0..1, sky?: 0..1 }
// emit makes a surface painted (in colour at any colour level) and glowing; sky (when given) replaces the
// sampled sky light, which sets how strongly an emitting surface glows (0: strongly, 1: softly) and lets the
// room's soft daylight reach painted things.
export const hexRGB = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const FACE_TYPE = [1, 1, 0, 2, 1, 1];
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
const UV_FULL = [[0, 0], [255, 0], [255, 255], [0, 255]];
const NO_LIGHT = () => [0, 0];

export function createBuilder(light = NO_LIGHT) {
  let cap = 0, nv = 0, ni = 0;
  let P, N, C, A, F, L, I;
  function grow(minV) {
    const c = Math.max(256, cap * 2, minV);
    const np = new Float32Array(c * 3), nn = new Int8Array(c * 4), nc = new Uint8Array(c * 4), na = new Uint8Array(c * 4), nf = new Uint8Array(c * 4), nl = new Uint8Array(c * 4), nidx = new Uint32Array(c * 1.5);
    if (cap) { np.set(P); nn.set(N); nc.set(C); na.set(A); nf.set(F); nl.set(L); nidx.set(I); }
    P = np; N = nn; C = nc; A = na; F = nf; L = nl; I = nidx; cap = c;
  }
  grow(256);
  const mats = new Map();
  function mat(m) {
    let r = mats.get(m);
    if (r) return r;
    const col = hexRGB(m.color || '#999999'), acc = m.accent ? hexRGB(m.accent) : col.map(v => v * 0.8);
    const k = m.kind == null ? 0 : m.kind;
    const kinds = typeof k === 'number' ? [k, k, k] : [k.top ?? k.side ?? 0, k.side ?? 0, k.bottom ?? k.side ?? 0];
    r = { col, acc, kinds, emit: Math.round(Math.min(1, Math.max(0, m.emit || 0)) * 255), sky: m.sky == null ? null : Math.round(Math.min(1, Math.max(0, m.sky)) * 255) };
    mats.set(m, r);
    return r;
  }

  // One quad: p = 4 corners [x, y, z] in the (u, v) order (-1,-1), (1,-1), (1,1), (-1,1); n = unit normal.
  function quad(p, n, m, kindType = 1, edges = 15, uv = UV_FULL) {
    const r = mat(m);
    if (nv + 4 > cap) grow(nv + 4);
    const s = nv;
    for (let q = 0; q < 4; q++) {
      const [x, y, z] = p[q], k = nv * 4, k3 = nv * 3;
      P[k3] = x; P[k3 + 1] = y; P[k3 + 2] = z;
      N[k] = Math.round(n[0] * 127); N[k + 1] = Math.round(n[1] * 127); N[k + 2] = Math.round(n[2] * 127); N[k + 3] = 0;
      C[k] = r.col[0]; C[k + 1] = r.col[1]; C[k + 2] = r.col[2]; C[k + 3] = 255;
      A[k] = r.acc[0]; A[k + 1] = r.acc[1]; A[k + 2] = r.acc[2]; A[k + 3] = 255;
      F[k] = uv[q][0]; F[k + 1] = uv[q][1]; F[k + 2] = r.kinds[kindType] || 0; F[k + 3] = edges;
      const lt = light(x + n[0] * 0.15, y + n[1] * 0.15, z + n[2] * 0.15);
      L[k] = r.sky == null ? lt[0] : r.sky; L[k + 1] = r.sky == null ? lt[1] : 0; L[k + 2] = 255; L[k + 3] = r.emit;
      nv++;
    }
    I[ni++] = s; I[ni++] = s + 1; I[ni++] = s + 2; I[ni++] = s; I[ni++] = s + 2; I[ni++] = s + 3;
  }

  // An oriented box: min/max in its own frame, then o.rot (3 x 3, row-major) about o.pivot (default: the
  // box centre). Faces longer than o.tile (default 0.5) are split into tiles with ink only on the outer
  // border, so lines and patterns keep the weight they have on a small face. o.skip: face bits to leave out
  // (1 << f in mesher.js FACES order: +x, -x, +y, -y, +z, -z). o.edges: ink edge bits per tile border.
  function box(min, max, m, o = {}) {
    const c = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
    const h = [(max[0] - min[0]) / 2, (max[1] - min[1]) / 2, (max[2] - min[2]) / 2];
    const R = o.rot || null, pv = o.pivot || c, tile = o.tile || 0.5, skip = o.skip || 0, edgeMask = o.edges == null ? 15 : o.edges;
    const tr = p => {
      if (!R) return p;
      const x = p[0] - pv[0], y = p[1] - pv[1], z = p[2] - pv[2];
      return [pv[0] + R[0] * x + R[1] * y + R[2] * z, pv[1] + R[3] * x + R[4] * y + R[5] * z, pv[2] + R[6] * x + R[7] * y + R[8] * z];
    };
    const rn = v => (R ? [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]] : v);
    for (let f = 0; f < 6; f++) {
      if (skip & (1 << f)) continue;
      const F0 = FACES[f], n = F0.n, u = F0.u, v = F0.v;
      const hu = Math.abs(u[0] * h[0] + u[1] * h[1] + u[2] * h[2]), hv = Math.abs(v[0] * h[0] + v[1] * h[1] + v[2] * h[2]);
      const hn = Math.abs(n[0] * h[0] + n[1] * h[1] + n[2] * h[2]);
      const nu = Math.max(1, Math.round((2 * hu) / tile)), nvv = Math.max(1, Math.round((2 * hv) / tile));
      const fc = [c[0] + n[0] * hn, c[1] + n[1] * hn, c[2] + n[2] * hn], wn = rn(n);
      for (let i = 0; i < nu; i++) for (let j = 0; j < nvv; j++) {
        const pts = CORNERS.map(([su, sv]) => {
          const a = -hu + ((i + (su + 1) / 2) * 2 * hu) / nu, b = -hv + ((j + (sv + 1) / 2) * 2 * hv) / nvv;
          return tr([fc[0] + u[0] * a + v[0] * b, fc[1] + u[1] * a + v[1] * b, fc[2] + u[2] * a + v[2] * b]);
        });
        const e = ((i === 0 ? 1 : 0) | (i === nu - 1 ? 2 : 0) | (j === 0 ? 4 : 0) | (j === nvv - 1 ? 8 : 0)) & edgeMask;
        quad(pts, wn, m, FACE_TYPE[f], e);
      }
    }
  }

  // A box along a segment (arms, legs, pencils): square section `w` (or [w, d]), from p0 to p1.
  function beam(p0, p1, w, m, o = {}) {
    const d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], len = Math.hypot(d[0], d[1], d[2]) || 1e-6;
    const R = frameFromY([d[0] / len, d[1] / len, d[2] / len], o.twist || 0);
    const c = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2];
    const [wx, wz] = Array.isArray(w) ? w : [w, w];
    box([c[0] - wx / 2, c[1] - len / 2, c[2] - wz / 2], [c[0] + wx / 2, c[1] + len / 2, c[2] + wz / 2], m, { ...o, rot: R, pivot: c });
  }

  // A flat disc facing n (radius r, seg pie slices) with an ink line round its rim; `ua` is any vector in
  // its plane (where slice 0 starts).
  // o.radius(k): a different radius at each rim point (ragged puddles); o.twoSided: also its back.
  function disc(c, n, ua, r, seg, m, o = {}) {
    const U = normalize(cross(cross(n, ua), n)), V = cross(n, U);
    const rad = k => (o.radius ? o.radius(k % seg) : r);
    const rim = k => { const a = (k / seg) * Math.PI * 2, rr = rad(k); return [c[0] + rr * (Math.cos(a) * U[0] + Math.sin(a) * V[0]), c[1] + rr * (Math.cos(a) * U[1] + Math.sin(a) * V[1]), c[2] + rr * (Math.cos(a) * U[2] + Math.sin(a) * V[2])]; };
    const edge = o.rim === false ? 0 : 2, nb = [-n[0], -n[1], -n[2]];
    for (let s = 0; s < seg; s++) {
      quad([c, rim(s), rim(s + 1), c], n, m, 1, edge);
      if (o.twoSided) quad([c, rim(s + 1), rim(s), c], nb, m, 1, edge);
    }
  }
  // A cone's side (a lamp shade): from radius r0 at c to r1 at c + axis * len.
  function frustum(c, axis, ua, r0, r1, len, seg, m, o = {}) {
    const U = normalize(cross(cross(axis, ua), axis)), V = cross(axis, U), inward = o.inside ? -1 : 1;
    const at = (a, t, r) => [c[0] + r * (Math.cos(a) * U[0] + Math.sin(a) * V[0]) + axis[0] * t, c[1] + r * (Math.cos(a) * U[1] + Math.sin(a) * V[1]) + axis[1] * t, c[2] + r * (Math.cos(a) * U[2] + Math.sin(a) * V[2]) + axis[2] * t];
    const slope = (r0 - r1) / len;
    for (let s = 0; s < seg; s++) {
      const a0 = (s / seg) * Math.PI * 2, a1 = ((s + 1) / seg) * Math.PI * 2, am = (a0 + a1) / 2;
      const rad = [Math.cos(am) * U[0] + Math.sin(am) * V[0], Math.cos(am) * U[1] + Math.sin(am) * V[1], Math.cos(am) * U[2] + Math.sin(am) * V[2]];
      const nn = normalize([inward * (rad[0] + axis[0] * slope), inward * (rad[1] + axis[1] * slope), inward * (rad[2] + axis[2] * slope)]);
      const pts = o.inside ? [at(a1, 0, r0), at(a0, 0, r0), at(a0, len, r1), at(a1, len, r1)] : [at(a0, 0, r0), at(a1, 0, r0), at(a1, len, r1), at(a0, len, r1)];
      quad(pts, nn, m, 1, o.edges == null ? 12 : o.edges);
    }
  }

  // The side of an upright prism (cups, the clock's rim): seg flat faces from radius r, between y0 and y1
  // along `axis` (unit), around centre c.
  function ring(c, axis, ua, r, len, seg, m, o = {}) {
    const U = normalize(cross(cross(axis, ua), axis)), V = cross(axis, U);
    const at = (a, t) => [c[0] + r * (Math.cos(a) * U[0] + Math.sin(a) * V[0]) + axis[0] * t, c[1] + r * (Math.cos(a) * U[1] + Math.sin(a) * V[1]) + axis[1] * t, c[2] + r * (Math.cos(a) * U[2] + Math.sin(a) * V[2]) + axis[2] * t];
    const inward = o.inside ? -1 : 1, edges = o.edges == null ? 12 : o.edges;
    for (let s = 0; s < seg; s++) {
      const a0 = (s / seg) * Math.PI * 2, a1 = ((s + 1) / seg) * Math.PI * 2, am = (a0 + a1) / 2;
      const nn = [inward * (Math.cos(am) * U[0] + Math.sin(am) * V[0]), inward * (Math.cos(am) * U[1] + Math.sin(am) * V[1]), inward * (Math.cos(am) * U[2] + Math.sin(am) * V[2])];
      const pts = o.inside ? [at(a1, 0), at(a0, 0), at(a0, len), at(a1, len)] : [at(a0, 0), at(a1, 0), at(a1, len), at(a0, len)];
      quad(pts, nn, m, 1, edges);
    }
  }

  function finish() {
    if (!nv) return null;
    const index = nv > 65535 ? I.slice(0, ni) : Uint16Array.from(I.subarray(0, ni));
    return {
      position: P.slice(0, nv * 3), normal: N.slice(0, nv * 4), color: C.slice(0, nv * 4), accent: A.slice(0, nv * 4),
      face: F.slice(0, nv * 4), light: L.slice(0, nv * 4), index, vertexCount: nv, indexCount: ni,
    };
  }
  return { quad, box, beam, disc, ring, frustum, finish, get vertexCount() { return nv; } };
}

// ---------------------------------------------------------------- small vector helpers
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const normalize = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
// Rotation matrices (3 x 3, row-major).
export const rotX = a => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, c, -s, 0, s, c]; };
export const rotY = a => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
export const rotZ = a => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
export const mul3 = (A, B) => { const o = new Array(9); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c]; return o; };
// A rotation taking +y to `dir` (unit), with a twist about it.
function frameFromY(dir, twist) {
  const ref = Math.abs(dir[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0];
  let X = normalize(cross(ref, dir)); if (dir[1] > 0.95 || dir[1] < -0.95) X = normalize(cross(dir, [0, 0, 1]));
  let Z = cross(X, dir);
  if (twist) { const c = Math.cos(twist), s = Math.sin(twist); const X2 = X.map((v, i) => v * c + Z[i] * s), Z2 = Z.map((v, i) => -X[i] * s + v * c); X = X2; Z = Z2; }
  // columns are X, dir, Z
  return [X[0], dir[0], Z[0], X[1], dir[1], Z[1], X[2], dir[2], Z[2]];
}

// ---------------------------------------------------------------- materials (colours are for the painted
// ending; in the grey office everything but the emitting things is drawn as a pencil sketch)
const K = { NONE: 0, PLANKS: 1, STONE: 4, SAND: 9, SANDSTONE: 28, METAL: 21, WOOL: 19, CLAY: 29, TABLE: 22 };
export const M = {
  wood: { color: '#b98a58', accent: '#8c6a4c', kind: K.PLANKS },
  woodDark: { color: '#8c6a4c', accent: '#6b4f3a', kind: K.NONE },
  plastic: { color: '#5c5c5e', kind: K.NONE },
  plasticLight: { color: '#c9c6bf', kind: K.NONE },
  fabric: { color: '#4d4a4a', accent: '#363434', kind: K.WOOL },
  metal: { color: '#b9b4aa', accent: '#8d8a84', kind: K.NONE },
  paper: { color: '#fbf9f3', accent: '#d9d2c3', kind: { top: K.NONE, side: K.SANDSTONE, bottom: K.NONE } },
  wall: { color: '#b7bcc4', kind: K.NONE },
  door: { color: '#a8794f', accent: '#8c6a4c', kind: K.NONE },
  key: { color: '#e8e4da', kind: K.NONE },
  clockFace: { color: '#f4f0e4', kind: K.NONE },
  ink: { color: '#3a3633', kind: K.NONE },
  inkFill: { color: '#2e2c2a', kind: K.NONE, emit: 1, sky: 1 },
  // the printer's job light (phase 5): lit, a soft white that glows by itself; dark, the grey of a lamp off
  jobOn: { color: '#f4f2ec', kind: K.NONE, emit: 1, sky: 1 },
  jobOff: { color: '#56534f', kind: K.NONE, emit: 1, sky: 1 },
  // the printout (phase 5): a fresh sheet, the brightest thing under the strip lights, with its heading and
  // lines of type in greys; all of it shows its own tone (a pencil-sketched sheet read as a grey slab)
  printout: { color: '#eeede8', kind: K.NONE, emit: 1, sky: 1 },
  typeHead: { color: '#7d7973', kind: K.NONE, emit: 1, sky: 1 },
  type: { color: '#b4b0a8', kind: K.NONE, emit: 1, sky: 1 },
  pencil: { color: '#f2cf5b', kind: K.NONE },
  pencilTip: { color: '#3a3633', kind: K.NONE },
  cork: { color: '#c9a36b', accent: '#a8834f', kind: K.SAND },
  steel: { color: '#a9a8a1', accent: '#8d8a84', kind: K.NONE },
  leaf: { color: '#4f8a52', kind: K.NONE },
  pot: { color: '#8a8782', kind: K.NONE },
  bottle: { color: '#bcd7e6', kind: K.NONE },
};
// Emitting materials.
export const GLOW = {
  screen: { color: '#8f9396', kind: K.NONE, emit: 1, sky: 1 },
  screenOut: { color: '#6f777c', kind: K.NONE, emit: 0.12, sky: 1 },
  bulbOn: { color: '#fffaf0', kind: K.NONE, emit: 1, sky: 0 },
  bulbOff: { color: '#d8d4cc', kind: K.NONE },
  tubeOn: { color: '#fffaf0', kind: K.NONE, emit: 1, sky: 0 },
  tubeOff: { color: '#d8d4cc', kind: K.NONE },
};
const GOLD = '#f6c56a';
export const PAINT = ['#6f8fd6', '#7fb36a', '#f2cf5b', '#d96556', '#9c7cc9', '#6aa7c4'];
const painted = (color, o = {}) => ({ color, kind: 0, emit: 1, sky: 1, ...o });
// The same things standing in the island after the ending: ordinary surfaces, the island paints them.
const outdoor = color => ({ color, kind: 0 });

// ---------------------------------------------------------------- props
const D = DESK_TOP;

// The desk: a plank top on a drawer pedestal (left) and two legs (right), a modesty panel behind.
export function buildDesk(b, m = M) {
  b.box([4.4, D - 0.05, 2.02], [6.6, D, 3.15], m.wood, { tile: 0.55 });
  b.box([4.46, FLOOR_Y, 2.06], [4.96, D - 0.05, 3.1], m.woodDark, { tile: 0.36, skip: 1 << 3 });
  for (let k = 0; k < 3; k++) {
    const y0 = FLOOR_Y + 0.06 + k * 0.22, y1 = y0 + 0.19;
    b.box([4.5, y0, 3.1], [4.92, y1, 3.118], m.wood, { tile: 0.42 });
    b.box([4.66, (y0 + y1) / 2 - 0.012, 3.118], [4.76, (y0 + y1) / 2 + 0.012, 3.135], m.metal);
  }
  for (const z of [2.08, 3.04]) b.box([6.48, FLOOR_Y, z], [6.55, D - 0.05, z + 0.07], m.woodDark, { skip: 1 << 3 });
  b.box([4.96, FLOOR_Y + 0.28, 2.06], [6.48, D - 0.05, 2.09], m.woodDark, { tile: 0.5 });
}

// The chair: a cushion on a gas lift and a five-legged base, a backrest behind the eye.
export function buildChair(b, m = M) {
  const cx = 5.5, cz = 3.64, seatY = FLOOR_Y + 0.46;
  b.box([cx - 0.25, seatY - 0.07, cz - 0.24], [cx + 0.25, seatY, cz + 0.24], m.fabric, { tile: 0.25 });
  b.box([cx - 0.23, seatY + 0.1, 3.9], [cx + 0.23, seatY + 0.52, 3.95], m.fabric, { rot: rotX(0.12), pivot: [cx, seatY + 0.1, 3.92], tile: 0.25 });
  b.box([cx - 0.03, seatY - 0.06, 3.86], [cx + 0.03, seatY + 0.14, 3.92], m.plastic);
  b.box([cx - 0.03, FLOOR_Y + 0.09, cz - 0.03], [cx + 0.03, seatY - 0.07, cz + 0.03], m.metal);
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + 0.3, ex = cx + Math.sin(a) * 0.28, ez = cz + Math.cos(a) * 0.28;
    b.beam([cx, FLOOR_Y + 0.07, cz], [ex, FLOOR_Y + 0.055, ez], [0.04, 0.03], m.plastic);
    b.box([ex - 0.025, FLOOR_Y, ez - 0.025], [ex + 0.025, FLOOR_Y + 0.04, ez + 0.025], m.plastic);
  }
}

// The computer: a monitor with a wide lower lip (where the paint drips), its stand, the keyboard and mouse.
// screen: the material of the screen's own face, or null to leave it out (officeWorld.js draws every screen
// on the floor itself, yours too: they change with what the computers are doing).
export function buildComputer(b, m = M, screen = GLOW.screen) {
  const S = HOME_SCREEN, x0 = S.x - S.w / 2, x1 = S.x + S.w / 2, y0 = S.y - S.h / 2, y1 = S.y + S.h / 2;
  // the bezel as a frame around the screen hole, and a back
  b.box([x0 - 0.04, y0 - 0.08, 2.52], [x1 + 0.04, y0, BEZEL_Z], m.plastic, { tile: 0.35 });
  b.box([x0 - 0.04, y1, 2.52], [x1 + 0.04, y1 + 0.04, BEZEL_Z], m.plastic, { tile: 0.35 });
  b.box([x0 - 0.04, y0, 2.52], [x0, y1, BEZEL_Z], m.plastic, { tile: 0.35 });
  b.box([x1, y0, 2.52], [x1 + 0.04, y1, BEZEL_Z], m.plastic, { tile: 0.35 });
  b.box([x0, y0, 2.52], [x1, y1, 2.56], m.plastic, { tile: 0.35, skip: 1 << 4 });
  b.box([S.x - 0.3, y0 + 0.05, 2.45], [S.x + 0.3, y1 - 0.12, 2.52], m.plastic, { tile: 0.3 });
  b.box([S.x - 0.04, D, 2.4], [S.x + 0.04, y0 + 0.1, 2.46], m.plastic);
  b.box([S.x - 0.18, D, 2.28], [S.x + 0.18, D + 0.015, 2.52], m.plastic, { tile: 0.36 });
  // the screen itself: its own face, set just inside the bezel
  if (screen) buildScreen(b, screen);
  // keyboard: a low tray tucked under the monitor's lip, four rows of keys and a space bar
  const kz0 = 2.58, kz1 = 2.84, kx0 = 5.12, kx1 = 5.88;
  b.box([kx0, D, kz0], [kx1, D + 0.018, kz1], m.plasticLight, { tile: 0.38, skip: 1 << 3 });
  const kw = (kx1 - kx0 - 0.04) / 13;
  for (let r = 0; r < 4; r++) for (let k = 0; k < 13; k++) {
    const x = kx0 + 0.02 + k * kw, z = kz0 + 0.02 + r * 0.05;
    b.box([x + 0.004, D + 0.018, z + 0.004], [x + kw - 0.004, D + 0.03, z + 0.042], m.key, { skip: 1 << 3 });
  }
  b.box([kx0 + 0.02 + 3 * kw, D + 0.018, kz0 + 0.214], [kx0 + 0.02 + 10 * kw, D + 0.03, kz0 + 0.246], m.key, { skip: 1 << 3 });
  // mouse on its pad
  b.box([6.0, D, 2.64], [6.24, D + 0.004, 2.86], m.fabric, { tile: 0.24, skip: 1 << 3 });
  b.box([6.09, D + 0.004, 2.7], [6.15, D + 0.028, 2.81], m.plasticLight, { skip: 1 << 3 });
}

export function buildScreen(b, screen = GLOW.screen) {
  const S = HOME_SCREEN, x0 = S.x - S.w / 2, x1 = S.x + S.w / 2, y0 = S.y - S.h / 2, y1 = S.y + S.h / 2;
  b.quad([[x0, y0, S.z], [x1, y0, S.z], [x1, y1, S.z], [x0, y1, S.z]], [0, 0, 1], screen, 1, 0);
}

// The desk lamp (an anglepoise): base, two arms, a shade tipped toward the keyboard, the bulb under it.
export function buildLamp(b, on, m = M) {
  const base = [4.73, D, 2.33], elbow = [4.7, D + 0.42, 2.27], head = LAMP_HEAD;
  b.box([4.62, D, 2.24], [4.84, D + 0.03, 2.42], m.metal, { skip: 1 << 3 });
  b.beam([base[0], D + 0.03, base[2]], elbow, 0.022, m.metal);
  b.beam(elbow, head, 0.02, m.metal);
  b.box([elbow[0] - 0.03, elbow[1] - 0.025, elbow[2] - 0.025], [elbow[0] + 0.03, elbow[1] + 0.025, elbow[2] + 0.025], m.plastic);
  // the shade: a cone opening toward the keyboard, a cap on its back, the bulb inside its mouth
  const ax = LAMP_AXIS;
  b.frustum(head, ax, [0, 1, 0], 0.035, 0.085, 0.13, 12, m.metal);
  b.frustum(head, ax, [0, 1, 0], 0.033, 0.082, 0.128, 12, m.metal, { inside: true, edges: 0 });
  b.disc(head, [-ax[0], -ax[1], -ax[2]], [0, 1, 0], 0.035, 12, m.metal);
  const bc = [head[0] + ax[0] * 0.085, head[1] + ax[1] * 0.085, head[2] + ax[2] * 0.085];
  b.disc(bc, ax, [0, 1, 0], 0.03, 10, on ? GLOW.bulbOn : GLOW.bulbOff, { rim: false });
  return { bulb: bc };
}
const LAMP_HEAD = [4.93, D + 0.4, 2.62];
const LAMP_AXIS = normalize([0.35, -0.75, 0.55]);
// The bulb of your own lamp, in office coordinates.
export function lampBulb() { return [LAMP_HEAD[0] + LAMP_AXIS[0] * 0.11 + MINE.dx, LAMP_HEAD[1] + LAMP_AXIS[1] * 0.11, LAMP_HEAD[2] + LAMP_AXIS[2] * 0.11 + MINE.dz]; }

// The pencil cup: an eight-sided cup with four pencils leaning out of it.
const CUP = { x: 6.25, z: 2.45, r: 0.045, h: 0.11 };   // home frame
export function buildCup(b, m = M) {
  const { x, z, r, h } = CUP;
  b.ring([x, D, z], [0, 1, 0], [1, 0, 0], r, h, 8, m.plastic);
  b.disc([x, D + h - 0.006, z], [0, 1, 0], [1, 0, 0], r - 0.002, 8, m.ink, { rim: false });   // the dark inside, just under the rim
  const leans = [[0.12, 0.05, 0.19], [-0.15, 0.08, 0.17], [0.05, -0.16, 0.2], [-0.04, 0.13, 0.15]];
  leans.forEach(([ax, az, len], k) => {
    const bx = x + (k % 2 ? -0.015 : 0.016), bz = z + (k < 2 ? -0.01 : 0.014);
    const top = [bx + Math.sin(ax) * len, D + 0.01 + Math.cos(Math.hypot(ax, az)) * len, bz + Math.sin(az) * len];
    b.beam([bx, D + 0.01, bz], top, 0.008, k === 2 ? m.ink : m.pencil, { twist: k });
    const tip = [top[0] + Math.sin(ax) * 0.018, top[1] + 0.018, top[2] + Math.sin(az) * 0.018];
    b.beam(top, tip, 0.004, m.pencilTip);
  });
}
// The top of your cup's rim, where the flower grows from (office coordinates).
export const CUP_RIM = { x: CUP.x + MINE.dx, y: D + CUP.h, z: CUP.z + MINE.dz };

// The flower that grows out of the pencil cup (interruption 3), built around its own origin (the rim
// centre) so it can grow by scaling. Painted.
export function buildFlower(b, outdoors = false) {
  const pm = outdoors ? outdoor : painted;
  const stem = pm('#5b8f45'), leaf = pm('#6fa457'), petal = pm('#e4675a'), heart = pm('#f2c14e');
  const top = [0.012, 0.24, 0.02];
  b.beam([0, -0.06, 0], [top[0] * 0.5, top[1] * 0.55, top[2] * 0.4], 0.009, stem);
  b.beam([top[0] * 0.5, top[1] * 0.55, top[2] * 0.4], top, 0.008, stem);
  leafQuad(b, [0.004, 0.08, 0], [0.07, 0.12, 0.02], 0.022, leaf);
  leafQuad(b, [0.006, 0.13, 0.005], [-0.06, 0.17, -0.01], 0.018, leaf);
  // the bloom faces the chair (+z) and a little up: six round petals round a yellow heart
  const n = normalize([0, 0.5, 1]), R = frameFromY(n, 0);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2, c = applyMat(R, [Math.cos(a) * 0.03, 0.002 + (k % 2) * 0.002, Math.sin(a) * 0.03], top);
    b.disc(c, n, [Math.cos(a), 0, Math.sin(a)], 0.024, 9, petal, { rim: false, twoSided: true, radius: j => 0.024 * (1 - 0.25 * Math.abs(Math.cos((j / 9) * Math.PI * 2))) });
  }
  const hc = applyMat(R, [0, 0.008, 0], top);
  b.disc(hc, n, [1, 0, 0], 0.017, 10, heart, { rim: false, twoSided: true });
  b.box([hc[0] - 0.01, hc[1] - 0.01, hc[2] - 0.01], [hc[0] + 0.01, hc[1] + 0.006, hc[2] + 0.01], heart, { rot: R, pivot: hc, edges: 0 });
}
const applyMat = (R, v, o) => [o[0] + R[0] * v[0] + R[1] * v[1] + R[2] * v[2], o[1] + R[3] * v[0] + R[4] * v[1] + R[5] * v[2], o[2] + R[6] * v[0] + R[7] * v[1] + R[8] * v[2]];

// A leaf: a diamond from `base` to `tip`, `w` wide, folded a little along its midrib, both sides. edges: ink
// bits round it (a painted leaf has none; a pencil one is all outline).
export function leafQuad(b, base, tip, w, m, edges = 0) {
  const d = [tip[0] - base[0], tip[1] - base[1], tip[2] - base[2]], dy = cross(d, [0, 1, 0]);
  const side = normalize(Math.hypot(dy[0], dy[1], dy[2]) > 1e-6 ? dy : [1, 0, 0]);
  const mid = [base[0] + d[0] * 0.45, base[1] + d[1] * 0.45, base[2] + d[2] * 0.45];
  const up = normalize(cross(side, d));
  const l = [mid[0] + side[0] * w + up[0] * w * 0.3, mid[1] + side[1] * w + up[1] * w * 0.3, mid[2] + side[2] * w + up[2] * w * 0.3];
  const r = [mid[0] - side[0] * w + up[0] * w * 0.3, mid[1] - side[1] * w + up[1] * w * 0.3, mid[2] - side[2] * w + up[2] * w * 0.3];
  b.quad([base, l, tip, r], up, m, 1, edges);
  b.quad([base, r, tip, l], [-up[0], -up[1], -up[2]], m, 1, edges);
}

// The wall clock that never moves: a pale face with twelve ticks, a dark rim, hands at 11:56.
export function buildClock(b, m = M) {
  const { x, y, z, r } = CLOCK, f = z + 0.045;
  b.ring([x, y, z], [0, 0, 1], [1, 0, 0], r + 0.015, 0.045, 20, m.plastic, { edges: 12 });
  b.disc([x, y, f + 0.0005], [0, 0, 1], [1, 0, 0], r + 0.015, 20, m.plastic);
  b.disc([x, y, f + 0.002], [0, 0, 1], [1, 0, 0], r - 0.01, 20, m.clockFace);
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2, s = k % 3 ? 0.018 : 0.032, w = k % 3 ? 0.005 : 0.009, rr = r - 0.03 - s / 2;
    const cx = x + Math.sin(a) * rr, cy = y + Math.cos(a) * rr;
    b.box([cx - w / 2, cy - s / 2, f + 0.002], [cx + w / 2, cy + s / 2, f + 0.006], m.inkFill, { rot: rotZ(-a), pivot: [cx, cy, f + 0.004], edges: 0 });
  }
  const t = CLOCK.time, hand = (ang, len, w, dz, mm) => {
    const cx = x + Math.sin(ang) * len / 2 * 0.8, cy = y + Math.cos(ang) * len / 2 * 0.8;
    b.box([cx - w / 2, cy - len / 2, f + dz], [cx + w / 2, cy + len / 2, f + dz + 0.004], mm, { rot: rotZ(-ang), pivot: [cx, cy, f + dz], edges: 0 });
  };
  hand(((t.h + t.m / 60) / 12) * Math.PI * 2, r * 0.55, 0.014, 0.006, m.inkFill);
  hand((t.m / 60) * Math.PI * 2, r * 0.85, 0.009, 0.01, m.inkFill);
  hand((t.s / 60) * Math.PI * 2, r * 0.9, 0.003, 0.014, m.inkFill);
  b.box([x - 0.012, y - 0.012, f + 0.002], [x + 0.012, y + 0.012, f + 0.02], m.inkFill, { edges: 0 });
}

// The door on the east wall: two inset panels, a handle, and the badge reader beside it ("Opens at 5:00.").
export function buildDoor(b, m = M) {
  const x = DOOR.x, z0 = DOOR.z0, z1 = DOOR.z1, y1 = DOOR.top;
  b.box([x - 0.04, FLOOR_Y, z0 - 0.06], [x, y1 + 0.06, z0], m.woodDark);
  b.box([x - 0.04, FLOOR_Y, z1], [x, y1 + 0.06, z1 + 0.06], m.woodDark);
  b.box([x - 0.04, y1, z0], [x, y1 + 0.06, z1], m.woodDark);
  b.box([x - 0.025, FLOOR_Y, z0], [x, y1, z1], m.door, { tile: 0.5 });
  b.box([x - 0.035, FLOOR_Y + 0.15, z0 + 0.14], [x - 0.025, FLOOR_Y + 0.85, z1 - 0.14], m.door);
  b.box([x - 0.035, FLOOR_Y + 1.05, z0 + 0.14], [x - 0.025, FLOOR_Y + 1.85, z1 - 0.14], m.door);
  b.box([x - 0.09, FLOOR_Y + 0.98, z0 + 0.08], [x - 0.025, FLOOR_Y + 1.01, z0 + 0.2], m.metal);
  const r = READER;
  b.box([x - 0.035, r.y - 0.085, r.z - 0.055], [x, r.y + 0.085, r.z + 0.055], m.plastic);
  b.box([x - 0.039, r.y - 0.005, r.z - 0.038], [x - 0.035, r.y + 0.055, r.z + 0.038], m.plasticLight);
  b.box([x - 0.04, r.y - 0.06, r.z - 0.012], [x - 0.035, r.y - 0.036, r.z + 0.012], m.inkFill, { edges: 0 });
}

// The noticeboard by the door: cork in a frame, and the one notice (approved before posting).
export function buildBoard(b, m = M) {
  const { x, z0, z1, y0, y1 } = BOARD;
  b.box([x - 0.02, y0, z0], [x, y1, z1], m.cork, { tile: 0.45 });
  for (const [a, c] of [[y0 - 0.035, y0], [y1, y1 + 0.035]]) b.box([x - 0.032, a, z0 - 0.035], [x, c, z1 + 0.035], m.woodDark, { tile: 0.5 });
  for (const [a, c] of [[z0 - 0.035, z0], [z1, z1 + 0.035]]) b.box([x - 0.032, y0, a], [x, y1, c], m.woodDark, { tile: 0.5 });
  const cz = z0 + 0.44, cy = (y0 + y1) / 2 + 0.02, R = rotX(0.045), pv = [x - 0.024, cy, cz];
  b.box([x - 0.027, cy - 0.15, cz - 0.105], [x - 0.02, cy + 0.15, cz + 0.105], m.paper, { rot: R, pivot: pv });
  for (let k = 0; k < 5; k++) {
    const y = cy + 0.085 - k * 0.042, half = k === 4 ? 0.035 : 0.075, off = k === 4 ? 0.04 : 0;
    b.box([x - 0.0285, y - 0.006, cz - half + off], [x - 0.027, y + 0.006, cz + half + off], m.inkFill, { rot: R, pivot: pv, edges: 0 });
  }
  b.box([x - 0.04, cy + 0.118, cz - 0.012], [x - 0.027, cy + 0.142, cz + 0.012], m.metal, { rot: R, pivot: pv });
}

// The plastic plant by the door: a pot, three stems, leaves with a pencil outline.
export function buildPlant(b, m = M) {
  const { x, z, r } = PLANT, y = FLOOR_Y, up = [0, 1, 0], top = y + 0.36;
  b.frustum([x, y, z], up, [1, 0, 0], r * 0.72, r, 0.36, 8, m.pot, { edges: 15 });
  b.disc([x, top - 0.03, z], up, [1, 0, 0], r - 0.015, 8, m.ink);      // the soil: its rim is the pot's top edge
  const stems = [[0.0, 0.01, 0.8, 0.4], [0.09, 0.06, 0.6, 2.5], [-0.08, -0.04, 0.47, 4.4]];
  stems.forEach(([dx, dz, h, ph], si) => {
    const foot = [x + dx * 0.3, top - 0.03, z + dz * 0.3], head = [x + dx, top + h, z + dz];
    b.beam(foot, head, 0.016, m.leaf);
    const n = 5 + (si === 0 ? 2 : 0);
    for (let k = 0; k < n; k++) {
      const t = 0.3 + 0.7 * (k / (n - 1)), a = ph + k * 2.4, len = 0.34 - 0.1 * t;
      const base = [foot[0] + (head[0] - foot[0]) * t, foot[1] + (head[1] - foot[1]) * t, foot[2] + (head[2] - foot[2]) * t];
      leafQuad(b, base, [base[0] + Math.cos(a) * len, base[1] + 0.05 + 0.14 * t, base[2] + Math.sin(a) * len], 0.085 - 0.03 * t, m.leaf, 15);
    }
  });
}

// The water cooler in the back west corner: a cabinet with two taps over a drip tray, the bottle upside
// down on top, a tube of paper cups on its side. It faces the front of the room.
export function buildCooler(b, m = M) {
  const { x0, z0, x1, z1 } = COOLER, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, y = FLOOR_Y, up = [0, 1, 0], ua = [1, 0, 0];
  const bx0 = x0 + 0.07, bx1 = x1 - 0.07, bz0 = z0 + 0.07, bz1 = z1 - 0.07;
  b.box([bx0, y, bz0], [bx1, y + 0.92, bz1], m.plasticLight, { tile: 0.36, skip: 1 << 3 });
  b.box([cx - 0.13, y + 0.56, bz0 - 0.006], [cx + 0.13, y + 0.82, bz0], m.plastic, { tile: 0.3 });
  for (const sx of [-0.06, 0.06]) {
    b.box([cx + sx - 0.02, y + 0.72, bz0 - 0.05], [cx + sx + 0.02, y + 0.76, bz0 - 0.006], m.plasticLight);
    b.box([cx + sx - 0.012, y + 0.68, bz0 - 0.05], [cx + sx + 0.012, y + 0.72, bz0 - 0.03], m.plasticLight);
  }
  b.box([cx - 0.13, y + 0.53, bz0 - 0.09], [cx + 0.13, y + 0.56, bz0], m.metal, { tile: 0.3 });
  b.ring([cx, y + 0.92, cz], up, ua, 0.105, 0.05, 8, m.plastic, { edges: 15 });
  b.frustum([cx, y + 0.955, cz], up, ua, 0.06, 0.15, 0.07, 8, m.bottle, { edges: 15 });
  b.ring([cx, y + 1.025, cz], up, ua, 0.15, 0.27, 8, m.bottle, { edges: 15 });
  b.disc([cx, y + 1.295, cz], up, ua, 0.15, 8, m.bottle);
  b.ring([bx1 + 0.034, y + 0.5, cz - 0.04], up, ua, 0.034, 0.34, 8, m.plasticLight);
  b.disc([bx1 + 0.034, y + 0.84, cz - 0.04], up, ua, 0.034, 8, m.plasticLight);
}

// The printer against the back wall: two paper drawers, the engine with its slot and tray facing the room,
// the scanner lid and a small panel on top.
export function buildPrinter(b, m = M) {
  const { x0, z0, x1, z1, tray } = PRINTER, y = FLOOR_Y, cx = (x0 + x1) / 2;
  b.box([x0 + 0.03, y, z0 + 0.03], [x1 - 0.03, y + 0.5, z1], m.plasticLight, { tile: 0.5, skip: 1 << 3 });
  for (let k = 0; k < 2; k++) {
    const y0 = y + 0.05 + k * 0.22;
    b.box([x0 + 0.07, y0, z0 + 0.018], [x1 - 0.07, y0 + 0.19, z0 + 0.03], m.plasticLight, { tile: 0.5 });
    b.box([cx - 0.13, y0 + 0.12, z0 + 0.004], [cx + 0.13, y0 + 0.145, z0 + 0.018], m.plastic);
  }
  b.box([x0, y + 0.5, z0], [x1, y + 0.9, z1], m.plasticLight, { tile: 0.5 });
  b.box([tray.x0, tray.y + 0.035, z0 - 0.004], [tray.x1, tray.y + 0.1, z0], m.inkFill, { edges: 0 });
  b.box([tray.x0, tray.y - 0.02, tray.z0], [tray.x1, tray.y, z0], m.plastic, { tile: 0.4 });
  b.box([tray.x0, tray.y, tray.z0], [tray.x1, tray.y + 0.03, tray.z0 + 0.016], m.plastic, { tile: 0.4 });
  for (const tx of [tray.x0, tray.x1 - 0.016]) b.box([tx, tray.y, tray.z0 + 0.016], [tx + 0.016, tray.y + 0.03, z0], m.plastic);
  b.box([x0 + 0.04, y + 0.9, z0 + 0.14], [x1 - 0.04, y + 0.98, z1 - 0.02], m.plastic, { tile: 0.5 });
  b.box([x1 - 0.46, y + 0.9, z0 + 0.01], [x1 - 0.05, y + 0.935, z0 + 0.13], m.plastic, { tile: 0.4 });
  b.box([x1 - 0.42, y + 0.935, z0 + 0.03], [x1 - 0.24, y + 0.94, z0 + 0.11], m.plasticLight);
  for (let k = 0; k < 3; k++) b.box([x1 - 0.2 + k * 0.045, y + 0.935, z0 + 0.05], [x1 - 0.17 + k * 0.045, y + 0.945, z0 + 0.08], m.key);
}

// The shredder on the west wall: a bin with the cutting head on top, a slot along it.
export function buildShredder(b, m = M) {
  const { x0, z0, x1, z1 } = SHREDDER, y = FLOOR_Y, cx = (x0 + x1) / 2;
  b.box([x0 + 0.035, y, z0 + 0.035], [x1 - 0.035, y + 0.56, z1 - 0.035], m.plasticLight, { tile: 0.3, skip: 1 << 3 });
  b.box([x1 - 0.035, y + 0.14, z0 + 0.16], [x1 - 0.03, y + 0.44, z1 - 0.16], m.plastic, { tile: 0.3 });
  b.box([x0, y + 0.56, z0], [x1, y + 0.76, z1], m.plastic, { tile: 0.3 });
  b.box([cx - 0.022, y + 0.76, z0 + 0.09], [cx + 0.022, y + 0.763, z1 - 0.09], m.inkFill, { edges: 0 });
  b.box([x1 - 0.1, y + 0.76, z0 + 0.06], [x1 - 0.05, y + 0.775, z0 + 0.13], m.plasticLight);
}

// ---------------------------------------------------------------- the errand (phase 5, lane errand)
// The printer's job light: a small square on the front of its control panel, at the right end. It blinks
// while a print job waits to be collected (src/office/errand.js says when; officeWorld.js draws it lit or
// dark). JOB_GLOW is where its soft glow sits, just in front of it, so it can be seen across the room.
export const JOB_LIGHT = { x0: PRINTER.x1 - 0.1, x1: PRINTER.x1 - 0.065, y0: F + 0.905, y1: F + 0.929, z0: PRINTER.z0 + 0.003, z1: PRINTER.z0 + 0.01 };
export const JOB_GLOW = { x: (JOB_LIGHT.x0 + JOB_LIGHT.x1) / 2, y: (JOB_LIGHT.y0 + JOB_LIGHT.y1) / 2, z: JOB_LIGHT.z0 - 0.012 };
export function buildJobLight(b, on, m = M) {
  const L = JOB_LIGHT;
  b.box([L.x0, L.y0, L.z0], [L.x1, L.y1, L.z1], on ? m.jobOn : m.jobOff, { edges: on ? 0 : 15 });
}

// The printout: one plain page (A4) with a heading and a few grey lines of type, built lying flat round the
// origin (its face up, +y; its head toward -z), so officeWorld.js can stand it wherever it is. It glows by
// itself like the light it is read by, so officeWorld.js hides it in a blackout.
export const PAGE = { w: 0.21, l: 0.297, t: 0.0016 };
export function buildPrintout(b, m = M) {
  const { w, l, t } = PAGE, y = t / 2, x0 = -w / 2 + 0.024;
  b.box([-w / 2, -y, -l / 2], [w / 2, y, l / 2], m.printout, { tile: 0.3, edges: 0 });
  const line = (z, len, mat) => b.box([x0, y, z], [x0 + len, y + 0.0004, z + 0.0045], mat, { edges: 0, skip: 1 << 3 });
  line(-l / 2 + 0.03, 0.09, m.typeHead);
  const lens = [0.155, 0.16, 0.148, 0.158, 0.1, 0.156, 0.161, 0.152, 0.12, 0.159, 0.15, 0.07];
  lens.forEach((len, i) => line(-l / 2 + 0.058 + i * 0.0165 + (i > 4 ? 0.012 : 0), len, m.type));
}

// Where the printout is on its way, in the office frame: {x, y, z} its centre and {rx, ry, rz} a rotation in
// the 'YXZ' order (three.js Euler), for officeWorld.js.
// trayPage(k): k 0 still inside the printer's slot, 1 out in the tray, with its tail just in the slot.
export function trayPage(k) {
  const { tray, z0 } = PRINTER, e = smoothstep(Math.min(1, Math.max(0, k)));
  const zIn = z0 + PAGE.l / 2 + 0.01, zOut = z0 - PAGE.l / 2 + 0.035;
  const yIn = tray.y + 0.06, yOut = tray.y + 0.002 + PAGE.t / 2;
  return { x: (tray.x0 + tray.x1) / 2, y: yIn + (yOut - yIn) * e, z: zIn + (zOut - zIn) * e, rx: 0, ry: 0, rz: 0 };
}
// shredPage(k): the page stood on its head over the shredder's slot (its face to the room), held there a
// moment, then drawn down into the slot; at 1 it is gone (inside the cutting head, out of sight).
export const SHRED_TOP = F + 0.763;
export function shredPage(k) {
  const e = smoothstep(Math.min(1, Math.max(0, (k - 0.15) / 0.75)));
  const yHeld = SHRED_TOP + 0.03 + PAGE.l / 2, yGone = SHRED_TOP - PAGE.l / 2 - 0.01;
  return { x: (SHREDDER.x0 + SHREDDER.x1) / 2, y: yHeld + (yGone - yHeld) * e, z: (SHREDDER.z0 + SHREDDER.z1) / 2, rx: -Math.PI / 2, ry: -Math.PI / 2, rz: 0 };
}
// handPage(raise): the page in your hand, in the camera's own frame (x right, y up, z back toward you), at the
// bottom right of the view, tilted back to be read; raise 0 is down out of view, 1 held up. It is drawn a
// little smaller than life and close to the eye, so it always reads as a held page; s is that scale. The
// rotation here is in the 'XYZ' order: a small turn in the page's own plane (ry), then stood up (rx).
export const HAND = { x: 0.132, y: -0.112, z: -0.26, drop: 0.2, tilt: 1.05, twist: -0.18, s: 0.38 };
export function handPage(raise) {
  const r = smoothstep(Math.min(1, Math.max(0, raise)));
  return { x: HAND.x, y: HAND.y - (1 - r) * HAND.drop, z: HAND.z, rx: HAND.tilt, ry: HAND.twist, rz: 0, s: HAND.s };
}
function smoothstep(t) { return t * t * (3 - 2 * t); }

// One filing cabinet of the row: four drawers facing the room, each with a handle and a label nobody filled in.
export function buildCabinet(b, k, m = M) {
  const c = cabinetBox(k), n = 4, dh = (CABINETS.h - 0.07) / n, zm = (c.z0 + c.z1) / 2;
  b.box([c.x0, c.y0, c.z0 + 0.005], [c.x1, c.y1, c.z1 - 0.005], m.steel, { tile: 0.45, skip: 1 << 3 });
  for (let j = 0; j < n; j++) {
    const y0 = c.y0 + 0.045 + j * dh, y1 = y0 + dh - 0.025;
    b.box([c.x1, y0, c.z0 + 0.035], [c.x1 + 0.012, y1, c.z1 - 0.035], m.steel, { tile: 0.45 });
    b.box([c.x1 + 0.012, y1 - 0.085, zm - 0.11], [c.x1 + 0.03, y1 - 0.065, zm + 0.11], m.metal);
    b.box([c.x1 + 0.012, y1 - 0.2, zm - 0.065], [c.x1 + 0.015, y1 - 0.135, zm + 0.065], m.paper);
  }
}

// The strip lights: metal trays on the ceiling, four to a row. The trays ride the ceiling's panel; the
// diffusers under them (the part that glows) are their own mesh, so a row can switch.
export function stripFittings(row) {
  const z = STRIPS.z[row];
  return STRIPS.x.map(cx => ({ x0: cx - STRIPS.len / 2, x1: cx + STRIPS.len / 2, z0: z - STRIPS.wide / 2, z1: z + STRIPS.wide / 2 }));
}
export function buildStripTrays(b, m = M) {
  const y = ROOM.y1;
  for (let row = 0; row < STRIPS.z.length; row++) for (const f of stripFittings(row)) {
    b.box([f.x0, y - 0.07, f.z0], [f.x1, y, f.z1], m.metal, { tile: 0.5, skip: 1 << 2 });
  }
}
// lit: one flag a row.
export function buildStripDiffusers(b, lit = []) {
  const y = ROOM.y1 - 0.07;
  for (let row = 0; row < STRIPS.z.length; row++) for (const f of stripFittings(row)) {
    b.box([f.x0 + 0.05, y - 0.022, f.z0 + 0.05], [f.x1 - 0.05, y, f.z1 - 0.05], lit[row] ? GLOW.tubeOn : GLOW.tubeOff, { tile: 0.5, skip: 1 << 2 });
  }
}

// A paper stack on the left of the desk, and a sill under the window.
export function buildPaper(b, m = M) {
  const R = rotY(0.1), pv = [4.74, D, 2.95];
  for (let k = 0; k < 3; k++) {
    const r = rotY(0.1 + (k - 1) * 0.05);
    b.box([4.6 + k * 0.004, D + k * 0.014, 2.8], [4.88 + k * 0.004, D + (k + 1) * 0.014, 3.1], m.paper, { rot: r, pivot: pv, skip: 1 << 3 });
  }
  return R;
}
export function buildSill(b, m = M) {
  b.box([WINDOW.x0 - 0.12, WINDOW.y0 - 0.04, WINDOW.z - 0.1], [WINDOW.x1 + 0.12, WINDOW.y0, WINDOW.z + 0.02], m.wood, { tile: 0.55 });
}

// The blinds behind the chair. glow 0..1 (interruption 2): the slats tip open and warm light shows between
// them; the slats themselves pick up a little of the gold.
export function buildBlinds(b, glow, m = M) {
  const { x0, x1, top, bottom, z } = BLINDS, n = 20, step = (top - 0.06 - bottom) / n;
  const tilt = (1.18 - 0.5 * glow), lit = glow > 0.02;
  const slat = lit ? { color: mixHex('#d8d4cc', GOLD, 0.7 * glow), kind: 0, emit: 0.6 * glow, sky: 1 } : M.plasticLight;
  for (let k = 0; k < n; k++) {
    const y = top - 0.07 - k * step, c = [(x0 + x1) / 2, y, z];
    b.box([x0, y - 0.0035, z - 0.028], [x1, y + 0.0035, z + 0.028], slat, { rot: rotX(tilt), pivot: c, tile: 0.62 });
  }
  b.box([x0 - 0.03, top - 0.06, z - 0.05], [x1 + 0.03, top + 0.02, z + 0.04], m.plasticLight, { tile: 0.45 });
  b.box([x0 - 0.01, bottom - 0.03, z - 0.02], [x1 + 0.01, bottom - 0.012, z + 0.02], m.plasticLight, { tile: 0.45 });
  for (const lx of [x0 + 0.5, (x0 + x1) / 2, x1 - 0.5]) b.box([lx - 0.003, bottom - 0.02, z + 0.026], [lx + 0.003, top - 0.06, z + 0.031], m.ink, { edges: 0 });
  b.beam([x1 - 0.2, top - 0.06, z + 0.045], [x1 - 0.2, bottom + 0.25, z + 0.045], 0.008, m.plasticLight);
}

// What is behind the blinds: a sheet outside the window, dark until it glows gold (strongly, sky 0).
export function buildBackdrop(b, glow) {
  const z = WINDOW.z + 1.03, m = glow > 0.01 ? { color: mixHex('#55524c', GOLD, Math.min(1, glow * 1.4)), kind: 0, emit: glow, sky: 0 } : M.plastic;
  b.quad([[WINDOW.x1 + 0.3, WINDOW.y0 - 0.3, z], [WINDOW.x0 - 0.3, WINDOW.y0 - 0.3, z], [WINDOW.x0 - 0.3, WINDOW.y1 + 0.3, z], [WINDOW.x1 + 0.3, WINDOW.y1 + 0.3, z]], [0, 0, -1], m, 1, 0);
}

// Paint drips from under the screen onto the keyboard (interruption 4). v 0..1: the streaks run down the
// monitor's lip, hang, reach the keys and spread there. Painted, in the island's colours.
export const DRIPS = [
  { dx: -0.36, d: 0.0, w: 0.016, col: 0 }, { dx: -0.19, d: 0.18, w: 0.012, col: 1 }, { dx: -0.04, d: 0.06, w: 0.02, col: 2 },
  { dx: 0.11, d: 0.27, w: 0.013, col: 3 }, { dx: 0.24, d: 0.12, w: 0.017, col: 4 }, { dx: 0.4, d: 0.34, w: 0.012, col: 5 },
];
export function buildDrips(b, v, outdoors = false) {
  if (!(v > 0)) return;
  const S = HOME_SCREEN, y0 = S.y - S.h / 2, lip = y0 - 0.08, zf = BEZEL_Z + 0.003, key = D + 0.031, up = [0, 1, 0], fwd = [0, 0, 1];
  for (const d of DRIPS) {
    const p = Math.min(1, Math.max(0, (v - d.d) / 0.62));
    if (p <= 0) continue;
    const m = (outdoors ? outdoor : painted)(PAINT[d.col]), x = S.x + d.dx, w = d.w;
    // where it left the screen: a little pool along the bottom edge
    b.disc([x, y0 + 0.002, zf], fwd, [1, 0, 0], w * 0.9, 10, m, { rim: false, radius: k => w * (0.75 + 0.35 * Math.abs(Math.sin(k * 1.7 + d.dx * 20))) });
    // the run down the lip, ending in a round head
    const run = Math.min(1, p / 0.45), yEnd = y0 - run * (y0 - lip - 0.004);
    b.box([x - w * 0.32, yEnd, zf - 0.002], [x + w * 0.32, y0, zf], m, { edges: 0 });
    b.disc([x, yEnd, zf + 0.001], fwd, [1, 0, 0], w * 0.55, 10, m, { rim: false });
    if (p <= 0.45) continue;
    // a thread of paint from the lip down to the keys
    const fall = Math.min(1, (p - 0.45) / 0.2), yb = lip - fall * (lip - key);
    b.box([x - w * 0.14, yb, zf - 0.004], [x + w * 0.14, lip, zf - 0.0015], m, { edges: 0 });
    if (p <= 0.6) continue;
    // and the puddle spreading over the keys, ragged at the edge
    const sp = Math.min(1, (p - 0.6) / 0.4), r = 0.01 + sp * (0.022 + w * 1.4);
    b.disc([x, key + 0.0015, zf + r * 0.45], up, [1, 0, 0], r, 14, m, { rim: false, radius: k => r * (0.72 + 0.34 * Math.abs(Math.sin(k * 2.3 + d.dx * 31)) + 0.12 * Math.sin(k * 5.1)) });
    if (sp > 0.5) b.disc([x + w * 0.9, key + 0.002, zf + r * 1.3], up, [1, 0, 0], r * 0.35, 9, m, { rim: false });
  }
}

// Leaves drifting in front of the blinds and lying where they landed. leaves: [{x, y, z, yaw, tilt, roll,
// size, col}] (officeWorld.js moves them).
export const LEAF_COLOURS = ['#7fb36a', '#a3c45a', '#e3b24a', '#d98a3a', '#9cc46c'];
export function buildLeaves(b, leaves) {
  for (const l of leaves) {
    const m = painted(LEAF_COLOURS[l.col % LEAF_COLOURS.length]), R = mul3(rotY(l.yaw), mul3(rotX(l.tilt), rotZ(l.roll)));
    const at = v => applyMat(R, v, [l.x, l.y, l.z]), s = l.size;
    leafQuad(b, at([0, 0, -s]), at([0, 0, s]), s * 0.45, m);
    b.beam(at([0, 0, -s]), at([0, 0, -s * 1.35]), 0.006, m);
  }
}

// ---------------------------------------------------------------- the shell, cut into paper panels
// The mesher meshes the whole office world; splitShell keeps only faces that face into the room (or into
// the window hole) and sorts them by the wall they belong to. Returns { [panel]: [quad indices] }.
export const PANEL_KEYS = ['ceiling', 'front', 'east', 'west', 'back', 'floor'];
export function splitShell(m) {
  const out = { ceiling: [], front: [], east: [], west: [], back: [], floor: [] };
  if (!m) return out;
  const q = m.vertexCount / 4;
  for (let k = 0; k < q; k++) {
    let cx = 0, cy = 0, cz = 0;
    for (let j = 0; j < 4; j++) { cx += m.position[(k * 4 + j) * 3]; cy += m.position[(k * 4 + j) * 3 + 1]; cz += m.position[(k * 4 + j) * 3 + 2]; }
    cx /= 4; cy /= 4; cz /= 4;
    const nx = Math.round(m.normal[k * 16] / 127), ny = Math.round(m.normal[k * 16 + 1] / 127), nz = Math.round(m.normal[k * 16 + 2] / 127);
    const fx = Math.floor(cx + nx * 0.5), fy = Math.floor(cy + ny * 0.5), fz = Math.floor(cz + nz * 0.5);
    if (inWindow(fx, fy, fz)) { out.back.push(k); continue; }
    if (!inInterior(fx, fy, fz)) continue;
    const key = ny > 0 ? 'floor' : ny < 0 ? 'ceiling' : nx > 0 ? 'west' : nx < 0 ? 'east' : nz > 0 ? 'front' : 'back';
    out[key].push(k);
  }
  return out;
}

// A subset of quads of a mesh (indices from splitShell), as a new mesh in the same layout.
export function pickQuads(m, quads) {
  const n = quads.length, nv = n * 4;
  const r = { position: new Float32Array(nv * 3), normal: new Int8Array(nv * 4), color: new Uint8Array(nv * 4), accent: new Uint8Array(nv * 4), face: new Uint8Array(nv * 4), light: new Uint8Array(nv * 4), index: new Uint16Array(n * 6), vertexCount: nv, indexCount: n * 6 };
  quads.forEach((k, i) => {
    r.position.set(m.position.subarray(k * 12, k * 12 + 12), i * 12);
    for (const a of ['normal', 'color', 'accent', 'face', 'light']) r[a].set(m[a].subarray(k * 16, k * 16 + 16), i * 16);
    // the mesher's own triangle split for this quad, rebased
    for (let j = 0; j < 6; j++) r.index[i * 6 + j] = m.index[k * 6 + j] - k * 4 + i * 4;
  });
  return r;
}

// Every quad of a mesh split into n x n smaller ones: positions and light interpolated, each piece its own
// face (0..1 uv, so ink lines, hatching and patterns come at 1 / n the size), ink only on the outer border.
export function subdivide(m, n = 2) {
  if (!m || n <= 1) return m;
  const q = m.vertexCount / 4, nq = q * n * n, nv = nq * 4;
  const r = { position: new Float32Array(nv * 3), normal: new Int8Array(nv * 4), color: new Uint8Array(nv * 4), accent: new Uint8Array(nv * 4), face: new Uint8Array(nv * 4), light: new Uint8Array(nv * 4), index: nv > 65535 ? new Uint32Array(nq * 6) : new Uint16Array(nq * 6), vertexCount: nv, indexCount: nq * 6 };
  const CU = [0, 1, 1, 0], CV = [0, 0, 1, 1];
  let o = 0;
  for (let k = 0; k < q; k++) {
    const v0 = k * 4, edges = m.face[v0 * 4 + 3], kind = m.face[v0 * 4 + 2];
    // bilinear over the quad's corners in (u, v) order (-1,-1), (1,-1), (1,1), (-1,1)
    const lerp4 = (arr, stride, c, a, bb) => {
      const w = [(1 - a) * (1 - bb), a * (1 - bb), a * bb, (1 - a) * bb];
      return w[0] * arr[(v0) * stride + c] + w[1] * arr[(v0 + 1) * stride + c] + w[2] * arr[(v0 + 2) * stride + c] + w[3] * arr[(v0 + 3) * stride + c];
    };
    const flip = m.index[k * 6] === v0 + 1;   // the mesher's diagonal choice, kept
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const e = ((i === 0 ? 1 : 0) | (i === n - 1 ? 2 : 0) | (j === 0 ? 4 : 0) | (j === n - 1 ? 8 : 0)) & edges;
      for (let c = 0; c < 4; c++) {
        const a = (i + CU[c]) / n, bb = (j + CV[c]) / n, vi = o + c;
        for (let t = 0; t < 3; t++) r.position[vi * 3 + t] = lerp4(m.position, 3, t, a, bb);
        for (let t = 0; t < 4; t++) {
          r.normal[vi * 4 + t] = m.normal[v0 * 4 + t];
          r.color[vi * 4 + t] = Math.round(lerp4(m.color, 4, t, a, bb));
          r.accent[vi * 4 + t] = m.accent[v0 * 4 + t];
          r.light[vi * 4 + t] = Math.round(lerp4(m.light, 4, t, a, bb));
        }
        r.face[vi * 4] = CU[c] * 255; r.face[vi * 4 + 1] = CV[c] * 255; r.face[vi * 4 + 2] = kind; r.face[vi * 4 + 3] = e;
      }
      const ii = (o / 4) * 6, I = r.index;
      if (flip) { I[ii] = o + 1; I[ii + 1] = o + 2; I[ii + 2] = o + 3; I[ii + 3] = o + 1; I[ii + 4] = o + 3; I[ii + 5] = o; }
      else { I[ii] = o; I[ii + 1] = o + 1; I[ii + 2] = o + 2; I[ii + 3] = o; I[ii + 4] = o + 2; I[ii + 5] = o + 3; }
      o += 4;
    }
  }
  return r;
}

// Every quad split into ku x kv for bending only: uv, ink bits and pattern carry across, so the drawing is
// unchanged (lines still fall on the parent's border) while a peeling sheet curls smoothly. A sheet only
// curls along the way it rolls (a wall face's v), so the other way can stay whole.
export function tessellate(m, ku = 4, kv = ku) {
  if (!m || (ku <= 1 && kv <= 1)) return m;
  const q = m.vertexCount / 4, nq = q * ku * kv, nv = nq * 4;
  const r = { position: new Float32Array(nv * 3), normal: new Int8Array(nv * 4), color: new Uint8Array(nv * 4), accent: new Uint8Array(nv * 4), face: new Uint8Array(nv * 4), light: new Uint8Array(nv * 4), index: nv > 65535 ? new Uint32Array(nq * 6) : new Uint16Array(nq * 6), vertexCount: nv, indexCount: nq * 6 };
  const CU = [0, 1, 1, 0], CV = [0, 0, 1, 1];
  let o = 0;
  for (let p = 0; p < q; p++) {
    const v0 = p * 4, flip = m.index[p * 6] === v0 + 1;
    const lerp4 = (arr, stride, c, a, b) => (1 - a) * (1 - b) * arr[v0 * stride + c] + a * (1 - b) * arr[(v0 + 1) * stride + c] + a * b * arr[(v0 + 2) * stride + c] + (1 - a) * b * arr[(v0 + 3) * stride + c];
    for (let j = 0; j < kv; j++) for (let i = 0; i < ku; i++) {
      for (let c = 0; c < 4; c++) {
        const a = (i + CU[c]) / ku, b = (j + CV[c]) / kv, vi = o + c;
        for (let t = 0; t < 3; t++) r.position[vi * 3 + t] = lerp4(m.position, 3, t, a, b);
        for (let t = 0; t < 4; t++) {
          r.normal[vi * 4 + t] = m.normal[v0 * 4 + t];
          r.color[vi * 4 + t] = Math.round(lerp4(m.color, 4, t, a, b));
          r.accent[vi * 4 + t] = m.accent[v0 * 4 + t];
          r.light[vi * 4 + t] = Math.round(lerp4(m.light, 4, t, a, b));
        }
        r.face[vi * 4] = Math.round(lerp4(m.face, 4, 0, a, b)); r.face[vi * 4 + 1] = Math.round(lerp4(m.face, 4, 1, a, b));
        r.face[vi * 4 + 2] = m.face[v0 * 4 + 2]; r.face[vi * 4 + 3] = m.face[v0 * 4 + 3];
      }
      const ii = (o / 4) * 6, I = r.index;
      if (flip) { I[ii] = o + 1; I[ii + 1] = o + 2; I[ii + 2] = o + 3; I[ii + 3] = o + 1; I[ii + 4] = o + 3; I[ii + 5] = o; }
      else { I[ii] = o; I[ii + 1] = o + 1; I[ii + 2] = o + 2; I[ii + 3] = o; I[ii + 4] = o + 2; I[ii + 5] = o + 3; }
      o += 4;
    }
  }
  return r;
}

// Several meshes in the same layout as one.
export function concatMeshes(list) {
  const ms = list.filter(Boolean);
  const nv = ms.reduce((s, m) => s + m.vertexCount, 0), ni = ms.reduce((s, m) => s + m.indexCount, 0);
  const r = { position: new Float32Array(nv * 3), normal: new Int8Array(nv * 4), color: new Uint8Array(nv * 4), accent: new Uint8Array(nv * 4), face: new Uint8Array(nv * 4), light: new Uint8Array(nv * 4), index: nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), vertexCount: nv, indexCount: ni };
  let v = 0, i = 0;
  for (const m of ms) {
    r.position.set(m.position, v * 3);
    for (const a of ['normal', 'color', 'accent', 'face', 'light']) r[a].set(m[a], v * 4);
    for (let k = 0; k < m.indexCount; k++) r.index[i + k] = m.index[k] + v;
    v += m.vertexCount; i += m.indexCount;
  }
  return r;
}

// ---------------------------------------------------------------- the peel
// Each wall and the ceiling is a sheet with a frame: O on its hinge edge (where the roll ends), U across,
// H from the hinge toward the edge that lets go first, N into the room. Panels peel in turn over the peel's
// 0..1 (span), the floor last. stop: how far above the hinge the roll stops (the front wall stops above
// the desk and the rest of it sinks away behind it); rmax: the largest the scroll gets.
const { x0: RX0, x1: RX1, y0: RY0, y1: RY1, z0: RZ0, z1: RZ1 } = ROOM;
export const PANELS = {
  ceiling: { O: [RX0, RY1, RZ0], U: [1, 0, 0], H: [0, 0, 1], N: [0, -1, 0], W: RX1 - RX0, L: RZ1 - RZ0, span: [0.0, 0.42], stop: 0, rmax: 0.3 },
  front: { O: [RX0, RY0, RZ0], U: [1, 0, 0], H: [0, 1, 0], N: [0, 0, 1], W: RX1 - RX0, L: RY1 - RY0, span: [0.1, 0.55], stop: 0.92, rmax: 0.13 },
  east: { O: [RX1, RY0, RZ0], U: [0, 0, 1], H: [0, 1, 0], N: [-1, 0, 0], W: RZ1 - RZ0, L: RY1 - RY0, span: [0.2, 0.65], stop: 0, rmax: 0.28 },
  west: { O: [RX0, RY0, RZ1], U: [0, 0, -1], H: [0, 1, 0], N: [1, 0, 0], W: RZ1 - RZ0, L: RY1 - RY0, span: [0.24, 0.7], stop: 0, rmax: 0.28 },
  back: { O: [RX1, RY0, RZ1], U: [-1, 0, 0], H: [0, 1, 0], N: [0, 0, -1], W: RX1 - RX0, L: RY1 - RY0, span: [0.3, 0.78], stop: 0, rmax: 0.28 },
  floor: { span: [0.5, 1.0] },
};
export const panelTime = (key, t) => { const [a, b] = PANELS[key].span; return Math.min(1, Math.max(0, (t - a) / (b - a))); };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const ROLL_END = 0.8, SLANT = 0.45;

// Where a point of a sheet goes when its panel is `tau` (0..1) through its peel. p: [x, y, z] (office
// coordinates), n: its normal (or null). Writes outP / outN. The sheet lets go along a slanted front that
// sweeps from the far edge toward the hinge; the part behind the front curls into the room, drawing on the
// inside, so what you see of the scroll is the blank back of the paper; the scroll tightens as it grows,
// and at the end it shrinks to nothing as it lifts away through where the wall was. inset moves the whole
// sheet that far into the room (the island's ground and hills stand right behind the walls).
// Returns false once it has vanished.
export function peelVertex(F, tau, p, n, outP, outN, inset = 0) {
  const rx = p[0] - F.O[0], ry = p[1] - F.O[1], rz = p[2] - F.O[2];
  const u = rx * F.U[0] + ry * F.U[1] + rz * F.U[2], h = rx * F.H[0] + ry * F.H[1] + rz * F.H[2];
  const o = rx * F.N[0] + ry * F.N[1] + rz * F.N[2] + inset;
  const stop = F.stop || 0, span = F.L - stop, S = span * SLANT, tr = Math.min(1, tau / ROLL_END);
  const front = stop + Math.max(0, (1 - smooth(0, 1, tr)) * (span + S) - S * Math.min(1, Math.max(0, u / F.W)));
  const R = Math.min(F.rmax || 0.3, 0.1 + 0.09 * Math.sqrt(Math.max(0, F.L - front)));
  const v = smooth(ROLL_END, 1, tau);
  let hh = h, nn = o, sinT = 0, cosT = 1;
  if (h > front) {
    // an Archimedean scroll round (front, R): the radius shrinks a little each turn so the layers never touch
    const d = h - front;
    let th = d / R;
    const r0 = R * Math.max(0.35, 1 - 0.11 * th / (Math.PI * 2));
    th = d / ((R + r0) / 2);
    const r = R * Math.max(0.35, 1 - 0.11 * th / (Math.PI * 2));
    const ro = Math.max(0.12 * r, r - o);   // things on the wall ride inside the scroll
    sinT = Math.sin(th); cosT = Math.cos(th);
    hh = front + ro * sinT;
    nn = R - ro * cosT;
    if (v > 0) {   // the end: the scroll shrinks into its axis and lifts away through the wall
      hh = front + (hh - front) * (1 - v) + 0.45 * v;
      nn = R + (nn - R) * (1 - v) - 0.9 * v;
    }
  } else if (v > 0) {
    hh = h - v * (stop + 0.4);   // what is left below a stop sinks away behind the desk
  }
  outP[0] = F.O[0] + F.U[0] * u + F.H[0] * hh + F.N[0] * nn;
  outP[1] = F.O[1] + F.U[1] * u + F.H[1] * hh + F.N[1] * nn;
  outP[2] = F.O[2] + F.U[2] * u + F.H[2] * hh + F.N[2] * nn;
  if (n && outN) {
    const nu = n[0] * F.U[0] + n[1] * F.U[1] + n[2] * F.U[2], nh = n[0] * F.H[0] + n[1] * F.H[1] + n[2] * F.H[2], nN = n[0] * F.N[0] + n[1] * F.N[1] + n[2] * F.N[2];
    const h2 = nh * cosT - nN * sinT, n2 = nh * sinT + nN * cosT;
    outN[0] = F.U[0] * nu + F.H[0] * h2 + F.N[0] * n2;
    outN[1] = F.U[1] * nu + F.H[1] * h2 + F.N[1] * n2;
    outN[2] = F.U[2] * nu + F.H[2] * h2 + F.N[2] * n2;
  }
  return tau < 1;
}

// The floor sinks under the meadow from the walls inward, with a ragged edge. Returns how far a point at
// x, z has sunk (0..1) when the floor is `tau` through its turn.
const FLOOR_REACH = { x: 10, z: 11 };   // how far from your chair the floor is the first to go
export function floorThreshold(x, z) {
  const dx = (x - SEAT.x) / FLOOR_REACH.x, dz = (z - 3.0) / FLOOR_REACH.z, d = Math.min(1, Math.hypot(dx, dz));
  const jitter = hash2(Math.round(x * 2), Math.round(z * 2)) - 0.5;
  return Math.min(0.93, Math.max(0.07, 0.95 - d * 0.85 + jitter * 0.18));      // every spot's turn fits inside 0..1
}
export const floorSink = (x, z, tau) => smooth(floorThreshold(x, z) - 0.07, floorThreshold(x, z) + 0.07, tau);
// How far the floor at a spot must sink to be out of sight. `below`: how many blocks under the floor the
// island's ground lies there (0: level with the floor, or higher). Level ground only needs the floor tucked
// under the grass; lower ground needs it all the way down.
export const floorDepth = below => (below > 0 ? below + 0.2 : 0.09);
// A whole thing standing on the floor (another desk, a cabinet, the cooler) goes down in one piece as the
// floor under it goes: from when to when (of the floor's own 0..1) and how far (its height, and on down to
// the ground under it). All of them are gone before the floor is; only your own desk is left.
export const SINK_SPAN = 0.3, SINK_LATEST = 0.62;
export function sinkOf(box, below = 0) {
  const from = Math.max(0, Math.min(SINK_LATEST, floorThreshold((box.x0 + box.x1) / 2, (box.z0 + box.z1) / 2)) - 0.08);
  return { from, to: from + SINK_SPAN, depth: box.y1 - box.y0 + 0.15 + Math.max(0, below) };
}
export const sunk = (sink, tau) => sink.depth * smooth(sink.from, sink.to, tau);
// The island's own blocks inside the room come back a band at a time as the floor goes (each band remeshes
// its chunks once): the band of the floor's 0..1 at which the blocks at x, z are back. Never later than the
// floor there starts down, so no bare earth shows where a hillside is still to come.
export const REVEAL_BANDS = 10;
export const revealBand = (x, z) => Math.max(0, Math.floor((floorThreshold(x, z) - 0.07) * REVEAL_BANDS) / REVEAL_BANDS);
function hash2(x, z) { let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

// ---------------------------------------------------------------- the five arrivals
// The resting look of the room after each stage (docs/STORY.md). Cumulative: the office loses one more
// piece of its grey each time. rows: the strip lights (from the dark on they never come back). monitors:
// what the other eleven screens show: the inbox, then nothing from the dark on (the room is lit only by
// your own screen, the fireflies and the painted things), then the island once it is morning in the office.
export const STAGES = [
  { glow: 0, flower: false, lamp: true, rows: true, monitors: 'inbox', drips: 0, peel: 0 },     // 0 the grey office
  { glow: 0, flower: false, lamp: true, rows: true, monitors: 'inbox', drips: 0, peel: 0 },     // 1 the first colour (the lights come back after it)
  { glow: 1, flower: false, lamp: true, rows: true, monitors: 'inbox', drips: 0, peel: 0 },     // 2 light at the blinds
  { glow: 1, flower: true, lamp: true, rows: true, monitors: 'inbox', drips: 0, peel: 0 },      // 3 the flower in the pencil cup
  { glow: 1, flower: true, lamp: false, rows: false, monitors: 'off', drips: 1, peel: 0 },      // 4 the dark: every light and every other screen out, paint drips
  // 5 the window will not close: the room as stage 4 left it, every screen showing the island (the morning
  // put it there). Its own change, the walls peeling away, is props.peel (the story times it with the
  // camera); a peel that reaches 1 leaves the desk in the meadow.
  { glow: 1, flower: true, lamp: false, rows: false, monitors: 'island', drips: 1, peel: 0 },
];
// How each stage plays when it follows the one before (seconds): [prop, to, delay, duration].
export const STAGE_MOVES = [
  [],
  [],
  [['glow', 1, 0, 2.6]],
  [['flower', 1, 0, 1.6]],
  [['rows', 0, 0, 1.2], ['monitors', 'off', 0, 1.2], ['lamp', 0, 1.2, 1.5], ['drips', 1, 2.6, 6]],
  [['monitors', 'island', 0, 3]],
];

// ---------------------------------------------------------------- the strip lights going out and coming on
// The order the rows switch in: the farthest from your desk first. That is also back to front.
export const ROWS_FAR_FIRST = STRIPS.z.map((z, r) => r).sort((a, b) => Math.abs(STRIPS.z[b] - SEAT.z) - Math.abs(STRIPS.z[a] - SEAT.z));
// A strip light striking: after it first comes on it goes off, on, off, on (seconds after the strike).
export const STUTTER = [0.07, 0.13, 0.21, 0.31];
// Arrival 1: the rows that are lit go out one at a time toward your desk, then your lamp (if it is lit).
// rows: one flag a row. Returns the steps [{at, row} | {at, lamp: true}] in order; the last one leaves a
// beat of dark before `seconds` is up.
export function lightsOutPlan(rows, lampLit, seconds) {
  const order = ROWS_FAR_FIRST.filter(r => rows[r]), n = order.length + (lampLit ? 1 : 0);
  if (!n) return [];
  const gap = Math.max(0, Number(seconds) || 0) / n;
  const steps = order.map((row, k) => ({ at: k * gap, row }));
  if (lampLit) steps.push({ at: order.length * gap, lamp: true });
  return steps;
}
// The opening: every row strikes in turn from the back of the room to the front, stuttering as it catches,
// then your lamp (if the stage has it). Steps [{at, row, strike: true} | {at, row, shown} | {at, lamp: true}]
// sorted by time: strike is the row coming on (its clack), shown what the tube does as it stutters.
export function lightsOnPlan(seconds, lamp) {
  const dur = Math.max(0, Number(seconds) || 0), gap = (dur * 0.82) / ROWS_FAR_FIRST.length, k = Math.min(1, gap / 0.4), steps = [];
  ROWS_FAR_FIRST.forEach((row, n) => {
    steps.push({ at: n * gap, row, strike: true });
    STUTTER.forEach((t, j) => steps.push({ at: n * gap + t * k, row, shown: j % 2 === 1 }));
  });
  if (lamp) steps.push({ at: dur * 0.92, lamp: true });
  return steps.sort((a, b) => a.at - b.at);
}

// ---------------------------------------------------------------- your own screen mirrors the computer
// Lane D's page is only drawn while you sit at it; from across the room your screen is a mesh like the
// other eleven, so chairs and monitors in the way hide it as they should. What that mesh shows for each
// mode the computer says it is in (desktop:screen {mode}), and whether the screen lights your desk:
//   work    the same grey inbox every other desk shows at rest
//   dot     one dot of colour on black
//   dark    off
//   island  off: lane H's live view of the island sits just in front of it, and that is what glows
export const OWN_SCREEN = {
  work: { look: 'inbox', glow: true },
  dot: { look: 'dot', glow: false },
  dark: { look: 'off', glow: false },
  island: { look: 'off', glow: true },
};
// Nothing said yet, no computer at all, or a word this room does not know: the computer is at work.
export const ownScreenMode = mode => (typeof mode === 'string' && Object.hasOwn(OWN_SCREEN, mode) ? mode : 'work');
export const ownScreen = mode => OWN_SCREEN[ownScreenMode(mode)];

// ---------------------------------------------------------------- the other screens changing one by one
// The order a list of desks changes in: 'far' is the farthest from your own desk first; 'random' a shuffle
// (rand: a 0..1 source). Returns indices into `desks`.
export function screenOrder(desks, how = 'random', rand = Math.random) {
  const order = desks.map((d, k) => k);
  if (how === 'far') {
    const far = d => Math.hypot(d.x - MINE.x, d.z - MINE.z);
    return order.sort((a, b) => far(desks[b]) - far(desks[a]) || a - b);
  }
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)), t = order[i]; order[i] = order[j]; order[j] = t; }
  return order;
}

// ---------------------------------------------------------------- placement in the island
// The office stands where its desk is the meadow desk's cell (places.meadowDesk: the cell the desk stands
// in, grass at y - 1, forward = (-sin yaw, 0, -cos yaw) looks over the desk at the lake); the chair is in
// the cell behind it. The yaw snaps to a quarter turn and the desk's cell centre is a column centre, so the
// room's blocks line up with the island's grid (patterns hash per block).
// island = R(yaw) * (local - DESK_CELL) + spot centre, with R the three.js rotation about y.
export function placement(spot) {
  const s = spot && Number.isFinite(spot.x) ? spot : { x: 0, y: FLOOR_Y, z: 0, yaw: 0 };
  const q = ((Math.round((s.yaw || 0) / (Math.PI / 2)) % 4) + 4) % 4, yaw = q * (Math.PI / 2);
  const c = Math.round(Math.cos(yaw)), sn = Math.round(Math.sin(yaw));
  const wx = Math.floor(s.x) + 0.5, wz = Math.floor(s.z) + 0.5, wy = Math.floor(s.y);
  // translation t so that R * DESK_CELL + t = (wx, wz)
  const tx = wx - (c * DESK_CELL.x + sn * DESK_CELL.z), tz = wz - (-sn * DESK_CELL.x + c * DESK_CELL.z), ty = wy - FLOOR_Y;
  const toWorld = (p, out = {}) => { const x = p.x, z = p.z; out.x = c * x + sn * z + tx; out.y = p.y + ty; out.z = -sn * x + c * z + tz; return out; };
  const toLocal = (p, out = {}) => { const x = p.x - tx, z = p.z - tz; out.x = c * x - sn * z; out.y = p.y - ty; out.z = sn * x + c * z; return out; };
  const dirToWorld = (d, out = {}) => { out.x = c * d.x + sn * d.z; out.y = d.y; out.z = -sn * d.x + c * d.z; return out; };
  return { yaw, quarter: q, position: { x: tx, y: ty, z: tz }, toWorld, toLocal, dirToWorld, cell: { x: Math.floor(s.x), y: wy, z: Math.floor(s.z) } };
}

// The room as the island sees it. The office stands a quarter turn and whole blocks away, so a box of the
// room is a box of the island.
export function boxToWorld(place, q) {
  const a = place.toWorld({ x: q.x0, y: q.y0, z: q.z0 }), b = place.toWorld({ x: q.x1, y: q.y1, z: q.z1 });
  return { ...q, x0: Math.min(a.x, b.x), y0: a.y, z0: Math.min(a.z, b.z), x1: Math.max(a.x, b.x), y1: b.y, z1: Math.max(a.z, b.z) };
}
// What player/physics.js needs to walk a body across the floor, in island coordinates: get(x, y, z) is a
// solid block id for every cell that is not the room's inside (walls, floor, ceiling, and the window too),
// boxes are the furniture.
export function groundFor(place) {
  const shell = BLOCK[BLOCKS_USED.wall].id, p = { x: 0, y: 0, z: 0 };
  return {
    boxes: SOLIDS.map(q => boxToWorld(place, q)),
    get(x, y, z) {
      p.x = x + 0.5; p.y = y + 0.5; p.z = z + 0.5;
      place.toLocal(p, p);
      return inInterior(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z)) ? 0 : shell;
    },
  };
}

// Your own desk's boxes (office coordinates) for clicks and anything else that needs them after the ending.
export const FURNITURE_BOXES = ['computer', 'desk', 'chair'].map(part => partBox(part, MINE));

// A built mesh moved by whole distances (a desk built round HOME stood where it belongs). Returns a copy.
export function translateMesh(m, dx = 0, dy = 0, dz = 0) {
  if (!m) return m;
  const position = new Float32Array(m.position);
  for (let i = 0; i < position.length; i += 3) { position[i] += dx; position[i + 1] += dy; position[i + 2] += dz; }
  return { ...m, position };
}

// ---------------------------------------------------------------- colour helpers
export function mixHex(a, b, t) {
  const A = hexRGB(a), B = hexRGB(b), c = A.map((v, i) => Math.round(v + (B[i] - v) * Math.min(1, Math.max(0, t))));
  return '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
}
