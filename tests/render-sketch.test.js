// The sketched cells of the old house (src/render/sketch.js): the pure half. The cube's edges in drawing
// order, the hand-drawn strokes of a cell, the draw-in and its stagger, the vertex buffers, and the step from
// one frame's set of cells to the next.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../src/render/sketch.js';

const close = (a, b, eps = 1e-9, msg = '') => assert.ok(Math.abs(a - b) <= eps, msg + ' ' + a + ' vs ' + b);

test('the edge list is the cube\'s twelve edges, in the order a hand draws them', () => {
  assert.equal(S.EDGES.length, 12);
  const seen = new Set(), uses = new Map();
  for (const [a, b] of S.EDGES) {
    const d = a.map((v, k) => Math.abs(b[k] - v));
    assert.equal(d[0] + d[1] + d[2], 1, 'one block long, along one axis');
    for (const p of [a, b]) { assert.ok(p.every(v => v === 0 || v === 1)); uses.set(p.join(), (uses.get(p.join()) || 0) + 1); }
    const key = [a.join(), b.join()].sort().join('|');
    assert.ok(!seen.has(key), 'no edge twice'); seen.add(key);
  }
  assert.equal(uses.size, 8); assert.ok([...uses.values()].every(n => n === 3), 'three edges meet at every corner');
  // round the bottom, the four uprights, round the top
  assert.ok(S.EDGES.slice(0, 4).every(([a, b]) => a[1] === 0 && b[1] === 0));
  assert.ok(S.EDGES.slice(4, 8).every(([a, b]) => a[1] === 0 && b[1] === 1));
  assert.ok(S.EDGES.slice(8).every(([a, b]) => a[1] === 1 && b[1] === 1));
  for (const base of [0, 8]) for (let k = 0; k < 4; k++) assert.deepEqual(S.EDGES[base + k][1], S.EDGES[base + (k + 1) % 4][0], 'the pencil goes round without lifting');
  assert.equal(S.STROKES, 24);
});

test('a cell\'s strokes: every edge twice, a little apart, wobbly, and never outside the cell', () => {
  const x = 141, y = 36, z = 119, st = S.strokesOf(x, y, z);
  assert.equal(st.length, 24);
  const off = (p, e) => { const [a, b] = S.EDGES[e], axis = a.findIndex((v, k) => v !== b[k]), q = [p[0] - x, p[1] - y, p[2] - z]; return Math.hypot(...q.map((v, k) => (k === axis ? 0 : v - a[k]))); };
  let wobble = 0;
  st.forEach((s, k) => {
    const e = k % 12, pass = Math.floor(k / 12);
    assert.equal(s.pts.length, 4);
    close(s.order[0], k / 24); close(s.order[1], (k + 1) / 24);
    for (const p of s.pts) {
      assert.ok(p[0] > x && p[0] < x + 1 && p[1] > y && p[1] < y + 1 && p[2] > z && p[2] < z + 1, 'inside the cell: ' + p);
      const d = off(p, e);
      assert.ok(d >= S.INSET * Math.SQRT2 - 1e-9 && d < 0.075, 'by its edge, a hair inside it: ' + d);
    }
    // it runs the length of its edge, give or take a little at each end
    const [a, b] = S.EDGES[e], axis = a.findIndex((v, i) => v !== b[i]), len = Math.abs(s.pts[3][axis] - s.pts[0][axis]);
    assert.ok(len > 0.9 && len < 1, 'length ' + len);
    assert.equal(Math.sign(s.pts[3][axis] - s.pts[0][axis]), Math.sign(b[axis] - a[axis]), 'drawn the way the edge runs');
    // not a ruled line
    const ds = s.pts.map(p => off(p, e));
    wobble += Math.max(...ds) - Math.min(...ds);
    if (pass === 1) {
      const first = st[e].pts.map(p => off(p, e)).reduce((m, v) => m + v, 0) / 4, second = ds.reduce((m, v) => m + v, 0) / 4;
      assert.ok(second - first > 0.008 && second - first < 0.05, 'the second line lies a little apart from the first: ' + (second - first));
    }
  });
  assert.ok(wobble / 24 > 0.002, 'the strokes wobble: ' + wobble / 24);
  assert.deepEqual(S.strokesOf(x, y, z), st, 'the same cell is always drawn the same');
  assert.notDeepEqual(S.strokesOf(x + 1, y, z).map(s => s.pts.map(p => [p[0] - 1, p[1], p[2]])), st.map(s => s.pts), 'its neighbour is drawn by the same hand, not traced');
});

