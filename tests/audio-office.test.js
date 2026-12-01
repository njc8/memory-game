import test from 'node:test';
import assert from 'node:assert/strict';
import { createRoomModel, soundForEvent, humLevel, printerPeriod, windShape, EVENTS, USE_KINDS, PAIR } from '../src/audio/office-model.js';

const names = plays => plays.map(p => p.name);
const row = (i, extra = {}) => ({ row: i, x: 10, y: 3, z: i * 3, ...extra });

// ---------------------------------------------------------------- the hum follows the lights

test('hum: none with no rows lit, rising with every row, full with all of them', () => {
  assert.equal(humLevel(0), 0);
  assert.equal(humLevel(1), 1);
  let prev = 0;
  for (let lit = 1; lit <= 5; lit++) { const h = humLevel(lit / 5); assert.ok(h > prev, 'row ' + lit); prev = h; }
  assert.ok(humLevel(1 / 5) > 0.3, 'one row alone is plainly there');
  assert.equal(humLevel(-1), 0);
  assert.equal(humLevel(7), 1);
});

test('before any lights event the room is as its stage rests: lit until stage 4, dark from then on', () => {
  const a = createRoomModel();
  assert.equal(a.mix(0).hum, 1);
  const b = createRoomModel();
  b.observe({ stage: 4 }, 0);
  assert.equal(b.mix(0).hum, 0);
});

test('the opening is black: no hum until the rows come on, each with its flicker', () => {
  const r = createRoomModel();
  r.opening(true);
  assert.equal(r.mix(0).hum, 0);
  for (let k = 0; k < 5; k++) {
    const plays = [...r.hear('office:clack', row(k), 8 + k * 0.5), ...r.hear('office:lights', { lit: k + 1, of: 5 }, 8 + k * 0.5)];
    assert.deepEqual(names(plays), ['office:clack', 'office:flicker'], 'row ' + k);
  }
  r.opening(false);
  assert.equal(r.mix(11).hum, 1, 'the lights said so themselves: the opening ending changes nothing');
});

test('an opening that is skipped before the lights say anything leaves the room as its stage rests it', () => {
  const r = createRoomModel();
  r.opening(true);
  assert.equal(r.mix(0).hum, 0);
  r.opening(false);
  assert.equal(r.mix(1).hum, 1);
  // and an opening never darkens a room whose lights have spoken
  r.hear('office:lights', { lit: 5, of: 5 }, 2);
  r.opening(true);
  assert.equal(r.mix(3).hum, 1);
});

test('lights events set the hum; bad payloads are ignored', () => {
  const r = createRoomModel();
  r.hear('office:lights', { lit: 2, of: 5 }, 1);
  assert.ok(Math.abs(r.mix(1).hum - humLevel(0.4)) < 1e-9);
  r.hear('office:lights', { lit: 0, of: 5 }, 2);
  assert.equal(r.mix(2).hum, 0);
  r.hear('office:lights', { lit: 3, of: 0 }, 3);
  r.hear('office:lights', { lit: NaN, of: 5 }, 3);
  r.hear('office:lights', {}, 3);
  assert.equal(r.mix(3).hum, 0);
});

test('from stage 4 the hum never returns, whatever the lights say', () => {
  const r = createRoomModel();
  r.observe({ stage: 4 }, 0);
  r.hear('office:lights', { lit: 5, of: 5 }, 1);
  assert.equal(r.mix(1).hum, 0);
  r.observe({ stage: 5 }, 2);
  assert.equal(r.mix(2).hum, 0);
});

// ---------------------------------------------------------------- the hush

test('hush: silent at once, and lights going out never bring the room back', () => {
  const r = createRoomModel();
  assert.equal(r.mix(0).hushed, false);
  assert.deepEqual(r.hear('office:hush', {}, 10), []);
  assert.equal(r.mix(10).hushed, true);
  for (let lit = 4; lit >= 0; lit--) { r.hear('office:lights', { lit, of: 5 }, 11 + (4 - lit)); assert.equal(r.mix(11 + (4 - lit)).hushed, true, lit + ' lit'); }
  assert.equal(r.mix(500).hushed, true, 'time alone never ends it');
});

test('hush: the lights coming on again end it', () => {
  const r = createRoomModel();
  r.hear('office:hush', {}, 0);
  r.hear('office:lights', { lit: 0, of: 5 }, 1);
  r.hear('office:lights', { lit: 1, of: 5 }, 9);
  const m = r.mix(9);
  assert.equal(m.hushed, false);
  assert.ok(m.hum > 0 && m.hum < 1);
});

