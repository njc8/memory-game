// Lane R: the office's pure parts (src/office/props.js): the floor's layout, what is solid and what can be
// used, the room, its light, the prop builder, the shell's paper panels, the peel, the placement in the
// island, the stages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as O from '../src/office/props.js';
import { meshChunk } from '../src/render/mesher.js';
import { BLOCKS } from '../src/world/blocks.js';
import { makeBody, moveBody } from '../src/player/physics.js';

const close = (a, b, eps = 1e-6, msg) => assert.ok(Math.abs(a - b) <= eps, (msg || '') + ` ${a} vs ${b}`);
const quadNormalOK = (m, k) => {
  const P = i => [m.position[i * 3], m.position[i * 3 + 1], m.position[i * 3 + 2]];
  const [a, b, c] = [m.index[k * 6], m.index[k * 6 + 1], m.index[k * 6 + 2]].map(P);
  const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const x = O.cross(e1, e2), v = m.index[k * 6];
  const n = [m.normal[v * 4] / 127, m.normal[v * 4 + 1] / 127, m.normal[v * 4 + 2] / 127];
  const area = Math.hypot(...x);
  return area < 1e-9 || (x[0] * n[0] + x[1] * n[1] + x[2] * n[2]) / area > 0.5;
};

test('the room is a closed shell, 20 by 14 by 3 inside, with a window behind the chair', () => {
  const w = O.buildOfficeWorld(), R = O.ROOM;
  assert.equal(w.sx, R.sx); assert.equal(w.sy, R.sy); assert.equal(w.sz, R.sz);
  assert.equal(R.x1 - R.x0, 20); assert.equal(R.z1 - R.z0, 14); assert.equal(R.y1 - R.y0, 3);
  assert.equal(w.cx * w.cz, 1, 'one chunk, so one meshChunk call draws the whole shell');
  const solid = (x, y, z) => BLOCKS[w.get(x, y, z)].lightBlock;
  for (let y = R.y0; y < R.y1; y++) for (let z = R.z0; z < R.z1; z++) for (let x = R.x0; x < R.x1; x++) assert.equal(w.get(x, y, z), 0, `interior ${x},${y},${z}`);
  for (let z = R.z0; z < R.z1; z++) for (let x = R.x0; x < R.x1; x++) { assert.ok(solid(x, R.y0 - 1, z)); assert.ok(solid(x, R.y1, z)); }
  for (let y = R.y0; y < R.y1; y++) {
    for (let z = R.z0; z < R.z1; z++) { assert.ok(solid(R.x0 - 1, y, z)); assert.ok(solid(R.x1, y, z)); }
    for (let x = R.x0; x < R.x1; x++) {
      assert.ok(solid(x, y, R.z0 - 1));
      assert.equal(solid(x, y, R.z1), !O.inWindow(x, y, R.z1), `back wall ${x},${y}`);
    }
  }
  // the window is behind the chair (the chair faces -z)
  assert.ok(O.WINDOW.z > O.SEAT.z);
  assert.ok(O.WINDOW.x0 <= O.SEAT.x && O.SEAT.x <= O.WINDOW.x1);
});

test('the light comes from the lamp, the screens and the strip lights, stops at the walls, and the window lights the back', () => {
  const w = O.buildOfficeWorld(), L = O.LIGHTS, mon = O.monitorSource(O.MINE);
  const g = O.officeLight(w, [L.lamp, mon]);
  assert.equal(g.getBlock(L.lamp.x, L.lamp.y, L.lamp.z), L.lamp.level);
  assert.equal(g.getBlock(L.lamp.x + 1, L.lamp.y, L.lamp.z + 1), L.lamp.level - 2);
  assert.equal(g.getBlock(L.lamp.x, L.lamp.y, O.ROOM.z0 - 1), 0, 'the front wall holds no light');
  assert.equal(g.getBlock(L.lamp.x, L.lamp.y, O.ROOM.z0 - 2), 0, 'nor anything behind it');
  assert.equal(g.sky.reduce((a, b) => a + b, 0), 0, 'no sky in the room');
  // the lamp and the screen are at your own desk; with the strips out the far corner is black
  assert.ok(Math.abs(L.lamp.x + 0.5 - O.MINE.x) <= 1.5 && mon.x === Math.floor(O.MINE.x));
  assert.equal(g.getBlock(O.ROOM.x1 - 1, 1, O.ROOM.z1 - 1), 0);
  // darker away from the desk
  const s = O.lightSampler(w, g), E = O.SEAT;
  assert.ok(s(E.x, 2.2, 2.7)[1] > s(E.x, 2.5, 6.5)[1]);
  assert.ok(s(E.x, 2.5, 6.5)[1] > s(E.x + 3, 3.5, 6.5)[1]);
  // a point against the wall is not darkened by the wall itself
  assert.ok(s(E.x, 2.5, O.ROOM.z0 + 0.02)[1] >= s(E.x, 2.5, O.ROOM.z0 + 0.5)[1] - 17);
  const lit = O.officeLight(w, [L.lamp, mon, ...O.windowSources()]);
  assert.ok(lit.getBlock(12, 2, O.ROOM.z1 - 1) > g.getBlock(12, 2, O.ROOM.z1 - 1));
  // five rows of strip lights, each a line across the room under the ceiling
  assert.equal(O.STRIPS.z.length, 5);
  for (let r = 0; r < 5; r++) {
    const src = O.stripSources(r);
    assert.ok(src.length >= 16 && src.every(c => c.y === O.ROOM.y1 - 1 && c.z === Math.floor(O.STRIPS.z[r]) && O.inInterior(c.x, c.y, c.z)));
  }
  // all five on: every floor cell is bright enough to draw as clean paper (level 10 and up)
  const all = O.officeLight(w, [0, 1, 2, 3, 4].flatMap(r => O.stripSources(r)));
  for (let z = O.ROOM.z0; z < O.ROOM.z1; z++) for (let x = O.ROOM.x0; x < O.ROOM.x1; x++) assert.ok(all.getBlock(x, O.ROOM.y0, z) >= 10, `floor ${x},${z} is ${all.getBlock(x, O.ROOM.y0, z)}`);
  // one row on: clean beneath it, black at the far end of the room
  const one = O.officeLight(w, O.stripSources(0)), zr = Math.floor(O.STRIPS.z[0]);
  assert.ok(one.getBlock(12, O.ROOM.y0, zr) >= 10);
  assert.ok(one.getBlock(12, O.ROOM.y0, O.ROOM.z1 - 1) <= 2);
  // the meshed room reads the grid directly
  const m = meshChunk(w, g, 0, 0).solid;
  assert.ok(m.vertexCount > 0 && m.vertexCount % 4 === 0);
});

test('the builder writes the mesher\'s vertex layout, tiles long faces and keeps ink on the outer border', () => {
  const b = O.createBuilder(() => [0, 136]);
  b.box([0, 0, 0], [0.2, 0.1, 0.3], { color: '#ff8000', kind: 1 });
  let m = b.finish();
  assert.equal(m.vertexCount, 24); assert.equal(m.indexCount, 36);
  assert.ok(m.position instanceof Float32Array && m.normal instanceof Int8Array && m.color instanceof Uint8Array && m.face instanceof Uint8Array && m.light instanceof Uint8Array);
  assert.deepEqual([...m.color.subarray(0, 4)], [255, 128, 0, 255]);
  assert.equal(m.light[1], 136); assert.equal(m.light[2], 255); assert.equal(m.light[3], 0);
  for (let k = 0; k < 6; k++) { assert.equal(m.face[k * 16 + 3], 15); assert.ok(quadNormalOK(m, k), 'winding ' + k); }
  // a 2 m long face splits into tiles with ink only round the outside
  const b2 = O.createBuilder();
  b2.box([0, 0, 0], [2, 0.1, 0.5], { color: '#ffffff' }, { tile: 0.5 });
  m = b2.finish();
  const top = []; for (let k = 0; k < m.vertexCount / 4; k++) if (m.normal[k * 16 + 1] > 100) top.push(k);
  assert.equal(top.length, 4);
  const bits = top.map(k => m.face[k * 16 + 3]).sort();
  assert.ok(bits.every(e => (e & 12) === 12), 'both long edges inked on every tile');
  assert.equal(bits.filter(e => e & 3).length, 2, 'only the end tiles carry the short edges');
  for (let k = 0; k < m.vertexCount / 4; k++) assert.ok(quadNormalOK(m, k));
  // rotated boxes keep their size; painted things set emit and sky and take no block light
  const b3 = O.createBuilder(() => [0, 200]);
  b3.box([-0.1, -0.1, -0.1], [0.1, 0.1, 0.1], { color: '#e4675a', emit: 1, sky: 1 }, { rot: O.rotY(0.7) });
  m = b3.finish();
  for (let i = 0; i < m.vertexCount; i++) close(Math.hypot(m.position[i * 3], m.position[i * 3 + 1], m.position[i * 3 + 2]), Math.sqrt(0.03), 1e-5);
  assert.equal(m.light[0], 255); assert.equal(m.light[1], 0); assert.equal(m.light[3], 255);
  for (let k = 0; k < 6; k++) assert.ok(quadNormalOK(m, k));
  // discs, cones and leaves face the way they say
  const b4 = O.createBuilder();
  b4.disc([0, 0, 0], [0, 0, 1], [1, 0, 0], 0.2, 12, { color: '#ffffff' });
  b4.frustum([0, 0, 0], [0, -1, 0], [1, 0, 0], 0.05, 0.1, 0.12, 10, { color: '#ffffff' });
  O.leafQuad(b4, [0, 0, 0], [0, 0, 0.2], 0.05, { color: '#7fb36a' });
  m = b4.finish();
  for (let k = 0; k < m.vertexCount / 4; k++) assert.ok(quadNormalOK(m, k), 'shape quad ' + k);
});

