// The grey office's sound (story mode): what you hear at the desk instead of the island.
//
//   room tone   the building's air: a low rumble and a faint hiss, and the computer's fan under the desk
//   outside     through the closed window behind you, as the office stops being grey: a bird now and then
//               once the light has come through the blinds (stage 2 on), crickets while the lamp is out
//               (the night), birds again when the morning comes through the blinds (chapter 5)
//
// Your own keys and clicks are one-shots the desktop plays (sfx.js 'office:key', 'office:click'); the
// story plays 'story:birds' (the birds starting) and the Memory Game's tune (music.js) itself.
// The level is S.office (audio.js): 1 in the office, 0 in the island, falling as the walls peel away.
// Loops are persistent nodes (counted in E.stats); calls are quiet one-shot voices on the 'amb' bus.
import { tone, envAHR, rand, clamp } from './engine.js';

// A bird call heard through glass: the island's shapes (ambience.js), dulled and close together.
export function muffledBird(E, t, lvl, { pan = rand(-0.35, 0.35), cutoff = 2400, bus = 'amb' } = {}) {
  const v = E.voice({ bus, at: t, peak: 0.04 * lvl, dur: 1.2, pan, wet: 0.35 });
  if (!v) return null;
  const lp = v.filter('lowpass', cutoff, 0.6, v.out);
  const g = 0.028 * lvl, kind = Math.random();
  if (kind < 0.45) {
    const base = rand(2500, 3800), n = 2 + ((Math.random() * 3) | 0);
    for (let k = 0; k < n; k++) { const s = t + k * rand(0.1, 0.15), f = base * rand(0.92, 1.08); tone(v, lp, { f, f2: f * 1.3, glide: 0.05, t: s, peak: g, a: 0.01, d: 0.07 }); }
  } else if (kind < 0.8) {
    const f = rand(1900, 2500);
    tone(v, lp, { f, f2: f * 1.25, glide: 0.16, t, peak: g * 1.1, a: 0.03, d: 0.16 });
    tone(v, lp, { f: f * 1.3, f2: f * 1.06, glide: 0.24, t: t + 0.27, peak: g, a: 0.03, d: 0.24 });
  } else {
    const gg = v.gain(0, lp); envAHR(gg.gain, t, g, 0.04, 0.24, 0.12);
    const o = v.osc('sine', rand(2500, 3100), t, t + 0.45, gg);
    v.osc('sine', rand(18, 26), t, t + 0.45, v.gain(rand(180, 300), o.frequency));
  }
  return v;
}

function muffledCricket(E, t, lvl, f, pan) {
  const v = E.voice({ bus: 'amb', at: t, peak: 0.012 * lvl, dur: 0.25, pan, wet: 0.3 });
  if (!v) return;
  const lp = v.filter('lowpass', 3400, 0.6, v.out);
  for (let k = 0; k < 3; k++) tone(v, lp, { f, t: t + k * 0.05, peak: 0.006 * lvl, a: 0.008, d: 0.03 });
}

export function createOfficeSound(E, game, S) {
  const ctx = E.ctx, P = E.persist, bus = E.buses.amb;
  const loop = (buf, rate = 1) => {
    const s = P(ctx.createBufferSource()); s.buffer = E.buffers[buf]; s.loop = true; s.playbackRate.value = rate;
    s.start(ctx.currentTime, Math.random() * s.buffer.duration);
    return s;
  };
  const gain = v => { const g = P(ctx.createGain()); g.gain.value = v; return g; };
  const filt = (type, f, q) => { const b = P(ctx.createBiquadFilter()); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
  const lfo = (rate, depth, param) => { const o = P(ctx.createOscillator()); o.frequency.value = rate; const g = gain(depth); o.connect(g); g.connect(param); o.start(); return o; };

  // the room: everything below goes through one level, so the office comes and goes as one
  const room = gain(0);
  room.connect(bus.dry);
  // the building's air: a low rumble and a faint hiss
  const airLp = filt('lowpass', 210, 0.5), air = gain(0.07);
  loop('brown').connect(airLp); airLp.connect(air); air.connect(room);
  lfo(0.05, 0.02, air.gain);
  const hissBp = filt('bandpass', 1100, 0.45), hiss = gain(0.0045);
  loop('pink', 0.95).connect(hissBp); hissBp.connect(hiss); hiss.connect(room);
  // the computer's fan: a soft whirr that never quite settles
  const fanBp = filt('bandpass', 340, 2.2), fan = gain(0.012), fanPan = P(ctx.createStereoPanner());
  fanPan.pan.value = 0.2;
  loop('pink', 1.05).connect(fanBp); fanBp.connect(fan); fan.connect(fanPan); fanPan.connect(room);
  lfo(0.11, 18, fanBp.frequency);
  E.markBaseline();

  const st = { level: -1, nextBird: 0, nextCricket: 0, cricketF: rand(4000, 4500), mood: 'none' };

  // What is outside the window now: the office's own state says (lane O).
  function moodNow() {
    const o = game.office && game.office.state;
    if (!o) return 'none';
    if (o.dawn > 0.5) return 'birds';
    if (o.lamp === false) return 'crickets';
    return o.stage >= 2 && o.glow > 0.5 ? 'birds' : 'none';
  }

  return {
    state: st,
    update(dt) {
      const now = ctx.currentTime;
      const lvl = S.office == null ? 0 : clamp(S.office, 0, 1);
      if (Math.abs(lvl - st.level) > 0.004) {
        // in quickly as you sit back down; out with the walls (or under the paint as you dive in)
        room.gain.setTargetAtTime(lvl, now, lvl > st.level ? 0.4 : 0.3);
        st.level = lvl;
      }
      if (lvl < 0.3) { st.nextBird = Math.max(st.nextBird, now + rand(2, 5)); st.nextCricket = Math.max(st.nextCricket, now + 1); return; }
      const mood = moodNow();
      if (mood !== st.mood) { st.mood = mood; st.nextBird = now + rand(1.5, 4); st.nextCricket = now + rand(0.5, 1.5); }
      if (mood === 'birds' && now > st.nextBird) {
        muffledBird(E, now + 0.03, 0.8 * lvl);
        st.nextBird = now + rand(5, 14);
      } else if (mood === 'crickets' && now > st.nextCricket) {
        muffledCricket(E, now + 0.02, 0.9 * lvl, st.cricketF, rand(-0.3, 0.3));
        st.nextCricket = now + rand(0.7, 1.4) * (Math.random() < 0.15 ? 3 : 1);
        if (Math.random() < 0.05) st.cricketF = rand(4000, 4500);
      }
    },
  };
}