test('hush: coming back to the desk ends it, with the lights as the stage rests them', () => {
  const r = createRoomModel();
  r.hear('office:hush', {}, 0);
  r.hear('office:lights', { lit: 0, of: 5 }, 4);
  r.observe({ stage: 1 }, 20);
  assert.equal(r.mix(20).hushed, true, 'stage 1 alone does not: its room waits for the lights');
  r.enter();
  const m = r.mix(60);
  assert.equal(m.hushed, false);
  assert.equal(m.hum, 1);
});

test('hush: stage 4 brings its own quiet back without the lights', () => {
  const r = createRoomModel();
  r.observe({ stage: 3 }, 0);
  r.hear('office:hush', {}, 1);
  r.observe({ stage: 4 }, 5);
  const m = r.mix(5);
  assert.equal(m.hushed, false);
  assert.equal(m.hum, 0);
  assert.equal(m.shimmer, 1);
});

test('hush: seconds holds the silence, and what would have ended it ends it when the hold is over', () => {
  const r = createRoomModel();
  r.hear('office:lights', { lit: 0, of: 5 }, 0);
  r.hear('office:hush', { seconds: 2 }, 10);
  r.hear('office:lights', { lit: 5, of: 5 }, 10.5);
  assert.equal(r.mix(11).hushed, true, 'inside the hold');
  assert.equal(r.mix(11.99).hushed, true);
  assert.equal(r.mix(12).hushed, false, 'the hold is over');
  // and a hold with nothing asking for the room back stays a hush
  r.hear('office:hush', { seconds: 2 }, 20);
  assert.equal(r.mix(30).hushed, true);
});

test('a blackout is a hush nobody has to ask for: every row out at once takes the air and the fan too', () => {
  const r = createRoomModel();
  r.observe({ stage: 3 }, 0);
  r.hear('office:lights', { lit: 5, of: 5 }, 1);
  assert.equal(r.mix(1).hushed, false);
  r.hear('office:lights', { lit: 0, of: 5 }, 10);                 // lane R's blackout(true)
  assert.equal(r.mix(10).hushed, true);
  r.hear('office:lights', { lit: 0, of: 5 }, 12);                 // the stage's rows, still dark
  assert.equal(r.mix(12).hushed, true, 'two seconds of black');
  r.observe({ stage: 4 }, 12);
  const m = r.mix(12.1);
  assert.equal(m.hushed, false, 'stage 4 brings the fireflies');
  assert.deepEqual([m.hum, m.shimmer], [0, 1]);
});

test('a blackout that lifts on a lit room gives the room back', () => {
  const r = createRoomModel();
  r.hear('office:lights', { lit: 0, of: 5 }, 0);                  // from a room nobody had described: it rests lit
  assert.equal(r.mix(0).hushed, true);
  r.hear('office:lights', { lit: 5, of: 5 }, 2);
  assert.deepEqual([r.mix(2).hushed, r.mix(2).hum], [false, 1]);
});

test('rows going out one at a time are switches, not the power: the last one is no hush', () => {
  const r = createRoomModel();
  for (let lit = 4; lit >= 0; lit--) r.hear('office:lights', { lit, of: 5 }, 5 - lit);
  const m = r.mix(6);
  assert.equal(m.hushed, false);
  assert.deepEqual([m.hum, m.air, m.fan], [0, 1, 1], 'the hum is gone, the building is still there');
});

test('the opening\'s dark room is no blackout when its rows are told to go dark', () => {
  const r = createRoomModel();
  r.opening(true);
  r.hear('office:lights', { lit: 0, of: 5 }, 8);                  // lane R's lightsOn starts from dark
  assert.equal(r.mix(8).hushed, false);
});

test('hush: every call counts, so a second one cuts again', () => {
  const r = createRoomModel();
  r.hear('office:hush', {}, 0);
  const a = r.mix(0).hushes;
  r.hear('office:hush', {}, 1);
  assert.equal(r.mix(1).hushes, a + 1);
});

// ---------------------------------------------------------------- stages

