// Lane H: the haunt's plans (src/office/haunt-room.js): reading the room (lane R's fields, or stand-ins from
// the phase 3 office), the path that walks round furniture, the stage table, and the plans for the stain,
// the grass, the printer's pages and the sheep.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as H from '../src/office/haunt-room.js';

// A room shaped like lane R's contract: 20 x 14, three rows of four desks facing the front wall (-z), mine
// in the front row, second from the left.
function bigOffice() {
  const bounds = { x0: 100, z0: 200, x1: 120, z1: 214, floorY: 30, ceilY: 33 };
  const desks = [], boxes = [];
  for (let row = 0; row < 3; row++) for (let col = 0; col < 4; col++) {
    const cx = 103.5 + col * 4.5, cz = 202.6 + row * 3.6, i = row * 4 + col, mine = row === 0 && col === 1;
    boxes.push({ x0: cx - 1.1, y0: 30, z0: cz - 0.57, x1: cx + 1.1, y1: 31.54, z1: cz + 0.57 });   // as tall as the computer
    desks.push({
      i, row, col, mine, top: 30.76, seat: { x: cx, y: 31.18, z: cz + 0.95, yaw: 0 },
      monitor: { x: cx, y: 31.2, z: cz + 0.02, w: 0.96, h: 0.6, normal: { x: 0, y: 0, z: 1 }, right: { x: 1, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 } },
    });
  }
  boxes.push({ x0: 100, y0: 30, z0: 204, x1: 100.9, y1: 31.6, z1: 211 });      // the filing cabinets
  boxes.push({ x0: 116.5, y0: 30, z0: 213, x1: 117.7, y1: 31, z1: 214 });     // the printer
  const mine = desks.find(d => d.mine);
  return {
    bounds, desks, seat: mine.seat, monitor: mine.monitor, blinds: { x: 110, y: 31.6, z: 213.93 },
    ground: { boxes, get: () => 0 },
    spots: {
      tray: { x: 117.1, y: 30.9, z: 212.8 }, gap: { x: 101.4, y: 30, z: 211.6 }, farWall: { x: 100, y: 31.5, z: 207 },
      aisle: [{ x: 117.1, y: 30, z: 212.2 }, { x: 110.2, y: 30, z: 212.2 }, { x: 110.2, y: 30, z: 204.6 }, { x: 108, y: 30, z: 204.3 }],
      door: { x: 120, y: 31, z: 207 },
    },
  };
}
// The phase 3 office as officeWorld.js exposed it (a 7 x 5 x 3 room as a voxel world, a placement in the
// island, the chair, the screen, a few spots), standing somewhere in the island with a quarter turn.
function smallOffice(yaw = Math.PI / 2) {
  const RM = { sx: 12, sy: 8, sz: 12, x0: 2, x1: 9, y0: 1, y1: 4, z0: 2, z1: 7 };
  const airInside = (x, y, z) => x >= RM.x0 && x < RM.x1 && y >= RM.y0 && y < RM.y1 && z >= RM.z0 && z < RM.z1;
  const shell = (x, y, z) => x >= RM.x0 - 1 && x <= RM.x1 && y >= RM.y0 - 1 && y <= RM.y1 && z >= RM.z0 - 1 && z <= RM.z1;
  const window = (x, y, z) => z === RM.z1 && x >= 4 && x < 7 && y >= 2 && y < 3;
  const world = { sx: RM.sx, sy: RM.sy, sz: RM.sz, get: (x, y, z) => (shell(x, y, z) && !airInside(x, y, z) && !window(x, y, z) ? 7 : 0) };
  const q = ((Math.round(yaw / (Math.PI / 2)) % 4) + 4) % 4, c = Math.round(Math.cos(q * Math.PI / 2)), sn = Math.round(Math.sin(q * Math.PI / 2));
  const tx = 131.5 - (c * 5.5 + sn * 2.5), tz = 127.5 - (-sn * 5.5 + c * 2.5), ty = 31 - 1;
  const place = {
    yaw: q * Math.PI / 2,
    toWorld: p => ({ x: c * p.x + sn * p.z + tx, y: p.y + ty, z: -sn * p.x + c * p.z + tz }),
    toLocal: p => ({ x: c * (p.x - tx) - sn * (p.z - tz), y: p.y - ty, z: sn * (p.x - tx) + c * (p.z - tz) }),
    dirToWorld: d => ({ x: c * d.x + sn * d.z, y: d.y, z: -sn * d.x + c * d.z }),
  };
  const W = p => place.toWorld(p), seat = W({ x: 5.5, y: 2.18, z: 3.5 }), scr = W({ x: 5.5, y: 2.2, z: 2.5985 });
  return {
    world, placement: place,
    seat: { x: seat.x, y: seat.y, z: seat.z, yaw: place.yaw },
    monitor: { x: scr.x, y: scr.y, z: scr.z, w: 0.96, h: 0.6, normal: place.dirToWorld({ x: 0, y: 0, z: 1 }), right: place.dirToWorld({ x: 1, y: 0, z: 0 }), up: { x: 0, y: 1, z: 0 } },
    blinds: W({ x: 5.5, y: 2.51, z: 6.93 }),
    spots: { door: W({ x: 8.98, y: 2.0, z: 5.05 }), chair: W({ x: 5.5, y: 1.46, z: 3.64 }), blinds: W({ x: 5.5, y: 2.51, z: 6.93 }) },
  };
}
const inside = (b, p, by = 0) => p.x >= b.x0 - by && p.x <= b.x1 + by && p.z >= b.z0 - by && p.z <= b.z1 + by;
const hitsBox = (boxes, p, by = 0) => boxes.some(b => p.x > b.x0 - by && p.x < b.x1 + by && p.z > b.z0 - by && p.z < b.z1 + by);
const walk = (pts, fn, step = 0.05) => { const len = H.pathLength(pts); for (let d = 0; d <= len; d += step) fn(H.along(pts, d), d); };

