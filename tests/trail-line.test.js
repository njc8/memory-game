// The crayon trail's pure parts (src/ui/story-trail.js): the line along a walk, its climbs, the dashes and
// arrowheads, where you are along it, and the buffers the island draws it from.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TRAIL, trailLine, pointAt, nearestAlong, trailStrokes, trailBuffers, trailWindow } from '../src/ui/story-trail.js';

const G = 20, L = TRAIL.lift;
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
// a walk east along z 10 from x 0, n cells
const east = (n, y = G) => Array.from({ length: n }, (_, i) => ({ x: i, y, z: 10 }));

test('on flat ground the line runs through the middle of every cell, on its floor, one metre a cell', () => {
  const { pts, length } = trailLine(east(12));
  assert.equal(pts.length, 12);
  assert.ok(near(length, 11));
  pts.forEach((p, i) => {
    assert.ok(near(p.x, i + 0.5) && near(p.z, 10.5) && near(p.y, G + L), 'cell ' + i);
    assert.ok(near(p.s, i));
    assert.ok(near(p.px, 0) && near(Math.abs(p.pz), 1), 'across the walk');
    assert.equal(p.rise, false);
  });
});

test('a step up is climbed on the face of the step, never through the air or the block', () => {
  const cells = [...east(3), { x: 3, y: G + 1, z: 10 }, { x: 4, y: G + 1, z: 10 }];
  const { pts, length } = trailLine(cells);
  assert.equal(pts.length, 7, 'two more points: the foot and the top of the climb');
  const [foot, top] = pts.filter(p => p.rise);
  // in front of the face at x 3 (the block under the upper cell), from the lower floor up to the upper one
  assert.ok(foot.x < 3 && foot.x > 3 - 0.1 && near(foot.y, G + L) && near(top.y, G + 1 + L) && near(foot.x, top.x));
  assert.ok(near(length, 4 + 1), 'four metres along and one up');
  // every point that is not on the climb lies on the floor of the cell it is over
  for (const p of pts.filter(q => !q.rise)) {
    const c = cells.find(k => k.x === Math.floor(p.x) && k.z === Math.floor(p.z));
    assert.ok(c && near(p.y, c.y + L));
  }
});

test('a step down is climbed down just past the edge, over the lower cell', () => {
  const cells = [{ x: 0, y: G + 2, z: 10 }, { x: 1, y: G + 2, z: 10 }, { x: 2, y: G, z: 10 }, { x: 3, y: G, z: 10 }];
  const { pts } = trailLine(cells);
  const [top, foot] = pts.filter(p => p.rise);
  assert.ok(top.x > 2 && top.x < 2.1 && near(top.y, G + 2 + L) && near(foot.y, G + L));
});

test('the line stops at `end`, and a bend lies across the walk at the corner', () => {
  const cells = [...east(5), { x: 4, y: G, z: 11 }, { x: 4, y: G, z: 12 }, { x: 4, y: G, z: 13 }];
  assert.equal(trailLine(cells, 5).pts.length, 6);
  const { pts } = trailLine(cells);
  const corner = pts[4];
  // turning from east to south: across lies on the diagonal
  assert.ok(near(Math.abs(corner.px), Math.SQRT1_2, 1e-3) && near(Math.abs(corner.pz), Math.SQRT1_2, 1e-3));
  assert.deepEqual(trailLine([], 3), { pts: [], length: 0 });
  assert.equal(trailLine(null).pts.length, 0);
});

test('pointAt walks the line by metres, clamped at both ends', () => {
  const line = trailLine([...east(5), { x: 4, y: G, z: 11 }, { x: 4, y: G, z: 12 }]);
  const a = pointAt(line, 2.5);
  assert.ok(near(a.x, 3) && near(a.z, 10.5));
  const b = pointAt(line, 5);
  assert.ok(near(b.x, 4.5) && near(b.z, 11.5));
  assert.ok(near(pointAt(line, -3).x, 0.5) && near(pointAt(line, 99).z, 12.5));
});

test('nearestAlong finds where you are along the line, and how far off it you stand', () => {
  const line = trailLine([...east(20), ...Array.from({ length: 10 }, (_, i) => ({ x: 19, y: G, z: 11 + i }))]);
  const on = nearestAlong(line, { x: 6.2, y: G, z: 10.6 });
  assert.ok(near(on.s, 5.7, 1e-6) && on.d < 0.2);
  const off = nearestAlong(line, { x: 6.5, y: G, z: 14.5 });
  assert.ok(near(off.s, 6) && near(off.d, 4, 1e-3));
  // a stale hint far from you still finds the right stretch
  const far = nearestAlong(line, { x: 19.5, y: G, z: 17.5 }, 2);
  assert.ok(near(far.s, 19 + 7), String(far.s));
  assert.equal(nearestAlong(trailLine([]), { x: 0, y: 0, z: 0 }).d, Infinity);
});

