// The grey office's one-shots (story mode). Each entry is fn(E, opts, S), like the sounds in sfx.js, which
// spreads this table into SOUNDS.
//
// The office is flat and dry: nothing here goes to the reverb (wet 0), nothing rings on, and everything is
// quieter than its nearest relative in the island. A sound given opts.x, y, z is placed there (spatial.js).
// What crosses over from the island (the wind with no source) keeps the island's air.
// Low thumps are band-passed noise under a tone, never low-passed noise: pink noise below a few hundred
// hertz is close to a random walk, and a short burst of it can be four times louder one time than the next.
//
//   office:key, office:click   your own keyboard and mouse (phase 3)
//   office:stamp               a rubber stamp landing on paper on the desk (phase 5's stamp chore)
//   office:clack               a strip-light row's relay: heavy, close, with the big low room answering once
//   office:flicker             a tube catching: the buzz stutters a few times, then holds (the lights coming on)
//   office:step                a footstep on carpet
//   office:use {kind}          cooler, door, printer, shredder, cabinet; any other kind is silent
//   office:chime               a task is done: two notes, the same every time, pleased with itself
//   office:alert               the system alert (the movement break)
//   office:page {kind?}        one page: 'print' or 'flutter' (loose in the air), 'slap' (flat against glass),
//                              'land' (down on the carpet); picked at random when not given
//   office:hoof                a small hoof on carpet
//   office:wind {seconds}      the wind with no source, rising and falling over that long
//   office:job                 the printer's job light coming on: the smallest relay tick (phase 5's errand)
//   office:whir                the printer running off one page: it hums up, draws the sheet through, winds
//                              down (about a second; the errand's collect)
//   office:shred               a page going into the shredder: the motor kicks in, sags as the cutters chew
//                              through the sheet (a dry papery crunch over the grind), runs on a moment empty
// The printer's run is scheduled by office.js from the pieces at the bottom (start, one cycle a page, stop).
import { begin, tone, burst, env, envAHR, rand, vary, clamp } from './engine.js';
import { windShape } from './office-model.js';

// ---------------------------------------------------------------- the things you can use

// The water cooler: the bottle gulps once, and a bubble climbs through it.
function glug(E, o) {
  const r = vary(0.06), v = begin(E, o, { peak: 0.2, dur: 0.9, wet: 0 });
  if (!v) return;
  const t = v.t;
  // the gulp: a low bloop falling, booming in the hollow of the bottle
  tone(v, v.out, { f: 190 * r, f2: 88 * r, glide: 0.11, t, peak: 0.24, a: 0.012, d: 0.16 });
  burst(v, v.out, { t, f: 150 * r, q: 5, peak: 0.45, a: 0.01, d: 0.2, buf: 'brown' });
  // one bubble rising through the water, wobbling, and breaking at the top
  const b = t + 0.1, g = v.gain(0, v.out);
  envAHR(g.gain, b, 0.075, 0.02, 0.13, 0.08);
  const ob = v.osc('sine', 250 * r, b, b + 0.28, g);
  ob.frequency.setValueAtTime(250 * r, b); ob.frequency.exponentialRampToValueAtTime(640 * r, b + 0.22);
  v.osc('sine', 31, b, b + 0.28, v.gain(18, ob.frequency));
  tone(v, v.out, { f: 780 * r, f2: 1150 * r, glide: 0.03, t: b + 0.235, peak: 0.045, a: 0.002, d: 0.035 });
  // a little water moving behind it
  burst(v, v.out, { t: t + 0.02, f: 520, q: 0.7, peak: 0.14, a: 0.03, d: 0.22 });
}

