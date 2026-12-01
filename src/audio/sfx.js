// Every named one-shot sound. Each entry is fn(E, opts, S): E the engine (engine.js), opts from play(),
// S the shared state from audio.js (night amount, sea level, sneaking, duck(), dimWorld()).
//
// Every repeat varies: pitch +-5% (vary()), a random offset into the noise buffers (engine noise()),
// timing jitter of a few ms (engine voice()), and random grain counts and spacing.
// opts.at (seconds, AudioContext time) pins the start for offline renders; opts.delay delays it;
// opts.volume (0..1, default 1) scales any sound (lanes pass it for quieter calls and sneaking steps).
// Any sound given numeric opts.x, y, z is positional (except the ui chimes, which are always "in your head").
import { BLOCKS } from '../world/blocks.js';
import { begin, tone, burst, piano, bell, pad, env, envAHR, rand, pick, vary, clamp } from './engine.js';
import { mtof, noteForY } from './theory.js';
import { muffledBird } from './office.js';
import { OFFICE_SOUNDS } from './office-sfx.js';

// Material families (BLOCKS[id].sound).
//   thump/tGain   the body tone of a thock (Hz, level)
//   band/q/nGain/nDur   the impact noise (bandpass Hz, Q, level, decay s)
//   step          [band Hz, Q, decay s, level] for footsteps
//   crumble       [band Hz, Q, grains, spread s, level, grain decay s] for breaking
// The first seven come straight from the approved prototype.
export const MAT = {
  soft:  { thump: 105, band: 700,  q: 0.8, nGain: 0.9, nDur: 0.09,  tGain: 0.35, step: [650, 0.9, 0.07, 0.5],    crumble: [800, 0.9, 5, 0.26, 0.55, 0.05] },
  sand:  { thump: 95,  band: 520,  q: 0.7, nGain: 0.9, nDur: 0.12,  tGain: 0.3,  step: [520, 0.7, 0.1, 0.55],    crumble: [1500, 0.6, 7, 0.34, 0.4, 0.06] },
  wood:  { thump: 150, band: 1150, q: 2.6, nGain: 1.2, nDur: 0.05,  tGain: 0.42, step: [420, 1.8, 0.06, 0.6],    crumble: [1300, 2.2, 4, 0.22, 0.6, 0.035] },
  stone: { thump: 185, band: 2300, q: 4,   nGain: 1.5, nDur: 0.045, tGain: 0.38, step: [1500, 1.6, 0.045, 0.45], crumble: [2400, 3, 6, 0.3, 0.8, 0.03] },
  clay:  { thump: 165, band: 1500, q: 2,   nGain: 1.1, nDur: 0.05,  tGain: 0.38, step: [1100, 1.4, 0.05, 0.45],  crumble: [1200, 1.6, 4, 0.24, 0.6, 0.04] },
  leaf:  { thump: 120, band: 2800, q: 0.6, nGain: 0.7, nDur: 0.16,  tGain: 0.2,  step: [2200, 0.6, 0.12, 0.35],  crumble: [3200, 0.7, 8, 0.36, 0.35, 0.06] },
  glass: { thump: 420, band: 5200, q: 6,   nGain: 0.8, nDur: 0.03,  tGain: 0.18, step: [3000, 3, 0.035, 0.5],    crumble: [5000, 4, 5, 0.3, 0.5, 0.025] },
  wool:  { thump: 88,  band: 420,  q: 0.7, nGain: 0.75, nDur: 0.1,  tGain: 0.3,  step: [380, 0.7, 0.09, 0.45],   crumble: [650, 0.7, 3, 0.2, 0.35, 0.07] },
  metal: { thump: 230, band: 3400, q: 5,   nGain: 1.0, nDur: 0.04,  tGain: 0.22, step: [2600, 3.5, 0.045, 0.55],  crumble: [3000, 5, 3, 0.2, 0.5, 0.03] },
  snow:  { thump: 80,  band: 1900, q: 0.8, nGain: 0.7, nDur: 0.08,  tGain: 0.18, step: [1700, 0.8, 0.07, 0.4],   crumble: [2300, 0.9, 7, 0.28, 0.35, 0.035] },
};
const METAL_RING = [1, 2.71, 4.53, 6.1];

export const matOf = id => MAT[(BLOCKS[id] && BLOCKS[id].sound) || 'soft'] || MAT.soft;

// ---------------------------------------------------------------- material pieces

