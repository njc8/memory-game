// The grey office's sound (story mode): what you hear on the office floor instead of the island.
//
//   room tone   the building's air (a low rumble and a faint hiss), the computer's fan under the desk, and
//               the strip lights' hum: a mains hum with a faint buzz, as loud as the rows that are lit
//   the hush    all of it cut to silence in a few milliseconds, with every reverb tail and every call of
//               the ambience cut too, and kept silent until the room model says the room is back
//   outside     through the closed window behind you: a bird now and then once the light has come through
//               the blinds (stages 2 and 3), many of them in the morning (arrival 5, stage 5)
//   stage 4     the lights never come back: no hum, almost no air, the fireflies' faint shimmer
//   stage 5     the shimmer gives way to the morning: birds through the glass and a warm, soft air
//   the printer the pages it prints while office:printer is on, one cycle a page, faster and faster
//
// What the room should sound like is decided in office-model.js (plain state, unit-tested in node): it hears
// the lights' events and the hush, and this file polls game.office.state for the stage, as phase 3 did.
// Your own keys and clicks, footsteps, the things you use and the clacks are one-shots (office-sfx.js); the
// story plays 'story:birds' (the birds starting) and the Memory Game's tune (music.js) itself.
// The level is S.office (audio.js): 1 in the office, 0 in the island, falling as the walls peel away.
// Loops are persistent nodes (counted in E.stats); calls are quiet one-shot voices on the 'amb' bus.
import { tone, envAHR, rand, pick, clamp } from './engine.js';
import { mtof } from './theory.js';
import { createRoomModel, printerPeriod } from './office-model.js';
import { printerStart, printerCycle, printerStop } from './office-sfx.js';

const CUT = 0.006;             // s: how fast the hush falls
const POLL = 0.1;              // s between looks at game.office.state
const RISE_AFTER = 0.22;       // s: a row's hum joins after its tube has flickered on
const PRINTER_MAX = 45;        // s: a printer nobody turned off stops by itself
// full levels of the room's parts (gains before the master volume)
const AIR = 0.07, HISS = 0.0045, FAN = 0.012, WARM = 0.016;
const HUM_BODY = 0.026, HUM_SUB = 0.008, HUM_BUZZ = 0.015;
const MAINS = 60;              // Hz. Tubes and their ballasts hum at twice the mains.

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

// The fireflies' shimmer: one small glassy note, high and far apart, in the island's own scale (so it never
// rubs against the tune when the window opens). It is the island's, so it rings a little: the office's own
// sounds are dry.
const SHIMMER = [86, 88, 90, 93, 95, 98, 100];      // D6 E6 F#6 A6 B6 D7 E7
export function shimmer(E, t, lvl) {
  const v = E.voice({ bus: 'amb', at: t, peak: 0.015 * lvl, dur: 1.4, pan: rand(-0.7, 0.7), wet: 0.5 });
  if (!v) return null;
  const f = mtof(pick(SHIMMER)), d = rand(0.5, 1.1), g = 0.014 * lvl * rand(0.5, 1);
  tone(v, v.out, { f, t, peak: g, a: rand(0.02, 0.06), d });
  tone(v, v.out, { f: f * 2.006, t, peak: g * 0.22, a: 0.02, d: d * 0.45 });
  if (Math.random() < 0.3) tone(v, v.out, { f: mtof(pick(SHIMMER)), t: t + rand(0.12, 0.3), peak: g * 0.6, a: 0.03, d: d * 0.8 });
  return v;
}