// The door: the handle goes down and comes back against a lock that does not give, and the badge reader
// says no.
function door(E, o) {
  const r = vary(0.05), v = begin(E, o, { peak: 0.25, dur: 1.0, wet: 0 });
  if (!v) return;
  const t = v.t;
  for (const [dt, a] of [[0, 1], [rand(0.07, 0.1), 0.7], [rand(0.17, 0.22), 0.85]]) {
    burst(v, v.out, { t: t + dt, f: 1900 * r * rand(0.9, 1.1), q: 3, peak: 0.4 * a, a: 0.001, d: 0.02, buf: 'white' });
    tone(v, v.out, { f: 640 * r, t: t + dt, peak: 0.05 * a, a: 0.001, d: 0.06 });
    tone(v, v.out, { f: 1730 * r, t: t + dt, peak: 0.035 * a, a: 0.001, d: 0.035 });
    tone(v, v.out, { f: 2950 * r, t: t + dt, peak: 0.02 * a, a: 0.001, d: 0.02 });
  }
  // the door itself, shut in its frame
  tone(v, v.out, { f: 105 * r, f2: 78, t: t + 0.08, peak: 0.06, a: 0.004, d: 0.09 });
  burst(v, v.out, { t: t + 0.08, f: 190, q: 0.8, peak: 0.16, a: 0.004, d: 0.06 });
  // the reader: two small flat notes from a piezo, the second lower. Not varied: it is a machine.
  const piezo = v.filter('bandpass', 2100, 2.2, v.out);
  for (const [dt, f] of [[0.36, 1568], [0.47, 1245]]) {
    const g = v.gain(0, piezo);
    envAHR(g.gain, t + dt, 0.045, 0.003, 0.07, 0.012);
    v.osc('square', f, t + dt, t + dt + 0.1, g);
  }
}

// The printer's button: a dry click, and nothing happens.
function printerButton(E, o) {
  const r = vary(0.05), v = begin(E, o, { peak: 0.08, dur: 0.2, wet: 0 });
  if (!v) return;
  const t = v.t;
  burst(v, v.out, { t, type: 'highpass', f: 3100 * r, q: 0.8, peak: 0.2, a: 0.0006, d: 0.006, buf: 'white' });
  burst(v, v.out, { t, f: 1250 * r, q: 3, peak: 0.27, a: 0.001, d: 0.014 });
  tone(v, v.out, { f: 260 * r, f2: 210 * r, t, peak: 0.02, a: 0.001, d: 0.025 });
  burst(v, v.out, { t: t + 0.06, f: 1700 * r, q: 2.5, peak: 0.07, a: 0.001, d: 0.008, buf: 'white' });
}

// The shredder with nothing in it: the motor and its cutters grind for a moment and sag to a stop.
function shredder(E, o) {
  const r = vary(0.05), v = begin(E, o, { peak: 0.12, dur: 0.8, wet: 0 });
  if (!v) return;
  const t = v.t, len = 0.42, end = t + len + 0.2;
  const g = v.gain(0, v.gain(0.34, v.out));
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1, t + 0.035);
  g.gain.setValueAtTime(1, t + len); g.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.16);
  // the motor: a coarse low drone
  const lp = v.filter('lowpass', 620, 1.2, v.gain(0.13, g));
  const m = v.osc('sawtooth', 96 * r, t, end, lp);
  m.frequency.setValueAtTime(70 * r, t); m.frequency.exponentialRampToValueAtTime(96 * r, t + 0.05);
  m.frequency.setValueAtTime(96 * r, t + len); m.frequency.exponentialRampToValueAtTime(48 * r, t + len + 0.16);
  // the cutters: grit chopped at the rate the teeth pass
  const chop = v.gain(0.5, g);
  v.osc('square', 41 * r, t, end, v.gain(0.5, chop.gain));
  v.noise(t, end, v.filter('bandpass', 1500 * r, 0.9, v.gain(0.5, chop)));
  // the gears' thin whine
  const w = v.osc('triangle', 690 * r, t, end, v.gain(0.012, g));
  w.frequency.setValueAtTime(690 * r, t + len); w.frequency.exponentialRampToValueAtTime(340 * r, t + len + 0.16);
}