function thock(v, k, t, r, { low = 1, strength = 1 } = {}) {
  const f0 = k.thump * r * low;
  tone(v, v.out, { f: f0 * 1.8, f2: f0, glide: 0.05, t, peak: k.tGain * strength, a: 0.004, d: 0.13 });
  burst(v, v.out, { t, f: k.band * r * (low < 1 ? 0.8 : 1), q: k.q, peak: k.nGain * strength, a: 0.003, d: k.nDur * (low < 1 ? 2.2 : 1), rate: r });
}

function metalRing(v, t, r, vol, len) {
  const base = 520 * r;
  METAL_RING.forEach((m, i) => tone(v, v.out, { f: base * m * (1 + rand(-0.004, 0.004)), t, peak: vol / (1 + i * 0.8), a: 0.002, d: len / (1 + i * 0.6) }));
}

function glassPings(v, t, n, vol, spread) {
  for (let i = 0; i < n; i++) tone(v, v.out, { f: rand(2300, 6400), t: t + rand(0, spread), peak: vol * rand(0.5, 1), a: 0.001, d: rand(0.05, 0.16) });
}

function crunch(v, t, n, vol, spread) {
  for (let i = 0; i < n; i++) burst(v, v.out, { t: t + (i / n) * spread + rand(0, spread / n), type: 'highpass', f: rand(1500, 3200), q: 0.7, peak: vol * rand(0.5, 1), a: 0.002, d: rand(0.008, 0.02), buf: 'white' });
}

function crumble(v, k, t, r, amount = 1) {
  const [band, q, n0, spread, level, gd] = k.crumble, n = Math.max(2, Math.round(n0 * rand(0.8, 1.25)));
  for (let i = 0; i < n; i++) {
    const tt = t + 0.035 + (i / n) * spread + rand(0, spread / n);
    burst(v, v.out, { t: tt, f: band * r * rand(0.7, 1.3), q, peak: level * amount * (1 - (i / n) * 0.6) * rand(0.6, 1), a: 0.002, d: gd * rand(0.7, 1.4), rate: rand(0.9, 1.1) });
  }
}

function rustle(v, t, n, vol, spread, lo = 2200, hi = 5200) {
  for (let i = 0; i < n; i++) {
    const tt = t + (i / n) * spread + rand(0, spread / n), f = rand(lo, hi);
    burst(v, v.out, { t: tt, f, f2: f * rand(0.8, 1.25), q: 0.9, peak: vol * rand(0.5, 1), a: 0.004, d: rand(0.025, 0.06) });
  }
}

// A voiced call through formant filters: animals and night things.
//   contour [[time, ratio]...] pitch shape; formants [[Hz, Q, gain]...]; vib/trem [rate Hz, depth];
//   breath: noise through the same formants; lp: [[time, Hz]...] a moving lowpass (mouth opening).
function call(v, t, { f0, dur, src = 'sawtooth', contour, formants, vib, trem, breath = 0, voiced = 1, lp, peak, a = 0.04, r = 0.15 }) {
  const end = t + dur + 0.05;
  const amp = v.gain(0); envAHR(amp.gain, t, peak, a, Math.max(0.01, dur - a - r), r);
  let tail = amp;
  if (trem) {
    const tg = v.gain(1 - trem[1] / 2); amp.connect(tg); tail = tg;
    v.osc('sine', trem[0], t, end, v.gain(trem[1] / 2, tg.gain));       // gain swings 1-depth .. 1
  }
  if (lp) {
    const f = v.filter('lowpass', lp[0][1], 0.7); tail.connect(f); tail = f;
    f.frequency.setValueAtTime(lp[0][1], t);
    for (const [tt, hz] of lp) f.frequency.linearRampToValueAtTime(hz, t + tt);
  }
  tail.connect(v.out);
  const filters = formants.map(([hz, q, g]) => { const fl = v.filter('bandpass', hz, q); fl.connect(v.gain(g, amp)); return fl; });
  if (voiced > 0) {
    const og = v.gain(voiced);
    for (const fl of filters) og.connect(fl);
    const o = v.osc(src, f0 * contour[0][1], t, end, og);
    o.frequency.setValueAtTime(f0 * contour[0][1], t);
    for (let i = 1; i < contour.length; i++) o.frequency.linearRampToValueAtTime(f0 * contour[i][1], t + contour[i][0]);
    if (vib) v.osc('sine', vib[0], t, end, v.gain(f0 * vib[1], o.frequency));
  }
  if (breath > 0) {
    const ng = v.gain(breath);
    v.noise(t, end, ng);
    for (const fl of filters) ng.connect(fl);
  }
}

// ---------------------------------------------------------------- the sounds