test('lane R\'s fields are read as they are', () => {
  const o = bigOffice(), r = H.readRoom(o);
  assert.equal(r.real, true);
  assert.deepEqual(r.bounds, o.bounds);
  assert.equal(r.floorY, 30);
  assert.deepEqual(r.fwd, { x: 0, z: -1 }); assert.deepEqual(r.right, { x: 1, z: 0 });
  assert.equal(r.deskTop, 30.76);
  assert.deepEqual(r.deskBox, o.ground.boxes[1], 'my desk is the box the screen stands on');
  assert.equal(r.boxes.length, 14);
  assert.equal(r.others.length, 11);
  assert.deepEqual(r.tray, o.spots.tray);
  assert.equal(r.aisle.length, 4);
  assert.deepEqual([r.farWall.nx, r.farWall.nz, r.farWall.len, r.farWall.x, r.farWall.z], [1, 0, 14, 100, 207], 'the west wall, into the room is +x');
  assert.deepEqual([r.blinds.nx, r.blinds.nz], [0, -1], 'the blinds are on the back wall');
  assert.deepEqual(r.chair, { x: o.seat.x, y: 30, z: o.seat.z });
});

test('the phase 3 office gives stand-ins for everything lane R has not landed yet', () => {
  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const o = smallOffice(yaw), r = H.readRoom(o);
    assert.equal(r.real, false);
    // the interior is 7 x 5 blocks, 3 high, whichever way the room is turned
    const w = r.bounds.x1 - r.bounds.x0, d = r.bounds.z1 - r.bounds.z0;
    assert.deepEqual([Math.min(w, d), Math.max(w, d)], [5, 7], 'yaw ' + yaw);
    assert.equal(r.bounds.ceilY - r.bounds.floorY, 3);
    assert.ok(Math.abs(r.floorY - (o.seat.y - 1.18)) < 1e-9);
    for (const p of [r.seat, r.monitor, r.tray, r.gap, r.chair, ...r.aisle]) assert.ok(inside(r.bounds, p), 'in the room: ' + JSON.stringify(p));
    assert.ok(inside(r.bounds, r.farWall, 1e-9) && inside(r.bounds, r.blinds, 0.1));
    // the desk box holds the screen and stops short of the chair
    assert.ok(hitsBox([r.deskBox], r.monitor)); assert.ok(!hitsBox([r.deskBox], r.chair));
    assert.ok(Math.abs((r.deskBox.x1 - r.deskBox.x0) * (r.deskBox.z1 - r.deskBox.z0) - 2.2 * 1.13) < 1e-6);
    // the chair looks at the screen
    const to = { x: r.monitor.x - r.seat.x, z: r.monitor.z - r.seat.z }, l = Math.hypot(to.x, to.z);
    assert.ok((to.x * r.fwd.x + to.z * r.fwd.z) / l > 0.99);
    assert.ok(r.aisle.length >= 2);
    assert.ok(Math.hypot(r.gap.x - r.chair.x, r.gap.z - r.chair.z) > 2, 'the sheep has somewhere to come from');
  }
});

