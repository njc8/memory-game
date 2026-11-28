// Pitch and composition for Lantern Hour. Pure JS (no Web Audio), unit-tested in node.
// Everything sits in D major; the build notes and chimes use its pentatonic so they never clash with
// whatever the music is playing.

export const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
export const PENTA = [0, 2, 4, 7, 9];       // D E F# A B
export const KEY = 50;                        // D3
export const D_MAJOR = new Set([2, 4, 6, 7, 9, 11, 1]);   // pitch classes of D major

// The note a placed block sings: one pentatonic step per block above the sea, D3 at sea level
// (the prototype's noteForY), dipping to D2 in caves and topping out at E6 on tall towers.
export function noteForY(y, sea = 26) {
  const i = Math.max(-5, Math.min(16, Math.floor(y) - sea));
  const oct = Math.floor(i / 5), deg = ((i % 5) + 5) % 5;
  return KEY + 12 * oct + PENTA[deg];
}

// ---------------------------------------------------------------- music
// A score is a list of events with times in seconds from its start:
//   {t, kind: 'note' (soft piano) | 'bell' | 'pad', midi | chord: [midi], vel, dur | attack/hold/release, pan}

export const DAY_CHORDS = [[50, 54, 57, 62], [47, 50, 54, 59], [43, 47, 50, 55], [45, 50, 52, 57]];    // D, Bm, G, Asus4 (prototype)
export const NIGHT_CHORDS = [[47, 50, 54, 59], [43, 47, 50, 55], [40, 43, 47, 52], [45, 50, 52, 57]];  // Bm, G, Em, Asus4

// The lantern motif: the theme the dusk piece is built on, and that day and night phrases sometimes quote.
// [midi, beats], two bars of 4/4: F#5 E5 D5 A4 | B4 D5 E5. The answer comes home: F#5 E5 D5 B4 | A4 B4 D5.
export const MOTIF = [[78, 1.5], [76, 0.5], [74, 1], [69, 1], [71, 1.5], [74, 0.5], [76, 2]];
export const MOTIF_ANSWER = [[78, 1.5], [76, 0.5], [74, 1], [71, 1], [69, 1.5], [71, 0.5], [74, 2]];
export const MOTIF_HEAD = MOTIF.slice(0, 4).map(n => n[0]);    // 78 76 74 69

const between = rng => (a, b) => a + rng() * (b - a);
const intIn = (rng, a, b) => a + Math.floor(rng() * (b - a + 1));
const byTime = (a, b) => a.t - b.t;

// A sparse daytime phrase (the prototype's): a pad swell, a low note, two to four high notes.
export function dayPhrase(i, rng = Math.random) {
  const r = between(rng), ch = DAY_CHORDS[((i % 4) + 4) % 4], ev = [];
  ev.push({ t: 0, kind: 'pad', chord: ch.slice(0, 3), vel: 0.011, attack: 2.5, hold: 3.5, release: 4 });
  ev.push({ t: 0, kind: 'note', midi: ch[0] - 12, vel: 0.09, dur: 5, pan: -0.1 });
  let t = r(0.7, 1.3);
  if (rng() < 0.2) {
    for (const [m, b] of MOTIF.slice(0, 4)) { ev.push({ t, kind: 'note', midi: m, vel: 0.06, dur: 3.4, pan: r(-0.3, 0.3) }); t += b * 0.75; }
  } else {
    const n = intIn(rng, 2, 4);
    for (let k = 0; k < n; k++) {
      ev.push({ t, kind: 'note', midi: ch[1 + Math.floor(rng() * 3)] + 12 + (rng() < 0.3 ? 12 : 0), vel: 0.065, dur: 3.4, pan: r(-0.3, 0.3) });
      t += r(0.45, 1.25);
    }
  }
  return ev.sort(byTime);
}