// A filing cabinet's drawer: the runners roll, it hits its stop, and the empty box booms.
function drawer(E, o) {
  const r = vary(0.05), v = begin(E, o, { peak: 0.15, dur: 1.0, wet: 0 });
  if (!v) return;
  const t = v.t, stop = t + 0.19, out = v.gain(0.2, v.out);
  const roll = v.gain(0, out);
  envAHR(roll.gain, t, 0.9, 0.03, 0.11, 0.05);
  const bump = v.gain(0.6, roll);
  v.osc('sine', 27, t, t + 0.24, v.gain(0.4, bump.gain));
  v.noise(t, t + 0.24, v.filter('bandpass', 420 * r, 1.1, bump));
  burst(v, out, { t: stop, f: 2300 * r, q: 3.5, peak: 0.6, a: 0.001, d: 0.022, buf: 'white' });      // the catch
  burst(v, out, { t: stop, f: 260, q: 0.8, peak: 0.6, a: 0.002, d: 0.09 });
  // sheet metal round nothing: a few low modes that do not agree with each other
  for (const [f, a, d] of [[138, 0.17, 0.3], [217, 0.1, 0.24], [356, 0.06, 0.17], [583, 0.03, 0.11]]) tone(v, out, { f: f * r, t: stop, peak: a, a: 0.002, d });
  burst(v, out, { t: stop + rand(0.07, 0.1), f: 1900 * r, q: 4, peak: 0.2, a: 0.001, d: 0.015, buf: 'white' });   // it settles
}

const USE = { cooler: glug, door, printer: printerButton, shredder, cabinet: drawer };

// The shredder with a page in it: the empty grind's motor and cutters, longer, the motor sagging under the
// sheet, and the paper itself chewed at the teeth's rate, brighter and drier than the cutters alone.
function shredPage(E, o) {
  const r = vary(0.04), v = begin(E, o, { peak: 0.14, dur: 1.7, wet: 0 });
  if (!v) return;
  const t = v.t, len = 1.15, end = t + len + 0.22;
  const g = v.gain(0, v.gain(0.34, v.out));
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(1, t + 0.04);
  g.gain.setValueAtTime(1, t + len); g.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.18);
  // the motor: up to speed, down under the sheet, up again, then sagging to a stop
  const lp = v.filter('lowpass', 620, 1.2, v.gain(0.13, g));
  const m = v.osc('sawtooth', 96 * r, t, end, lp);
  m.frequency.setValueAtTime(70 * r, t); m.frequency.exponentialRampToValueAtTime(96 * r, t + 0.06);
  m.frequency.setValueAtTime(96 * r, t + 0.22); m.frequency.linearRampToValueAtTime(82 * r, t + 0.4);
  m.frequency.setValueAtTime(82 * r, t + 0.78); m.frequency.linearRampToValueAtTime(96 * r, t + 0.92);
  m.frequency.setValueAtTime(96 * r, t + len); m.frequency.exponentialRampToValueAtTime(48 * r, t + len + 0.18);
  // the cutters, as when empty
  const chop = v.gain(0.5, g);
  v.osc('square', 41 * r, t, end, v.gain(0.5, chop.gain));
  v.noise(t, end, v.filter('bandpass', 1500 * r, 0.9, v.gain(0.5, chop)));
  // the paper going through
  const pg = v.gain(0, g);
  envAHR(pg.gain, t + 0.2, 0.9, 0.05, 0.5, 0.14);
  const pc = v.gain(0.5, pg);
  v.osc('square', 37 * r, t + 0.18, t + 0.95, v.gain(0.5, pc.gain));
  v.noise(t + 0.18, t + 0.95, v.filter('bandpass', 2600 * r, 1.1, pc), { buf: 'white' });
  // the rollers catching the sheet's edge as it goes in
  burst(v, v.out, { t, f: 2100, q: 0.8, peak: 0.06, a: 0.02, d: 0.16 });
  // the gears' thin whine
  const w = v.osc('triangle', 690 * r, t, end, v.gain(0.012, g));
  w.frequency.setValueAtTime(690 * r, t + len); w.frequency.exponentialRampToValueAtTime(340 * r, t + len + 0.18);
}