test('every prop builds, inside the room, and the flower stays near its rim', () => {
  const w = O.buildOfficeWorld(), s = O.lightSampler(w, O.officeLight(w, [O.LIGHTS.lamp]));
  const R = O.ROOM, inside = (m, name, out = 0) => {
    for (let i = 0; i < m.vertexCount; i++) {
      const x = m.position[i * 3], y = m.position[i * 3 + 1], z = m.position[i * 3 + 2];
      assert.ok(x >= R.x0 - out && x <= R.x1 + out && y >= R.y0 - out && y <= R.y1 + out && z >= R.z0 - out && z <= R.z1 + out, `${name} vertex ${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}`);
    }
  };
  const build = fn => { const b = O.createBuilder(s); fn(b); return b.finish(); };
  // a desk's own parts are written round HOME and stood on each desk's column
  for (const [name, fn] of Object.entries({ desk: O.buildDesk, chair: O.buildChair, computer: O.buildComputer, cup: O.buildCup, paper: O.buildPaper, lamp: b => O.buildLamp(b, true), lampOff: b => O.buildLamp(b, false), drips: b => O.buildDrips(b, 1) })) {
    const m = build(fn);
    assert.ok(m && m.vertexCount > 0, name);
    for (const d of O.DESKS) inside(O.translateMesh(m, d.dx, 0, d.dz), name + ' of desk ' + d.i);
  }
  // the screen's own face can be left out (officeWorld.js draws the screens itself)
  assert.equal(build(b => O.buildComputer(b, O.M, null)).vertexCount + 4, build(O.buildComputer).vertexCount);
  assert.equal(build(O.buildScreen).vertexCount, 4);
  // translateMesh copies: the home mesh is left alone
  { const m = build(O.buildDesk), x0 = m.position[0], t = O.translateMesh(m, 4, 0, 8); assert.equal(m.position[0], x0); close(t.position[0], x0 + 4); close(t.position[2], m.position[2] + 8); assert.equal(t.index, m.index); }
  // the fixtures and what hangs on the walls
  for (const [name, fn] of Object.entries({ clock: O.buildClock, door: O.buildDoor, board: O.buildBoard, sill: O.buildSill, trays: O.buildStripTrays, plant: O.buildPlant, cooler: O.buildCooler, printer: O.buildPrinter, shredder: O.buildShredder })) {
    const m = build(fn);
    assert.ok(m && m.vertexCount > 0, name); inside(m, name, name === 'sill' ? 0.03 : 0);
  }
  for (let k = 0; k < O.CABINETS.n; k++) inside(build(b => O.buildCabinet(b, k)), 'cabinet ' + k);
  // a row's diffuser glows when lit and takes the room's light when not
  { const on = build(b => O.buildStripDiffusers(b, [true, true, true, true, true])), off = build(b => O.buildStripDiffusers(b, [])); inside(on, 'diffusers'); assert.equal(on.vertexCount, off.vertexCount); assert.equal(on.light[3], 255); assert.equal(off.light[3], 0); }
  for (const g of [0, 0.5, 1]) inside(build(b => O.buildBlinds(b, g)), 'blinds ' + g);
  { const b = O.createBuilder(); O.buildDrips(b, 0); assert.equal(b.finish(), null, 'no drips at 0'); }
  { const b = O.createBuilder(); O.buildFlower(b); const m = b.finish(); for (let i = 0; i < m.vertexCount; i++) assert.ok(Math.hypot(m.position[i * 3], m.position[i * 3 + 1] - 0.15, m.position[i * 3 + 2]) < 0.3); }
  { const b = O.createBuilder(); O.buildLeaves(b, [{ x: 5, y: 2, z: 5, yaw: 1, tilt: 0.3, roll: 0, size: 0.1, col: 2 }]); assert.ok(b.finish().vertexCount >= 8); }
  { const b = O.createBuilder(); O.buildBackdrop(b, 1); const m = b.finish(); assert.ok(m.position[2] > O.WINDOW.z + 1, 'the backdrop is outside, behind the window'); assert.equal(m.light[3], 255); }
  // the clock never moves: 11:56
  assert.equal(O.CLOCK.time.h, 11); assert.equal(O.CLOCK.time.m, 56);
  close(O.CLOCK.z, O.ROOM.z0, 0, 'the clock hangs on the front wall');
});

test('the shell splits into six inward-facing paper panels and subdivides cleanly', () => {
  const w = O.buildOfficeWorld(), m = meshChunk(w, O.officeLight(w, [O.LIGHTS.lamp]), 0, 0).solid;
  const parts = O.splitShell(m), R = O.ROOM, W = R.x1 - R.x0, D = R.z1 - R.z0, H = R.y1 - R.y0;
  assert.equal(parts.floor.length, W * D); assert.equal(parts.ceiling.length, W * D);
  assert.equal(parts.front.length, W * H); assert.equal(parts.east.length, D * H); assert.equal(parts.west.length, D * H);
  const win = (O.WINDOW.x1 - O.WINDOW.x0) * (O.WINDOW.y1 - O.WINDOW.y0), jambs = 2 * (O.WINDOW.x1 - O.WINDOW.x0) + 2 * (O.WINDOW.y1 - O.WINDOW.y0);
  assert.equal(parts.back.length, W * H - win + jambs);
  const kept = Object.values(parts).reduce((a, p) => a + p.length, 0);
  assert.ok(kept < m.vertexCount / 4, 'the outer faces are left out');
  const front = O.pickQuads(m, parts.front);
  for (let k = 0; k < front.vertexCount / 4; k++) { close(front.position[k * 12 + 2], R.z0, 1e-6); assert.ok(quadNormalOK(front, k)); }
  const fine = O.subdivide(front, 2);
  assert.equal(fine.vertexCount, front.vertexCount * 4);
  for (let k = 0; k < fine.vertexCount / 4; k++) assert.ok(quadNormalOK(fine, k));
  // ink only where the parent quad had it, on the outside of the 2 x 2
  for (let k = 0; k < front.vertexCount / 4; k++) {
    const parent = front.face[k * 16 + 3];
    let or = 0; for (let j = 0; j < 4; j++) or |= fine.face[(k * 4 + j) * 16 + 3];
    assert.equal(or, parent);
  }
  // tessellating for bending keeps the drawing: uv runs on across the pieces, ink stays on the border
  const strips = O.tessellate(front, 1, 4);
  assert.equal(strips.vertexCount, front.vertexCount * 4, 'a sheet is only cut along the way it rolls');
  for (let k = 0; k < strips.vertexCount / 4; k++) assert.ok(quadNormalOK(strips, k));
  { const vs = new Set(), us = new Set(); for (let i = 0; i < 4 * 4; i++) { us.add(strips.face[i * 4]); vs.add(strips.face[i * 4 + 1]); } assert.deepEqual([...us].sort((a, b) => a - b), [0, 255]); assert.deepEqual([...vs].sort((a, b) => a - b), [0, 64, 128, 191, 255]); }
  const bent = O.tessellate(front, 4);
  assert.equal(bent.vertexCount, front.vertexCount * 16);
  for (let k = 0; k < bent.vertexCount / 4; k++) assert.ok(quadNormalOK(bent, k));
  const us = new Set(); for (let i = 0; i < 16 * 4; i++) us.add(bent.face[i * 4]);
  assert.deepEqual([...us].sort((a, b) => a - b), [0, 64, 128, 191, 255]);
  assert.equal(bent.face[3], front.face[3]);
  const both = O.concatMeshes([front, fine]);
  assert.equal(both.vertexCount, front.vertexCount + fine.vertexCount);
  assert.equal(both.index[front.indexCount], fine.index[0] + front.vertexCount);
});