// E the engine, game for game.office (its state and spots), S the shared state (S.office the level, and
// S.officeNow the office's state when audio.js has already read it this frame), model the room model,
// clock() the model's clock in seconds, onHush(fade) for whatever else must stop with the room (the music).
export function createOfficeSound(E, game, S, model = createRoomModel(), { clock = () => E.ctx.currentTime, onHush = null } = {}) {
  const ctx = E.ctx, P = E.persist, bus = E.buses.amb;
  const loop = (buf, rate = 1) => {
    const s = P(ctx.createBufferSource()); s.buffer = E.buffers[buf]; s.loop = true; s.playbackRate.value = rate;
    s.start(ctx.currentTime, Math.random() * s.buffer.duration);
    return s;
  };
  const gain = v => { const g = P(ctx.createGain()); g.gain.value = v; return g; };
  const filt = (type, f, q) => { const b = P(ctx.createBiquadFilter()); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
  const osc = (type, f) => { const o = P(ctx.createOscillator()); o.type = type; o.frequency.value = f; o.start(); return o; };
  const lfo = (rate, depth, param) => { const o = osc('sine', rate), g = gain(depth); o.connect(g); g.connect(param); return o; };

  // the room: everything below goes through one level, so the office comes and goes as one, and then
  // through the hush's gate, which shuts in a few milliseconds
  const room = gain(0), gate = gain(1);
  room.connect(gate); gate.connect(bus.dry);
  // Every part is noise -> shape -> movement -> level: the level is the model's, and the movement is its own
  // gain stage, so a level on its way to zero takes the movement down with it.
  // the building's air: a low rumble and a faint hiss
  const airLp = filt('lowpass', 210, 0.5), airMove = gain(1), air = gain(0);
  loop('brown').connect(airLp); airLp.connect(airMove); airMove.connect(air); air.connect(room);
  lfo(0.05, 0.28, airMove.gain);
  const hissBp = filt('bandpass', 1100, 0.45), hiss = gain(0);
  loop('pink', 0.95).connect(hissBp); hissBp.connect(hiss); hiss.connect(room);
  // the computer's fan: a soft whirr that never quite settles
  const fanBp = filt('bandpass', 340, 2.2), fan = gain(0), fanPan = P(ctx.createStereoPanner());
  fanPan.pan.value = 0.2;
  loop('pink', 1.05).connect(fanBp); fanBp.connect(fan); fan.connect(fanPan); fanPan.connect(room);
  lfo(0.11, 18, fanBp.frequency);
  // the strip lights: every ballast on the floor is locked to the same mains, so the hum is one dead-steady
  // note with nothing moving in it. Its weight sits in the harmonics above the fundamental (the part small
  // speakers can carry), the mains itself is under it, and the tubes' buzz, faint, is on top.
  const hum = gain(0);
  const ballast = osc('sawtooth', MAINS * 2);
  const humHp = filt('highpass', 170, 0.5), humLp = filt('lowpass', 520, 0.6), humBody = gain(HUM_BODY);
  ballast.connect(humHp); humHp.connect(humLp); humLp.connect(humBody); humBody.connect(hum);
  const sub = gain(HUM_SUB);
  osc('sine', MAINS).connect(sub); sub.connect(hum);
  const buzzBp = filt('bandpass', 2900, 1.2), buzz = gain(HUM_BUZZ);
  ballast.connect(buzzBp); buzzBp.connect(buzz); buzz.connect(hum);
  hum.connect(room);
  // the morning: the air outside, warm and slow, through the glass
  const warmLp = filt('lowpass', 480, 0.5), warmMove = gain(1), warm = gain(0);
  loop('pink', 0.9).connect(warmLp); warmLp.connect(warmMove); warmMove.connect(warm); warm.connect(room);
  lfo(0.07, 0.3, warmMove.gain);
  lfo(0.045, 120, warmLp.frequency);
  E.markBaseline();

  const st = {
    level: -1, pollIn: 0, hushed: false, hushes: 0, cuts: 0,
    hum: -1, air: -1, hiss: -1, fan: -1, warm: -1,
    birds: 0, nextBird: 0, nextShimmer: 0, quiet: true,
    printing: false, spent: false, printStart: 0, nextCycle: 0, period: 1, cycle: null, pages: 0,
  };

  function ramp(param, to, now, seconds) {
    param.cancelScheduledValues(now); param.setValueAtTime(param.value, now); param.linearRampToValueAtTime(to, now + seconds);
  }
  const soft = (param, to, now, tc) => param.setTargetAtTime(to, now, tc);

  // The hush: the room's own gate, every tail still ringing, the ambience's calls and the music.
  function cut(now) {
    ramp(gate.gain, 0, now, CUT);
    E.cutTails(CUT);
    E.stopBus('amb', CUT);
    if (onHush) onHush(CUT);
    st.cuts++;
  }

  // Turn the model's mix into levels. Parameters are touched only when their target changes.
  function apply(m, now) {
    if (m.hushed && (!st.hushed || m.hushes !== st.hushes)) cut(now);
    else if (!m.hushed && st.hushed) ramp(gate.gain, 1, now, 0.35);
    st.hushed = m.hushed; st.hushes = m.hushes;
    if (m.hum !== st.hum) {
      // a row coming on joins after its flicker; a row going out is gone with its clack
      if (m.hum > st.hum) hum.gain.setTargetAtTime(m.hum, now + (st.hum < 0 ? 0 : RISE_AFTER), 0.1);
      else ramp(hum.gain, m.hum, now, 0.012);
      st.hum = m.hum;
    }
    if (m.air !== st.air) { st.air = m.air; soft(air.gain, AIR * m.air, now, 0.6); }
    if (m.hiss !== st.hiss) { st.hiss = m.hiss; soft(hiss.gain, HISS * m.hiss, now, 0.6); }
    if (m.fan !== st.fan) { st.fan = m.fan; soft(fan.gain, FAN * m.fan, now, 0.6); }
    if (m.warm !== st.warm) { st.warm = m.warm; soft(warm.gain, WARM * m.warm, now, 1.2); }
  }

  // where the printer is heard from: where its event said, else the office's own spot for it
  const printerAt = () => {
    if (model.state.printerPos) return model.state.printerPos;
    const sp = game.office && game.office.spots, p = sp && (sp.printer || sp.tray);
    return p && isFinite(p.x + p.y + p.z) ? p : null;
  };
  // The printer runs while its event says so and you are in the room to hear it: one cycle a page.
  function print(m, now, lvl) {
    if (!m.printer) st.spent = false;
    const want = m.printer && !st.spent && lvl >= 0.3;
    if (want && !st.printing) {
      st.printing = true; st.printStart = now; st.nextCycle = now + 0.5; st.pages = 0;
      printerStart(E, now + 0.02, printerAt());
    } else if (!want && st.printing) {
      st.printing = false;
      if (st.cycle && !st.cycle.dead) E.kill(st.cycle, 0.04);
      st.cycle = null;
      if (lvl >= 0.3) printerStop(E, now + 0.03, printerAt(), st.period);      // still in the room to hear it wind down
    }
    if (!st.printing) return;
    if (now - st.printStart > PRINTER_MAX) { st.spent = true; return; }
    if (st.nextCycle < now - 0.25) st.nextCycle = now + 0.02;          // the tab was away
    if (st.nextCycle < now + 0.12) {
      st.period = printerPeriod(st.nextCycle - st.printStart);
      st.cycle = printerCycle(E, st.nextCycle, st.period, printerAt());
      st.nextCycle += st.period; st.pages++;
    }
  }

  return {
    state: st,
    model,
    // Apply the model now (audio.js calls this the moment a hush is asked for, not a frame later).
    sync() { apply(model.mix(clock()), ctx.currentTime); },

    update(dt) {
      const now = ctx.currentTime;
      const lvl = S.office == null ? 0 : clamp(S.office, 0, 1);
      if (Math.abs(lvl - st.level) > 0.004) {
        // in quickly as you sit back down; out with the walls (or under the paint as you dive in)
        room.gain.setTargetAtTime(lvl, now, lvl > st.level ? 0.4 : 0.3);
        st.level = lvl;
      }
      const t = clock();
      st.pollIn -= dt;
      if (st.pollIn <= 0) { st.pollIn = POLL; model.observe(S.officeNow || (game.office && game.office.state), t); }
      const m = model.mix(t);
      apply(m, now);
      print(m, now, lvl);
      // no calls while you are away or the room is hushed, and none in the first moment back
      if (lvl < 0.3 || m.hushed) { st.quiet = true; return; }
      if (st.quiet) { st.quiet = false; st.nextBird = now + rand(2, 5); st.nextShimmer = now + rand(0.5, 1.5); }
      if (m.birds !== st.birds) { st.birds = m.birds; st.nextBird = now + rand(1.5, 4); }
      if (m.birds && now > st.nextBird) {
        const morning = m.birds > 1;
        muffledBird(E, now + 0.03, (morning ? 1 : 0.8) * lvl, morning ? { cutoff: 3000, pan: rand(-0.5, 0.5) } : undefined);
        st.nextBird = now + (morning ? rand(1.4, 4.5) : rand(5, 14));
      }
      if (m.shimmer > 0.05 && now > st.nextShimmer) {
        shimmer(E, now + 0.03, m.shimmer * lvl);
        st.nextShimmer = now + rand(0.4, 1.7);
      }
    },
  };
}
