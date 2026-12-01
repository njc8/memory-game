// The first-person arm (src/player/hand-models.js, src/player/hand-blocktex.js): the bevelled box it is
// built from, where its faces sit on the skin sheet, and the measurements that keep the wrist closed.
// hand-models.js imports three.js by its bare name, which only the browser's import map knows, so this
// file points that name at the vendored copy before importing it (module.registerHooks, node 22.15+).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as nodeModule from 'node:module';
import { ARM_TILES } from '../src/player/hand-blocktex.js';

const canHook = typeof nodeModule.registerHooks === 'function';
let M = null, H = null, THREE = null;
if (canHook) {
  const three = new URL('../vendor/three.module.js', import.meta.url).href;
  nodeModule.registerHooks({ resolve: (spec, ctx, next) => (spec === 'three' ? { url: three, shortCircuit: true } : next(spec, ctx)) });
  M = await import('../src/player/hand-models.js');
  H = await import('../src/player/hand.js');
  THREE = await import('three');
}
const needsHook = { skip: canHook ? false : 'this node cannot map the bare "three" import (needs module.registerHooks)' };

const corners = (a, i) => [a.position[i * 3], a.position[i * 3 + 1], a.position[i * 3 + 2]];
const sub = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];

test('a bevelled box keeps the size it was asked for, with straight flat faces', needsHook, () => {
  const a = M.bevelBoxArrays(0.2, 0.1, 0.06, 0.005);
  assert.equal(a.position.length, 6 * 16 * 3, 'sixteen points a face');
  assert.equal(a.index.length, 6 * 9 * 6, 'nine quads a face');
  for (let axis = 0; axis < 3; axis++) {
    const half = [0.1, 0.05, 0.03][axis];
    let lo = Infinity, hi = -Infinity, flat = 0;
    for (let i = axis; i < a.position.length; i += 3) { lo = Math.min(lo, a.position[i]); hi = Math.max(hi, a.position[i]); if (Math.abs(a.position[i] - half) < 1e-9) flat++; }
    assert.ok(Math.abs(hi - half) < 1e-9 && Math.abs(lo + half) < 1e-9, 'axis ' + axis + ' reaches exactly its half size: ' + lo + ' .. ' + hi);
    assert.equal(flat, 4, 'the middle of the face on axis ' + axis + ' is flat (four points on the plane)');
  }
});

test('every triangle faces outwards and every normal is one long, so the ink hull is even', needsHook, () => {
  const a = M.bevelBoxArrays(0.13, 0.105, 0.095, 0.006, {}, [0.3, -0.2, 0.1]);
  for (let i = 0; i < a.normal.length; i += 3) assert.ok(Math.abs(Math.hypot(a.normal[i], a.normal[i + 1], a.normal[i + 2]) - 1) < 1e-9);
  for (let t = 0; t < a.index.length; t += 3) {
    const [i, j, k] = [a.index[t], a.index[t + 1], a.index[t + 2]];
    const n = cross(sub(corners(a, j), corners(a, i)), sub(corners(a, k), corners(a, i)));
    assert.ok(Math.hypot(...n) > 1e-12, 'no triangle is empty');
    for (const v of [i, j, k]) assert.ok(dot(n, [a.normal[v * 3], a.normal[v * 3 + 1], a.normal[v * 3 + 2]]) > 0, 'triangle ' + t / 3 + ' faces the way its normals do');
    assert.ok(dot(n, sub(corners(a, i), [0.3, -0.2, 0.1])) > 0, 'and away from the centre of the box');
  }
});

test('the box is closed: every edge is shared by exactly two triangles', needsHook, () => {
  const a = M.bevelBoxArrays(0.098, 0.34, 0.076, 0.006);
  const key = i => corners(a, i).map(x => Math.round(x * 1e7)).join(',');
  const edges = new Map();
  for (let t = 0; t < a.index.length; t += 3) for (let e = 0; e < 3; e++) {
    const p = key(a.index[t + e]), q = key(a.index[t + (e + 1) % 3]);
    const k = p < q ? p + '|' + q : q + '|' + p;
    edges.set(k, (edges.get(k) || 0) + 1);
  }
  for (const [k, n] of edges) assert.equal(n, 2, 'edge ' + k);
  // points that share a place share a normal, or the hull would tear along the box's edges
  const normals = new Map();
  for (let i = 0; i < a.position.length / 3; i++) {
    const n = [a.normal[i * 3], a.normal[i * 3 + 1], a.normal[i * 3 + 2]], was = normals.get(key(i));
    if (was) assert.ok(Math.hypot(...sub(n, was)) < 1e-9, 'one normal at ' + key(i)); else normals.set(key(i), n);
  }
});

