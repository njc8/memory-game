import test from 'node:test';
import assert from 'node:assert/strict';
import { mtof, noteForY, PENTA } from '../src/audio/theory.js';

const pentaPcs = new Set(PENTA.map(d => (50 + d) % 12));

test('mtof: A4 is 440 Hz and octaves double', () => {
  assert.equal(mtof(69), 440);
  assert.ok(Math.abs(mtof(81) - 880) < 1e-9);
});

test('noteForY: D3 at sea level, rising one pentatonic step per block', () => {
  assert.equal(noteForY(26, 26), 50);
  let prev = -1;
  for (let y = 21; y <= 42; y++) {
    const m = noteForY(y, 26);
    assert.ok(m >= prev, 'never falls as you build up (y=' + y + ')');
    assert.ok(pentaPcs.has(m % 12), 'stays in the D pentatonic (y=' + y + ')');
    prev = m;
  }
});

test('noteForY: clamped to a playable range', () => {
  assert.equal(noteForY(-50, 26), noteForY(21, 26));
  assert.equal(noteForY(200, 26), noteForY(42, 26));
  assert.ok(noteForY(-50, 26) >= 38 && noteForY(200, 26) <= 88);
});
