import test from 'node:test';
import assert from 'node:assert/strict';
import { loudness, chooseVictim } from '../src/audio/pool.js';

const V = (start, end, peak, prio = 1) => ({ start, end, peak, prio });

test('loudness decays from the peak to zero over the voice', () => {
  const v = V(0, 1, 0.5);
  assert.equal(loudness(v, 0), 0.5);
  assert.ok(loudness(v, 0.5) < 0.5 && loudness(v, 0.5) > 0);
  assert.equal(loudness(v, 1), 0);
  assert.equal(loudness(v, -1), 0.5);   // scheduled in the future: full level
});

test('no victim while under the cap', () => {
  assert.equal(chooseVictim([V(0, 1, 0.3)], V(0, 1, 0.3), 0, 2), null);
});

test('over the cap the quietest voice is dropped', () => {
  const loud = V(0, 2, 0.8), quiet = V(0, 2, 0.05), fading = V(-1.9, 0.1, 0.9);
  const cand = V(0, 1, 0.4);
  assert.equal(chooseVictim([loud, quiet, fading], cand, 0, 3), fading);
  assert.equal(chooseVictim([loud, quiet], cand, 0, 2), quiet);
});

test('a candidate quieter than everything playing is not played', () => {
  const cand = V(0, 1, 0.01);
  assert.equal(chooseVictim([V(0, 1, 0.5), V(0, 1, 0.4)], cand, 0, 2), cand);
});

test('priority protects a voice', () => {
  const chime = V(0, 2, 0.1, 4), thud = V(0, 2, 0.3);
  assert.equal(chooseVictim([chime, thud], V(0, 1, 0.35), 0, 2), thud);
});

test('the pool stays bounded under a flood of plays', () => {
  const live = [], cap = 24;
  let now = 0;
  for (let i = 0; i < 500; i++) {
    now += 0.01;
    for (let j = live.length - 1; j >= 0; j--) if (live[j].end < now) live.splice(j, 1);
    const cand = V(now, now + 0.3 + Math.random() * 2, Math.random());
    const victim = chooseVictim(live, cand, now, cap);
    if (victim === cand) continue;
    if (victim) live.splice(live.indexOf(victim), 1);
    live.push(cand);
    assert.ok(live.length <= cap);
  }
});