// Night: quieter, lower, slower; sometimes the motif, an octave down and unhurried.
export function nightPhrase(i, rng = Math.random) {
  const r = between(rng), ch = NIGHT_CHORDS[((i % 4) + 4) % 4], ev = [];
  ev.push({ t: 0, kind: 'pad', chord: ch.slice(0, 3), vel: 0.008, attack: 3.5, hold: 3, release: 5 });
  ev.push({ t: 0, kind: 'note', midi: ch[0] - 12, vel: 0.06, dur: 6, pan: -0.1 });
  let t = r(1.2, 2);
  if (rng() < 0.25) {
    for (const [m, b] of MOTIF.slice(0, 4)) { ev.push({ t, kind: 'note', midi: m - 12, vel: 0.045, dur: 4, pan: r(-0.25, 0.25) }); t += b * 1.0; }
  } else {
    const n = intIn(rng, 1, 3);
    for (let k = 0; k < n; k++) {
      ev.push({ t, kind: 'note', midi: ch[1 + Math.floor(rng() * 3)] + 12, vel: 0.045, dur: 4, pan: r(-0.25, 0.25) });
      t += r(0.9, 1.8);
    }
  }
  return ev.sort(byTime);
}

// Dawn: a bright rising arpeggio over a soft swell.
export function dawnArpeggio(rng = Math.random) {
  const r = between(rng), ev = [{ t: 0, kind: 'pad', chord: [50, 57, 62, 66], vel: 0.012, attack: 1, hold: 2, release: 3.5 }];
  [62, 66, 69, 74, 78, 81, 86].forEach((m, k) => {
    const t = 0.3 + k * 0.13 + r(0, 0.01);
    ev.push({ t, kind: 'bell', midi: m, vel: 0.045, dur: 2.2, pan: -0.4 + k * 0.12 });
    ev.push({ t, kind: 'note', midi: m, vel: 0.04, dur: 2.5, pan: -0.4 + k * 0.12 });
  });
  ev.push({ t: 1.4, kind: 'bell', midi: 88, vel: 0.035, dur: 2.4, pan: 0.3 });
  ev.push({ t: 1.75, kind: 'bell', midi: 86, vel: 0.04, dur: 4, pan: 0.2 });
  ev.push({ t: 1.75, kind: 'note', midi: 74, vel: 0.05, dur: 4, pan: 0 });
  return ev.sort(byTime);
}

// The dusk piece: "the music always seemed to start right as the sun went down".
// About a minute at 75 bpm: intro | A (the motif) | A' (broken chords, bells) | B (a turn away) |
// A'' (the motif, fullest, slowing at the end) | coda (the motif's first notes, alone).
const CH = {
  D: { pad: [50, 57, 62, 66], bass: 38 }, Bm: { pad: [47, 54, 59, 62], bass: 35 }, Em7: { pad: [52, 55, 59, 62], bass: 40 },
  Gmaj7: { pad: [55, 59, 62, 66], bass: 43 }, Asus4: { pad: [57, 62, 64], bass: 45 }, A: { pad: [57, 61, 64], bass: 45 },
  Fsm: { pad: [54, 57, 61], bass: 42 }, Dadd9: { pad: [50, 57, 64, 66], bass: 38 },
};
const A_CHORDS = [[[0, 'D']], [[0, 'Bm'], [2, 'Em7']], [[0, 'Gmaj7']], [[0, 'Asus4'], [2, 'D']]];
const B_CHORDS = [[[0, 'Gmaj7']], [[0, 'A']], [[0, 'Fsm']], [[0, 'Bm'], [2, 'Asus4']]];
const B_MELODY = [[83, 2], [81, 1], [78, 1], [76, 2], [81, 1], [76, 1], [78, 2], [76, 1], [73, 1], [74, 2], [76, 2]];

export const DUSK_BEAT = 0.8;
// Bar tempo factors: bars 0..15 steady, 16 slows, 17-18 (coda) slower still.
const BAR_STRETCH = i => (i === 16 ? 1.2 : i >= 17 ? 1.3 : 1);