test('nothing at all still gives a room', () => {
  const r = H.readRoom(null);
  assert.ok(r.bounds.x1 > r.bounds.x0 && r.aisle.length >= 2 && r.deskBox && r.boxes.length === 1);
});

test('the path walks round furniture and keeps clear of it', () => {
  const r = H.readRoom(bigOffice());
  const to = { x: 101.5, z: 212.5 };                                    // the back west corner (the cooler)
  const path = H.findPath(r.bounds, r.boxes, r.chair, to);
  assert.deepEqual(path[0], { x: r.chair.x, z: r.chair.z }); assert.deepEqual(path[path.length - 1], to);
  assert.ok(path.length > 2, 'it bends');
  const straight = Math.hypot(to.x - r.chair.x, to.z - r.chair.z), len = H.pathLength(path);
  assert.ok(len > straight && len < straight * 1.6, len.toFixed(2) + ' vs ' + straight.toFixed(2));
  let entered = 0;
  walk(path, (p, d) => { if (d > 0.6 && hitsBox(r.boxes, p, 0.2)) entered++; });
  assert.equal(entered, 0, 'never within 0.2 m of a box once it has left the chair');
  walk(path, p => assert.ok(inside(r.bounds, p)));
  // rounded: still clear of the furniture, hardly longer or shorter
  const round = H.roundPath(path, 2);
  walk(round, (p, d) => { if (d > 0.6) assert.ok(!hitsBox(r.boxes, p, 0.05)); });
  assert.ok(Math.abs(H.pathLength(round) - len) < 0.8);
});

test('with nothing in the way the path is the straight line; with no way at all too', () => {
  const b = { x0: 0, z0: 0, x1: 10, z1: 10 };
  assert.equal(H.findPath(b, [], { x: 1, z: 1 }, { x: 9, z: 8 }).length, 2);
  // a wall of furniture from side to side
  const cut = [{ x0: 0, z0: 4, x1: 10, z1: 6 }];
  assert.deepEqual(H.findPath(b, cut, { x: 1, z: 1 }, { x: 9, z: 9 }), [{ x: 1, z: 1 }, { x: 9, z: 9 }]);
  // a gap at one end is found
  const gap = [{ x0: 0, z0: 4, x1: 8, z1: 6 }], p = H.findPath(b, gap, { x: 1, z: 1 }, { x: 1, z: 9 });
  assert.ok(p.length >= 4 && Math.max(...p.map(q => q.x)) > 8.3);
});