test('the draw-in: half a second a cell, staggered 60 ms a cell in list order; a filled cell fades in a fifth', () => {
  assert.deepEqual(S.DRAW, { seconds: 0.5, stagger: 0.06, fade: 0.2 });
  close(S.startOf(0, 10), 10); close(S.startOf(1, 10), 10.06); close(S.startOf(13, 10), 10.78);
  assert.equal(S.drawnAt(9.9, 10), 0); assert.equal(S.drawnAt(10, 10), 0); close(S.drawnAt(10.25, 10), 0.5); assert.equal(S.drawnAt(10.5, 10), 1); assert.equal(S.drawnAt(99, 10), 1);
  // fourteen cells are all drawn 1.28 s after the set appears
  close(S.startOf(13, 0) + S.DRAW.seconds, 1.28);
  assert.equal(S.fadedAt(4.9, 5), 1); close(S.fadedAt(5.1, 5), 0.5); assert.equal(S.fadedAt(5.2, 5), 0); assert.equal(S.fadedAt(9, 5), 0);
});

test('the vertex buffers: six faint faces and 72 pieces of stroke a cell, in one indexed mesh', () => {
  const cells = [{ x: 3, y: 4, z: 5, start: 1.5, end: null, dark: 0.25 }, { x: 9, y: 4, z: 5, start: 1.56, end: 7, dark: 0 }];
  const b = S.buildSketch(cells);
  assert.equal(S.CELL_VERTS, 312); assert.equal(S.CELL_INDICES, 468);
  assert.equal(b.vertexCount, 624); assert.equal(b.indexCount, 936); assert.equal(b.capacity, 2);
  for (let i = 0; i < b.indexCount; i++) assert.ok(b.index[i] < b.vertexCount);
  for (let c = 0; c < 2; c++) {
    const v0 = c * 312, cell = cells[c];
    // the faces: the cube a hair inside its cell, no stroke side, drawn before the lines
    for (let v = v0; v < v0 + 24; v++) {
      assert.equal(b.line[v * 4], 0);
      for (let k = 0; k < 3; k++) { const d = b.position[v * 3 + k] - [cell.x, cell.y, cell.z][k]; assert.ok(Math.abs(d - S.INSET) < 1e-5 || Math.abs(d - (1 - S.INSET)) < 1e-5, 'a corner of the inset cube: ' + d); }
    }
    // the strokes: each piece is four vertices, two at each end, one each side, each knowing the other end
    for (let q = 0; q < 72; q++) {
      const v = v0 + 24 + q * 4, P = k => [b.position[k * 3], b.position[k * 3 + 1], b.position[k * 3 + 2]], O = k => [b.other[k * 3], b.other[k * 3 + 1], b.other[k * 3 + 2]];
      assert.deepEqual([0, 1, 2, 3].map(k => b.line[(v + k) * 4]), [-1, 1, 1, -1], 'sides');
      assert.deepEqual([0, 1, 2, 3].map(k => b.line[(v + k) * 4 + 1]), [0, 0, 1, 1], 'ends');
      assert.deepEqual(P(v), P(v + 1)); assert.deepEqual(P(v + 2), P(v + 3)); assert.deepEqual(O(v), P(v + 2)); assert.deepEqual(O(v + 2), P(v));
      const o0 = b.line[v * 4 + 2], o1 = b.line[(v + 2) * 4 + 2];
      assert.ok(o0 >= 0 && o1 <= 1 + 1e-6 && o1 > o0, 'its place in the drawing runs forward: ' + o0 + ' to ' + o1);
      if (q) assert.ok(o0 >= b.line[(v - 2) * 4 + 2] - 1e-6, 'pieces follow one another');
    }
    for (let v = v0; v < v0 + 312; v++) {
      assert.deepEqual([b.cell[v * 4], b.cell[v * 4 + 1], b.cell[v * 4 + 2]], [cell.x, cell.y, cell.z]);
      close(b.cell[v * 4 + 3], cell.start, 1e-6); close(b.fate[v * 2 + 1], cell.dark, 1e-6);
      if (cell.end == null) assert.ok(b.fate[v * 2] > 1e8, 'still there'); else assert.equal(b.fate[v * 2], cell.end);
    }
  }
  // written again into arrays with room to spare: the same arrays, the new cells
  const big = S.buildSketch(new Array(5).fill({ x: 0, y: 0, z: 0, start: 0, end: null, dark: 0 }));
  const again = S.buildSketch(cells, big);
  assert.equal(again, big); assert.equal(again.capacity, 5); assert.equal(again.vertexCount, 624);
  assert.deepEqual(Array.from(again.position.subarray(0, 624 * 3)), Array.from(b.position));
});