export function duskScore(rng = Math.random) {
  const r = between(rng), ev = [];
  const barStart = [0];
  for (let i = 0; i < 19; i++) barStart.push(barStart[i] + 4 * DUSK_BEAT * BAR_STRETCH(i));
  const T = (bar, beat) => barStart[bar] + beat * DUSK_BEAT * BAR_STRETCH(bar) + r(-0.012, 0.012);
  const V = v => v * r(0.9, 1.1);
  const add = e => { e.t = Math.max(0, e.t); ev.push(e); };

  // Chords for a 4-bar section: pad, bass, and (optionally) broken-chord eighths.
  const harmony = (first, plan, { padVel = 0.009, bassVel = 0.07, broken = 0 } = {}) => {
    plan.forEach((bar, bi) => bar.forEach(([beat, name], ci) => {
      const c = CH[name], span = (ci + 1 < bar.length ? bar[ci + 1][0] : 4) - beat, b = first + bi;
      const secs = span * DUSK_BEAT * BAR_STRETCH(b);
      add({ t: T(b, beat), kind: 'pad', chord: c.pad, vel: padVel, attack: 0.6, hold: Math.max(0.2, secs - 0.4), release: 2.2 });
      add({ t: T(b, beat), kind: 'note', midi: c.bass, vel: V(bassVel), dur: 4, pan: -0.15 });
      if (broken) {
        const arp = [c.bass + 12, c.pad[1], c.pad[2], c.pad[c.pad.length - 1], c.pad[2], c.pad[1]];
        for (let k = 0; k < span * 2; k++) add({ t: T(b, beat + k * 0.5), kind: 'note', midi: arp[k % arp.length], vel: V(broken), dur: 1.6, pan: -0.25 });
      }
    }));
  };
  // A melody line from bar `first`; long notes may be doubled by a bell an octave up.
  const melody = (first, notes, { vel = 0.07, bells = 0, octave = 0, lastDur = 0 } = {}) => {
    let beat = 0;
    notes.forEach(([m, len], k) => {
      const bar = first + Math.floor(beat / 4), t = T(bar, beat % 4), last = k === notes.length - 1;
      add({ t, kind: 'note', midi: m + octave, vel: V(vel), dur: last && lastDur ? lastDur : Math.max(1.6, len * DUSK_BEAT * 2.2), pan: r(-0.05, 0.2) });
      if (bells && len >= 1.5) add({ t, kind: 'bell', midi: m + 12 + octave, vel: V(bells), dur: 2.4, pan: 0.25 });
      beat += len;
    });
  };
  const theme = MOTIF.concat(MOTIF_ANSWER);

  // Intro: one bar of open D, two high glints.
  add({ t: 0, kind: 'pad', chord: CH.Dadd9.pad, vel: 0.01, attack: 1.6, hold: 1.4, release: 2.4 });
  add({ t: 0.2, kind: 'note', midi: 38, vel: 0.07, dur: 5, pan: -0.15 });
  add({ t: T(0, 1.5), kind: 'bell', midi: 93, vel: 0.022, dur: 2.6, pan: 0.4 });
  add({ t: T(0, 3), kind: 'bell', midi: 90, vel: 0.02, dur: 2.6, pan: -0.3 });
  // A: the motif, plainly.
  harmony(1, A_CHORDS);
  melody(1, theme, { vel: 0.07 });
  // A': broken chords underneath, bells on the long notes.
  harmony(5, A_CHORDS, { broken: 0.03 });
  melody(5, theme, { vel: 0.075, bells: 0.022 });
  // B: a turn away and back.
  harmony(9, B_CHORDS, { padVel: 0.01, broken: 0.03 });
  melody(9, B_MELODY, { vel: 0.07, bells: 0.02 });
  // A'': the motif at its fullest, slowing into the last note.
  harmony(13, A_CHORDS, { padVel: 0.011, bassVel: 0.08, broken: 0.034 });
  melody(13, theme, { vel: 0.085, bells: 0.028, lastDur: 6 });
  add({ t: T(16, 2), kind: 'bell', midi: 86, vel: 0.03, dur: 4, pan: 0.2 });
  // Coda: the motif's first four notes, alone and soft, over a fading open D.
  add({ t: T(17, 0), kind: 'pad', chord: CH.Dadd9.pad, vel: 0.009, attack: 1.5, hold: 3, release: 5 });
  add({ t: T(17, 0), kind: 'note', midi: 38, vel: 0.06, dur: 6, pan: -0.15 });
  let beat = 0;
  for (const [m, len] of MOTIF.slice(0, 4)) { add({ t: T(17, beat), kind: 'note', midi: m, vel: V(0.042), dur: 3.6, pan: 0.1 }); beat += len; }
  add({ t: T(18, 0.5), kind: 'bell', midi: 86, vel: 0.022, dur: 4, pan: 0.25 });

  ev.sort(byTime);
  const end = Math.max(...ev.map(e => e.t + (e.kind === 'pad' ? e.attack + e.hold + e.release : e.dur)));
  return { events: ev, length: barStart[19], end };
}