test('the peel leaves a sheet alone at 0, rolls it into the room as paper, and ends with nothing', () => {
  const out = [0, 0, 0], on = [0, 0, 0];
  for (const [key, F] of Object.entries(O.PANELS)) {
    if (key === 'floor') continue;
    const pts = [];
    for (let k = 0; k <= 20; k++) {
      const h = (k / 20) * F.L, u = F.W * 0.4;
      pts.push([F.O[0] + F.U[0] * u + F.H[0] * h, F.O[1] + F.U[1] * u + F.H[1] * h, F.O[2] + F.U[2] * u + F.H[2] * h]);
    }
    for (const p of pts) { assert.equal(O.peelVertex(F, 0, p, F.N, out, on), true); for (let i = 0; i < 3; i++) { close(out[i], p[i], 1e-9); close(on[i], F.N[i], 1e-9); } }
    // half way: the curl stays on the room's side of the wall and keeps the paper's length roughly
    const mid = pts.map(p => { O.peelVertex(F, 0.45, p, null, out); return [...out]; });
    for (const q of mid) { const n = (q[0] - F.O[0]) * F.N[0] + (q[1] - F.O[1]) * F.N[1] + (q[2] - F.O[2]) * F.N[2]; assert.ok(n > -1e-6, key + ' curls into the room'); }
    let len = 0; for (let i = 1; i < mid.length; i++) len += Math.hypot(mid[i][0] - mid[i - 1][0], mid[i][1] - mid[i - 1][1], mid[i][2] - mid[i - 1][2]);
    assert.ok(len > F.L * 0.75 && len < F.L * 1.05, key + ' length ' + len.toFixed(2));
    assert.equal(O.peelVertex(F, 1, pts[10], null, out), false, key + ' gone at 1');
    // inset moves the flat sheet into the room
    O.peelVertex(F, 0, pts[3], null, out, null, 0.012);
    close((out[0] - pts[3][0]) * F.N[0] + (out[1] - pts[3][1]) * F.N[1] + (out[2] - pts[3][2]) * F.N[2], 0.012, 1e-9);
  }
  // the front wall's scroll stops clear of the desk and the lamp
  const F = O.PANELS.front;
  assert.ok(F.O[1] + F.stop - 2 * F.rmax * 0 > O.DESK_TOP && F.O[1] + F.stop - F.rmax > O.DESK_TOP);
  assert.ok(2 * F.rmax < 0.3, 'the scroll stays clear of the monitor and the lamp arm');
  // panels go one after another, the floor last
  assert.ok(O.panelTime('ceiling', 0.3) > O.panelTime('back', 0.3));
  assert.equal(O.panelTime('floor', 0.4), 0); assert.equal(O.panelTime('floor', 1), 1);
});

test('the floor sinks from the walls inward, your own patch last', () => {
  assert.equal(O.floorSink(O.SEAT.x, O.SEAT.z, 0), 0);
  assert.equal(O.floorSink(O.SEAT.x, O.SEAT.z, 1), 1);
  // nowhere has the floor moved before its turn starts, and everywhere it is down when the turn ends
  for (let z = O.ROOM.z0 + 0.25; z < O.ROOM.z1; z += 0.5) for (let x = O.ROOM.x0 + 0.25; x < O.ROOM.x1; x += 0.5) {
    assert.equal(O.floorSink(x, z, 0), 0, `still at ${x},${z}`); assert.equal(O.floorSink(x, z, 1), 1, `down at ${x},${z}`);
  }
  const edge = O.floorThreshold(O.ROOM.x0 + 0.2, O.ROOM.z1 - 0.2), middle = O.floorThreshold(O.SEAT.x, 3.0);
  assert.ok(edge < middle);
  assert.ok(O.floorSink(O.ROOM.x0 + 0.2, O.ROOM.z1 - 0.2, 0.5) > O.floorSink(O.SEAT.x, 3.0, 0.5));
  // every other desk's floor goes before yours
  for (const d of O.DESKS) if (!d.mine) assert.ok(O.floorThreshold(d.x, d.z + 0.5) < middle - 0.1, 'desk ' + d.i);
});

test('the office stands on the meadow desk\'s cell, on the island\'s grid, facing its yaw', () => {
  for (const yaw of [0, 0.4, Math.PI / 2, -1.4, Math.PI, 2.9, -2.4]) {
    const spot = { x: 128, y: 32, z: 106, yaw };
    const P = O.placement(spot);
    // a box of the room is a box of the island, the same size, on the grid
    const rb = O.boxToWorld(P, { x0: O.ROOM.x0, y0: O.ROOM.y0, z0: O.ROOM.z0, x1: O.ROOM.x1, y1: O.ROOM.y1, z1: O.ROOM.z1 });
    assert.deepEqual([rb.x1 - rb.x0, rb.z1 - rb.z0].sort((a, b) => a - b), [14, 20]);
    close(rb.y0, 32); close(rb.y1, 35);
    for (const v of [rb.x0, rb.x1, rb.z0, rb.z1]) close(v, Math.round(v), 1e-9);
    const q = Math.round(yaw / (Math.PI / 2));
    close(Math.cos(P.yaw), Math.cos(q * Math.PI / 2), 1e-9); close(Math.sin(P.yaw), Math.sin(q * Math.PI / 2), 1e-9);
    const desk = P.toWorld({ x: O.DESK_CELL.x, y: O.FLOOR_Y, z: O.DESK_CELL.z });
    close(desk.x, 128.5); close(desk.z, 106.5); close(desk.y, 32);
    // block corners land on block corners
    for (const [x, y, z] of [[0, 0, 0], [3, 1, 7], [23, 5, 17]]) {
      const w = P.toWorld({ x, y, z });
      for (const v of [w.x, w.y, w.z]) close(v, Math.round(v), 1e-9);
      const back = P.toLocal(w); close(back.x, x); close(back.y, y); close(back.z, z);
    }
    // the chair is behind the desk, and looking from it you look along the snapped yaw
    const seat = P.toWorld(O.SEAT), f = P.dirToWorld({ x: 0, y: 0, z: -1 });
    close(f.x, -Math.sin(P.yaw), 1e-9); close(f.z, -Math.cos(P.yaw), 1e-9);
    const toDesk = { x: desk.x - seat.x, z: desk.z - seat.z };
    assert.ok(toDesk.x * f.x + toDesk.z * f.z > 0.9, 'the desk is ahead of the chair');
  }
});

test('the stages only ever add to the room, and the chair looks at the screen', () => {
  assert.equal(O.STAGES.length, 6); assert.equal(O.STAGE_MOVES.length, 6);
  for (let n = 1; n < 6; n++) {
    const a = O.STAGES[n - 1], b = O.STAGES[n];
    if (a.flower) assert.ok(b.flower); if (!a.lamp) assert.ok(!b.lamp);
    if (!a.rows) assert.ok(!b.rows, 'once the strip lights are out they stay out');
    assert.ok(b.drips >= a.drips);
    assert.equal(b.peel, 0, 'the peel is driven by props.peel, never by a stage');
  }
  assert.ok(O.STAGES[2].glow > 0 && O.STAGES[3].flower && !O.STAGES[4].lamp && O.STAGES[4].drips === 1);
  // from the dark (stage 4) on the strip lights stay off; before it they rest on
  assert.deepEqual(O.STAGES.map(st => st.rows), [true, true, true, true, false, false]);
  assert.ok(O.STAGE_MOVES[4].some(([prop, to]) => prop === 'rows' && !to));
  // the other screens rest on the inbox, go out with every other light in the dark (stage 4: the room is
  // lit only by your own screen), and all show the island once it is morning (stage 5)
  assert.deepEqual(O.STAGES.map(st => st.monitors), ['inbox', 'inbox', 'inbox', 'inbox', 'off', 'island']);
  assert.ok(O.STAGE_MOVES[4].some(([prop, to]) => prop === 'monitors' && to === 'off'));
  assert.ok(O.STAGE_MOVES[5].some(([prop, to]) => prop === 'monitors' && to === 'island'));
  // the screen faces the chair, near the middle of the seated view
  const S = O.SCREEN, E = O.SEAT;
  assert.ok(S.z < E.z);
  const yawTo = Math.atan2(-(S.x - E.x), -(S.z - E.z)), pitchTo = Math.atan2(S.y - E.y, Math.hypot(S.x - E.x, S.z - E.z));
  close(yawTo, E.yaw, 0.05); close(pitchTo, E.pitch, 0.12);
  // the chair and the desk do not overlap; everything stands in the room
  const [computer, desk, chair] = O.FURNITURE_BOXES;
  assert.ok(chair.min[2] > desk.max[2]);
  for (const b of O.FURNITURE_BOXES) for (let i = 0; i < 3; i++) { assert.ok(b.min[i] >= [O.ROOM.x0, O.ROOM.y0, O.ROOM.z0][i]); assert.ok(b.max[i] <= [O.ROOM.x1, O.ROOM.y1, O.ROOM.z1][i]); }
  assert.ok(computer.max[1] > desk.max[1]);
});