test('polyline helpers: along, resample', () => {
  const L = [{ x: 0, z: 0 }, { x: 3, z: 0 }, { x: 3, z: 4 }];
  assert.equal(H.pathLength(L), 7);
  assert.deepEqual(H.along(L, 5), { x: 3, z: 2, dx: 0, dz: 1 });
  assert.deepEqual(H.along(L, 99), { x: 3, z: 4, dx: 0, dz: 1 });
  const rs = H.resample(L, 0.5);
  assert.equal(rs.length, 15); assert.equal(rs[0].d, 0); assert.equal(rs[14].d, 7);
  for (let i = 1; i < rs.length; i++) assert.ok(Math.abs(rs[i].d - rs[i - 1].d - 0.5) < 1e-9);
});

test('the stage table is cumulative and matches the story', () => {
  assert.equal(H.STAGES.length, 6);
  const S = H.STAGES;
  assert.deepEqual(S[0], { stain: false, pages: false, grass: false, sheep: null, fireflies: 0, wallGlow: 0, sunlight: 0 });
  assert.ok(S[1].stain && !S[1].pages);
  assert.ok(S[2].pages && !S[2].grass && S[2].sheep === null);
  assert.ok(S[3].grass && S[3].sheep === 'idle' && S[3].fireflies === 0);
  assert.ok(S[4].fireflies === 1 && S[4].sheep === 'idle' && S[4].sunlight === 0);
  assert.ok(S[5].sunlight === 1 && S[5].sheep === 'sleep');
  for (let n = 1; n < 6; n++) for (const k of ['stain', 'pages', 'grass']) assert.ok(!S[n - 1][k] || S[n][k], k + ' stays at ' + n);
  assert.equal(H.stageOf(9), S[5]); assert.equal(H.stageOf(-2), S[0]); assert.equal(H.stageOf('x'), S[0]); assert.equal(H.stageOf(2.6), S[3]);
});

test('the stain: the desk top first, then the pool, widest on the chair\'s side; threads off the edge', () => {
  for (const o of [bigOffice(), smallOffice(0), smallOffice(Math.PI / 2)]) {
    const r = H.readRoom(o), plan = H.bleedPlan(r), D = r.deskBox;
    const onDesk = plan.stamps.filter(s => hitsBox([D], s)), pool = plan.stamps.filter(s => !hitsBox([D], s));
    assert.ok(onDesk.length > 25 && pool.length > 15, onDesk.length + ' on the desk, ' + pool.length + ' in the pool');
    for (let i = 1; i < plan.stamps.length; i++) assert.ok(plan.stamps[i].at >= plan.stamps[i - 1].at, 'in order');
    assert.ok(plan.stamps[0].at >= 0 && plan.stamps[plan.stamps.length - 1].at <= 1);
    assert.ok(Math.max(...onDesk.map(s => s.at)) < Math.min(...pool.map(s => s.at)) + 0.12, 'the desk is covered before the pool spreads');
    // the first stamps are by the screen
    assert.ok(Math.hypot(plan.stamps[0].x - r.monitor.x, plan.stamps[0].z - r.monitor.z) < 0.45);
    // more of the pool lies on the chair's side of the desk than on the far side
    const cx = (D.x0 + D.x1) / 2, cz = (D.z0 + D.z1) / 2;
    const side = s => (s.x - cx) * -r.fwd.x + (s.z - cz) * -r.fwd.z;
    assert.ok(pool.filter(s => side(s) > 0).length > pool.filter(s => side(s) < 0).length * 2);
    assert.equal(plan.threads.length, 7);
    for (const t of plan.threads) {
      assert.ok(!hitsBox([D], t, -0.001) && hitsBox([D], t, 0.02), 'a thread hangs just off the desk\'s edge');
      assert.equal(t.top, r.deskTop); assert.ok(t.at > 0.3 && t.at < 0.75);
    }
  }
});