test('dashes every metre with an arrowhead in place of every fourth, pointing the way the walk goes', () => {
  const line = trailLine(east(30));
  const strokes = trailStrokes(line, 7);
  const heads = strokes.filter(s => s.kind === 'head'), dashes = strokes.filter(s => s.kind === 'dash');
  assert.equal(heads.length % 2, 0, 'two arms to a head');
  assert.ok(dashes.length >= 18 && heads.length / 2 >= 6, dashes.length + ' dashes, ' + heads.length / 2 + ' heads');
  for (const d of dashes) {
    let len = 0;
    for (let i = 1; i < d.pts.length; i++) len += Math.hypot(d.pts[i][0] - d.pts[i - 1][0], d.pts[i][2] - d.pts[i - 1][2]);
    assert.ok(len > TRAIL.dash * 0.95 && len < TRAIL.dash * 1.1, 'a dash is about ' + TRAIL.dash + ' m: ' + len);
  }
  // the arms meet in a point further along the walk than where they start (east): an arrow, not a tail
  for (let i = 0; i < heads.length; i += 2) {
    const [a, b] = [heads[i], heads[i + 1]];
    assert.ok(near(a.pts[1][0], b.pts[1][0]) && a.pts[1][0] > a.pts[0][0] + TRAIL.head * 0.9);
    assert.ok(Math.abs(a.pts[0][2] - b.pts[0][2]) > TRAIL.spread * 1.8, 'the arms spread either side');
  }
  // the hand's wobble stays close to the walk, and flat ground is drawn flat
  for (const s of strokes) for (const p of s.pts) {
    assert.ok(Math.abs(p[2] - 10.5) <= TRAIL.wobble + Math.max(TRAIL.spread, TRAIL.skew / 2) + 1e-6);
    assert.ok(near(p[1], G + L));
  }
  assert.deepEqual(trailStrokes(line, 7), strokes, 'the same walk is drawn the same way every time');
});

test('no arrowhead on a climb: a dash goes up the step instead', () => {
  const cells = [];
  for (let i = 0; i < 24; i++) cells.push({ x: i, y: G + (i >= 6 ? 1 : 0) + (i >= 10 ? 1 : 0) + (i >= 14 ? 1 : 0) + (i >= 18 ? 1 : 0), z: 10 });
  const line = trailLine(cells), strokes = trailStrokes(line, 3);
  const risers = line.pts.filter(p => p.rise);
  for (const h of strokes.filter(s => s.kind === 'head')) {
    for (const r of risers) assert.ok(Math.abs(r.s - h.s) > 0.1 || Math.abs(r.s - (h.s + TRAIL.head)) > 0.1);
    assert.ok(near(h.pts[0][1], h.pts[1][1]), 'an arrowhead lies flat');
  }
  // some dash climbs: its points rise along it
  assert.ok(strokes.some(s => s.kind === 'dash' && s.pts.some((p, i) => i > 0 && p[1] > s.pts[i - 1][1] + 0.3)));
});

test('the buffers: every stroke twice, the paper first and wider, the crayon over it', () => {
  const strokes = trailStrokes(trailLine(east(16)), 1);
  const B = trailBuffers(strokes);
  let pieces = 0;
  for (const s of strokes) pieces += s.pts.length - 1;
  assert.equal(B.quads, pieces * 2);
  assert.equal(B.position.length, B.quads * 12);
  assert.equal(B.index.length, B.quads * 6);
  const half = B.quads / 2;
  for (let q = 0; q < B.quads; q++) assert.equal(B.kind[q * 4], q < half ? 0 : 1, 'quad ' + q);
  const width = q => Math.hypot(B.position[q * 12] - B.position[q * 12 + 3], B.position[q * 12 + 2] - B.position[q * 12 + 5]);
  assert.ok(near(width(0), TRAIL.halo, 1e-5) && near(width(half), TRAIL.width, 1e-5));
  // across runs -1..1; along runs from half a width before the stroke to half a width after it (its
  // rounded ends), and the quad reaches that far
  assert.ok(B.uv[1] === -1 && B.uv[4] === 1);
  assert.ok(near(B.uv[0], -TRAIL.halo / 2, 1e-6) && near(B.uv[half * 12], -TRAIL.width / 2, 1e-6));
  const first = strokes[0].pts[0], q0 = [(B.position[0] + B.position[3]) / 2, (B.position[2] + B.position[5]) / 2];
  assert.ok(near(Math.hypot(q0[0] - first[0], q0[1] - first[2]), TRAIL.halo / 2, 1e-5), 'the quad runs on past the stroke\'s start');
  for (let i = 0; i < B.index.length; i++) assert.ok(B.index[i] < B.quads * 4);
});

test('the window: from just behind you to twenty metres ahead, never past the end', () => {
  assert.deepEqual(trailWindow(10, 100), [10 - TRAIL.behind, 30]);
  assert.deepEqual(trailWindow(90, 100), [90 - TRAIL.behind, 100]);
  assert.equal(TRAIL.ahead, 20);
});

test('a walk with a stretch left out: the pen lifts over the gap, nothing is drawn across it', () => {
  const cells = [...east(8), ...Array.from({ length: 8 }, (_, i) => ({ x: 14 + i, y: G + 2, z: 10 }))];
  const line = trailLine(cells);
  const gap = line.pts.filter(p => p.gap);
  assert.equal(gap.length, 1);
  assert.ok(near(gap[0].x, 14.5) && !line.pts.some(p => p.rise), 'no climb drawn into the gap');
  const before = line.pts[line.pts.indexOf(gap[0]) - 1];
  for (const st of trailStrokes(line, 5)) for (const p of st.pts) assert.ok(p[0] <= before.x + 0.4 || p[0] >= gap[0].x - 0.4, 'a stroke across the gap at x ' + p[0]);
  assert.ok(trailStrokes(line, 5).some(st => st.pts[0][0] > 14), 'it goes on after the gap');
});