test('stages 0 to 3 are the building: air, hiss, fan and hum at full', () => {
  for (const stage of [0, 1, 2, 3]) {
    const r = createRoomModel();
    r.observe({ stage, glow: 1 }, 0);
    const m = r.mix(0);
    assert.deepEqual([m.air, m.hiss, m.fan, m.hum, m.shimmer, m.warm], [1, 1, 1, 1, 0, 0], 'stage ' + stage);
  }
});

test('birds: none while the blinds are grey, now and then once they glow, many in the morning', () => {
  const r = createRoomModel();
  r.observe({ stage: 1, glow: 0 }, 0);
  assert.equal(r.mix(0).birds, 0);
  r.observe({ stage: 2, glow: 1 }, 1);
  assert.equal(r.mix(1).birds, 1);
  r.observe({ stage: 4, glow: 1 }, 2);
  assert.equal(r.mix(2).birds, 0, 'the night: the fireflies only');
  r.observe({ stage: 4, glow: 1, dawn: 0.8 }, 3);
  assert.equal(r.mix(3).birds, 2);
  r.observe({ stage: 5, glow: 1, dawn: 1 }, 4);
  assert.equal(r.mix(4).birds, 2);
});

test('stage 4 is near-silence with the shimmer; the morning trades it for warmth', () => {
  const r = createRoomModel();
  r.observe({ stage: 4 }, 0);
  let m = r.mix(0);
  assert.ok(m.air < 0.5 && m.fan < 0.5 && m.hiss === 0 && m.hum === 0);
  assert.equal(m.shimmer, 1);
  assert.equal(m.warm, 0);
  r.observe({ stage: 4, dawn: 0.75 }, 1);
  m = r.mix(1);
  assert.equal(m.shimmer, 0.25);
  assert.equal(m.warm, 0.75);
  r.observe({ stage: 5, dawn: 1 }, 2);
  m = r.mix(2);
  assert.equal(m.shimmer, 0);
  assert.equal(m.warm, 1);
});

// ---------------------------------------------------------------- clacks and the flicker

test('lights out: a clack per row and never a flicker, whichever event comes first', () => {
  for (const clackFirst of [true, false]) {
    const r = createRoomModel();
    for (let k = 0; k < 5; k++) {
      const t = 10 + k, lit = { lit: 4 - k, of: 5 };
      const plays = clackFirst
        ? [...r.hear('office:clack', row(k), t), ...r.hear('office:lights', lit, t)]
        : [...r.hear('office:lights', lit, t), ...r.hear('office:clack', row(k), t)];
      assert.deepEqual(names(plays), ['office:clack'], 'row ' + k + (clackFirst ? ' clack first' : ' lights first'));
    }
  }
});

test('lights on: every clack is followed by its flicker, once, whichever event comes first', () => {
  for (const clackFirst of [true, false]) for (const told of [true, false]) {
    const r = createRoomModel();
    if (told) r.hear('office:lights', { lit: 0, of: 5 }, 0);      // the room said it was dark before the rows came on
    for (let k = 0; k < 5; k++) {
      const t = 10 + k, lit = { lit: k + 1, of: 5 };
      const plays = clackFirst
        ? [...r.hear('office:clack', row(k), t), ...r.hear('office:lights', lit, t)]
        : [...r.hear('office:lights', lit, t), ...r.hear('office:clack', row(k), t)];
      assert.deepEqual(names(plays).sort(), ['office:clack', 'office:flicker'], 'row ' + k + (clackFirst ? ' clack first' : ' lights first') + (told ? ', told dark' : ''));
      const f = plays.find(p => p.name === 'office:flicker');
      assert.deepEqual([f.opts.x, f.opts.y, f.opts.z], [10, 3, k * 3], 'the flicker is at its row');
    }
  }
});

test('a clack that says on or off itself is believed', () => {
  const r = createRoomModel();
  assert.deepEqual(names(r.hear('office:clack', row(0, { on: true }), 0)), ['office:clack', 'office:flicker']);
  assert.deepEqual(names(r.hear('office:clack', row(1, { on: false }), 1)), ['office:clack']);
  assert.deepEqual(names(r.hear('office:lights', { lit: 2, of: 5 }, 1)), [], 'and its lights event adds no second flicker');
});

test('a clack waits only a moment for its lights event', () => {
  const r = createRoomModel();
  r.hear('office:clack', row(0), 0);
  assert.deepEqual(names(r.hear('office:lights', { lit: 1, of: 5 }, PAIR + 0.5)), []);
});

// ---------------------------------------------------------------- events to sounds