// ---------------------------------------------------------------- the floor (phase 4)
const overlap = (a, b, eps = 1e-6) => a.x0 < b.x1 - eps && b.x0 < a.x1 - eps && a.y0 < b.y1 - eps && b.y0 < a.y1 - eps && a.z0 < b.z1 - eps && b.z0 < a.z1 - eps;
const inRoom = (q, name) => {
  const R = O.ROOM;
  assert.ok(q.x0 >= R.x0 && q.x1 <= R.x1 && q.y0 >= R.y0 && q.y1 <= R.y1 && q.z0 >= R.z0 && q.z1 <= R.z1, name + ' is inside the room');
  assert.ok(q.x1 > q.x0 && q.y1 > q.y0 && q.z1 > q.z0, name + ' has a size');
};
const BODY = { hw: 0.3, h: 1.8 };
// a standing body with its feet at x, z: clear of every wall and every solid box?
const bodyFree = (x, z) => {
  const R = O.ROOM;
  if (x - BODY.hw < R.x0 || x + BODY.hw > R.x1 || z - BODY.hw < R.z0 || z + BODY.hw > R.z1) return false;
  return !O.SOLIDS.some(q => x + BODY.hw > q.x0 && x - BODY.hw < q.x1 && z + BODY.hw > q.z0 && z - BODY.hw < q.z1);
};

test('twelve identical desks stand in three rows of four, all facing the front wall, yours second from the left in front', () => {
  assert.equal(O.DESKS.length, 12);
  const mine = O.DESKS.filter(d => d.mine);
  assert.equal(mine.length, 1); assert.equal(mine[0], O.MINE);
  assert.equal(O.MINE.row, 0, 'the front row'); assert.equal(O.MINE.col, 1, 'second from the west, which is your left as you sit');
  O.DESKS.forEach((d, i) => { assert.equal(d.i, i); assert.equal(d.i, d.row * 4 + d.col); });
  for (let row = 0; row < 3; row++) assert.equal(O.DESKS.filter(d => d.row === row).length, 4);
  // rows run front to back, columns west to east, evenly
  for (const d of O.DESKS) { close(d.x, O.DESK_COLS[d.col]); close(d.z, O.DESK_ROWS[d.row]); close(d.x - d.dx, O.HOME.x); close(d.z - d.dz, O.HOME.z); }
  for (let c = 1; c < 4; c++) close(O.DESK_COLS[c] - O.DESK_COLS[c - 1], O.DESK_COLS[1] - O.DESK_COLS[0]);
  close(O.DESK_ROWS[2] - O.DESK_ROWS[1], O.DESK_ROWS[1] - O.DESK_ROWS[0]);
  assert.ok(O.DESK_ROWS[0] < O.DESK_ROWS[1], 'row 0 is nearest the front wall (z0)');
  // each is a column centre with its chair on the column behind, the screen ahead of the eye, facing it
  for (const d of O.DESKS) {
    const seat = O.seatOf(d), sc = O.screenOf(d);
    close(seat.x % 1, 0.5); close(seat.z % 1, 0.5); close(seat.x, d.x); close(seat.z, d.z + 1);
    assert.equal(seat.yaw, 0, 'every chair faces -z, the front wall');
    assert.ok(sc.z < seat.z && sc.z > d.z - 0.5);
    close(sc.x, seat.x); assert.equal(sc.w, O.SCREEN.w); assert.equal(sc.h, O.SCREEN.h);
  }
  // your own desk: the seat, the screen, the cell the island knows it by
  assert.deepEqual(O.seatOf(O.MINE), O.SEAT); assert.deepEqual(O.screenOf(O.MINE), O.SCREEN);
  close(O.DESK_CELL.x, O.MINE.x); close(O.DESK_CELL.z, O.MINE.z);
  // your desk is against the front wall: nothing stands between it and the lake when the walls peel
  const myDesk = O.SOLIDS.find(q => q.what === 'desk-' + O.MINE.i);
  assert.ok(myDesk.z0 - O.ROOM.z0 < 0.1);
  for (const q of O.SOLIDS) if (q !== myDesk) assert.ok(!(q.z1 <= myDesk.z0 && q.x0 < myDesk.x1 && q.x1 > myDesk.x0), q.what + ' is not in front of your desk');
});

test('the desks and the fixtures are inside the room, apart from each other, with aisles a person can walk', () => {
  assert.equal(O.SOLIDS.filter(q => q.what.startsWith('desk-')).length, 12);
  assert.equal(O.SOLIDS.filter(q => q.what.startsWith('cabinet-')).length, O.CABINETS.n);
  assert.ok(O.CABINETS.n >= 4 && O.CABINETS.n <= 5);
  for (const what of ['cooler', 'printer', 'shredder', 'plant']) assert.equal(O.SOLIDS.filter(q => q.what === what).length, 1, what);
  assert.ok(!O.SOLIDS.some(q => /chair/.test(q.what)), 'chairs are not solid');
  assert.equal(new Set(O.SOLIDS.map(q => q.what)).size, O.SOLIDS.length);
  for (const q of O.SOLIDS) {
    inRoom(q, q.what);
    close(q.y0, O.FLOOR_Y);
    assert.ok(q.y1 - q.y0 >= O.SOLID_MIN - 1e-9 && O.SOLID_MIN > 1.05, q.what + ' is too tall to step onto');
  }
  for (let i = 0; i < O.SOLIDS.length; i++) for (let j = i + 1; j < O.SOLIDS.length; j++) {
    const a = O.SOLIDS[i], b = O.SOLIDS[j];
    assert.ok(!overlap(a, b), a.what + ' and ' + b.what + ' do not overlap');
    // neighbours either touch (the cabinets' row) or leave room for a body
    if (a.what.startsWith('cabinet-') && b.what.startsWith('cabinet-')) continue;
    const gx = Math.max(a.x0 - b.x1, b.x0 - a.x1), gz = Math.max(a.z0 - b.z1, b.z0 - a.z1);
    assert.ok(Math.max(gx, gz) >= 2 * BODY.hw + 0.1, `${a.what} and ${b.what} leave ${Math.max(gx, gz).toFixed(2)} m`);
  }
  // a desk box holds the desk and its computer; the chair's cell behind it is free
  for (const d of O.DESKS) {
    const q = O.SOLIDS.find(s => s.what === 'desk-' + d.i), sc = O.screenOf(d), seat = O.seatOf(d);
    assert.ok(q.x0 < sc.x - sc.w / 2 && q.x1 > sc.x + sc.w / 2 && q.z0 < sc.z && q.z1 > sc.z && q.y1 > sc.y + sc.h / 2);
    assert.ok(seat.z - BODY.hw > q.z1, 'the chair of desk ' + d.i + ' is clear of its desk');
  }
  // the centre aisle and the side aisles: a body walks the length of the room in each
  const colGap = (a, b) => (O.DESK_COLS[a] + O.DESK_COLS[b]) / 2;
  for (const x of [colGap(1, 2), colGap(0, 1), colGap(2, 3), O.DESK_COLS[3] + 2.2, O.DESK_COLS[0] - 2.0]) {
    for (let z = O.ROOM.z0 + 0.4; z <= O.ROOM.z1 - 0.4; z += 0.1) assert.ok(bodyFree(x, z), `aisle x ${x} is open at z ${z.toFixed(1)}`);
  }
  // where things stand (docs/PHASE4.md "The room")
  const R = O.ROOM, mid = { x: (R.x0 + R.x1) / 2, z: (R.z0 + R.z1) / 2 };
  assert.ok(O.COOLER.x1 < R.x0 + 1 && O.COOLER.z0 > R.z1 - 1, 'the cooler is in the back west corner');
  assert.ok(O.PRINTER.z1 > R.z1 - 0.1 && O.PRINTER.x0 > mid.x, 'the printer is against the back wall on the east side');
  assert.ok(O.PRINTER.tray.z0 < O.PRINTER.z0, 'its tray faces the room');
  assert.ok(O.SHREDDER.x0 < R.x0 + 0.1 && O.SHREDDER.z1 < mid.z, 'the shredder is on the west wall near the front');
  assert.ok(O.CABINETS.x1 < O.DESK_COLS[0] - 1.1 - 2 * BODY.hw, 'the cabinets leave an aisle beside the desks');
  close(O.CABINETS.x0 - R.x0, 1, 1e-9, 'one block of gap behind the cabinets');
  assert.equal(O.DOOR.x, R.x1); assert.equal(O.BOARD.x, R.x1);
  assert.ok(Math.abs(O.PLANT.z - O.DOOR.z0) < 1.5 && O.PLANT.x > R.x1 - 1 && Math.abs(O.BOARD.z0 - O.DOOR.z1) < 1.5, 'the plant and the noticeboard are by the door');
  assert.ok(Math.abs(O.READER.z - O.DOOR.z0) < 0.5, 'the badge reader is by the door');
  assert.equal(O.WINDOW.z, R.z1, 'the window is in the back wall');
});