test('the grass: densest by the chair, on down the aisle, never through furniture, the chair\'s first', () => {
  const r = H.readRoom(bigOffice()), { tufts } = H.grassPlan(r);
  assert.ok(tufts.length > 150 && tufts.length < 520, 'tufts: ' + tufts.length);
  for (const t of tufts) { assert.ok(inside(r.bounds, t)); assert.ok(!hitsBox(r.boxes, t)); assert.ok(t.at >= 0 && t.at <= 1 && t.h > 0.08 && t.h < 0.45); }
  const near = tufts.filter(t => Math.hypot(t.x - r.chair.x, t.z - r.chair.z) < 1), ring = tufts.filter(t => { const d = Math.hypot(t.x - r.chair.x, t.z - r.chair.z); return d >= 1.6 && d < 2.3; });
  assert.ok(near.length / (Math.PI * 1) > ring.length / (Math.PI * (2.3 * 2.3 - 1.6 * 1.6)), 'denser by the chair');
  const far = tufts.filter(t => Math.hypot(t.x - r.chair.x, t.z - r.chair.z) > 5);
  assert.ok(far.length > 15, 'it spreads down the aisle: ' + far.length);
  assert.ok(Math.max(...far.map(t => Math.hypot(t.x - r.tray.x, t.z - r.tray.z))) > 0 && Math.min(...far.map(t => Math.hypot(t.x - r.tray.x, t.z - r.tray.z))) < 2.5, 'as far as the printer');
  const mean = l => l.reduce((s, t) => s + t.at, 0) / l.length;
  assert.ok(mean(near) < 0.25 && mean(far) > 0.5, 'the chair\'s first, the aisle after');
  const flowers = tufts.filter(t => t.flower >= 0);
  assert.ok(flowers.length > 12 && flowers.length < tufts.length * 0.25 && flowers.every(t => t.flower < 4), 'flowers: ' + flowers.length);
  assert.deepEqual(H.grassPlan(r).tufts[7], tufts[7], 'the same every time');
  // the small room too
  const small = H.grassPlan(H.readRoom(smallOffice())).tufts;
  assert.ok(small.length > 60);
});

test('the pages that stay: five on the carpet along the aisle, three flat on the walls', () => {
  const r = H.readRoom(bigOffice()), rest = H.restingPages(r);
  const floor = rest.filter(p => p.on === 'floor'), wall = rest.filter(p => p.on === 'wall');
  assert.equal(floor.length, 5); assert.equal(wall.length, 3);
  for (const p of floor) {
    assert.ok(Math.abs(p.y - r.floorY) < 0.02 && p.ny === 1);
    assert.ok(!hitsBox(r.boxes, p) && inside(r.bounds, p, -0.15), 'on open carpet');
  }
  for (const p of wall) {
    const b = r.bounds, off = Math.min(Math.abs(p.x - b.x0), Math.abs(p.x - b.x1), Math.abs(p.z - b.z0), Math.abs(p.z - b.z1));
    assert.ok(off < 0.02, 'flat against a wall: ' + off);
    assert.ok(p.y > r.floorY + 0.7 && p.y < r.floorY + 1.8 && p.ny === 0 && Math.abs(p.nx) + Math.abs(p.nz) === 1);
  }
  assert.deepEqual(H.restingPages(r), rest, 'the same every time');
});

