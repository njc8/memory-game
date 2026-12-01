// Lane D: the paint that soaks through the screen (src/office/desktop-soak.js, the pure part).
import test from 'node:test';
import assert from 'node:assert/strict';
import { SOAK, soakField, keepMatrix, stainMatrix, keepAt } from '../src/office/desktop-soak.js';

const W = 80, H = 50;
const at = (f, u, v) => f[Math.min(H - 1, Math.floor(v * H)) * W + Math.min(W - 1, Math.floor(u * W))];
const mean = (f, pick) => { let s = 0, n = 0; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (pick(i / W, j / H)) { s += f[j * W + i]; n++; } return s / n; };

test('a soak map is the same every time, and runs from 0 (first) to 1 (last)', () => {
  for (const spec of [{ kind: 'bloom' }, { kind: 'bloom', x: 0.3, y: 0.6, w: 0.2, h: 0.2 }, { kind: 'streaks' }, { kind: 'even' }]) {
    const a = soakField(W, H, spec), b = soakField(W, H, spec);
    assert.equal(a.length, W * H);
    assert.deepEqual(a, b, spec.kind);
    let lo = Infinity, hi = -Infinity;
    for (const v of a) { assert.ok(Number.isFinite(v)); lo = Math.min(lo, v); hi = Math.max(hi, v); }
    assert.ok(Math.abs(lo) < 1e-6 && Math.abs(hi - 1) < 1e-6, spec.kind + ' ' + lo + '..' + hi);
  }
});

test('a bloom starts where the colour is and reaches the corners last', () => {
  const centre = soakField(W, H, { kind: 'bloom' });
  assert.ok(at(centre, 0.5, 0.5) < 0.2, 'the middle goes first: ' + at(centre, 0.5, 0.5));
  for (const [u, v] of [[0.02, 0.02], [0.98, 0.02], [0.02, 0.98], [0.98, 0.98]]) assert.ok(at(centre, u, v) > 0.6, 'corner ' + u + ',' + v + ' ' + at(centre, u, v));
  const corner = soakField(W, H, { kind: 'bloom', x: 0.2, y: 0.7 });
  assert.ok(at(corner, 0.2, 0.7) < at(corner, 0.9, 0.1) - 0.4, 'it starts where it is told to');
});

test('the front of a bloom is uneven: paint, not a clean circle', () => {
  const f = soakField(W, H, { kind: 'bloom' });
  // round the middle at one distance, the arrival times differ by more than the wet edge is wide
  let lo = Infinity, hi = -Infinity;
  for (let k = 0; k < 48; k++) {
    const a = (k / 48) * Math.PI * 2, v = at(f, 0.5 + Math.cos(a) * 0.3 * (H / W), 0.5 + Math.sin(a) * 0.3);
    lo = Math.min(lo, v); hi = Math.max(hi, v);
  }
  assert.ok(hi - lo > 2 / SOAK.K, 'spread ' + (hi - lo));
});

test('streaks run from the top down, and a box blooms from the whole box', () => {
  const s = soakField(W, H, { kind: 'streaks' });
  assert.ok(mean(s, (u, v) => v < 0.2) < mean(s, (u, v) => v > 0.8) - 0.3);
  const box = soakField(W, H, { kind: 'bloom', x: 0.5, y: 0.5, w: 0.5, h: 0.5 });
  assert.ok(mean(box, (u, v) => Math.abs(u - 0.5) < 0.2 && Math.abs(v - 0.5) < 0.2) < mean(box, (u, v) => Math.abs(u - 0.5) > 0.4) - 0.25);
});

test('before the soak the cover is whole and unstained; after it, gone', () => {
  for (const v of [0, 0.3, 1]) {
    assert.equal(keepAt(v, SOAK.T0), 1, 'whole at ' + v);
    assert.equal(keepAt(v, SOAK.T1), 0, 'gone at ' + v);
    assert.ok(SOAK.K2 * (SOAK.T0 + SOAK.LEAD - v) <= 1e-9, 'no stain before it starts');
  }
  // a map that has not loaded yet reads as 0 everywhere: the cover must still be whole at the start
  assert.equal(keepAt(0, SOAK.T0), 1);
  // the wet edge: partly there just ahead of the front
  assert.ok(keepAt(0.5 + 0.5 / SOAK.K, 0.5) > 0.4 && keepAt(0.5 + 0.5 / SOAK.K, 0.5) < 0.6);
});

test('the filter matrices only write the alpha row', () => {
  const k = keepMatrix(0.25).split(' ').map(Number), s = stainMatrix(0.25).split(' ').map(Number), off = stainMatrix(0.25, 0).split(' ').map(Number);
  for (const m of [k, s, off]) { assert.equal(m.length, 20); assert.ok(m.slice(0, 15).every(v => v === 0)); assert.ok(m.every(Number.isFinite)); }
  assert.equal(k[15], SOAK.K);
  assert.ok(Math.abs(k[19] + SOAK.K * 0.25) < 1e-3);
  assert.ok(s[15] < 0 && s[19] > 0, 'the stain is strongest behind the front');
  assert.ok(off.every(v => v === 0), 'no pigment when the colour is draining away');
});