// ---------------------------------------------------------------- the computer's own voice

// Two notes of a small speaker: a sine with a little square in it (the cheapness) and an octave above.
// No reverb, no variation, no timing jitter: software sounds exactly the same every time.
function beep(v, dest, f, t, vol, d) {
  tone(v, dest, { f, t, peak: vol, a: 0.004, d });
  tone(v, dest, { type: 'square', f, t, peak: vol * 0.16, a: 0.004, d: d * 0.7 });
  tone(v, dest, { f: f * 2, t, peak: vol * 0.3, a: 0.004, d: d * 0.5, detune: 6 });
}
function speaker(v) {
  return v.filter('lowpass', 4200, 0.5, v.filter('highpass', 380, 0.7, v.out));
}

// ---------------------------------------------------------------- the table

export const OFFICE_SOUNDS = {
  // A key on the office keyboard: the cap's clack, the thock of it bottoming out, a tick as it comes back.
  'office:key'(E, o) {
    const r = vary(0.1), v = begin(E, o, { bus: 'ui', peak: 0.12, dur: 0.16, wet: 0.05, jitter: 0.002 });
    if (!v) return;
    const t = v.t;
    burst(v, v.out, { t, f: 2600 * r, q: 1.6, peak: 0.5, a: 0.001, d: 0.014, buf: 'white' });
    tone(v, v.out, { f: 190 * r, f2: 150 * r, t: t + 0.004, peak: 0.05, a: 0.002, d: 0.035 });
    burst(v, v.out, { t: t + rand(0.07, 0.09), f: 3400 * r, q: 2, peak: 0.16, a: 0.001, d: 0.008, buf: 'white' });
  },
  // The mouse button: a small sharp click down and a softer one up.
  'office:click'(E, o) {
    const r = vary(0.06), v = begin(E, o, { bus: 'ui', peak: 0.09, dur: 0.12, wet: 0.03, jitter: 0.002 });
    if (!v) return;
    const t = v.t;
    burst(v, v.out, { t, type: 'highpass', f: 3800 * r, q: 0.8, peak: 0.42, a: 0.0008, d: 0.007, buf: 'white' });
    tone(v, v.out, { f: 2100 * r, t, peak: 0.018, a: 0.0008, d: 0.01 });
    burst(v, v.out, { t: t + 0.055, type: 'highpass', f: 4300 * r, q: 0.8, peak: 0.16, a: 0.0008, d: 0.005, buf: 'white' });
  },

  // A rubber stamp landing on an invoice on the desk (the stamp chore: ctx.play('office:stamp'), like the
  // click): a soft dull thunk of rubber on a pad of paper, the sheet slapped flat under it, one knock of the
  // wooden handle, and nothing after. Under your hand, so not placed in the room.
  'office:stamp'(E, o) {
    const r = vary(0.05), v = begin(E, o, { bus: 'ui', peak: 0.16, dur: 0.25, wet: 0, jitter: 0.002 });
    if (!v) return;
    const t = v.t;
    burst(v, v.out, { t, f: 230 * r, q: 1.1, peak: 0.55, a: 0.002, d: 0.06 });
    tone(v, v.out, { f: 135 * r, f2: 92 * r, t, peak: 0.12, a: 0.002, d: 0.07 });
    burst(v, v.out, { t: t + 0.003, f: 1700 * r, q: 0.7, peak: 0.22, a: 0.001, d: 0.03, buf: 'white' });
    tone(v, v.out, { f: 410 * r, t: t + 0.002, peak: 0.03, a: 0.001, d: 0.025 });
  },

  // A row of strip lights switching: the contacts' tick, the armature's clack and its bounce, and the
  // weight of the housing taking the blow. The big low room answers once, dully, and that is all.
  'office:clack'(E, o) {
    const r = vary(0.04), v = begin(E, o, { peak: 0.5, dur: 0.5, wet: 0, prio: 3 });
    if (!v) return;
    const t = v.t, hit = v.gain(0.36, v.out);
    burst(v, hit, { t, type: 'highpass', f: 2400 * r, q: 0.7, peak: 0.55, a: 0.0006, d: 0.01, buf: 'white' });
    burst(v, hit, { t, f: 950 * r, q: 2.4, peak: 1.3, a: 0.001, d: 0.032 });
    burst(v, hit, { t: t + 0.021, f: 1250 * r, q: 2.8, peak: 0.45, a: 0.001, d: 0.02 });
    tone(v, hit, { f: 118 * r, f2: 64 * r, glide: 0.06, t, peak: 0.42, a: 0.002, d: 0.11 });
    tone(v, hit, { type: 'triangle', f: 236 * r, f2: 180 * r, glide: 0.04, t, peak: 0.14, a: 0.001, d: 0.05 });
    // the fixture's sheet metal, for a moment
    tone(v, hit, { f: 412 * r, t, peak: 0.05, a: 0.001, d: 0.14 });
    tone(v, hit, { f: 1130 * r, t, peak: 0.022, a: 0.001, d: 0.07 });
    // the room: two dull returns off the far walls, no tail
    const walls = v.filter('lowpass', 1100, 0.5, v.out);
    hit.connect(v.delay(0.043, v.gain(0.17, walls)));
    hit.connect(v.delay(0.071, v.gain(0.09, walls)));
  },

  // A tube catching: the mains buzz through its glass and the ballast under it, in a few uneven starts,
  // the last one holding and fading under the row's steady hum (office.js brings that in behind it).
  'office:flicker'(E, o) {
    const r = vary(0.06), v = begin(E, o, { peak: 0.06, dur: 1.3, wet: 0 });
    if (!v) return;
    const t = v.t, g = v.gain(0, v.out), n = 3 + ((Math.random() * 3) | 0);
    let at = t;
    for (let k = 0; k < n; k++) {
      const last = k === n - 1, len = last ? rand(0.16, 0.24) : rand(0.018, 0.06), lvl = last ? 0.8 : rand(0.5, 1);
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(lvl, at + 0.003);
      if (last) g.gain.linearRampToValueAtTime(0, at + len);
      else { g.gain.setValueAtTime(lvl, at + len); g.gain.linearRampToValueAtTime(0, at + len + 0.004); }
      burst(v, v.out, { t: at, type: 'highpass', f: 4200, q: 0.7, peak: 0.08, a: 0.0005, d: 0.004, buf: 'white' });   // the starter's tick
      at += len + (last ? 0 : rand(0.03, 0.11));
    }
    const end = at + 0.02;
    v.osc('sawtooth', 120, t, end, v.gain(0.11, v.filter('bandpass', 2700 * r, 1.1, g)));
    v.osc('sawtooth', 120, t, end, v.gain(0.02, v.filter('lowpass', 500, 0.6, g)));
  },

  // A footstep on carpet: the pile gives under the heel with almost nothing above it, then the sole brushes
  // the fibres as the foot rolls on. Left and right, never twice the same.
  'office:step'(E, o, S) {
    const r = vary(0.09), v = begin(E, o, { peak: 0.06, dur: 0.3, wet: 0 });
    if (S) S.stepSide = -(S.stepSide || 1);
    if (!v) return;
    const t = v.t, heel = rand(0.75, 1);
    const side = v.add(E.ctx.createStereoPanner());
    side.pan.value = (S ? S.stepSide : 1) * 0.14; side.connect(v.out);
    burst(v, v.filter('highpass', 140, 0.5, side), { t, f: 300 * r, q: 0.7, peak: 0.08 * heel, a: 0.006, d: 0.075 });
    tone(v, side, { f: 74 * r, f2: 55, t, peak: 0.02 * heel, a: 0.005, d: 0.07 });
    burst(v, side, { t: t + rand(0.05, 0.08), f: rand(1500, 2100), q: 0.6, peak: 0.055, a: 0.012, d: rand(0.04, 0.07) });
  },

  // Using a thing: only five kinds make a sound (the model's USE_KINDS); the rest get their line and nothing.
  'office:use'(E, o) {
    const fn = USE[o.kind];
    if (fn) fn(E, o);
  },

  // The printer's job light coming on (phase 5's errand): a relay behind the panel, barely there. It plays
  // every time the light comes on, so it is the quietest thing in the room; across the floor it is gone.
  'office:job'(E, o) {
    const v = begin(E, o, { peak: 0.025, dur: 0.12, wet: 0, jitter: 0 });
    if (!v) return;
    burst(v, v.out, { t: v.t, f: 3400, q: 4, peak: 0.25, a: 0.0006, d: 0.006, buf: 'white' });
    tone(v, v.out, { f: 1180, t: v.t, peak: 0.02, a: 0.001, d: 0.02 });
  },

  // The printer running off one page (the errand's collect): it hums up, draws the sheet through and winds
  // down, the same pieces as the haunted printer's run (below), once.
  'office:whir'(E, o) {
    const pos = Number.isFinite(o.x) && Number.isFinite(o.y) && Number.isFinite(o.z) ? { x: o.x, y: o.y, z: o.z } : null;
    const t = (o.at != null ? o.at : E.ctx.currentTime) + 0.02;
    printerStart(E, t, pos);
    printerCycle(E, t + 0.36, 0.62, pos);
    printerStop(E, t + 0.98, pos, 0.62);
  },

  // A page going into the shredder.
  'office:shred'(E, o) { shredPage(E, o); },

  // A task is done. A fourth up, in a key the island never uses.
  'office:chime'(E, o) {
    const v = begin(E, o, { peak: 0.1, dur: 0.9, wet: 0, prio: 2, jitter: 0 });
    if (!v) return;
    const out = speaker(v);
    beep(v, out, 622.25, v.t, 0.056, 0.2);
    beep(v, out, 830.61, v.t + 0.13, 0.056, 0.42);
  },

  // The system alert: the same small speaker, two flat knocks of two notes that do not agree.
  'office:alert'(E, o) {
    const v = begin(E, o, { peak: 0.1, dur: 0.8, wet: 0, prio: 2, jitter: 0 });
    if (!v) return;
    const out = speaker(v);
    for (const dt of [0, 0.17]) { beep(v, out, 622.25, v.t + dt, 0.036, 0.15); beep(v, out, 880, v.t + dt, 0.036, 0.15); }
  },

  // One page. Loose in the air as it leaves the printer or blows past (two or three flaps, each a breath of
  // paper); flat against a screen (one smack, and the sheet settling); or down on the carpet (a last flap and
  // a soft pat). The haunt says which (kind 'print' | 'slap' | 'land'); with no kind it is one or the other.
  'office:page'(E, o) {
    const kind = o.kind === 'slap' || o.kind === 'land' ? o.kind : o.kind === 'print' || o.kind === 'flutter' ? 'flutter' : Math.random() < 0.45 ? 'slap' : 'flutter';
    const r = vary(0.08), v = begin(E, o, { peak: 0.08, dur: 0.6, wet: 0 });
    if (!v) return;
    const t = v.t;
    if (kind === 'land') {
      const f = rand(2600, 4200) * r;
      burst(v, v.out, { t, f, f2: f * 0.7, q: 0.8, peak: 0.14, a: 0.012, d: 0.05 });
      burst(v, v.out, { t: t + 0.07, f: 420 * r, q: 0.9, peak: 0.1, a: 0.004, d: 0.035 });
      burst(v, v.out, { t: t + 0.08, f: 3000, q: 0.8, peak: 0.04, a: 0.01, d: 0.05 });
      return;
    }
    if (kind === 'slap') {
      burst(v, v.out, { t, type: 'highpass', f: 1400 * r, q: 0.7, peak: 0.1, a: 0.001, d: 0.014, buf: 'white' });
      burst(v, v.out, { t, f: 620 * r, q: 1.2, peak: 0.12, a: 0.002, d: 0.035 });
      tone(v, v.out, { f: 210 * r, f2: 150, t, peak: 0.012, a: 0.002, d: 0.035 });
      burst(v, v.out, { t: t + 0.03, f: 3600, q: 0.8, peak: 0.04, a: 0.01, d: 0.06 });
      return;
    }
    const n = 2 + ((Math.random() * 3) | 0);
    let at = t;
    for (let k = 0; k < n; k++) {
      const f = rand(2600, 5200) * r, a = rand(0.5, 1) * (1 - k * 0.15);
      burst(v, v.out, { t: at, f, f2: f * rand(0.6, 0.85), q: 0.8, peak: 0.21 * a, a: 0.012, d: rand(0.035, 0.06) });
      burst(v, v.out, { t: at, f: 380, q: 0.8, peak: 0.07 * a, a: 0.01, d: 0.04 });      // the sheet's belly pushing air
      at += rand(0.07, 0.13);
    }
  },

  // A small hoof on carpet: a hard toe, muffled by the pile.
  'office:hoof'(E, o) {
    const r = vary(0.1), v = begin(E, o, { peak: 0.04, dur: 0.2, wet: 0 });
    if (!v) return;
    const t = v.t;
    burst(v, v.out, { t, f: 980 * r, q: 1.3, peak: 0.11, a: 0.002, d: 0.026 });
    tone(v, v.out, { f: 128 * r, f2: 96 * r, t, peak: 0.015, a: 0.003, d: 0.04 });
    burst(v, v.out, { t: t + 0.012, f: 340, q: 0.8, peak: 0.04, a: 0.004, d: 0.04 });
  },

  // The wind with no source (arrival 2, the dive): it comes from nowhere in particular, moves about the
  // room, rises for the first two fifths of its length and falls away. It is the island's air, so it is the
  // one sound here that reaches the reverb.
  'office:wind'(E, o) {
    const seconds = clamp(Number(o.seconds) || 4, 0.6, 30);
    const v = begin(E, { at: o.at, delay: o.delay, volume: o.volume }, { peak: 0.14, dur: seconds + 0.1, wet: 0.2, prio: 3, jitter: 0 });
    if (!v) return;
    const t = v.t, end = t + seconds, ctx = E.ctx;
    const shape = new Float32Array(48);
    for (let i = 0; i < shape.length; i++) shape[i] = windShape(i / (shape.length - 1));
    const level = v.gain(0), around = v.add(ctx.createStereoPanner()), gust = v.gain(0.8, level);
    level.gain.setValueCurveAtTime(shape, t, seconds);
    level.connect(around); around.connect(v.out);
    v.osc('sine', rand(0.17, 0.26), t, end, v.gain(0.6, around.pan));           // it wanders from side to side
    v.osc('sine', rand(2.3, 3.1), t, end, v.gain(0.12, gust.gain));             // and flutters as it gusts
    v.osc('sine', rand(0.31, 0.43), t, end, v.gain(0.2, gust.gain));
    // the body of it: it opens as it rises and closes as it dies (and has no rumble under it: it is air)
    const body = v.filter('lowpass', 260, 0.7, v.gain(0.09, gust));
    body.frequency.setValueAtTime(260, t); body.frequency.linearRampToValueAtTime(950, t + seconds * 0.42); body.frequency.linearRampToValueAtTime(240, end);
    v.noise(t, end, v.filter('highpass', 110, 0.5, body), { loop: true });
    // and a thin whistle on top, as round the edge of a door
    const whistle = v.filter('bandpass', 1100, 6, v.gain(0.05, gust));
    whistle.frequency.setValueAtTime(1100, t); whistle.frequency.linearRampToValueAtTime(1850, t + seconds * 0.42); whistle.frequency.linearRampToValueAtTime(1000, end);
    v.noise(t, end, whistle, { buf: 'white', loop: true });
  },
};