test('the printer\'s pages: faster and faster, onto the other screens, the last onto mine exactly on time', () => {
  for (const seconds of [8, 5]) {
    const r = H.readRoom(bigOffice()), plan = H.pagePlan(r, seconds), P = plan.pages, last = P[P.length - 1];
    assert.ok(P.length >= 12 && P.length <= 17, 'pages: ' + P.length);
    assert.equal(last.role, 'screen'); assert.equal(last.land, seconds);
    assert.ok(Math.hypot(last.end.x - r.monitor.x, last.end.z - r.monitor.z) < 0.02 && last.end.y === r.monitor.y);
    const roles = k => P.filter(p => p.role === k).length;
    assert.equal(roles('floor'), 5); assert.equal(roles('wall'), 3); assert.equal(roles('gone'), 3); assert.ok(roles('monitor') >= 3 && roles('monitor') <= 5);
    for (let i = 1; i < P.length; i++) assert.ok(P[i].emit > P[i - 1].emit, 'printed in order');
    const gaps = P.slice(1).map((p, i) => p.emit - P[i].emit), half = Math.floor(gaps.length / 2);
    const mean = l => l.reduce((s, v) => s + v, 0) / l.length;
    assert.ok(mean(gaps.slice(0, half)) > mean(gaps.slice(half, -1)) * 1.3, 'the printer speeds up');
    for (const p of P) {
      assert.ok(p.emit >= 0.3 && p.lift >= p.emit + 0.39 && p.land > p.lift + 0.5 && p.land <= seconds + 1e-9, JSON.stringify([p.role, p.emit, p.lift, p.land]));
      assert.ok(p.reach >= 0 && p.reach <= 1 && p.pic >= 0 && p.pic < 3);
    }
    assert.ok(P.filter(p => p !== last).every(p => p.land < seconds), 'mine lands last');
    // the pages on the other screens are flat on them, and finish on the carpet in front
    for (const p of P.filter(q => q.role === 'monitor')) {
      const mo = r.others.find(m => Math.hypot(m.x - p.end.x, m.z - p.end.z) < 0.02);
      assert.ok(mo && p.end.y === mo.y && p.end.nz === mo.normal.z);
      assert.ok(p.hold > 1 && Math.abs(p.rest.y - r.floorY) < 0.02);
    }
    assert.deepEqual(P.filter(p => p.stays).map(p => p.end).sort((a, b) => a.x - b.x), H.restingPages(r).sort((a, b) => a.x - b.x), 'the ones that stay are the resting pages');
    assert.ok(plan.printerOff > last.emit && plan.printerOff < seconds);
  }
  // the small room: no other screens, and it still ends on mine on time
  const s = H.pagePlan(H.readRoom(smallOffice()), 6);
  assert.equal(s.pages[s.pages.length - 1].land, 6);
  assert.equal(s.pages.filter(p => p.role === 'monitor').length, 0);
});

test('the sheep: out of the gap, between the desks, stopping about 2 m from the chair', () => {
  const r = H.readRoom(bigOffice()), w = H.sheepWalk(r);
  assert.ok(Math.hypot(w.way[0].x - r.gap.x, w.way[0].z - r.gap.z) < 0.01);
  const d = Math.hypot(w.stop.x - r.chair.x, w.stop.z - r.chair.z);
  assert.ok(d > 1.7 && d <= 2.05, 'stops ' + d.toFixed(2) + ' m away');
  walk(w.way, (p, at) => { if (at > 0.8) assert.ok(!hitsBox(r.boxes, p, 0.25), 'clear of the furniture at ' + at.toFixed(1)); });
  assert.ok(H.pathLength(w.way) > 5);
  const bed = H.sheepBed(r);
  const bd = Math.hypot(bed.x - r.chair.x, bed.z - r.chair.z);
  assert.ok(bd > 0.8 && bd < 1.7 && !hitsBox(r.boxes, bed, 0.4), 'beside the chair');
  // it leaves through where the front wall was and on toward the lake
  const out = H.sheepExit(r, w.stop), end = out[out.length - 1];
  assert.ok(end.z < r.bounds.z0 - 10, 'well out over the meadow');
  walk(out, p => { if (inside(r.bounds, p)) assert.ok(!hitsBox(r.boxes, p, 0.2)); });
  const rand = H.rng(5);
  for (let k = 0; k < 20; k++) {
    const s = H.wanderSpot(r, rand, w.stop);
    assert.ok(s && inside(r.bounds, s, -0.7) && !hitsBox(r.boxes, s, 0.55) && Math.hypot(s.x - r.chair.x, s.z - r.chair.z) >= 1.3);
  }
});