// ---------------------------------------------------------------- the first colour (story mode)
// The Memory Game's own tune: the first sound in the grey office that is not a keyboard (docs/STORY.md).
// A small lullaby in 3/4, D major, at 83 bpm, played like a music box: soft piano with bells an octave up.
// Its hook is the rising A4 D5 F#5, the window opening. The phrase asks a question (it stops on A4 over G);
// the answer climbs to A5 and comes home to D5.
//   soft (the window first appears): one bar of swell, the question, and it rings out unanswered
//   full (the ending): intro | question + answer | a turn to G and B minor | question + answer at their
//        fullest, slowing into the last D | the hook alone, high and quiet
// [midi, beats]; each phrase is four bars of three beats.
export const FIRST_BEAT = 0.72;
export const FIRST_HOOK = [69, 74, 78];                                                    // A4 D5 F#5
export const FIRST_QUESTION = [[69, 1], [74, 1], [78, 1], [76, 2], [74, 1], [71, 1], [74, 1], [69, 1], [69, 3]];
export const FIRST_ANSWER = [[69, 1], [74, 1], [78, 1], [81, 2], [79, 1], [78, 1], [76, 2], [74, 3]];
export const FIRST_TURN = [[71, 1], [74, 1], [79, 1], [78, 2], [76, 1], [74, 1], [76, 1], [78, 1], [76, 3]];
// One chord per bar (pad voicing, bass).
const FC = {
  D: { pad: [62, 66, 69], bass: 38 }, A: { pad: [61, 64, 69], bass: 45 }, Bm7: { pad: [62, 66, 69, 57], bass: 35 },
  Gadd9: { pad: [59, 62, 69], bass: 43 }, Asus: { pad: [62, 64, 69], bass: 45 }, G: { pad: [59, 62, 67], bass: 43 },
  DF: { pad: [62, 66, 69], bass: 42 }, Bm: { pad: [59, 62, 66], bass: 35 }, Dadd9: { pad: [62, 64, 66, 69], bass: 38 },
};
const Q_CHORDS = ['D', 'A', 'Bm7', 'Gadd9'];
const A_CHORDS2 = ['D', 'A', 'Asus', 'D'];
const T_CHORDS = ['G', 'DF', 'Bm', 'A'];

