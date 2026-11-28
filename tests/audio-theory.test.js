import test from 'node:test';
import assert from 'node:assert/strict';
import { mtof, noteForY, PENTA, D_MAJOR, MOTIF_HEAD, dayPhrase, nightPhrase, dawnArpeggio, duskScore, firstColourScore, windowHook, FIRST_HOOK, FIRST_QUESTION, FIRST_ANSWER } from '../src/audio/theory.js';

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

// ---- the Memory Game's tune (story mode)
const pianoLine = ev => ev.filter(e => e.kind === 'note' && e.midi >= 69 && e.midi < 90);
const sameMidi = (line, notes) => notes.every(([m], i) => line[i] === m);

test('the first colour: in D major, the same for the same seed, the soft one short and the full one about a minute', () => {
  for (const full of [false, true]) {
    const a = firstColourScore({ full }, seeded(9)), b = firstColourScore({ full }, seeded(9));
    assert.deepEqual(a, b);
    const notes = a.events.flatMap(e => (e.kind === 'pad' ? e.chord : [e.midi]));
    for (const m of notes) assert.ok(D_MAJOR.has(((m % 12) + 12) % 12), 'midi ' + m);
    for (let i = 1; i < a.events.length; i++) assert.ok(a.events[i].t >= a.events[i - 1].t);
    if (full) assert.ok(a.length > 45 && a.length < 60, 'full ' + a.length);
    else assert.ok(a.length > 10 && a.length < 16, 'soft ' + a.length);
    assert.ok(a.end > a.length && a.end < a.length + 8);
  }
});

test('the first colour asks in the office and answers at the ending', () => {
  const soft = pianoLine(firstColourScore({ full: false }, seeded(2)).events).map(e => e.midi);
  assert.ok(sameMidi(soft, FIRST_QUESTION), 'the soft one is the question: ' + soft.join(' '));
  assert.equal(soft.length, FIRST_QUESTION.length, 'and only the question');
  assert.notEqual(soft[soft.length - 1] % 12, 2, 'it does not come home to D');
  const full = pianoLine(firstColourScore({ full: true }, seeded(2)).events).map(e => e.midi);
  assert.ok(sameMidi(full, FIRST_QUESTION), 'the full one starts with the question');
  assert.ok(sameMidi(full.slice(FIRST_QUESTION.length), FIRST_ANSWER), 'then answers it');
  const home = FIRST_ANSWER[FIRST_ANSWER.length - 1][0];
  assert.equal(home % 12, 2, 'the answer comes home to D');
  const high = firstColourScore({ full: true }, seeded(2)).events.filter(e => e.kind === 'note' && e.midi >= 81).map(e => e.midi);
  assert.deepEqual(high.slice(-3), FIRST_HOOK.map(m => m + 12), 'it ends on the hook, an octave up');
});

test('the hook alone: three rising notes, the first three of the tune', () => {
  const ev = windowHook(seeded(4));
  const bells = ev.filter(e => e.kind === 'bell').map(e => e.midi - 12);
  assert.deepEqual(bells, FIRST_HOOK);
  assert.deepEqual(FIRST_QUESTION.slice(0, 3).map(n => n[0]), FIRST_HOOK);
});

test('the first colour never needs more music voices than the pool has (20)', () => {
  const { events } = firstColourScore({ full: true }, seeded(5));
  const span = events.map(e => [e.t, e.t + (e.kind === 'pad' ? e.attack + e.hold + e.release : e.dur) + 0.1]);
  let most = 0;
  for (const [t] of span) most = Math.max(most, span.filter(([a, b]) => a <= t && b > t).length);
  assert.ok(most <= 18, 'at most ' + most + ' at once');
});