test('the things you can use are boxes inside the room with unique ids, and every kind is there', () => {
  const kinds = ['door', 'clock', 'blinds', 'cooler', 'printer', 'shredder', 'desk', 'cabinet', 'plant', 'board', 'chair'];
  assert.deepEqual([...new Set(O.THINGS.map(t => t.kind))].sort(), [...kinds].sort());
  assert.equal(new Set(O.THINGS.map(t => t.id)).size, O.THINGS.length, 'ids are unique');
  for (const t of O.THINGS) inRoom(t, t.id);
  const desks = O.THINGS.filter(t => t.kind === 'desk');
  assert.equal(desks.length, 11, 'the eleven other desks');
  assert.ok(!desks.some(t => t.id === 'desk-' + O.MINE.i), 'your own desk is not one of them');
  for (const t of desks) assert.match(t.id, /^desk-\d+$/);
  assert.deepEqual(O.THINGS.filter(t => t.kind === 'cabinet').map(t => t.id), Array.from({ length: O.CABINETS.n }, (_, k) => 'cabinet-' + k));
  const chairs = O.THINGS.filter(t => t.kind === 'chair');
  assert.equal(chairs.length, 1, 'only your own chair');
  assert.ok(chairs[0].x0 < O.SEAT.x && chairs[0].x1 > O.SEAT.x && chairs[0].z0 < O.SEAT.z + 0.2 && chairs[0].z1 > O.SEAT.z);
  for (const kind of ['door', 'clock', 'blinds', 'cooler', 'printer', 'shredder', 'plant', 'board']) assert.equal(O.THINGS.filter(t => t.kind === kind).length, 1, kind);
  // every thing can be reached: some point a body can stand on is within 2.5 m of it at eye height
  for (const t of O.THINGS) {
    let ok = false;
    for (let dz = -2.4; dz <= 2.4 && !ok; dz += 0.1) for (let dx = -2.4; dx <= 2.4 && !ok; dx += 0.1) {
      const x = (t.x0 + t.x1) / 2 + dx, z = (t.z0 + t.z1) / 2 + dz;
      if (!bodyFree(x, z)) continue;
      const px = Math.min(Math.max(x, t.x0), t.x1), py = Math.min(Math.max(O.FLOOR_Y + 1.62, t.y0), t.y1), pz = Math.min(Math.max(z, t.z0), t.z1);
      ok = Math.hypot(px - x, py - (O.FLOOR_Y + 1.62), pz - z) <= 2.0;
    }
    assert.ok(ok, t.id + ' is within reach of somewhere to stand');
  }
});

test('the spots are in the room, and the way from the printer to your chair is clear', () => {
  const R = O.ROOM;
  for (const k of ['cooler', 'printer', 'tray', 'shredder', 'cabinets', 'gap', 'plant', 'board', 'door', 'clock', 'farWall', 'screen', 'blinds', 'lamp', 'cup', 'keyboard', 'chair']) {
    const p = O.SPOTS[k];
    assert.ok(p && [p.x, p.y, p.z].every(Number.isFinite), k);
    assert.ok(p.x >= R.x0 && p.x <= R.x1 && p.y >= R.y0 && p.y <= R.y1 && p.z >= R.z0 && p.z <= R.z1, k + ' is inside');
  }
  // the far wall is the west one, its middle, at a standing eye's height
  close(O.SPOTS.farWall.x, R.x0); close(O.SPOTS.farWall.z, (R.z0 + R.z1) / 2); close(O.SPOTS.farWall.y, O.FLOOR_Y + 1.62);
  // the gap behind the cabinets: its mouth is on the floor past the row's back end, where a body can stand
  // and nothing hides it; a step inside it is behind the last cabinet
  const rowEnd = O.CABINETS.z0 + O.CABINETS.n * O.CABINETS.w, g = O.SPOTS.gap, gi = O.SPOTS.gapInside;
  close(g.y, O.FLOOR_Y); assert.ok(g.z > rowEnd && g.x < O.CABINETS.x0 && bodyFree(g.x, g.z));
  assert.ok(gi.z < rowEnd && gi.z > O.CABINETS.z0 && gi.x > R.x0 && gi.x < O.CABINETS.x0 && bodyFree(gi.x, gi.z));
  assert.ok(O.COOLER.z0 > rowEnd, 'the gap opens toward the cooler\'s corner');
  // the tray is where the printer's pages come out, on its room side
  assert.ok(O.SPOTS.tray.z < O.PRINTER.z0 && O.SPOTS.tray.x > O.PRINTER.x0 && O.SPOTS.tray.x < O.PRINTER.x1);
  // the aisle: floor points from the tray to your chair, no box across any leg of it
  const A = O.AISLE;
  assert.ok(A.length >= 4);
  close(A[0].x, O.SPOTS.tray.x); assert.ok(A[0].z < O.PRINTER.tray.z0);
  assert.ok(Math.hypot(A[A.length - 1].x - O.SPOTS.chair.x, A[A.length - 1].z - O.SPOTS.chair.z) < 0.6, 'it ends at your chair');
  for (const p of A) close(p.y, O.FLOOR_Y);
  for (let i = 1; i < A.length; i++) {
    const a = A[i - 1], b = A[i], n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.05);
    for (let k = 0; k <= n; k++) {
      const x = a.x + (b.x - a.x) * k / n, z = a.z + (b.z - a.z) * k / n;
      assert.ok(!O.SOLIDS.some(q => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1), `aisle leg ${i} crosses a box at ${x.toFixed(2)},${z.toFixed(2)}`);
    }
  }
});

test('you stand up beside your chair, clear of every box, and can walk to the cooler, the printer, the shredder and the door', () => {
  const st = O.STAND;
  close(st.y, O.FLOOR_Y); assert.equal(st.yaw, O.SEAT.yaw, 'facing the desk');
  assert.ok(bodyFree(st.x, st.z), 'the body at the stand spot touches nothing');
  assert.ok(Math.hypot(st.x - O.SEAT.x, st.z - O.SEAT.z) < 1.2, 'beside the chair');
  // a flood fill at body width over the floor, a tenth of a block at a time
  const R = O.ROOM, step = 0.1, nx = Math.round((R.x1 - R.x0) / step), nz = Math.round((R.z1 - R.z0) / step);
  const free = new Uint8Array(nx * nz), seen = new Uint8Array(nx * nz);
  const X = i => R.x0 + (i + 0.5) * step, Z = j => R.z0 + (j + 0.5) * step;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) free[j * nx + i] = bodyFree(X(i), Z(j)) ? 1 : 0;
  const si = Math.floor((st.x - R.x0) / step), sj = Math.floor((st.z - R.z0) / step);
  assert.ok(free[sj * nx + si]);
  const queue = [sj * nx + si]; seen[sj * nx + si] = 1;
  while (queue.length) {
    const c = queue.pop(), i = c % nx, j = (c - i) / nx;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di, b = j + dj, k = b * nx + a;
      if (a < 0 || b < 0 || a >= nx || b >= nz || seen[k] || !free[k]) continue;
      seen[k] = 1; queue.push(k);
    }
  }
  const nearest = p => { let best = Infinity; for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) if (seen[j * nx + i]) best = Math.min(best, Math.hypot(X(i) - p.x, Z(j) - p.z)); return best; };
  for (const k of ['cooler', 'printer', 'shredder', 'door']) assert.ok(nearest(O.SPOTS[k]) <= 1.5, `a body walks to within ${nearest(O.SPOTS[k]).toFixed(2)} m of the ${k}`);
  // and to everything else worth walking to: the gap, the clock, the blinds, the plant, the noticeboard
  for (const k of ['gap', 'clock', 'blinds', 'plant', 'board', 'cabinets', 'chair']) assert.ok(nearest(O.SPOTS[k]) <= 1.5, k);
  // nowhere a body can stand is cut off from the rest of the floor
  let cut = 0; for (let k = 0; k < free.length; k++) if (free[k] && !seen[k]) cut++;
  assert.equal(cut, 0, 'every free spot is reachable');
});