export function firstColourScore({ full = false } = {}, rng = Math.random) {
  const r = between(rng), ev = [], B = FIRST_BEAT;
  const bars = full ? 22 : 6;
  // bar tempo: full slows over its last phrase and the coda
  const stretch = i => (!full ? 1 : i === 18 ? 1.08 : i === 19 ? 1.2 : i >= 20 ? 1.3 : 1);
  const barStart = [0];
  for (let i = 0; i < bars; i++) barStart.push(barStart[i] + 3 * B * stretch(i));
  const T = (bar, beat) => barStart[bar] + beat * B * stretch(bar) + r(-0.01, 0.01);
  const V = v => v * r(0.92, 1.08);
  const add = e => { e.t = Math.max(0, e.t); ev.push(e); };

  // a phrase's chords: pad, bass on the downbeat, and (optionally) a broken chord in quavers
  const harmony = (first, names, { padVel = 0.009, bassVel = 0.065, broken = 0 } = {}) => names.forEach((name, i) => {
    const c = FC[name], b = first + i, secs = 3 * B * stretch(b);
    add({ t: T(b, 0), kind: 'pad', chord: c.pad, vel: padVel, attack: 0.5, hold: Math.max(0.2, secs - 0.3), release: 2 });
    add({ t: T(b, 0), kind: 'note', midi: c.bass, vel: V(bassVel), dur: 3.6, pan: -0.15 });
    if (broken) {
      const arp = [c.bass + 12, c.pad[0], c.pad[1], c.pad[2], c.pad[1], c.pad[0]];
      for (let k = 1; k < 6; k++) add({ t: T(b, k * 0.5), kind: 'note', midi: arp[k], vel: V(broken), dur: 1.5, pan: -0.25 });
    }
  });
  // a melody from bar `first`: the piano carries it, bells an octave up on the notes that last
  const melody = (first, notes, { vel = 0.07, bells = 0.02, bellAll = false, lastDur = 0 } = {}) => {
    let beat = 0;
    notes.forEach(([m, len], k) => {
      const bar = first + Math.floor(beat / 3), t = T(bar, beat % 3), last = k === notes.length - 1;
      add({ t, kind: 'note', midi: m, vel: V(vel), dur: last && lastDur ? lastDur : Math.max(1.6, len * B * 2.4), pan: r(-0.05, 0.15) });
      if (bells && (bellAll || len >= 2 || k < 3)) add({ t, kind: 'bell', midi: m + 12, vel: V(bells), dur: 2.2 + len * 0.4, pan: 0.25 });
      beat += len;
    });
  };

  if (!full) {
    // one bar of swell with a glint, then the question; it rings out on G, unanswered
    add({ t: 0, kind: 'pad', chord: FC.Dadd9.pad, vel: 0.008, attack: 1.4, hold: 0.6, release: 2 });
    add({ t: T(0, 1.5), kind: 'bell', midi: 93, vel: 0.02, dur: 2.6, pan: 0.35 });
    harmony(1, Q_CHORDS, { padVel: 0.008, bassVel: 0.055 });
    melody(1, FIRST_QUESTION, { vel: 0.062, bells: 0.022, lastDur: 4.5 });
    add({ t: T(5, 0), kind: 'pad', chord: FC.Gadd9.pad, vel: 0.007, attack: 0.3, hold: 1.2, release: 3.2 });
    add({ t: T(5, 1), kind: 'bell', midi: 88, vel: 0.016, dur: 3.2, pan: 0.3 });
  } else {
    // intro: an open D swelling, the hook high and slow in bells
    add({ t: 0, kind: 'pad', chord: FC.Dadd9.pad, vel: 0.01, attack: 1.8, hold: 2, release: 2.4 });
    add({ t: 0.15, kind: 'note', midi: 38, vel: 0.06, dur: 5, pan: -0.15 });
    FIRST_HOOK.forEach((m, k) => add({ t: T(0, 0.6 + k * 1.1), kind: 'bell', midi: m + 12, vel: 0.02, dur: 3, pan: 0.3 - k * 0.2 }));
    // the question and its answer, plainly
    harmony(2, Q_CHORDS);
    melody(2, FIRST_QUESTION, { vel: 0.068 });
    harmony(6, A_CHORDS2);
    melody(6, FIRST_ANSWER, { vel: 0.07 });
    // the turn: G, D over F#, B minor, A, with a broken chord underneath
    harmony(10, T_CHORDS, { padVel: 0.01, broken: 0.028 });
    melody(10, FIRST_TURN, { vel: 0.07, bells: 0.024 });
    // the question and the answer at their fullest, slowing into the last D
    harmony(14, Q_CHORDS, { padVel: 0.011, bassVel: 0.075, broken: 0.03 });
    melody(14, FIRST_QUESTION, { vel: 0.08, bells: 0.03, bellAll: true });
    harmony(18, A_CHORDS2, { padVel: 0.011, bassVel: 0.08, broken: 0.032 });
    melody(18, FIRST_ANSWER, { vel: 0.085, bells: 0.03, bellAll: true, lastDur: 6 });
    // coda: the hook alone, an octave up and quiet, over an open D that fades
    add({ t: T(20, 1.5), kind: 'pad', chord: FC.Dadd9.pad, vel: 0.009, attack: 1.2, hold: 3, release: 5 });
    add({ t: T(20, 1.5), kind: 'note', midi: 38, vel: 0.05, dur: 6, pan: -0.15 });
    FIRST_HOOK.forEach((m, k) => {
      add({ t: T(21, k), kind: 'note', midi: m + 12, vel: V(0.04), dur: 3.4, pan: 0.1 });
      add({ t: T(21, k), kind: 'bell', midi: m + 24, vel: 0.016, dur: 3, pan: 0.3 });
    });
  }

  ev.sort(byTime);
  const end = Math.max(...ev.map(e => e.t + (e.kind === 'pad' ? e.attack + e.hold + e.release : e.dur)));
  return { events: ev, length: barStart[bars], end };
}

// The hook alone, on soft bells: the window calling again (each later time it opens).
export function windowHook(rng = Math.random) {
  const r = between(rng);
  const ev = [{ t: 0, kind: 'pad', chord: FC.Dadd9.pad, vel: 0.006, attack: 0.9, hold: 0.8, release: 2.4 }];
  FIRST_HOOK.forEach((m, k) => {
    const t = 0.25 + k * FIRST_BEAT * 0.9 + r(-0.01, 0.01);
    ev.push({ t, kind: 'bell', midi: m + 12, vel: 0.024 - k * 0.002, dur: 2.6, pan: 0.2 - k * 0.15 });
    ev.push({ t, kind: 'note', midi: m, vel: 0.035, dur: 2.4, pan: 0 });
  });
  return ev.sort(byTime);
}
