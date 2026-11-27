import test from 'node:test';
import assert from 'node:assert/strict';
import { mtof, noteForY, PENTA, D_MAJOR, MOTIF_HEAD, dayPhrase, nightPhrase, dawnArpeggio, duskScore } from '../src/audio/theory.js';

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

// ---------------------------------------------------------------- music

function seeded(seed) {   // mulberry32
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pitches = ev => ev.flatMap(e => (e.kind === 'pad' ? e.chord : [e.midi]));
const melodyOf = ev => ev.filter(e => e.kind === 'note' && e.midi >= 69).map(e => e.midi);
const count = (arr, sub) => { let n = 0; for (let i = 0; i + sub.length <= arr.length; i++) if (sub.every((m, k) => arr[i + k] === m)) n++; return n; };

test('dusk piece: about a minute, sorted, reproducible from a seed', () => {
  const a = duskScore(seeded(7)), b = duskScore(seeded(7));
  assert.deepEqual(a, b);
  assert.ok(a.length > 50 && a.length < 70, 'length ' + a.length);
  for (let i = 1; i < a.events.length; i++) assert.ok(a.events[i].t >= a.events[i - 1].t);
  assert.ok(a.events.every(e => e.t >= 0 && e.t <= a.length + 0.1));
});

test('dusk piece: every note sits in D major', () => {
  for (const m of pitches(duskScore(seeded(3)).events)) assert.ok(D_MAJOR.has(((m % 12) + 12) % 12), 'midi ' + m);
});

test('dusk piece: the lantern motif recurs (A, A prime, A double prime, coda)', () => {
  const mel = melodyOf(duskScore(seeded(11)).events);
  assert.ok(count(mel, MOTIF_HEAD) >= 4, 'motif heard ' + count(mel, MOTIF_HEAD) + ' times');
});

test('dusk piece: sparse enough for the music voice cap', () => {
  // Voices sounding at once never exceed the music pool cap (20) by construction.
  const { events } = duskScore(seeded(5));
  const ends = events.map(e => [e.t, e.t + (e.kind === 'pad' ? e.attack + e.hold + e.release : e.dur)]);
  let worst = 0;
  for (let t = 0; t < 66; t += 0.1) worst = Math.max(worst, ends.filter(([s, f]) => s <= t && f > t).length);
  assert.ok(worst <= 20, 'peak overlap ' + worst);
});

test('night phrases are lower and softer than day phrases', () => {
  const rng = seeded(1);
  let day = [], night = [], dv = [], nv = [];
  for (let i = 0; i < 40; i++) {
    for (const e of dayPhrase(i, rng)) if (e.kind === 'note') { day.push(e.midi); dv.push(e.vel); }
    for (const e of nightPhrase(i, rng)) if (e.kind === 'note') { night.push(e.midi); nv.push(e.vel); }
  }
  const avg = a => a.reduce((s, x) => s + x, 0) / a.length;
  assert.ok(avg(night) < avg(day) - 4, 'night ' + avg(night) + ' vs day ' + avg(day));
  assert.ok(avg(nv) < avg(dv));
  for (const m of [...day, ...night]) assert.ok(D_MAJOR.has(m % 12));
});

test('dawn arpeggio rises', () => {
  const bells = dawnArpeggio(seeded(2)).filter(e => e.kind === 'bell').slice(0, 7).map(e => e.midi);
  for (let i = 1; i < bells.length; i++) assert.ok(bells[i] > bells[i - 1]);
});