test('from one frame to the next: a new set sketches itself in, a filled cell fades, and they all go together', () => {
  const cells = [{ x: 1, y: 2, z: 3, id: 11 }, { x: 1, y: 3, z: 3, id: 11 }, { x: 4, y: 2, z: 3, id: 9 }];
  const none = { live: [], leaving: [] };
  assert.equal(S.nextSketch(none, [], 5), null, 'nothing to draw, nothing to do');
  // the set appears: each cell starts 60 ms after the one before, in the story's order
  const a = S.nextSketch(none, cells, 10);
  assert.deepEqual(a.live.map(c => [c.x, c.y, c.z]), [[1, 2, 3], [1, 3, 3], [4, 2, 3]]);
  a.live.forEach((c, k) => { close(c.start, 10 + 0.06 * k); assert.equal(c.end, null); });
  assert.equal(a.leaving.length, 0);
  assert.equal(S.nextSketch(a, cells, 10.4), null, 'the same cells: nothing changes');
  assert.equal(S.nextSketch(a, cells.slice(), 99), null);
  // the middle one is filled: it leaves at that moment, the others keep going as they were
  const b = S.nextSketch(a, [cells[0], cells[2]], 12);
  assert.deepEqual(b.live, [a.live[0], a.live[2]]); assert.equal(b.live[0], a.live[0], 'the very same cell, its start kept');
  assert.equal(b.leaving.length, 1); assert.deepEqual([b.leaving[0].x, b.leaving[0].y, b.leaving[0].end], [1, 3, 12]);
  assert.equal(S.nextSketch(b, [cells[0], cells[2]], 12.1), null, 'still fading');
  const c = S.nextSketch(b, [cells[0], cells[2]], 12.25);
  assert.deepEqual(c.live, b.live); assert.equal(c.leaving.length, 0, 'gone a fifth of a second later');
  // a cell that joins a set already there starts at once, not after its place in the queue
  const d = S.nextSketch(c, [cells[0], cells[2], { x: 7, y: 7, z: 7 }], 20);
  close(d.live[2].start, 20); close(d.live[0].start, 10);
  // the story lets go of the sketch: every cell fades
  const e = S.nextSketch(d, [], 30);
  assert.equal(e.live.length, 0); assert.equal(e.leaving.length, 3); assert.ok(e.leaving.every(q => q.end === 30));
  const f = S.nextSketch(e, [], 30.3);
  assert.deepEqual(f, none);
  // and a set that comes back later sketches itself in again
  close(S.nextSketch(f, cells, 40).live[2].start, 40.12);
});
