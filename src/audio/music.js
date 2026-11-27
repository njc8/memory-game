// Generative music shaped around the day (scores come from theory.js; this file schedules and plays them).
//
//   day    sparse light phrases in sections of two to four, then real silence (half a minute or more)
//   dusk   the dusk piece, built on the lantern motif, starting as the sun goes down and carrying on
//          into the first part of the night
//   night  quieter, lower, slower phrases with long silences; the motif sometimes returns an octave down
//   dawn   a bright arpeggio and a burst of birds (ambience.dawnChorus)
//
// Notes are queued with their exact AudioContext times and turned into voices a quarter second ahead
// (update() runs every frame), so long pieces never create hundreds of nodes up front.
import { piano, bell, pad, rand } from './engine.js';
import { mtof, dayPhrase, nightPhrase, dawnArpeggio, duskScore } from './theory.js';

const LOOKAHEAD = 0.3;
const BASE_LEVEL = 0.85;

export function createMusic(E, game, S, amb) {
  const ctx = E.ctx, bus = E.buses.music;
  const q = [];                                  // {t, ev}, sorted by t
  const st = { phase: null, nextAt: 0, left: 0, chord: 0, piece: null, pieceEnd: 0, level: -1, cutoff: -1, wasDimmed: false, counts: { day: 0, night: 0, dusk: 0, dawn: 0 } };

  function schedule(events, t0) {
    for (const ev of events) q.push({ t: t0 + ev.t, ev });
    q.sort((a, b) => a.t - b.t);
  }

  function render(ev, t) {
    if (ev.kind === 'pad') {
      const len = ev.attack + ev.hold + ev.release;
      const v = E.voice({ bus: 'music', at: t, peak: ev.vel * ev.chord.length * 2, dur: len + 0.1, pan: 0, wet: 0.6 });
      if (v) pad(v, v.out, ev.chord.map(mtof), t, ev.vel, ev.attack, ev.hold, ev.release, 850);
      return;
    }
    const v = E.voice({ bus: 'music', at: t, peak: ev.vel * (ev.kind === 'bell' ? 1.4 : 1.5), dur: ev.dur + 0.1, pan: ev.pan || 0, wet: ev.kind === 'bell' ? 0.75 : 0.7 });
    if (!v) return;
    if (ev.kind === 'bell') bell(v, v.out, mtof(ev.midi), t, ev.vel, ev.dur);
    else piano(v, v.out, mtof(ev.midi), t, ev.vel, ev.dur);
  }

  function startPiece(name, t0) {
    q.length = 0;                                 // whatever was still pending gives way to the piece
    if (name === 'dusk') {
      const s = duskScore();
      schedule(s.events, t0);
      st.piece = 'dusk'; st.pieceEnd = t0 + s.length;
    } else if (name === 'dawn') {
      schedule(dawnArpeggio(), t0);
      st.piece = 'dawn'; st.pieceEnd = t0 + 4;
      if (amb) amb.dawnChorus(14);
    }
    st.counts[name]++;
  }

  function onPhase(phase, prev, now) {
    if (prev === null) { st.nextAt = now + rand(3, 7); st.left = 0; return; }   // first look: a phrase soon
    if (phase === 'dusk') { startPiece('dusk', now + 1.2); st.left = 0; st.nextAt = st.pieceEnd + rand(25, 45); }
    else if (phase === 'night') { st.left = 0; st.nextAt = Math.max(st.nextAt, now + rand(20, 40)); }
    else if (phase === 'dawn') { startPiece('dawn', now + 0.6); st.left = 0; st.nextAt = st.pieceEnd + rand(25, 45); }
  }

  function setLevels(now) {
    const night = S.night || 0;
    const level = BASE_LEVEL * (1 - 0.35 * night) * (S.dimmed ? 0.3 : 1);
    const cutoff = 6000 * (1 - night) + 1800 * night;
    if (Math.abs(level - st.level) > 0.005) { st.level = level; E.setBus('music', level, S.dimmed ? 0.9 : 0.6); }
    if (Math.abs(cutoff - st.cutoff) > 20) { st.cutoff = cutoff; bus.tone.frequency.setTargetAtTime(cutoff, now, 0.8); }
  }

  const api = {
    state: st,
    get queued() { return q.length; },
    startPiece(name, t0 = ctx.currentTime + 0.1) { startPiece(name, t0); },

    update() {
      const now = ctx.currentTime;
      const phase = game.time && game.time.phase ? game.time.phase() : 'day';
      if (phase !== st.phase) { const prev = st.phase; st.phase = phase; onPhase(phase, prev, now); }
      setLevels(now);

      // Losing the thread stops the music; waking brings it back after a while.
      if (S.dimmed) {
        if (!st.wasDimmed) { st.wasDimmed = true; q.length = 0; st.piece = null; st.pieceEnd = 0; }
        return;
      }
      if (st.wasDimmed) { st.wasDimmed = false; st.left = 0; st.nextAt = now + rand(8, 14); }

      while (q.length && q[0].t < now + LOOKAHEAD) {
        const { t, ev } = q.shift();
        if (t < now - 0.15) continue;            // stale (the tab was hidden): skip rather than pile up
        render(ev, Math.max(t, now + 0.005));
      }

      if (now < st.pieceEnd || now < st.nextAt) return;
      st.piece = null;
      const night = phase === 'night' || phase === 'dusk';
      if (st.left <= 0) st.left = night ? 1 + ((Math.random() * 3) | 0) : 2 + ((Math.random() * 3) | 0);
      schedule(night ? nightPhrase(st.chord++) : dayPhrase(st.chord++), now + 0.1);
      st.counts[night ? 'night' : 'day']++;
      st.left--;
      st.nextAt = now + (night ? rand(11, 17) : rand(8, 13));
      if (st.left <= 0) st.nextAt += night ? rand(45, 100) : rand(30, 70);
    },
  };
  return api;
}