test('every event the office emits maps to its sound', () => {
  const pos = { x: 1, y: 2, z: 3 };
  assert.equal(soundForEvent('office:step', pos).name, 'office:step');
  assert.equal(soundForEvent('office:page', pos).name, 'office:page');
  assert.equal(soundForEvent('office:clack', { row: 1, ...pos }).name, 'office:clack');
  assert.deepEqual(soundForEvent('office:lights', { lit: 3, of: 5 }), { name: 'office:lights', opts: { lit: 3, of: 5 } });
  assert.equal(soundForEvent('office:printer', { on: true, ...pos }).name, 'office:printer');
  assert.equal(soundForEvent('office:sheep', { kind: 'bleat', ...pos }).name, 'mob:sheep');
  assert.equal(soundForEvent('office:sheep', { kind: 'step', ...pos }).name, 'office:hoof');
  assert.equal(soundForEvent('office:sheep', { kind: 'blink', ...pos }), null);
  for (const type of EVENTS) assert.equal(soundForEvent(type, null), null, type + ' with no payload');
  assert.equal(soundForEvent('office:posture', { posture: 'standing' }), null);
});

test('using a thing: five kinds make a sound, the others none', () => {
  for (const kind of USE_KINDS) assert.equal(soundForEvent('office:use', { id: kind, kind, x: 0, y: 0, z: 0 }).name, 'office:use', kind);
  for (const kind of ['clock', 'blinds', 'desk', 'plant', 'board', 'chair', undefined]) assert.equal(soundForEvent('office:use', { kind }), null, String(kind));
});

test('the computer: the chime only when a task is done, the alert only when the break opens, both from the monitor', () => {
  const places = { monitor: { x: 4, y: 5, z: 6 } };
  assert.equal(soundForEvent('desktop:task', { name: 'files', done: false }, places), null);
  assert.deepEqual(soundForEvent('desktop:task', { name: 'files', done: true }, places), { name: 'office:chime', opts: { x: 4, y: 5, z: 6 } });
  assert.equal(soundForEvent('desktop:break', { open: false }, places), null);
  assert.deepEqual(soundForEvent('desktop:break', { open: true }, places), { name: 'office:alert', opts: { x: 4, y: 5, z: 6 } });
  assert.deepEqual(soundForEvent('desktop:task', { done: true }).opts, {}, 'no monitor known: in your head');
});

test('other names are not the room\'s business', () => {
  const r = createRoomModel();
  assert.equal(r.hear('office:step', { x: 0, y: 0, z: 0 }, 0), null);
  assert.equal(r.hear('break', {}, 0), null);
});

// ---------------------------------------------------------------- the printer and the wind

test('the printer runs faster and faster, and never faster than a page every third of a second', () => {
  let prev = Infinity;
  for (let t = 0; t <= 30; t += 0.5) { const p = printerPeriod(t); assert.ok(p < prev, 't ' + t); assert.ok(p > 0.3); prev = p; }
  assert.ok(printerPeriod(0) > 1);
  assert.ok(printerPeriod(8) < 0.45);
  assert.equal(printerPeriod(-3), printerPeriod(0));
});

test('the printer is on or off as its event says, and stands where its event says', () => {
  const r = createRoomModel();
  assert.equal(r.mix(0).printer, false);
  assert.equal(r.state.printerPos, null);
  r.hear('office:printer', { on: 1 }, 1);
  assert.equal(r.mix(1).printer, true);
  assert.equal(r.state.printerPos, null, 'no place given: the office\'s own spot is used');
  r.hear('office:printer', { on: true, x: 7, y: 1, z: 3 }, 1.5);
  assert.deepEqual(r.state.printerPos, { x: 7, y: 1, z: 3 });
  r.hear('office:printer', { on: false }, 2);
  assert.equal(r.mix(2).printer, false);
  assert.deepEqual(r.state.printerPos, { x: 7, y: 1, z: 3 }, 'it has not moved');
});

test('the wind rises, peaks before the middle, and falls away to nothing', () => {
  assert.equal(windShape(0), 0);
  assert.equal(windShape(1), 0);
  assert.equal(windShape(1.5), 0);
  assert.equal(windShape(NaN), 0);
  let peakAt = 0, peak = 0;
  for (let x = 0.01; x < 1; x += 0.01) { const w = windShape(x); assert.ok(w >= 0 && w <= 1); if (w > peak) { peak = w; peakAt = x; } }
  assert.ok(peak > 0.99);
  assert.ok(peakAt > 0.3 && peakAt < 0.5, 'peak at ' + peakAt);
  assert.ok(windShape(0.05) < 0.2 && windShape(0.95) < 0.2);
});