test('the ground holds a walking body in the room, in island coordinates, whichever way the office faces', () => {
  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const P = O.placement({ x: 128, y: 32, z: 106, yaw }), ground = O.groundFor(P);
    assert.equal(ground.boxes.length, O.SOLIDS.length);
    const bounds = O.boxToWorld(P, { x0: O.ROOM.x0, y0: O.ROOM.y0, z0: O.ROOM.z0, x1: O.ROOM.x1, y1: O.ROOM.y1, z1: O.ROOM.z1 });
    // the shell is solid, the inside is air
    const st = P.toWorld(O.STAND);
    assert.equal(ground.get(Math.floor(st.x), 32, Math.floor(st.z)), 0);
    assert.ok(BLOCKS[ground.get(Math.floor(st.x), 31, Math.floor(st.z))].solid, 'the floor');
    assert.ok(BLOCKS[ground.get(Math.floor(st.x), 35, Math.floor(st.z))].solid, 'the ceiling');
    const win = P.toWorld({ x: O.WINDOW.x0 + 0.5, y: O.WINDOW.y0 + 0.5, z: O.WINDOW.z + 0.5 });
    assert.ok(BLOCKS[ground.get(Math.floor(win.x), Math.floor(win.y), Math.floor(win.z))].solid, 'the window is solid too');
    for (const [x, z] of [[bounds.x0 - 1, bounds.z0 + 3], [bounds.x1, bounds.z0 + 3], [bounds.x0 + 3, bounds.z0 - 1], [bounds.x0 + 3, bounds.z1]]) assert.ok(BLOCKS[ground.get(x, 33, z)].solid, 'a wall');
    // walk a body with the game's own physics: it settles on the floor, a desk stops it, a wall stops it
    const walk = (from, dir, seconds) => {
      const b = makeBody({ halfWidth: BODY.hw, height: BODY.h });
      Object.assign(b.pos, { x: from.x, y: from.y, z: from.z });
      for (let t = 0; t < seconds; t += 1 / 60) { b.vel.x = dir.x * 2.2; b.vel.z = dir.z * 2.2; moveBody(ground, b, 1 / 60); }
      return b;
    };
    const fwd = P.dirToWorld({ x: 0, y: 0, z: -1 }), right = P.dirToWorld({ x: 1, y: 0, z: 0 }), back = P.dirToWorld({ x: 0, y: 0, z: 1 });
    const still = walk(st, { x: 0, z: 0 }, 0.5);
    close(still.pos.y, 32, 1e-6, 'standing on the floor'); assert.ok(still.onGround);
    close(still.pos.x, st.x, 1e-9); close(still.pos.z, st.z, 1e-9);
    // from beside the chair toward the front wall, between your desk and the next: stopped by the wall
    const toWall = walk(P.toWorld({ x: (O.DESK_COLS[1] + O.DESK_COLS[2]) / 2, y: O.FLOOR_Y, z: 4 }), fwd, 4), lw = P.toLocal(toWall.pos);
    close(lw.z, O.ROOM.z0 + BODY.hw, 0.05, 'against the front wall'); close(toWall.pos.y, 32, 1e-6);
    // from behind your chair into your own desk: stopped at its edge, never on top of it
    const toDesk = walk(P.toWorld({ x: O.MINE.x + 0.9, y: O.FLOOR_Y, z: 5 }), fwd, 4), ld = P.toLocal(toDesk.pos);
    const desk = O.SOLIDS.find(q => q.what === 'desk-' + O.MINE.i);
    close(ld.z, desk.z1 + BODY.hw, 0.05, 'against the desk'); close(toDesk.pos.y, 32, 1e-6, 'not climbed');
    // straight through a chair (not solid), then into the east wall and the back wall
    const east = walk(P.toWorld({ x: O.SEAT.x - 1.4, y: O.FLOOR_Y, z: O.SEAT.z + 0.2 }), right, 12), le = P.toLocal(east.pos);
    close(le.x, O.ROOM.x1 - BODY.hw, 0.05, 'through the chairs to the east wall');
    const south = walk(P.toWorld({ x: (O.DESK_COLS[1] + O.DESK_COLS[2]) / 2, y: O.FLOOR_Y, z: 4 }), back, 12), ls = P.toLocal(south.pos);
    close(ls.z, O.ROOM.z1 - BODY.hw, 0.05, 'down the centre aisle to the back wall');
    // a low thing (the shredder) is not a step
    const toShred = walk(P.toWorld({ x: O.SHREDDER.x1 + 1.5, y: O.FLOOR_Y, z: (O.SHREDDER.z0 + O.SHREDDER.z1) / 2 }), P.dirToWorld({ x: -1, y: 0, z: 0 }), 3), lsh = P.toLocal(toShred.pos);
    close(lsh.x, O.SHREDDER.x1 + BODY.hw, 0.05); close(toShred.pos.y, 32, 1e-6, 'nobody climbs the shredder');
    for (const b of [toWall, toDesk, east, south, toShred]) assert.ok(b.pos.x > bounds.x0 && b.pos.x < bounds.x1 && b.pos.z > bounds.z0 && b.pos.z < bounds.z1);
  }
});

test('any state of the switches is the brightest of their own fields, so no mesh is rebuilt when a row goes out', () => {
  const w = O.buildOfficeWorld(), n = w.data.length;
  const sets = [[O.LIGHTS.lamp], [O.monitorSource(O.MINE)], O.windowSources(), O.stripSources(0), O.stripSources(3), [O.monitorSource(O.DESKS[7])]];
  const fields = sets.map(cells => O.officeLight(w, cells).block);
  for (const pick of [[0, 1], [3, 4], [0, 1, 2, 3, 4, 5], [2, 5]]) {
    const together = O.officeLight(w, pick.flatMap(k => sets[k])).block, max = O.maxField(pick.map(k => fields[k]), n);
    assert.deepEqual(max, together, 'switches ' + pick.join());
  }
  assert.deepEqual(O.maxField([], n), new Uint8Array(n), 'nothing on: no light');
  // a field's reach holds every point it lights, and a screen's is small
  const sample = O.createFieldSampler(w), mon = fields[5], r = O.fieldReach(w, mon);
  assert.ok(r.x1 - r.x0 <= 2 * O.LIGHTS.monitor.level + 1 && r.x1 - r.x0 >= 6);
  for (let k = 0; k < 400; k++) {
    const x = O.ROOM.x0 + (k * 7.13) % 20, y = O.ROOM.y0 + (k * 0.37) % 3, z = O.ROOM.z0 + (k * 3.71) % 14;
    const outside = x < r.x0 || x > r.x1 || y < r.y0 || y > r.y1 || z < r.z0 || z > r.z1;
    if (outside) assert.equal(sample(mon, x, y, z), 0, `no light at ${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(1)}`);
  }
  // the sampler is the builder's light function, whichever way it is asked
  const grid = O.officeLight(w, sets[3]), s = O.lightSampler(w, grid);
  for (const [x, y, z] of [[12.3, 1.15, 3.4], [5.5, 1.9, 9.2], [2.1, 2.5, 15.9], [21.9, 3.9, 2.1]]) assert.equal(s(x, y, z)[1], sample(grid.block, x, y, z));
  // a vertex's light under two switches is never dimmer than under either: the max of its own bytes
  for (const [x, y, z] of [[12.3, 1.15, 5], [10.5, 1.92, 2.6], [4, 2, 12]]) {
    const both = sample(O.maxField([fields[3], fields[4]], n), x, y, z);
    assert.ok(Math.abs(both - Math.max(sample(fields[3], x, y, z), sample(fields[4], x, y, z))) <= 9, 'within half a light level');
  }
});