test('the island shows on your screen only while the computer says it is showing the island', () => {
  const shows = s => H.screenRule(s).show;
  // no computer has ever said anything (no desktop, or one from before lane D's modes): live alone shows it
  assert.deepEqual(H.screenRule({ live: true }), { show: true, reveal: 1 });
  assert.deepEqual(H.screenRule({ live: true, mode: null, seated: false }), { show: true, reveal: 1 });
  assert.equal(shows({ live: false }), false);
  assert.equal(shows(), false);
  // once it has: only 'island', and only while live is on
  for (const mode of ['work', 'dot', 'dark', 'something new', '']) {
    assert.equal(shows({ live: true, mode }), false, 'hidden in mode ' + JSON.stringify(mode));
    assert.equal(shows({ live: true, mode, seated: false, bloom: { t: 1, dur: 4 } }), false, 'a soak does not show it either: ' + mode);
  }
  assert.equal(shows({ live: true, mode: 'island' }), true);
  assert.equal(shows({ live: false, mode: 'island' }), false, 'live(true) renders it and feeds the texture; without it there is nothing to show');
  assert.equal(shows({ live: false, mode: 'island', seated: false, bloom: { t: 1, dur: 4 } }), false);
});

test('seated the quad is whole at once (the page masks it); standing it blooms with the soak', () => {
  const bloom = { t: 1, dur: 4 };
  // at the desk: never masked twice, however far the soak has got, and with no walker at all
  assert.deepEqual(H.screenRule({ live: true, mode: 'island', seated: true, bloom }), { show: true, reveal: 1 });
  assert.deepEqual(H.screenRule({ live: true, mode: 'island', bloom }), { show: true, reveal: 1 }, 'no walker counts as seated');
  // on your feet: from the soak's start to its end
  assert.deepEqual(H.screenRule({ live: true, mode: 'island', seated: false, bloom: { t: 0, dur: 4 } }), { show: true, reveal: 0 });
  assert.deepEqual(H.screenRule({ live: true, mode: 'island', seated: false, bloom }), { show: true, reveal: 0.25 });
  assert.deepEqual(H.screenRule({ live: true, mode: 'island', seated: false, bloom: { t: 9, dur: 4 } }), { show: true, reveal: 1 });
  // sitting down mid-bloom finishes it at once; standing with no soak (the window was open already) shows it whole
  assert.equal(H.screenRule({ live: true, mode: 'island', seated: true, bloom: { t: 2, dur: 4 } }).reveal, 1);
  assert.deepEqual(H.screenRule({ live: true, mode: 'island', seated: false, bloom: null }), { show: true, reveal: 1 });
  assert.deepEqual(H.screenRule({ live: true, mode: 'island', seated: false, bloom: { t: 1, dur: 0 } }), { show: true, reveal: 1 }, 'a soak of no length is no soak');
  // the same with no computer to say: a soak still blooms for someone standing
  assert.equal(H.screenRule({ live: true, seated: false, bloom }).reveal, 0.25);
});

test('a soak reaches the farthest corner of the screen from wherever it starts', () => {
  const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' vs ' + b);
  close(H.soakReach(0.5, 0.5, 1.6), Math.hypot(0.8, 0.5));
  close(H.soakReach(0, 0, 1.6), Math.hypot(1.6, 1));
  close(H.soakReach(1, 1, 1.6), Math.hypot(1.6, 1));
  close(H.soakReach(0.25, 0.9, 1.6), Math.hypot(0.75 * 1.6, 0.9));
  // every corner is inside it
  for (const [u, v] of [[0.3, 0.2], [0.5, 0.5], [0.9, 0.1]]) for (const [cu, cv] of [[0, 0], [1, 0], [0, 1], [1, 1]]) assert.ok(Math.hypot((cu - u) * 1.6, cv - v) <= H.soakReach(u, v, 1.6) + 1e-9);
});
