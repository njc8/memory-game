// Ambience: the world's own sound bed, driven from update(dt).
//
//   wind      always: filtered noise with slow movement and gusts, stronger up high, faint in caves
//   birds     by day (several call shapes, scattered around you), a dawn chorus burst
//   crickets  at night (a few crickets, each with its own pitch, pace and place); a rare soft owl
//   water     lapping when water surfaces are within ~8 blocks, panned toward them
//   caves     when the sky light at your head is below 4: more reverb, a dark echo, a low hum, drips
//
// Story mode: all of it belongs to the island. S.island (audio.js) is 1 in the game layer and 0 in the grey
// office, rising with the walls as they peel away at the ending; every level and call follows it, and the
// world is heard from the camera (the meadow the office stands on) whenever you are not in the island.
//
// Loops are persistent nodes (counted in E.stats); calls are one-shot voices on the 'amb' bus, so they
// share the capped fx pool and are the first to go when it is crowded (they are quiet).
import { tone, burst, envAHR, rand, pick, clamp } from './engine.js';
import { bearingPan } from './spatial.js';
import { WATER } from '../world/blocks.js';

const SCAN_EVERY = 0.5;   // seconds between world scans (water, cave)

export function createAmbience(E, game, S) {
  const ctx = E.ctx, P = E.persist, amb = E.buses.amb;
  const loop = (buf, rate = 1) => {
    const s = P(ctx.createBufferSource()); s.buffer = E.buffers[buf]; s.loop = true; s.playbackRate.value = rate;
    s.start(ctx.currentTime, Math.random() * s.buffer.duration);
    return s;
  };
  const gain = v => { const g = P(ctx.createGain()); g.gain.value = v; return g; };
  const filt = (type, f, q) => { const b = P(ctx.createBiquadFilter()); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
  const lfo = (rate, depth, param) => { const o = P(ctx.createOscillator()); o.frequency.value = rate; const g = gain(depth); o.connect(g); g.connect(param); o.start(); return o; };

  // ---- wind: a low body and a thin whistle, both breathing slowly
  const windLp = filt('lowpass', 480, 0.7), windTrem = gain(1), windLevel = gain(0);
  loop('pink').connect(windLp); windLp.connect(windTrem); windTrem.connect(windLevel); windLevel.connect(amb.dry);
  lfo(0.06, 240, windLp.frequency);
  lfo(0.043, 0.4, windTrem.gain);
  const whistleBp = filt('bandpass', 900, 7), whistleTrem = gain(1), whistleLevel = gain(0), whistlePan = P(ctx.createStereoPanner());
  loop('white', 0.9).connect(whistleBp); whistleBp.connect(whistleTrem); whistleTrem.connect(whistleLevel); whistleLevel.connect(whistlePan); whistlePan.connect(amb.dry);
  lfo(0.031, 0.8, whistleTrem.gain);
  lfo(0.017, 260, whistleBp.frequency);
  lfo(0.02, 0.5, whistlePan.pan);

  // ---- water: lapping noise with a slow wave swell, panned toward the water
  const waterLp = filt('lowpass', 650, 0.6), waterTrem = gain(1), waterLevel = gain(0), waterPan = P(ctx.createStereoPanner()), waterSend = gain(0.35);
  loop('pink', 0.8).connect(waterLp); waterLp.connect(waterTrem); waterTrem.connect(waterLevel); waterLevel.connect(waterPan);
  waterPan.connect(amb.dry); waterPan.connect(waterSend); waterSend.connect(amb.wet);
  lfo(0.23, 0.45, waterTrem.gain);
  lfo(0.09, 180, waterLp.frequency);

  // ---- cave hum
  const humLp = filt('lowpass', 130, 0.7), humLevel = gain(0);
  loop('brown').connect(humLp); humLp.connect(humLevel); humLevel.connect(amb.dry);

  E.markBaseline();

  // ---- state
  const st = {
    scanIn: 0, cave: 0, caveTarget: 0, water: 0, waterTarget: 0, waterDx: 0, waterDz: 0, height: 0,
    gust: 1, gustIn: 0, nextBird: 0, nextOwl: 0, nextDrip: 0, nextLap: 0, chorusUntil: 0,
    crickets: [0, 1, 2].map(i => ({ f: rand(4100, 4700), pan: rand(-0.8, 0.8), every: rand(0.55, 1.2), next: 0, on: i < 2 })),
    first: true, isle: 1,
  };

  // Where the island is heard from: your head in the game, else the camera (the office stands on the meadow).
  const ear = { x: 0, y: 0, z: 0 };
  function earAt() {
    const me = game.localPlayer, cam = game.renderer && game.renderer.camera;
    if ((S.island == null || S.island >= 1 || game.layer === 'game') && me && me.body) { ear.x = me.body.pos.x; ear.y = me.body.pos.y; ear.z = me.body.pos.z; return ear; }
    if (cam) { ear.x = cam.position.x; ear.y = cam.position.y - 1.6; ear.z = cam.position.z; return ear; }
    return me && me.body ? me.body.pos : null;
  }
  function scan() {
    const w = game.world, p = earAt();
    if (!p || !w) return;
    const hx = Math.floor(p.x), hy = Math.floor(p.y + 1.6), hz = Math.floor(p.z);
    let sky = 15;
    try { if (game.light && game.light.getSky) sky = game.light.getSky(hx, hy, hz); } catch (e) { sky = 15; }
    st.caveTarget = sky < 4 ? 1 : sky < 7 ? 0.35 : 0;
    st.height = clamp((p.y - (w.sea || 26) - 8) / 30, 0, 1);
    let sum = 0, vx = 0, vz = 0;
    for (let dz = -8; dz <= 8; dz += 2) for (let dx = -8; dx <= 8; dx += 2) {
      const d = Math.hypot(dx, dz);
      if (d > 8.5) continue;
      const x = hx + dx, z = hz + dz;
      for (let y = hy + 2; y >= hy - 6; y--) {
        const id = w.get(x, y, z);
        if (id === WATER) { if (w.get(x, y + 1, z) !== WATER) { const wt = 1 - d / 9.5; sum += wt; vx += dx * wt; vz += dz * wt; } break; }
        if (id !== 0) break;      // the first solid thing below your feet: water under it is not heard
      }
    }
    st.waterTarget = clamp(sum / 9, 0, 1);
    st.waterDx = vx; st.waterDz = vz;
  }

  // ---- one-shot calls
  function bird(t, lvl) {
    const v = E.voice({ bus: 'amb', at: t, peak: 0.05 * lvl, dur: 1.2, pan: rand(-0.75, 0.75), wet: 0.3 });
    if (!v) return;
    const kind = pick(['chirp', 'chirp', 'whistle', 'trill', 'warble']), g = 0.022 * lvl;
    if (kind === 'chirp') {
      const base = rand(2600, 4100), n = 2 + ((Math.random() * 4) | 0);
      for (let k = 0; k < n; k++) { const st2 = t + k * rand(0.09, 0.14), f = base * rand(0.9, 1.1); tone(v, v.out, { f, f2: f * 1.35, glide: 0.05, t: st2, peak: g, a: 0.01, d: 0.06 }); }
    } else if (kind === 'whistle') {
      const f = rand(2000, 2600);
      tone(v, v.out, { f, f2: f * 1.25, glide: 0.16, t, peak: g * 1.1, a: 0.03, d: 0.16 });
      tone(v, v.out, { f: f * 1.3, f2: f * 1.08, glide: 0.24, t: t + 0.26, peak: g, a: 0.03, d: 0.24 });
    } else if (kind === 'trill') {
      const n = 8 + ((Math.random() * 7) | 0), f = rand(3200, 4200), rate = rand(16, 21);
      for (let k = 0; k < n; k++) tone(v, v.out, { f: f * (1 - k * 0.008), t: t + k / rate, peak: g * 0.8, a: 0.004, d: 0.03 });
    } else {
      const gg = v.gain(0, v.out); envAHR(gg.gain, t, g, 0.04, 0.25, 0.12);
      const o = v.osc('sine', rand(2600, 3200), t, t + 0.45, gg);
      v.osc('sine', rand(18, 28), t, t + 0.45, v.gain(rand(200, 340), o.frequency));
    }
  }

  function cricket(c, t, lvl) {
    const v = E.voice({ bus: 'amb', at: t, peak: 0.02 * lvl, dur: 0.25, pan: c.pan, wet: 0.25 });
    if (!v) return;
    for (let k = 0; k < 3; k++) tone(v, v.out, { f: c.f, t: t + k * 0.045, peak: 0.009 * lvl, a: 0.008, d: 0.028 });
  }

  function owl(t) {
    const v = E.voice({ bus: 'amb', at: t, peak: 0.04, dur: 1.6, pan: rand(-0.7, 0.7), wet: 0.45 });
    if (!v) return;
    const f = rand(360, 420);
    for (const [dt, len, a] of [[0, 0.38, 1], [0.62, 0.18, 0.75], [0.86, 0.32, 0.85]]) {
      const g = v.gain(0, v.out); envAHR(g.gain, t + dt, 0.03 * a, 0.06, len * 0.5, len * 0.5);
      const o = v.osc('sine', f, t + dt, t + dt + len + 0.1, g); o.frequency.setValueAtTime(f, t + dt); o.frequency.linearRampToValueAtTime(f * 0.94, t + dt + len);
    }
    burst(v, v.out, { t, type: 'lowpass', f: 600, q: 0.7, peak: 0.02, a: 0.05, d: 0.3 });
  }

  function drip(t) {
    const v = E.voice({ bus: 'amb', at: t, peak: 0.06, dur: 0.6, pan: rand(-0.8, 0.8), wet: 0.85 });
    if (!v) return;
    const n = Math.random() < 0.25 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const tt = t + i * rand(0.18, 0.4), f = rand(1300, 2600);
      tone(v, v.out, { f, f2: f * 0.6, glide: 0.025, t: tt, peak: 0.05, a: 0.001, d: 0.05 });
      tone(v, v.out, { f: f * 0.9, f2: f * 1.4, glide: 0.03, t: tt + 0.012, peak: 0.03, a: 0.002, d: 0.04 });
    }
  }

  function lap(t, lvl, pan) {
    const v = E.voice({ bus: 'amb', at: t, peak: 0.12 * lvl, dur: 0.8, pan: clamp(pan + rand(-0.2, 0.2), -0.8, 0.8), wet: 0.3 });
    if (!v) return;
    const f = rand(380, 700);
    burst(v, v.out, { t, f, f2: f * 0.6, q: 1.2, peak: 0.35 * lvl, a: 0.12, d: 0.32 });
    if (Math.random() < 0.35) { const b = rand(500, 900); tone(v, v.out, { f: b, f2: b * 1.6, glide: 0.04, t: t + rand(0.1, 0.3), peak: 0.02 * lvl, a: 0.003, d: 0.05 }); }
  }

  const api = {
    state: st,
    // A burst of birds for the dawn (music.js calls this with the dawn arpeggio).
    dawnChorus(seconds = 14) { st.chorusUntil = ctx.currentTime + seconds; st.nextBird = ctx.currentTime + 0.4; },

    update(dt) {
      const now = ctx.currentTime;
      if (st.first) { st.first = false; scan(); st.cave = st.caveTarget; st.water = st.waterTarget; st.nextBird = now + rand(1.5, 3); }
      st.scanIn -= dt;
      if (st.scanIn <= 0) { st.scanIn = SCAN_EVERY; scan(); }
      st.cave += (st.caveTarget - st.cave) * Math.min(1, dt / 1.5);
      st.water += (st.waterTarget - st.water) * Math.min(1, dt / 1.0);

      const night = S.night, day = 1 - night, cave = st.cave, open = 1 - cave;
      const isle = S.island == null ? 1 : clamp(S.island, 0, 1);
      const under = (S.underwater ? 0.25 : 1) * isle;
      // back to the office: the island goes quiet at once (it is behind a closed window now)
      const leaving = isle < st.isle - 0.01;
      if (Math.abs(isle - st.isle) > 0.01) { st.isle = isle; st.gustIn = 0; }

      // Loops (set a few times a second; setTargetAtTime smooths the rest).
      st.gustIn -= dt;
      if (st.gustIn <= 0) {
        st.gustIn = rand(0.4, 0.6);
        if (Math.random() < 0.12) st.gust = rand(0.55, 1.45);
        const wind = 0.05 * (1 + 0.6 * st.height) * (1 - 0.88 * cave) * (1 - 0.2 * night) * st.gust * under;
        windLevel.gain.setTargetAtTime(wind, now, leaving ? 0.25 : 1.6);
        whistleLevel.gain.setTargetAtTime(0.02 * st.height * st.gust * open * under, now, leaving ? 0.25 : 2);
        waterLevel.gain.setTargetAtTime(0.055 * st.water * under, now, 0.6);
        waterPan.pan.setTargetAtTime(bearingPan(E.listener, st.waterDx, st.waterDz), now, 0.5);
        humLevel.gain.setTargetAtTime(0.12 * cave * isle, now, 1.2);
        E.echoIn.gain.setTargetAtTime(0.3 * cave * isle, now, 0.8);
        E.verbOut.gain.setTargetAtTime(0.5 + 0.45 * cave * isle, now, 0.8);
        // Caves send more of every world sound into the reverb.
        const send = 1 + 1.8 * cave;
        if (Math.abs(send - E.buses.sfx.send) > 0.02) { E.setBus('sfx', E.buses.sfx.level, 0.6, send); E.setBus('amb', E.buses.amb.level, 0.6, send); }
      }

      // Calls.
      const chorus = now < st.chorusUntil;
      if (isle < 0.3) { st.nextBird = Math.max(st.nextBird, now + rand(0.5, 2)); st.nextDrip = Math.max(st.nextDrip, now + 1); st.nextLap = Math.max(st.nextLap, now + 1); return; }
      if ((chorus || day > 0.3) && open > 0.5 && now > st.nextBird) {
        const lvl = (chorus ? 1.1 : day) * open * under;
        bird(now + 0.03, lvl);
        st.nextBird = now + (chorus ? rand(0.25, 1.0) : rand(3, 10) / Math.max(0.3, day));
      }
      if (night > 0.25 && open > 0.5) {
        for (const c of st.crickets) {
          if (!c.on || now < c.next) continue;
          cricket(c, now + 0.02, night * open * under);
          c.next = now + c.every * rand(0.85, 1.2);
          if (Math.random() < 0.02) { c.pan = rand(-0.8, 0.8); c.f = rand(4100, 4700); }
        }
        if (night > 0.6 && now > st.nextOwl) {
          if (st.nextOwl) owl(now + 0.05);
          st.nextOwl = now + rand(25, 60);
        }
      } else st.crickets.forEach(c => { c.next = Math.max(c.next, now + rand(0, 1)); });
      if (cave > 0.5 && now > st.nextDrip) { drip(now + 0.02); st.nextDrip = now + rand(1.2, 5); }
      if (st.water > 0.12 && now > st.nextLap) {
        lap(now + 0.02, st.water * under, bearingPan(E.listener, st.waterDx, st.waterDz));
        st.nextLap = now + rand(1.5, 4) / Math.max(0.4, st.water);
      }
    },
  };
  return api;
}