test('the lights go out from the far wall toward your desk, the lamp last, and stutter on from the back to the front', () => {
  // far first: the row over the back of the room, then toward the row over your desk
  assert.deepEqual(O.ROWS_FAR_FIRST, [4, 3, 2, 1, 0]);
  for (let k = 1; k < 5; k++) assert.ok(Math.abs(O.STRIPS.z[O.ROWS_FAR_FIRST[k]] - O.SEAT.z) < Math.abs(O.STRIPS.z[O.ROWS_FAR_FIRST[k - 1]] - O.SEAT.z));
  const out = O.lightsOutPlan([true, true, true, true, true], true, 4);
  assert.deepEqual(out.map(p => (p.lamp ? 'lamp' : p.row)), [4, 3, 2, 1, 0, 'lamp']);
  close(out[0].at, 0); for (let k = 1; k < out.length; k++) close(out[k].at - out[k - 1].at, 4 / 6);
  assert.ok(out[out.length - 1].at < 4, 'a beat of dark before it is over');
  // only what is lit goes out; nothing lit, nothing to do
  assert.deepEqual(O.lightsOutPlan([true, false, true, false, false], false, 2).map(p => p.row), [2, 0]);
  assert.deepEqual(O.lightsOutPlan([false, false, false, false, false], true, 2), [{ at: 0, lamp: true }]);
  assert.deepEqual(O.lightsOutPlan([false, false, false, false, false], false, 2), []);
  assert.ok(O.lightsOutPlan([true, true, true, true, true], true, 0).every(p => p.at === 0), 'at once');
  // coming on: each row strikes once, in order, then stutters off and on and ends lit; the lamp is last
  const on = O.lightsOnPlan(2.5, true), strikes = on.filter(p => p.strike);
  assert.deepEqual(strikes.map(p => p.row), [4, 3, 2, 1, 0]);
  for (let k = 1; k < on.length; k++) assert.ok(on[k].at >= on[k - 1].at, 'in order');
  for (let r = 0; r < 5; r++) {
    const mine = on.filter(p => p.row === r);
    assert.ok(mine[0].strike, 'row ' + r + ' strikes before it stutters');
    assert.deepEqual(mine.slice(1).map(p => p.shown), [false, true, false, true]);
    assert.ok(mine[mine.length - 1].at <= 2.5);
  }
  assert.ok(on[on.length - 1].lamp && on[on.length - 1].at <= 2.5 && on[on.length - 1].at > strikes[4].at);
  assert.ok(!O.lightsOnPlan(2.5, false).some(p => p.lamp), 'no lamp when the stage has none');
  // at once: every row ends lit
  const now = O.lightsOnPlan(0, true), end = {};
  for (const p of now) if (p.row != null) end[p.row] = p.strike ? true : p.shown;
  assert.deepEqual(end, { 0: true, 1: true, 2: true, 3: true, 4: true });
});

test('the other screens change one by one: the farthest from your desk first, or in a shuffle', () => {
  const list = O.DESKS.filter(d => !d.mine);
  assert.equal(list.length, 11);
  const far = O.screenOrder(list, 'far'), dist = k => Math.hypot(list[k].x - O.MINE.x, list[k].z - O.MINE.z);
  assert.deepEqual([...far].sort((a, b) => a - b), list.map((d, k) => k), 'every screen once');
  for (let k = 1; k < far.length; k++) assert.ok(dist(far[k]) <= dist(far[k - 1]) + 1e-9);
  assert.equal(list[far[0]].row, 2, 'the back row goes first'); assert.equal(list[far[0]].col, 3);
  assert.ok(dist(far[far.length - 1]) <= 4.01, 'your neighbours go last');
  // a shuffle is still every screen once, follows its random source, and is not the far order
  let seed = 7; const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const a = O.screenOrder(list, 'random', rand); seed = 7; const b = O.screenOrder(list, 'random', rand);
  assert.deepEqual(a, b); assert.deepEqual([...a].sort((x, y) => x - y), list.map((d, k) => k));
  assert.notDeepEqual(a, far);
});

test('everything but your own desk goes down with the floor, as far as the ground under it, before the floor is gone', () => {
  // the floor: tucked under the grass where the meadow is level, all the way down where it lies lower
  assert.ok(O.floorDepth(0) > 0 && O.floorDepth(0) < 0.2);
  for (const d of [1, 2, 3, 21]) assert.ok(O.floorDepth(d) > d && O.floorDepth(d) < d + 0.5);
  assert.ok(O.floorDepth(-2) === O.floorDepth(0), 'higher ground needs no more than level ground');
  const mine = O.SOLIDS.find(q => q.what === 'desk-' + O.MINE.i);
  for (const q of O.SOLIDS) {
    if (q === mine) continue;
    for (const below of [0, 3]) {
      const s = O.sinkOf(q, below);
      assert.ok(s.from >= 0 && s.to > s.from && s.to <= 0.95, q.what + ' is down before the floor is: ' + s.to.toFixed(2));
      assert.ok(s.depth >= q.y1 - q.y0 + below, q.what + ' goes under the ground');
      assert.equal(O.sunk(s, 0), 0); close(O.sunk(s, 1), s.depth); close(O.sunk(s, s.to), s.depth);
      let last = 0; for (let t = 0; t <= 1.0001; t += 0.02) { const v = O.sunk(s, t); assert.ok(v >= last - 1e-9); last = v; }
      // it starts no later than the floor under its middle does
      assert.ok(s.from <= O.floorThreshold((q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2));
    }
  }
  // the far corner's things go before your neighbours'
  const of = what => O.sinkOf(O.SOLIDS.find(q => q.what === what));
  assert.ok(of('printer').from < of('desk-0').from && of('cooler').from < of('desk-2').from);
  // the island comes back in bands, each spot no later than its floor starts down and not long before
  const bands = new Set();
  for (let z = O.ROOM.z0 + 0.5; z < O.ROOM.z1; z++) for (let x = O.ROOM.x0 + 0.5; x < O.ROOM.x1; x++) {
    const band = O.revealBand(x, z), th = O.floorThreshold(x, z);
    bands.add(band);
    assert.ok(band >= 0 && band <= th - 0.07 + 1e-9, `band ${band} at ${x},${z}`);
    assert.ok(band > th - 0.07 - 1 / O.REVEAL_BANDS - 1e-9);
    close(band * O.REVEAL_BANDS, Math.round(band * O.REVEAL_BANDS), 1e-9);
    assert.ok(O.floorSink(x, z, band) < 1e-9, 'the floor there has not moved yet');
  }
  assert.ok(bands.size <= O.REVEAL_BANDS && bands.size >= 5);
  // every wall rolls with the room's own size
  assert.equal(O.PANELS.ceiling.W, 20); assert.equal(O.PANELS.ceiling.L, 14); assert.equal(O.PANELS.front.W, 20); assert.equal(O.PANELS.east.W, 14);
});

test('your own screen mirrors the computer: the inbox at work, the dot, and nothing when it is dark or lane H shows the island', () => {
  assert.deepEqual(O.ownScreen('work'), { look: 'inbox', glow: true });
  assert.deepEqual(O.ownScreen('dot'), { look: 'dot', glow: false });
  assert.deepEqual(O.ownScreen('dark'), { look: 'off', glow: false });
  assert.deepEqual(O.ownScreen('island'), { look: 'off', glow: true }, 'off behind lane H\'s live quad, which is what lights the desk');
  assert.deepEqual(Object.keys(O.OWN_SCREEN).sort(), ['dark', 'dot', 'island', 'work']);
  for (const m of ['work', 'dot', 'dark', 'island']) assert.equal(O.ownScreenMode(m), m);
  // no word from the computer yet, no computer at all, or a word the room does not know: it is at work
  for (const m of [undefined, null, '', 'WORK', 'inbox', 'off', 'constructor', 'toString', 7, {}]) {
    assert.equal(O.ownScreenMode(m), 'work', String(m));
    assert.equal(O.ownScreen(m), O.OWN_SCREEN.work);
  }
  // every look is one the screens' mesh draws by itself; the island on your screen is lane H's quad, never this one
  for (const v of Object.values(O.OWN_SCREEN)) assert.ok(['inbox', 'off', 'dot'].includes(v.look));
  // the screen lights your desk only while something bright is on it
  assert.deepEqual(Object.entries(O.OWN_SCREEN).filter(([, v]) => v.glow).map(([k]) => k).sort(), ['island', 'work']);
  // your screen's light is its own switch, at your own desk
  const src = O.monitorSource(O.MINE);
  assert.equal(src.x, Math.floor(O.MINE.x)); assert.equal(src.z, Math.floor(O.MINE.z)); assert.ok(src.level > 0);
});

// ---------------------------------------------------------------- the errand (phase 5, lane errand)
test('the printer and the shredder are found under the crosshair from in front of them, head turned only a little down', async () => {
  const { rayBox, viewDir, EYE, REACH } = await import('../src/office/walker.js');
  for (const kind of ['printer', 'shredder']) {
    const t = O.THINGS.find(q => q.kind === kind), s = O.SOLIDS.find(q => q.what === kind);
    close(t.y1, O.USE_TOP, 1e-9, kind + ' use box top');
    assert.ok(t.x0 <= s.x0 + 1e-9 && t.x1 >= s.x1 - 1e-9 && t.z0 <= s.z0 + 1e-9 && t.z1 >= s.z1 - 1e-9, kind + ' use box covers the machine');
    // every place a body can stand 0.9 to 1.5 m from the machine's middle, facing it: how far down must the
    // view turn before the crosshair meets it?
    const mx = (t.x0 + t.x1) / 2, mz = (t.z0 + t.z1) / 2;
    let worst = 0, places = 0;
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 24) for (const r of [0.9, 1.2, 1.5]) {
      const x = mx + Math.cos(a) * r, z = mz + Math.sin(a) * r;
      if (!bodyFree(x, z)) continue;
      places++;
      const eye = { x, y: O.FLOOR_Y + EYE, z }, yaw = Math.atan2(-(mx - x), -(mz - z));
      let first = null;
      for (let p = 0; p >= -1.4 && first === null; p -= 0.01) if (rayBox(eye, viewDir(yaw, p), t, REACH) >= 0) first = p;
      assert.ok(first !== null, `${kind} from ${x.toFixed(2)}, ${z.toFixed(2)}`);
      worst = Math.min(worst, first);
    }
    assert.ok(places >= 3, kind + ' has places to stand in front of it');
    assert.ok(worst > -22 * Math.PI / 180, `${kind}: at worst ${(-worst * 180 / Math.PI).toFixed(1)} degrees down`);
  }
});