// ---------------------------------------------------------------- the printer running (scheduled by office.js)

const PRINTER = 0.55;          // the whole machine's level: a small office printer, a few steps away
// Start one of the printer's voices; its parts write to the returned voice's `mix`.
function voiceAt(E, t, pos, peak, dur) {
  const v = E.voice({ bus: 'sfx', at: t, peak, dur, wet: 0, pos: pos || null });
  if (v) v.mix = v.gain(PRINTER, v.out);
  return v;
}
const speedOf = period => clamp(1.1 / period, 1, 3.5);      // 1 at the first page, rising as the pages come faster

function clunk(v, t, a) {
  burst(v, v.mix, { t, f: 430, q: 0.9, peak: 0.55 * a, a: 0.002, d: 0.03 });
  tone(v, v.mix, { f: 140, f2: 92, t, peak: 0.09 * a, a: 0.002, d: 0.045 });
  burst(v, v.mix, { t, f: 1600, q: 2.5, peak: 0.2 * a, a: 0.001, d: 0.012, buf: 'white' });
}

// It hums up, and clunks.
export function printerStart(E, t, pos) {
  const v = voiceAt(E, t, pos, 0.08, 0.7);
  if (!v) return null;
  const g = v.gain(0, v.filter('lowpass', 700, 1, v.mix));
  envAHR(g.gain, t, 0.08, 0.2, 0.15, 0.1);
  const m = v.osc('sawtooth', 48, t, t + 0.5, g);
  m.frequency.setValueAtTime(48, t); m.frequency.exponentialRampToValueAtTime(92, t + 0.35);
  clunk(v, t + 0.38, 0.7);
  return v;
}