test('the errand plays at the machine: the job light, one page printed, the page in the tray, the shredder taking it (phase 5)', () => {
  const at = { x: 17, y: 1.7, z: 15 };
  assert.deepEqual(soundForEvent('errand:blink', at), { name: 'office:job', opts: at });
  assert.deepEqual(soundForEvent('errand:whir', at), { name: 'office:whir', opts: at });
  assert.deepEqual(soundForEvent('errand:printed', { ...at, from: 'printer' }), { name: 'office:page', opts: { ...at, kind: 'print' } });
  assert.deepEqual(soundForEvent('errand:feed', at), { name: 'office:shred', opts: at });
  assert.deepEqual(soundForEvent('errand:whir', {}).opts, {}, 'no place given: in your head');
  for (const t of ['errand:blink', 'errand:whir', 'errand:printed', 'errand:feed']) assert.ok(EVENTS.includes(t), t);
  // the empty shredder's grind is not played over the page going in (the errand marks the use it takes)
  const use = { id: 'shredder', kind: 'shredder', ...at };
  assert.equal(soundForEvent('office:use', use).name, 'office:use');
  assert.equal(soundForEvent('office:use', { ...use, taken: true }), null);
  // the printer's button still clicks when the errand takes it (it is the button you pressed)
  assert.equal(soundForEvent('office:use', { id: 'printer', kind: 'printer', taken: true, ...at }).name, 'office:use');
  // haunted / nothing else: the events the errand only reports make no sound of their own here
  for (const t of ['errand:haunt', 'errand:sent', 'errand:shredded']) assert.ok(!EVENTS.includes(t), t);
});

test('the errand\'s sounds are in the office table: dry, and the job light the quietest thing there', async () => {
  const { OFFICE_SOUNDS } = await import('../src/audio/office-sfx.js');
  for (const n of ['office:job', 'office:whir', 'office:shred', 'office:page']) assert.equal(typeof OFFICE_SOUNDS[n], 'function', n);
  // what each asks of the engine, read off a stand-in that records voices
  const asked = {};
  const fakeParam = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {} });
  const node = () => ({ gain: fakeParam(), frequency: fakeParam(), Q: fakeParam(), detune: fakeParam(), pan: fakeParam(), connect() {}, start() {}, stop() {} });
  const voice = spec => {
    (asked[current] = asked[current] || []).push(spec);
    return { t: 0, out: node(), gain: () => node(), filter: () => node(), osc: () => node(), noise() {}, add: n => n };
  };
  let current = '';
  const E = { ctx: { currentTime: 0, createStereoPanner: node }, voice };
  for (const n of ['office:job', 'office:whir', 'office:shred']) { current = n; OFFICE_SOUNDS[n](E, { x: 1, y: 1, z: 1 }); }
  for (const n of ['office:job', 'office:whir', 'office:shred']) {
    assert.ok(asked[n] && asked[n].length, n + ' plays');
    for (const v of asked[n]) { assert.equal(v.wet, 0, n + ' is dry'); assert.ok(v.pos && v.pos.x === 1, n + ' is placed at the machine'); }
  }
  assert.equal(asked['office:whir'].length, 3, 'start, one page, stop');
  // the stamp chore's rubber stamp: under your hand like the mouse's click (the ui bus, not placed), dry
  current = 'office:stamp'; OFFICE_SOUNDS['office:stamp'](E, {});
  assert.equal(asked['office:stamp'].length, 1);
  assert.equal(asked['office:stamp'][0].bus, 'ui');
  assert.equal(asked['office:stamp'][0].wet, 0);
  assert.equal(asked['office:stamp'][0].pos, null, 'not placed in the room');
  const { SOUNDS } = await import('../src/audio/sfx.js').catch(() => ({ SOUNDS: null }));
  if (SOUNDS) for (const n of ['office:stamp', 'office:job', 'office:whir', 'office:shred']) assert.equal(typeof SOUNDS[n], 'function', n + ' is a named sound game.audio.play can play');
  const peak = n => Math.max(...asked[n].map(v => v.peak));
  assert.ok(peak('office:job') < peak('office:shred') && peak('office:job') <= 0.03, 'the tick is barely there');
});