export const SOUNDS = {
  // Breaking: a lower, longer thock and a crumble of grains, with family touches.
  break(E, o) {
    const k = matOf(o.block), r = vary(), v = begin(E, o, { peak: 0.7, dur: 0.7, wet: 0.16 });
    if (!v) return;
    const t = v.t;
    thock(v, k, t, r, { low: 0.85 });
    crumble(v, k, t, r);
    tone(v, v.out, { f: 62 * r, f2: 45, t, peak: 0.14, a: 0.004, d: 0.12 });   // weight underneath
    if (k === MAT.wood) burst(v, v.out, { t, type: 'highpass', f: 2600, q: 0.7, peak: 0.35, a: 0.001, d: 0.012, buf: 'white' });
    else if (k === MAT.glass) glassPings(v, t + 0.01, (6 + Math.random() * 4) | 0, 0.05, 0.3);
    else if (k === MAT.metal) metalRing(v, t, r, 0.05, 0.5);
    else if (k === MAT.snow) crunch(v, t, 8, 0.4, 0.12);
    else if (k === MAT.leaf) burst(v, v.out, { t, f: 1800 * r, f2: 3600, q: 0.6, peak: 0.25, a: 0.03, d: 0.22 });
  },

  // The quiet tick while mining, every 0.22 s.
  hit(E, o) {
    const k = matOf(o.block), r = vary(0.07), v = begin(E, o, { peak: 0.2, dur: 0.15, wet: 0.06 });
    if (!v) return;
    const t = v.t;
    burst(v, v.out, { t, f: k.band * 1.15 * r, q: k.q * 1.3, peak: k.nGain * 0.45, a: 0.002, d: Math.min(0.04, k.nDur * 0.6), rate: r });
    tone(v, v.out, { f: k.thump * 1.6 * r, f2: k.thump * 1.3 * r, t, peak: k.tGain * 0.3, a: 0.002, d: 0.045 });
    if (k === MAT.metal) metalRing(v, t, r, 0.012, 0.15);
    else if (k === MAT.glass) glassPings(v, t, 1, 0.025, 0);
  },

  // Placing: the thock plus a soft piano note that rises with height.
  place(E, o, S) {
    const k = matOf(o.block), r = vary(), v = begin(E, o, { peak: 0.6, dur: 0.4, wet: 0.14 });
    if (!v) return;
    const t = v.t;
    thock(v, k, t, r);
    if (k === MAT.glass) glassPings(v, t, 1, 0.04, 0);
    else if (k === MAT.metal) metalRing(v, t, r, 0.03, 0.35);
    else if (k === MAT.snow) crunch(v, t, 3, 0.25, 0.04);
    const y = typeof o.y === 'number' ? o.y : E.listener.y - 1.6;
    const n = begin(E, { ...o, at: t + 0.015 }, { peak: 0.09, dur: 2.3, wet: 0.55, pan: 0.1 });
    if (n) piano(n, n.out, mtof(noteForY(y, S ? S.sea : 26)), n.t, 0.09 * (1 - 0.25 * (S ? S.night : 0)), 2.2);
    if (BLOCKS[o.block] && BLOCKS[o.block].key === 'lantern') {
      const c = begin(E, { ...o, at: t + 0.02 }, { peak: 0.06, dur: 1.6, wet: 0.6, pan: 0.1 });
      if (c) { bell(c, c.out, mtof(86), c.t, 0.04, 1.4); bell(c, c.out, mtof(93), c.t + 0.07, 0.028, 1.2); }
    }
  },

  // Footsteps: soft and alternating left/right (opts.side when the controller gives it); quieter while
  // sneaking (opts.volume when given, else the player's sneak flag).
  step(E, o, S) {
    const k = matOf(o.block), s = k.step, r = vary(0.08);
    S.stepSide = o.side ? Math.sign(o.side) : -(S.stepSide || 1);
    const lvl = (o.volume == null && S.sneak ? 0.5 : 1) * (S.sprint ? 1.15 : 1);
    const v = begin(E, o, { peak: 0.25 * lvl, dur: 0.25, wet: 0.05, pan: S.stepSide * 0.18 });
    if (!v) return;
    const t = v.t;
    burst(v, v.out, { t, f: s[0] * r, q: s[1], peak: s[3] * 0.5 * lvl, a: 0.004, d: s[2], rate: r });
    if (k === MAT.soft || k === MAT.sand || k === MAT.wool) tone(v, v.out, { f: 78 * r, f2: 60, t, peak: 0.06 * lvl, a: 0.004, d: 0.06 });
    else if (k === MAT.wood) tone(v, v.out, { f: 185 * r, f2: 150, t, peak: 0.07 * lvl, a: 0.002, d: 0.05 });
    else if (k === MAT.stone || k === MAT.clay) tone(v, v.out, { f: 140 * r, f2: 110, t, peak: 0.04 * lvl, a: 0.002, d: 0.04 });
    else if (k === MAT.snow) crunch(v, t, 4, 0.22 * lvl, 0.05);
    else if (k === MAT.metal) metalRing(v, t, r, 0.01 * lvl, 0.12);
    else if (k === MAT.glass) glassPings(v, t, 1, 0.012 * lvl, 0);
  },

  // Landing from a fall: a thud scaled by speed (play() is called above ~7 m/s).
  land(E, o) {
    const sp = Number(o.speed) || 8, k = clamp((sp - 7) / 13, 0, 1), r = vary();
    const v = begin(E, o, { peak: 0.45 + 0.3 * k, dur: 0.4, wet: 0.08 });
    if (!v) return;
    const t = v.t;
    tone(v, v.out, { f: 140 * (1 - 0.25 * k) * r, f2: 58, glide: 0.08, t, peak: 0.2 + 0.2 * k, a: 0.004, d: 0.12 + 0.08 * k });
    burst(v, v.out, { t, type: 'lowpass', f: 380 * r, q: 0.7, peak: 0.55 + 0.5 * k, a: 0.003, d: 0.08 + 0.06 * k });
    if (o.block != null) { const s = matOf(o.block).step; burst(v, v.out, { t, f: s[0] * r, q: s[1], peak: s[3] * 0.6, a: 0.003, d: s[2] * 1.4 }); }
  },

  // Entering water: a rush, a slap, a plunge and some bubbles.
  splash(E, o) {
    const r = vary(), v = begin(E, o, { peak: 0.5, dur: 1.0, wet: 0.25 });
    if (!v) return;
    const t = v.t;
    burst(v, v.out, { t, type: 'lowpass', f: 2600 * r, f2: 350, q: 0.8, peak: 0.38, a: 0.015, d: 0.45 });
    burst(v, v.out, { t, f: 1100 * r, f2: 600, q: 1.2, peak: 0.22, a: 0.004, d: 0.1, buf: 'white' });
    tone(v, v.out, { f: 110 * r, f2: 68, t, peak: 0.16, a: 0.006, d: 0.16 });
    const n = 4 + ((Math.random() * 4) | 0);
    for (let i = 0; i < n; i++) { const f = rand(420, 950); tone(v, v.out, { f, f2: f * 1.7, glide: 0.04, t: t + rand(0.06, 0.55), peak: rand(0.025, 0.06), a: 0.003, d: 0.05 }); }
  },

  // A small whoosh of the mitten.
  swing(E, o) {
    const r = vary(0.08), v = begin(E, o, { peak: 0.2, dur: 0.35, wet: 0.05, pan: 0.18 });
    if (!v) return;
    const t = v.t, g = v.gain(0, v.out);
    envAHR(g.gain, t, 0.26, 0.05, 0.03, 0.14);
    const f = v.filter('bandpass', 550 * r, 1.1, g);
    f.frequency.setValueAtTime(550 * r, t); f.frequency.exponentialRampToValueAtTime(2100 * r, t + 0.07); f.frequency.exponentialRampToValueAtTime(700 * r, t + 0.22);
    v.noise(t, t + 0.26, f);
  },

  // Something lands a blow (a zombie on the player): a muffled thump.
  'attack-hit'(E, o) {
    const r = vary(), v = begin(E, o, { peak: 0.45, dur: 0.35, wet: 0.12 });
    if (!v) return;
    const t = v.t;
    tone(v, v.out, { f: 120 * r, f2: 55, glide: 0.1, t, peak: 0.3, a: 0.003, d: 0.16 });
    burst(v, v.out, { t, type: 'lowpass', f: 520 * r, q: 0.8, peak: 0.5, a: 0.002, d: 0.07 });
  },

  // You remembered something: a small rising three-note bell.
  unlock(E, o, S) {
    const v = begin(E, o, { bus: 'ui', peak: 0.25, dur: 2.4, wet: 0.5, prio: 4 });
    if (!v) return;
    const notes = pick([[74, 78, 81], [74, 76, 81], [69, 74, 78], [76, 78, 83]]);
    notes.forEach((m, i) => {
      const tt = v.t + i * 0.11 + rand(0, 0.01);
      bell(v, v.out, mtof(m), tt, 0.07, 1.6);
      piano(v, v.out, mtof(m - 12), tt, 0.03, 1.2);
    });
    if (S && S.duck) S.duck(1.6);
  },

  // You remembered a whole craft: a fuller chord arpeggio over a soft swell.
  group(E, o, S) {
    const v = begin(E, o, { bus: 'ui', peak: 0.35, dur: 4.2, wet: 0.55, prio: 4 });
    if (!v) return;
    [62, 66, 69, 74, 76, 78, 81, 86].forEach((m, i) => {
      const tt = v.t + i * 0.085 + rand(0, 0.008), last = i === 7;
      bell(v, v.out, mtof(m), tt, last ? 0.06 : 0.045, last ? 2.4 : 1.5);
      piano(v, v.out, mtof(m), tt, 0.04, 1.8);
    });
    pad(v, v.out, [50, 57, 62, 64].map(mtof), v.t, 0.022, 0.25, 0.9, 1.8, 1400);
    if (S && S.duck) S.duck(2.6);
  },

  // Crafting: a paper rustle and a bell.
  craft(E, o) {
    const v = begin(E, o, { bus: 'ui', peak: 0.3, dur: 1.8, wet: 0.4, prio: 2 });
    if (!v) return;
    const t = v.t;
    rustle(v, t, 5, 0.9, 0.2);
    burst(v, v.out, { t: t + 0.21, type: 'lowpass', f: 320, q: 0.7, peak: 0.35, a: 0.003, d: 0.05 });
    const m = pick([81, 83, 86]);
    bell(v, v.out, mtof(m), t + 0.24, 0.06, 1.3);
    piano(v, v.out, mtof(m - 12), t + 0.24, 0.03, 1.1);
  },

  // The player is hurt: a soft low thud and a short minor dyad.
  hurt(E, o) {
    const r = vary(), v = begin(E, o, { peak: 0.45, dur: 1.2, wet: 0.2, prio: 2 });
    if (!v) return;
    const t = v.t;
    tone(v, v.out, { f: 130 * r, f2: 62, glide: 0.12, t, peak: 0.32, a: 0.004, d: 0.2 });
    burst(v, v.out, { t, type: 'lowpass', f: 420, q: 0.7, peak: 0.5, a: 0.003, d: 0.08 });
    const [a, b] = pick([[59, 62], [64, 67], [66, 69]]);
    piano(v, v.out, mtof(a) * (1 - 0.003), t + 0.03, 0.05, 0.9);
    piano(v, v.out, mtof(b) * (1 + 0.003), t + 0.04, 0.04, 0.9);
  },

  // Losing the thread: slow descending notes while the world dims.
  death(E, o, S) {
    const v = begin(E, o, { bus: 'ui', peak: 0.3, dur: 7, wet: 0.65, prio: 5 });
    if (S && S.dimWorld) S.dimWorld(true);
    if (!v) return;
    const t = v.t;
    [78, 74, 71, 66, 62].forEach((m, i) => {
      const tt = t + 0.2 + i * 0.62 + rand(0, 0.03);
      piano(v, v.out, mtof(m), tt, 0.075 - i * 0.008, 3.2);
      if (i === 0 || i === 4) bell(v, v.out, mtof(m + 12), tt, 0.02, 2);
    });
    pad(v, v.out, [47, 54, 59, 62].map(mtof), t, 0.018, 1.2, 1.6, 3.2, 900);
  },

  // Waking up: a warm morning chord; the world comes back.
  wake(E, o, S) {
    if (S && S.dimWorld) S.dimWorld(false);
    const v = begin(E, o, { bus: 'ui', peak: 0.3, dur: 6, wet: 0.55, prio: 4 });
    if (!v) return;
    const t = v.t;
    pad(v, v.out, [50, 57, 62, 66, 69].map(mtof), t, 0.02, 0.9, 1.4, 2.6, 1500);
    [62, 69, 74, 78].forEach((m, i) => piano(v, v.out, mtof(m), t + 0.3 + i * 0.32 + rand(0, 0.02), 0.05, 2.6));
    bell(v, v.out, mtof(86), t + 1.7, 0.03, 2.2);
  },

  // ---- animals: gentle, slightly stylized calls
  'mob:sheep'(E, o) {
    const v = begin(E, o, { peak: 0.16, dur: 1.0, wet: 0.18 });
    if (!v) return;
    const dur = rand(0.55, 0.8), rate = rand(6.5, 8.5);
    call(v, v.t, {
      f0: rand(250, 320), dur, contour: [[0, 0.92], [0.08, 1.05], [dur * 0.7, 1.0], [dur, 0.88]],
      formants: [[750, 6, 1], [1200, 7, 0.6], [2500, 8, 0.25]], vib: [rate, 0.03], trem: [rate, 0.5],
      breath: 0.25, lp: [[0, 3200]], peak: 0.7, a: 0.04, r: 0.18,
    });
  },
  'mob:pig'(E, o) {
    const v = begin(E, o, { peak: 0.16, dur: 0.8, wet: 0.15 });
    if (!v) return;
    let t = v.t;
    const n = 2 + (Math.random() < 0.4 ? 1 : 0), base = rand(95, 135);
    for (let i = 0; i < n; i++) {
      const dur = rand(0.1, 0.17);
      call(v, t, {
        f0: base * rand(0.95, 1.08), dur, src: 'square', contour: [[0, 0.9], [0.03, 1.15], [dur, 0.85]],
        formants: [[450, 4, 1], [1150, 5, 0.55], [2500, 6, 0.18]], trem: [28, 0.6], breath: 0.5,
        lp: [[0, 2400]], peak: 0.55, a: 0.012, r: 0.05,
      });
      t += dur + rand(0.06, 0.12);
    }
  },
  'mob:cow'(E, o) {
    const v = begin(E, o, { peak: 0.18, dur: 1.7, wet: 0.2 });
    if (!v) return;
    const dur = rand(1.0, 1.4);
    call(v, v.t, {
      f0: rand(100, 125), dur, contour: [[0, 0.88], [0.25, 1.05], [dur * 0.6, 1.0], [dur, 0.8]],
      formants: [[600, 3, 1], [1000, 4, 0.5], [2300, 6, 0.1]], vib: [4.5, 0.012], breath: 0.15,
      lp: [[0, 350], [0.35, 1100], [dur, 520]], peak: 0.55, a: 0.12, r: 0.35,
    });
  },
  'mob:chicken'(E, o) {
    const v = begin(E, o, { peak: 0.12, dur: 1.0, wet: 0.12 });
    if (!v) return;
    let t = v.t;
    const n = 3 + ((Math.random() * 3) | 0), base = rand(380, 480);
    for (let i = 0; i < n; i++) {
      const dur = rand(0.05, 0.08);
      call(v, t, { f0: base * rand(0.95, 1.06), dur, src: 'square', contour: [[0, 1.1], [dur, 0.8]], formants: [[1000, 5, 1], [1700, 6, 0.5]], lp: [[0, 3500]], peak: 0.55, a: 0.006, r: 0.03 });
      t += dur + rand(0.05, 0.12);
    }
    if (Math.random() < 0.3) call(v, t + 0.05, { f0: base * 1.15, dur: 0.22, src: 'square', contour: [[0, 0.8], [0.08, 1.25], [0.22, 1.0]], formants: [[1100, 5, 1], [1800, 6, 0.5]], lp: [[0, 3500]], peak: 0.55, a: 0.01, r: 0.08 });
  },

  // ---- night things: eerie but soft
  'mob:zombie'(E, o) {
    const v = begin(E, o, { peak: 0.16, dur: 2.4, wet: 0.3 });
    if (!v) return;
    const dur = rand(1.4, 2.0);
    call(v, v.t, {
      f0: rand(65, 85), dur, contour: [[0, 0.9], [dur * 0.4, 1.08], [dur, 0.75]],
      formants: [[320, 5, 1], [720, 5, 0.6], [1150, 6, 0.25]], vib: [3, 0.04], trem: [rand(4, 6), 0.3],
      breath: 1.0, voiced: 0.5, lp: [[0, 900], [dur * 0.4, 1400], [dur, 700]], peak: 0.55, a: 0.35, r: 0.6,
    });
  },
  'mob:skeleton'(E, o) {
    const v = begin(E, o, { peak: 0.14, dur: 0.8, wet: 0.18 });
    if (!v) return;
    const t = v.t;
    for (const [from, to] of [[0, 0.18], [0.27, 0.46]]) {
      const n = 4 + ((Math.random() * 4) | 0);
      for (let i = 0; i < n; i++) {
        const tt = t + from + rand(0, to - from);
        burst(v, v.out, { t: tt, f: rand(1400, 3000), q: 4, peak: rand(0.9, 1.4), a: 0.001, d: rand(0.014, 0.03), buf: 'white' });
        if (Math.random() < 0.6) tone(v, v.out, { f: rand(800, 1300), t: tt, peak: 0.09, a: 0.001, d: 0.03 });
      }
    }
  },
  // The spider has no voice: only its legs. A quick dry skitter, a pause, a shorter one. Each run slows a
  // little as it ends, and it is quieter and higher than the skeleton's rattle.
  'mob:spider'(E, o) {
    const r = vary(0.08), v = begin(E, o, { peak: 0.07, dur: 0.8, wet: 0.08 });
    if (!v) return;
    let t = v.t;
    for (const n of [6 + ((Math.random() * 4) | 0), 3 + ((Math.random() * 3) | 0)]) {
      let gap = rand(0.016, 0.022);
      for (let i = 0; i < n; i++) {
        const a = rand(0.55, 1) * (1 - i / (n * 2.5));
        burst(v, v.out, { t, f: rand(3600, 6200) * r, q: 4, peak: 0.35 * a, a: 0.0006, d: rand(0.003, 0.006), buf: 'white' });
        if (Math.random() < 0.5) tone(v, v.out, { f: rand(1900, 2700) * r, t, peak: 0.014 * a, a: 0.0006, d: 0.006 });
        t += gap; gap *= rand(1.02, 1.18);
      }
      t += rand(0.07, 0.13);
    }
  },
  // A blot bursting: wet and soft. Its skin gives with a pop that opens upward, a smear of ink follows, and
  // the drops land round about. No bang and nothing low: everything goes through a highpass, and the noise
  // is band-passed, so there is no thump under it. (A blot is silent as it walks and as it swells.)
  'mob:burst'(E, o) {
    const r = vary(0.07), v = begin(E, o, { peak: 0.15, dur: 1.0, wet: 0.2, prio: 2 });
    if (!v) return;
    const t = v.t, out = v.filter('highpass', 220, 0.5, v.out);
    burst(v, out, { t, f: 520 * r, f2: 1500 * r, q: 2.6, peak: 0.5, a: 0.004, d: 0.05 });
    tone(v, out, { f: 300 * r, f2: 640 * r, glide: 0.035, t, peak: 0.11, a: 0.003, d: 0.05 });
    burst(v, out, { t: t + 0.03, f: 1100 * r, f2: 700 * r, q: 1.1, peak: 0.24, a: 0.012, d: 0.11 });
    const n = 7 + ((Math.random() * 5) | 0);
    for (let i = 0; i < n; i++) {
      const dt = 0.09 + Math.pow(Math.random(), 1.5) * 0.45, f = rand(750, 2300), a = rand(0.4, 1) * (1 - dt * 1.2);
      tone(v, out, { f, f2: f * rand(1.35, 1.7), glide: 0.03, t: t + dt, peak: 0.04 * a, a: 0.002, d: rand(0.03, 0.055) });
      burst(v, out, { t: t + dt, f: rand(2400, 4200), q: 2, peak: 0.12 * a, a: 0.001, d: 0.012, buf: 'white' });
    }
  },
  'mob:hurt'(E, o) {
    const r = vary(), v = begin(E, o, { peak: 0.35, dur: 0.35, wet: 0.12 });
    if (!v) return;
    const t = v.t;
    tone(v, v.out, { f: 170 * r, f2: 85, glide: 0.1, t, peak: 0.28, a: 0.003, d: 0.12 });
    burst(v, v.out, { t, type: 'lowpass', f: 650 * r, q: 0.7, peak: 0.45, a: 0.002, d: 0.06 });
    burst(v, v.out, { t: t + 0.01, f: 900 * r, q: 1, peak: 0.2, a: 0.01, d: 0.1 });
  },
  'mob:die'(E, o) {
    const v = begin(E, o, { peak: 0.3, dur: 0.9, wet: 0.25 });
    if (!v) return;
    const t = v.t;
    rustle(v, t, 8 + ((Math.random() * 5) | 0), 0.6, 0.45);
    burst(v, v.out, { t, type: 'lowpass', f: 1800, f2: 200, q: 0.8, peak: 0.3, a: 0.02, d: 0.35 });
  },

  // ---- bows
  arrow(E, o) {
    const r = vary(), v = begin(E, o, { peak: 0.25, dur: 0.5, wet: 0.12 });
    if (!v) return;
    const t = v.t, f0 = rand(180, 230), g = v.gain(0, v.out);
    env(g.gain, t, 0.13, 0.002, 0.32);
    const lp = v.filter('lowpass', 3200, 1.2, g); lp.frequency.setValueAtTime(3200, t); lp.frequency.exponentialRampToValueAtTime(500, t + 0.3);
    const s = v.osc('sawtooth', f0 * 1.12, t, t + 0.36, lp); s.frequency.setValueAtTime(f0 * 1.12, t); s.frequency.exponentialRampToValueAtTime(f0, t + 0.03);
    burst(v, v.out, { t, type: 'highpass', f: 3500, q: 0.7, peak: 0.25, a: 0.001, d: 0.012, buf: 'white' });
    burst(v, v.out, { t: t + 0.02, f: 2200 * r, f2: 700, q: 1.2, peak: 0.28, a: 0.02, d: 0.22 });
  },
  'arrow-hit'(E, o) {
    const r = vary(), v = begin(E, o, { peak: 0.3, dur: 0.25, wet: 0.1 });
    if (!v) return;
    const t = v.t;
    tone(v, v.out, { f: rand(620, 760), t, peak: 0.12, a: 0.001, d: 0.05 });
    burst(v, v.out, { t, f: 1300 * r, q: 4, peak: 0.9, a: 0.001, d: 0.03 });
    tone(v, v.out, { f: 170 * r, f2: 120, t, peak: 0.2, a: 0.002, d: 0.07 });
  },

  // ---- paper and pencil
  'ui:click'(E, o) {
    const r = vary(0.08), v = begin(E, o, { bus: 'ui', peak: 0.1, dur: 0.08, wet: 0.04, jitter: 0.002 });
    if (!v) return;
    burst(v, v.out, { t: v.t, f: 3200 * r, q: 2.5, peak: 0.65, a: 0.001, d: 0.018, buf: 'white' });
    tone(v, v.out, { f: 1700 * r, t: v.t, peak: 0.02, a: 0.001, d: 0.012 });
  },
  'ui:open'(E, o) {
    const r = vary(0.08), v = begin(E, o, { bus: 'ui', peak: 0.14, dur: 0.45, wet: 0.08, jitter: 0.002 });
    if (!v) return;
    burst(v, v.out, { t: v.t, f: 1400 * r, f2: 4200 * r, q: 0.9, peak: 0.5, a: 0.06, d: 0.2 });
    rustle(v, v.t + 0.03, 3, 0.4, 0.18, 2500, 5000);
  },
  'ui:close'(E, o) {
    const r = vary(0.08), v = begin(E, o, { bus: 'ui', peak: 0.14, dur: 0.4, wet: 0.08, jitter: 0.002 });
    if (!v) return;
    burst(v, v.out, { t: v.t, f: 3800 * r, f2: 1300 * r, q: 0.9, peak: 0.45, a: 0.03, d: 0.16 });
    burst(v, v.out, { t: v.t + 0.15, type: 'lowpass', f: 420, q: 0.7, peak: 0.12, a: 0.002, d: 0.035 });
  },
  'note:write'(E, o) {
    const v = begin(E, o, { bus: 'ui', peak: 0.12, dur: 1.3, wet: 0.08 });
    if (!v) return;
    let t = v.t;
    const n = 5 + ((Math.random() * 4) | 0);
    for (let i = 0; i < n; i++) {
      const len = rand(0.05, 0.14), f = rand(3200, 5200);
      burst(v, v.out, { t, f, f2: f * rand(0.85, 1.15), q: 2.2, peak: rand(0.45, 0.75), a: 0.012, d: len, buf: 'white' });
      t += len + rand(0.02, 0.07);
    }
  },
  // ---- the grey office (story mode): its one-shots live in office-sfx.js
  ...OFFICE_SOUNDS,

  // Light at the blinds: birds start outside the window behind you, one, then a few, then more.
  'story:birds'(E, o) {
    const at = o.at != null ? o.at : E.ctx.currentTime + (o.delay || 0) + 0.05;
    const lvl = o.volume != null ? Number(o.volume) : 1;
    [0.2, 1.5, 2.4, 3.1, 3.8, 4.4, 5.3, 6.0, 6.9, 8.1].forEach((dt, k) => {
      muffledBird(E, at + dt + rand(-0.08, 0.08), lvl * (0.55 + 0.05 * k), { cutoff: 2200 + k * 120 });
    });
  },

  // A tick on the story's crayon notebook: two waxy strokes (the short one down, the long one up), lower
  // and grainier than the pencil, then one small bell, because doing it was the point.
  'story:tick'(E, o, S) {
    const r = vary(0.06), v = begin(E, o, { bus: 'ui', peak: 0.22, dur: 2, wet: 0.35, prio: 4 });
    if (!v) return;
    const t = v.t;
    const stroke = (t0, len, f0, f1, peak) => {
      burst(v, v.out, { t: t0, f: f0 * r, f2: f1 * r, q: 1.3, peak, a: 0.014, d: len });
      for (let tt = t0; tt < t0 + len; tt += rand(0.014, 0.022)) {
        burst(v, v.out, { t: tt, f: rand(800, 1700) * r, q: 3, peak: peak * rand(0.25, 0.5), a: 0.001, d: 0.012 });
      }
    };
    stroke(t, 0.07, 1500, 1050, 0.5);
    stroke(t + 0.1, 0.17, 1050, 1900, 0.55);
    const m = pick([81, 83, 86]);
    bell(v, v.out, mtof(m), t + 0.3, 0.055, 1.4);
    piano(v, v.out, mtof(m - 12), t + 0.3, 0.022, 1.0);
    if (S && S.duck) S.duck(1.2);
  },
};