test('each face draws from its own tile, right way up', needsHook, () => {
  const top = { u0: 0.5, v0: 0.5, u1: 1, v1: 1 }, rest = { u0: 0, v0: 0, u1: 0.25, v1: 0.25 };
  const a = M.bevelBoxArrays(0.2, 0.1, 0.06, 0.005, { all: rest, top });
  // faces come in the order right, left, top, bottom, front, back; sixteen points each
  for (let f = 0; f < 6; f++) for (let i = f * 16; i < f * 16 + 16; i++) {
    const t = f === 2 ? top : rest, u = a.uv[i * 2], v = a.uv[i * 2 + 1];
    assert.ok(u >= t.u0 - 1e-9 && u <= t.u1 + 1e-9 && v >= t.v0 - 1e-9 && v <= t.v1 + 1e-9, 'face ' + f + ' stays in its tile');
  }
  // on the top face u runs to the right and v runs away from the eye
  for (let i = 32; i < 48; i++) {
    const [x, , z] = corners(a, i);
    if (Math.abs(a.uv[i * 2] - top.u1) < 1e-9) assert.ok(x > 0.09, 'u1 is the right edge');
    if (Math.abs(a.uv[i * 2 + 1] - top.v0) < 1e-9) assert.ok(z > 0.02, 'v0 is the edge nearest the eye');
  }
});

test('joined boxes keep their own points', needsHook, () => {
  const one = M.bevelBoxArrays(0.1, 0.1, 0.1, 0.005), two = M.bevelBoxArrays(0.05, 0.05, 0.05, 0.005, {}, [1, 0, 0]);
  const both = M.joinArrays([one, two]);
  assert.equal(both.position.length, one.position.length + two.position.length);
  assert.equal(Math.max(...both.index), both.position.length / 3 - 1);
  assert.deepEqual(both.index.slice(one.index.length).map(i => i - 96), two.index);
});

test('the skin sheet gives every face a tile of its own', () => {
  const tiles = Object.entries(ARM_TILES);
  assert.deepEqual(tiles.map(([k]) => k).sort(), ['back', 'forearm', 'knuckles', 'skin']);
  for (const [k, t] of tiles) {
    assert.ok(t.u0 > 0 && t.u1 < 1 && t.v0 > 0 && t.v1 < 1 && t.u0 < t.u1 && t.v0 < t.v1, k + ' lies inside the sheet');
    assert.ok(t.x + t.w <= 256 && t.y + t.h <= 256);
  }
  for (const [ka, a] of tiles) for (const [kb, b] of tiles) {
    if (ka >= kb) continue;
    assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, ka + ' and ' + kb + ' do not overlap');
  }
});

// ---------------------------------------------------------------- the wrist
// Every turn the hand makes in a swing (hand.js): both kinds of swing, all the way out, with the follow-through.
function swingTurns() {
  const out = [[0, 0, 0]];
  for (let s = 0.1; s <= 1.0001; s += 0.1) for (const follow of [-1, 0, 1]) for (const isTool of [true, false]) out.push(H.swingTurn([0, 0, 0], s, follow, isTool));
  return out;
}
// The forearm's turn in the hand's space when the hand has turned by `turn`, as hand.js works it out.
function forearmTurn(turn) {
  const q = e => new THREE.Quaternion().setFromEuler(new THREE.Euler(...e));
  return M.bendForearm(new THREE.Quaternion(), q(H.REST_ROT.map((r, i) => r + turn[i])), q(H.REST_ROT.map((r, i) => r + turn[i] * M.ARM.follow)));
}
// The four long edges of the forearm in the hand's space: [buried end, far end] each.
function forearmEdges(turn) {
  const { forearm, wrist } = M.ARM, [w, h, d] = forearm.size, at = forearm.at, q = forearmTurn(turn), out = [];
  const place = (x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(q).add(new THREE.Vector3(...wrist));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) out.push([place(at[0] + sx * w / 2, at[1] + h / 2, at[2] + sz * d / 2), place(at[0] + sx * w / 2, at[1] - h / 2, at[2] + sz * d / 2)]);
  return out;
}
// How far inside the fist a point is (negative: outside), over the given axes.
const depthInFist = (p, axes = [0, 1, 2]) => Math.min(...axes.map(a => M.ARM.fist.size[a] / 2 - Math.abs([p.x, p.y, p.z][a] - M.ARM.fist.at[a])));

