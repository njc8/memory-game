// Lane O: the office's pure parts (src/office/props.js): the room, its light, the prop builder, the shell's
// paper panels, the peel, the placement in the island, the stages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as O from '../src/office/props.js';
import { meshChunk } from '../src/render/mesher.js';
import { BLOCKS } from '../src/world/blocks.js';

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

test('the room is a closed shell with a window behind the chair', () => {
  const w = O.buildOfficeWorld(), R = O.ROOM;
  assert.equal(w.sx, 12); assert.equal(w.sy, 8); assert.equal(w.sz, 12);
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

test('the light comes from the lamp and the monitor, stops at the walls, and the window lights the back', () => {
  const w = O.buildOfficeWorld(), L = O.LIGHTS;
  const g = O.officeLight(w, [L.lamp, L.monitor]);
  assert.equal(g.getBlock(L.lamp.x, L.lamp.y, L.lamp.z), L.lamp.level);
  assert.equal(g.getBlock(L.lamp.x + 1, L.lamp.y, L.lamp.z + 1), L.lamp.level - 2);
  assert.equal(g.getBlock(L.lamp.x, L.lamp.y, O.ROOM.z0 - 1), 0, 'the front wall holds no light');
  assert.equal(g.getBlock(L.lamp.x, L.lamp.y, O.ROOM.z0 - 2), 0, 'nor anything behind it');
  assert.equal(g.sky.reduce((a, b) => a + b, 0), 0, 'no sky in the room');
  // darker toward the far corner
  const s = O.lightSampler(w, g);
  assert.ok(s(5.5, 2.2, 2.7)[1] > s(5.5, 2.5, 6.5)[1]);
  assert.ok(s(5.5, 2.5, 6.5)[1] > s(8.5, 3.5, 6.5)[1]);
  // a point against the wall is not darkened by the wall itself
  assert.ok(s(5.5, 2.5, O.ROOM.z0 + 0.02)[1] >= s(5.5, 2.5, O.ROOM.z0 + 0.5)[1] - 17);
  const lit = O.officeLight(w, [L.lamp, L.monitor, ...O.windowSources()]);
  assert.ok(lit.getBlock(5, 2, O.ROOM.z1 - 1) > g.getBlock(5, 2, O.ROOM.z1 - 1));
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
  for (const [name, fn] of Object.entries({ desk: O.buildDesk, chair: O.buildChair, computer: O.buildComputer, cup: O.buildCup, clock: O.buildClock, door: O.buildDoor, ceiling: O.buildCeilingLight, paper: O.buildPaper, sill: O.buildSill, calendar: O.buildCalendar })) {
    const b = O.createBuilder(s); fn(b); const m = b.finish();
    assert.ok(m && m.vertexCount > 0, name); inside(m, name, 0.11);
  }
  for (const on of [true, false]) { const b = O.createBuilder(s); O.buildLamp(b, on); inside(b.finish(), 'lamp'); }
  for (const g of [0, 0.5, 1]) { const b = O.createBuilder(s); O.buildBlinds(b, g); inside(b.finish(), 'blinds ' + g); }
  for (const v of [0.1, 0.5, 1]) { const b = O.createBuilder(); O.buildDrips(b, v); inside(b.finish(), 'drips ' + v); }
  { const b = O.createBuilder(); O.buildDrips(b, 0); assert.equal(b.finish(), null, 'no drips at 0'); }
  { const b = O.createBuilder(); O.buildFlower(b); const m = b.finish(); for (let i = 0; i < m.vertexCount; i++) assert.ok(Math.hypot(m.position[i * 3], m.position[i * 3 + 1] - 0.15, m.position[i * 3 + 2]) < 0.3); }
  { const b = O.createBuilder(); O.buildLeaves(b, [{ x: 5, y: 2, z: 5, yaw: 1, tilt: 0.3, roll: 0, size: 0.1, col: 2 }]); assert.ok(b.finish().vertexCount >= 8); }
  { const b = O.createBuilder(); O.buildBackdrop(b, 1); const m = b.finish(); assert.ok(m.position[2] > O.WINDOW.z + 1, 'the backdrop is outside, behind the window'); assert.equal(m.light[3], 255); }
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

test('the floor sinks from the walls inward', () => {
  assert.equal(O.floorSink(5.5, 3.5, 0), 0);
  assert.equal(O.floorSink(5.5, 3.5, 1), 1);
  const edge = O.floorThreshold(O.ROOM.x0 + 0.2, O.ROOM.z1 - 0.2), middle = O.floorThreshold(O.SEAT.x, 3.0);
  assert.ok(edge < middle);
  assert.ok(O.floorSink(O.ROOM.x0 + 0.2, O.ROOM.z1 - 0.2, 0.5) > O.floorSink(O.SEAT.x, 3.0, 0.5));
});

test('the office stands on the meadow desk\'s cell, on the island\'s grid, facing its yaw', () => {
  for (const yaw of [0, 0.4, Math.PI / 2, -1.4, Math.PI, 2.9, -2.4]) {
    const spot = { x: 128, y: 32, z: 106, yaw };
    const P = O.placement(spot);
    const q = Math.round(yaw / (Math.PI / 2));
    close(Math.cos(P.yaw), Math.cos(q * Math.PI / 2), 1e-9); close(Math.sin(P.yaw), Math.sin(q * Math.PI / 2), 1e-9);
    const desk = P.toWorld({ x: O.DESK_CELL.x, y: O.FLOOR_Y, z: O.DESK_CELL.z });
    close(desk.x, 128.5); close(desk.z, 106.5); close(desk.y, 32);
    // block corners land on block corners
    for (const [x, y, z] of [[0, 0, 0], [3, 1, 7], [11, 7, 11]]) {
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
    assert.ok(b.drips >= a.drips);
    assert.equal(b.peel, 0, 'the peel is driven by props.peel, never by a stage');
  }
  assert.ok(O.STAGES[2].glow > 0 && O.STAGES[3].flower && !O.STAGES[4].lamp && O.STAGES[4].drips === 1);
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