test('the job light sits on the front of the printer, facing the room, inside what a click on the printer lands on', () => {
  const L = O.JOB_LIGHT, P = O.PRINTER, t = O.THINGS.find(q => q.kind === 'printer');
  assert.ok(L.x0 > P.x0 && L.x1 < P.x1 && L.x1 - L.x0 >= 0.025, 'on the printer, a few centimetres wide');
  assert.ok(L.y0 > O.FLOOR_Y + 0.9 && L.y1 < O.FLOOR_Y + P.h, 'at the control panel');
  assert.ok(L.z0 < P.z0 + 0.01 && L.z0 > P.tray.z0, 'on the front face, toward the room');
  assert.ok(O.JOB_GLOW.z < L.z0, 'its glow is in front of it');
  for (const on of [true, false]) {
    const b = O.createBuilder(); O.buildJobLight(b, on); const m = b.finish();
    assert.ok(m.vertexCount >= 20, 'a small box');
    for (let i = 0; i < m.vertexCount; i++) {
      const x = m.position[i * 3], y = m.position[i * 3 + 1], z = m.position[i * 3 + 2];
      assert.ok(x >= t.x0 && x <= t.x1 && y >= t.y0 && y <= t.y1 && z >= t.z0 && z <= t.z1);
      assert.equal(m.light[i * 4 + 3], 255, 'it glows by itself (lit or dark, it is the light that says)');
    }
  }
  assert.notEqual(O.M.jobOn.color, O.M.jobOff.color);
  // grey: no colour in the office
  for (const k of ['jobOn', 'jobOff', 'printout', 'type', 'typeHead']) {
    const c = O.M[k].color, r = parseInt(c.slice(1, 3), 16), g = parseInt(c.slice(3, 5), 16), bl = parseInt(c.slice(5, 7), 16);
    assert.ok(Math.max(r, g, bl) - Math.min(r, g, bl) <= 12, k + ' is grey');
  }
});

test('the printout comes out of the printer into its tray, goes head first into the shredder, and is held up in view', () => {
  const b = O.createBuilder(); O.buildPrintout(b); const m = b.finish();
  let x0 = 1, x1 = -1, z0 = 1, z1 = -1;
  for (let i = 0; i < m.vertexCount; i++) { x0 = Math.min(x0, m.position[i * 3]); x1 = Math.max(x1, m.position[i * 3]); z0 = Math.min(z0, m.position[i * 3 + 2]); z1 = Math.max(z1, m.position[i * 3 + 2]); }
  close(x1 - x0, O.PAGE.w, 1e-6, 'an A4 page across'); close(z1 - z0, O.PAGE.l, 1e-6, 'and down');
  // the tray
  const P = O.PRINTER, inTray = O.trayPage(1), inSlot = O.trayPage(0);
  assert.ok(inTray.x - O.PAGE.w / 2 >= P.tray.x0 && inTray.x + O.PAGE.w / 2 <= P.tray.x1, 'out in the tray, between its sides');
  assert.ok(inTray.z - O.PAGE.l / 2 >= P.tray.z0 - 0.005 && inTray.z + O.PAGE.l / 2 > P.z0, 'its head at the tray\'s lip, its tail still in the slot');
  assert.ok(inTray.y > P.tray.y && inTray.y < P.tray.y + 0.01, 'lying on the tray');
  assert.ok(inSlot.z - O.PAGE.l / 2 > P.z0, 'before it comes out it is all inside the printer');
  for (let k = 0; k <= 1; k += 0.1) assert.ok(O.trayPage(k + 0.1).z <= O.trayPage(k).z + 1e-9, 'it only ever comes out');
  // the shredder
  const S = O.SHREDDER, held = O.shredPage(0), gone = O.shredPage(1);
  assert.ok(held.x > S.x0 && held.x < S.x1 && held.z - O.PAGE.w / 2 > S.z0 && held.z + O.PAGE.w / 2 < S.z1, 'over the shredder, across its slot');
  assert.ok(held.y - O.PAGE.l / 2 > O.SHRED_TOP, 'held above the slot');
  assert.ok(gone.y + O.PAGE.l / 2 < O.SHRED_TOP, 'at the end all of it is inside the cutting head');
  for (let k = 0; k <= 1; k += 0.1) assert.ok(O.shredPage(k + 0.1).y <= O.shredPage(k).y + 1e-9, 'it only ever goes down');
  // in your hand: in view at the bottom right when held up, out of view below when down, and always close
  const tanV = Math.tan(35 * Math.PI / 180), aspect = 1.6, corners = r => {
    const p = O.handPage(r), out = [];
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      // the page's corner (u * w/2, 0, v * l/2), scaled, turned in its plane (ry), stood up (rx), moved
      let x = u * O.PAGE.w / 2 * p.s, y = 0, z = v * O.PAGE.l / 2 * p.s;
      const cy = Math.cos(p.ry), sy = Math.sin(p.ry); [x, z] = [x * cy + z * sy, -x * sy + z * cy];
      const cx = Math.cos(p.rx), sx = Math.sin(p.rx); [y, z] = [y * cx - z * sx, y * sx + z * cx];
      out.push({ x: x + p.x, y: y + p.y, z: z + p.z });
    }
    return out;
  };
  const up = corners(1), down = corners(0);
  for (const c of up) assert.ok(c.z < -0.12 && Math.hypot(c.x, c.y, c.z) < 0.36, 'close to the eye, in front of it');
  const sx = c => c.x / (-c.z * tanV * aspect), sy = c => c.y / (-c.z * tanV);
  assert.ok(up.some(c => sx(c) > 0.1 && sx(c) < 1 && sy(c) > -1 && sy(c) < -0.2), 'some of it shows at the bottom right of the view');
  assert.ok(up.every(c => sx(c) > -0.15), 'nowhere near the crosshair');
  assert.ok(down.every(c => sy(c) < -1), 'lowered, it is out of view');
});