// One page, `period` seconds long: the motor (a little higher every page), the rollers drawing the sheet
// through, the head stepping across, and the page dropping into the tray.
export function printerCycle(E, t, period, pos) {
  const v = voiceAt(E, t, pos, 0.08, period + 0.12);
  if (!v) return null;
  const end = t + period, k = speedOf(period);
  const mg = v.gain(0, v.filter('lowpass', 800, 1, v.mix));
  envAHR(mg.gain, t, 0.065, 0.02, Math.max(0.01, period - 0.07), 0.05);
  v.osc('sawtooth', 92 * Math.sqrt(k) * vary(0.01), t, end + 0.05, mg);
  const fg = v.gain(0, v.mix);
  envAHR(fg.gain, t + period * 0.08, 0.16, period * 0.2, period * 0.3, period * 0.2);
  const rollers = v.filter('bandpass', 1500, 0.9, fg);
  rollers.frequency.setValueAtTime(1500, t); rollers.frequency.linearRampToValueAtTime(2700, t + period * 0.75);
  v.noise(t, end, rollers);
  for (let i = 0; i < 4; i++) burst(v, v.mix, { t: t + period * (0.1 + 0.13 * i), f: 3100, q: 3, peak: 0.16, a: 0.0008, d: 0.005, buf: 'white' });
  clunk(v, t + period * 0.8, 0.4);
  return v;
}

// It winds down from the speed it had reached.
export function printerStop(E, t, pos, period = 1) {
  const v = voiceAt(E, t, pos, 0.06, 0.5);
  if (!v) return null;
  const g = v.gain(0, v.filter('lowpass', 700, 1, v.mix)), f = 92 * Math.sqrt(speedOf(period));
  env(g.gain, t, 0.065, 0.01, 0.35);
  const m = v.osc('sawtooth', f, t, t + 0.4, g);
  m.frequency.setValueAtTime(f, t); m.frequency.exponentialRampToValueAtTime(38, t + 0.35);
  clunk(v, t + 0.3, 0.35);
  return v;
}