test('at rest the forearm leans the way ARM.lean says: its far end down, right and towards the eye', needsHook, () => {
  const lean = new THREE.Quaternion().setFromEuler(new THREE.Euler(...M.ARM.lean));
  assert.ok(forearmTurn([0, 0, 0]).angleTo(lean) < 1e-6);
  const far = forearmEdges([0, 0, 0])[0][1];
  assert.ok(far.y < -0.25 && far.x > 0 && far.z > 0, 'the far end is at ' + [far.x, far.y, far.z].map(x => x.toFixed(3)));
});

test('the wrist stays closed: the forearm\'s end is buried in the fist at rest and through both swings', needsHook, () => {
  for (const turn of swingTurns()) for (const [end] of forearmEdges(turn)) {
    assert.ok(depthInFist(end) >= 0.005, 'turned by ' + turn.map(x => x.toFixed(2)) + ' a corner of the forearm is only ' + depthInFist(end).toFixed(4) + ' inside the fist');
  }
});

test('the forearm leaves the fist through its underside, clear of every edge, so the fist overhangs it all round', needsHook, () => {
  const under = M.ARM.fist.at[1] - M.ARM.fist.size[1] / 2;
  for (const turn of swingTurns()) for (const [end, far] of forearmEdges(turn)) {
    const p = end.clone().lerp(far, (under - end.y) / (far.y - end.y));
    assert.ok(depthInFist(p, [0, 2]) >= 0.005, 'turned by ' + turn.map(x => x.toFixed(2)) + ' the forearm comes out ' + depthInFist(p, [0, 2]).toFixed(4) + ' from an edge of the fist');
  }
});

test('the wrist bends: in a full chop the forearm turns much less than the fist does', needsHook, () => {
  const q = e => new THREE.Quaternion().setFromEuler(new THREE.Euler(...e));
  const turn = H.swingTurn([0, 0, 0], 1, 0, true);
  const fist = q(H.REST_ROT.map((r, i) => r + turn[i])), rest = q(H.REST_ROT);
  const down = new THREE.Vector3(0, -1, 0).applyEuler(new THREE.Euler(...M.ARM.lean));
  const atRest = down.clone().applyQuaternion(rest), rigid = down.clone().applyQuaternion(fist);
  const bent = down.clone().applyQuaternion(forearmTurn(turn).multiply(q(M.ARM.lean).invert())).applyQuaternion(fist);
  assert.ok(bent.angleTo(atRest) < rigid.angleTo(atRest) * 0.55, 'the forearm moved ' + bent.angleTo(atRest).toFixed(2) + ' rad, a rigid arm would move ' + rigid.angleTo(atRest).toFixed(2));
  assert.ok(bent.z < 0.75, 'and it does not point at the eye');
});

test('the fist is wider and deeper than the forearm and the thumb stands off its side, so each gets its ink line', needsHook, () => {
  const { ARM } = M;
  assert.ok(ARM.fist.size[0] - ARM.forearm.size[0] >= 0.02 && ARM.fist.size[2] - ARM.forearm.size[2] >= 0.015);
  const thumbLeft = ARM.thumb.at[0] - ARM.thumb.size[0] / 2, fistLeft = ARM.fist.at[0] - ARM.fist.size[0] / 2;
  assert.ok(fistLeft - thumbLeft >= 0.02, 'the thumb stands ' + (fistLeft - thumbLeft).toFixed(3) + ' proud of the fist');
  assert.ok(ARM.thumb.at[0] + ARM.thumb.size[0] / 2 > fistLeft + 0.002, 'and is sunk into it, not floating beside it');
  assert.ok(ARM.follow >= 0 && ARM.follow < 1, 'the forearm takes only part of a swing');
});
