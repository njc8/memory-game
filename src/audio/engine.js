// The Web Audio engine: one graph per AudioContext (a live one for the game, OfflineAudioContexts for the
// proof renders). Everything is synthesized; there are no audio files.
//
// Graph
//   voice -> [distance lowpass] -> panner -> bus.dry ----------------------------.
//                                          \-> send -> bus.wet -> verbIn -> convolver -> verbOut -> tails -.
//   world buses (sfx, amb, music) and the tails (reverb, echo) -> dim (lowpass) -> mix                     |
//   ui bus (chimes, paper sounds) -------------------------------------------> mix <-----------------------'
//   mix -> master (volume) -> compressor -> soft clipper (|y| < 0.98, so the output never clips) -> out
//   sfx + amb dry also feed a lowpassed feedback echo whose level follows the cave amount.
//   tails is the one way out for everything that rings on after its sound: cutTails() shuts it for the
//   office's hush, so a silence there has no reverb left in it.
//
// Voices: each sound event is one voice. One-shots share the 'fx' pool (cap 24), music has its own pool
// (cap 20). When a pool is full the quietest voice (by estimated current loudness) is faded out in 20 ms,
// or the new one is not played if it would be the quietest. Finished voices are disconnected by sweep().
import { spatialize } from './spatial.js';
import { chooseVictim } from './pool.js';

export const CAPS = { fx: 24, music: 20 };
const BUS_POOL = { sfx: 'fx', ui: 'fx', amb: 'fx', music: 'music' };
const FLOOR = 0.0001;
const IMPULSE = 3.4;             // seconds of reverb tail

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const rand = (a, b) => a + Math.random() * (b - a);
export const pick = arr => arr[(Math.random() * arr.length) | 0];
export const vary = (amt = 0.05) => 1 + (Math.random() * 2 - 1) * amt;   // +-5% pitch variation by default

// Exponential attack/decay envelope on an AudioParam.
export function env(param, t, peak, attack, decay) {
  param.setValueAtTime(FLOOR, t);
  param.exponentialRampToValueAtTime(Math.max(FLOOR * 2, peak), t + attack);
  param.exponentialRampToValueAtTime(FLOOR, t + attack + decay);
}
// Attack, hold, release (for pads and calls with a sustained middle).
export function envAHR(param, t, peak, attack, hold, release) {
  param.setValueAtTime(FLOOR, t);
  param.exponentialRampToValueAtTime(Math.max(FLOOR * 2, peak), t + attack);
  param.setValueAtTime(Math.max(FLOOR * 2, peak), t + attack + hold);
  param.exponentialRampToValueAtTime(FLOOR, t + attack + hold + release);
}

class Voice {
  constructor(E, pool, bus, t, peak, dur, prio) {
    this.E = E; this.pool = pool; this.bus = bus;
    this.t = t; this.start = t; this.end = t + dur; this.peak = peak; this.prio = prio;
    this.nodes = []; this.sources = []; this.out = null; this.dead = false;
  }
  add(n) { this.nodes.push(n); this.E.stats.created++; this.E.stats.live++; return n; }
  extend(t) { if (t > this.end) this.end = t; }
  gain(value = 1, dest = null) {
    const g = this.add(this.E.ctx.createGain()); g.gain.value = value;
    if (dest) g.connect(dest);
    return g;
  }
  filter(type, freq, q = 0.7, dest = null) {
    const f = this.add(this.E.ctx.createBiquadFilter()); f.type = type; f.frequency.value = freq; f.Q.value = q;
    if (dest) f.connect(dest);
    return f;
  }
  delay(seconds, dest = null) {
    const d = this.add(this.E.ctx.createDelay(seconds + 0.05)); d.delayTime.value = seconds;
    if (dest) d.connect(dest);
    return d;
  }
  osc(type, freq, t, stop, dest) {
    const o = this.add(this.E.ctx.createOscillator()); o.type = type; o.frequency.value = freq;
    o.connect(dest); o.start(t); o.stop(stop); this.sources.push(o); this.extend(stop);
    return o;
  }
  // A noise source (from one of the engine's buffers) starting at a random offset so repeats differ.
  noise(t, stop, dest, { buf = 'pink', rate = 1, loop = false } = {}) {
    const b = this.E.buffers[buf] || this.E.buffers.pink;
    const s = this.add(this.E.ctx.createBufferSource()); s.buffer = b; s.playbackRate.value = rate; s.loop = loop;
    const len = (stop - t) * rate;
    const offset = loop ? Math.random() * b.duration : Math.random() * Math.max(0, b.duration - len - 0.01);
    s.connect(dest); s.start(t, offset); s.stop(stop); this.sources.push(s); this.extend(stop);
    return s;
  }
}

// ---------------------------------------------------------------- building blocks for sounds

const isPos = o => typeof o.x === 'number' && typeof o.y === 'number' && typeof o.z === 'number' && isFinite(o.x + o.y + o.z);

// Start a voice for a named sound from its play() opts. spec: {bus, peak, dur, pan, wet, prio, jitter}.
// opts.at pins the start, opts.delay delays it, opts.volume scales it, and numeric opts.x, y, z place it
// (except on the ui bus, which is always "in your head").
export function begin(E, o, spec) {
  const at = o.at != null ? o.at : o.delay ? E.ctx.currentTime + o.delay : undefined;
  const pos = spec.bus !== 'ui' && isPos(o) ? o : null;
  return E.voice({ ...spec, at, pos, gain: o.volume != null ? Number(o.volume) : 1 });
}

// A sine/triangle/saw tone with an envelope and an optional pitch glide to f2.
export function tone(v, dest, { type = 'sine', f, f2 = 0, glide = 0, t, peak, a = 0.005, d = 0.2, detune = 0 }) {
  const g = v.gain(0, dest); env(g.gain, t, peak, a, d);
  const o = v.osc(type, f, t, t + a + d + 0.03, g);
  if (detune) o.detune.value = detune;
  if (f2) { o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + (glide || a + d)); }
  return o;
}

// A filtered noise burst with an envelope and an optional filter sweep to f2.
export function burst(v, dest, { t, type = 'bandpass', f, f2 = 0, q = 1, peak, a = 0.003, d = 0.1, rate = 1, buf = 'pink' }) {
  const g = v.gain(0, dest); env(g.gain, t, peak, a, d);
  const fl = v.filter(type, f, q, g);
  if (f2) { fl.frequency.setValueAtTime(f, t); fl.frequency.exponentialRampToValueAtTime(f2, t + a + d); }
  v.noise(t, t + a + d + 0.03, fl, { buf, rate });
  return fl;
}

// The prototype's soft piano: a few sine harmonics, higher ones decaying faster.
export function piano(v, dest, freq, t, vol, dur) {
  for (const [h, amp] of [[1, 1], [2, 0.32], [3, 0.12], [4, 0.05]]) {
    if (freq * h > 9000) break;
    const d = dur / (0.6 + h * 0.5);
    const g = v.gain(0, dest); env(g.gain, t, vol * amp, 0.006, d);
    v.osc('sine', freq * h * (1 + 0.0012 * (h - 1)), t, t + d + 0.05, g);
  }
}

// A small glassy bell: inharmonic partials, the high ones short.
export function bell(v, dest, freq, t, vol, dur) {
  for (const [r, amp, dk] of [[1, 1, 1], [2.01, 0.42, 0.55], [2.76, 0.26, 0.38], [4.07, 0.12, 0.22], [5.4, 0.06, 0.14]]) {
    if (freq * r > 12000) break;
    const g = v.gain(0, dest); env(g.gain, t, vol * amp, 0.003, dur * dk);
    v.osc('sine', freq * r, t, t + dur * dk + 0.05, g);
  }
}

// A soft pad chord: two detuned triangles per note through a lowpass, swelling in and out.
export function pad(v, dest, freqs, t, vol, attack, hold, release, cutoff = 850) {
  const lp = v.filter('lowpass', cutoff, 0.5, dest);
  for (const f of freqs) for (const det of [-6, 6]) {
    const g = v.gain(0, lp); envAHR(g.gain, t, vol, attack, hold, release);
    const o = v.osc('triangle', f, t, t + attack + hold + release + 0.05, g); o.detune.value = det + rand(-2, 2);
  }
  return lp;
}

// ---------------------------------------------------------------- the engine

function makeNoise(ctx, seconds, kind) {
  const n = Math.floor(ctx.sampleRate * seconds), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, br = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.random() * 2 - 1;
    if (kind === 'white') d[i] = w * 0.6;
    else if (kind === 'brown') { br = (br + 0.02 * w) / 1.02; d[i] = br * 3.2; }
    else { b0 = 0.997 * b0 + w * 0.029; b1 = 0.985 * b1 + w * 0.032; b2 = 0.95 * b2 + w * 0.048; d[i] = (b0 + b1 + b2 + w * 0.05) * 1.6; }
  }
  // Cross-fade the ends so looping never clicks.
  const fade = Math.min(2048, n >> 3);
  for (let i = 0; i < fade; i++) { const k = i / fade; d[n - fade + i] = d[n - fade + i] * (1 - k) + d[i] * k; }
  return buf;
}

// A warm room: early reflections, then a tail whose highs die faster than its lows.
function makeImpulse(ctx, seconds) {
  const n = Math.floor(ctx.sampleRate * seconds), ir = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const x = i / n, w = Math.random() * 2 - 1;
      const k = 0.55 + 0.4 * x;                  // the lowpass closes as the tail decays
      lp = lp * k + w * (1 - k);
      d[i] = lp * Math.pow(1 - x, 2.6) * 2.2;
    }
    for (let r = 0; r < 7; r++) {                 // a few early reflections
      const at = Math.floor(ctx.sampleRate * (0.008 + r * 0.011 + Math.random() * 0.006));
      if (at < n) d[at] += (Math.random() < 0.5 ? -1 : 1) * (0.5 - r * 0.05);
    }
  }
  return ir;
}

// Soft clipper: linear up to 0.6, then eases into +-0.98. Guarantees the output never clips.
function makeClipCurve() {
  const n = 2049, c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1, a = Math.abs(x);
    const y = a <= 0.6 ? a : 0.6 + 0.38 * Math.tanh((a - 0.6) / 0.38);
    c[i] = Math.sign(x) * y;
  }
  return c;
}

export function createEngine(ctx, { offline = false } = {}) {
  const E = {
    ctx, offline,
    stats: { created: 0, live: 0, plays: 0, dropped: 0, rejected: 0, maxFx: 0, maxMusic: 0, baseline: 0 },
    listener: { x: 0, y: 0, z: 0, yaw: 0 },
    pools: { fx: [], music: [] },
    dying: [],
    buses: {},
    buffers: {},
  };
  const persistent = n => { E.stats.created++; E.stats.live++; return n; };

  E.buffers.pink = makeNoise(ctx, 4, 'pink');
  E.buffers.white = makeNoise(ctx, 1.5, 'white');
  E.buffers.brown = makeNoise(ctx, 4, 'brown');

  // Output chain.
  const clip = persistent(ctx.createWaveShaper()); clip.curve = makeClipCurve(); clip.oversample = 'none';
  const comp = persistent(ctx.createDynamicsCompressor());
  comp.threshold.value = -14; comp.knee.value = 8; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.25;
  const master = persistent(ctx.createGain()); master.gain.value = FLOOR;
  const mix = persistent(ctx.createGain());
  const dim = persistent(ctx.createBiquadFilter()); dim.type = 'lowpass'; dim.frequency.value = 20000; dim.Q.value = 0.5;
  dim.connect(mix); mix.connect(master); master.connect(comp); comp.connect(clip); clip.connect(ctx.destination);
  E.master = master; E.dim = dim; E.mix = mix;
  E.out = clip;                                    // the last node before the speakers (proofs tap it)

  // Reverb. It and the echo leave through `tails`.
  const tails = persistent(ctx.createGain());
  tails.connect(dim);
  const verbIn = persistent(ctx.createGain());
  const conv = persistent(ctx.createConvolver()); conv.buffer = makeImpulse(ctx, IMPULSE);
  const verbOut = persistent(ctx.createGain()); verbOut.gain.value = 0.5;
  verbIn.connect(conv); conv.connect(verbOut); verbOut.connect(tails);
  E.verbOut = verbOut;

  // Cave echo: a dark slapback with feedback.
  const echoIn = persistent(ctx.createGain()); echoIn.gain.value = 0;
  const delay = persistent(ctx.createDelay(1)); delay.delayTime.value = 0.16;
  const echoLp = persistent(ctx.createBiquadFilter()); echoLp.type = 'lowpass'; echoLp.frequency.value = 1500;
  const echoFb = persistent(ctx.createGain()); echoFb.gain.value = 0.36;
  echoIn.connect(delay); delay.connect(echoLp); echoLp.connect(echoFb); echoFb.connect(delay); echoLp.connect(tails);
  E.echoIn = echoIn;

  // Shut out whatever is still ringing (reverb, echo) within `fade` seconds, and keep it shut until the
  // longest tail has died, so nothing played before now is heard again. Sounds played after it are dry
  // until the gate opens.
  E.cutTails = (fade = 0.006) => {
    const t = ctx.currentTime, g = tails.gain;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(0, t + fade);
    g.setValueAtTime(0, t + IMPULSE + 0.2);
    g.linearRampToValueAtTime(1, t + IMPULSE + 0.45);
  };

  // Buses. music runs through its own tone filter (darker at night).
  for (const name of ['sfx', 'amb', 'music', 'ui']) {
    const dry = persistent(ctx.createGain()), wet = persistent(ctx.createGain());
    const bus = { name, dry, wet, level: 1, send: 1, tone: null };
    if (name === 'music') {
      // music: dry -> tone (darker at night) -> duck -> dim; wet -> duck -> reverb. Ducking has its own
      // gain stage so it never fights the level automation.
      const tone = persistent(ctx.createBiquadFilter()); tone.type = 'lowpass'; tone.frequency.value = 6000; tone.Q.value = 0.4;
      const duckDry = persistent(ctx.createGain()), duckWet = persistent(ctx.createGain());
      dry.connect(tone); tone.connect(duckDry); duckDry.connect(dim);
      wet.connect(duckWet); duckWet.connect(verbIn);
      bus.tone = tone; bus.ducks = [duckDry.gain, duckWet.gain];
    } else { dry.connect(name === 'ui' ? mix : dim); wet.connect(verbIn); }
    if (name === 'sfx' || name === 'amb') dry.connect(echoIn);
    E.buses[name] = bus;
  }
  E.persist = persistent;                          // long-lived nodes (ambience loops) are counted too
  E.markBaseline = () => { E.stats.baseline = E.stats.live; };
  E.markBaseline();

  // Set a bus level (dry and its reverb send move together), with a time constant in seconds.
  E.setBus = (name, level, tc = 0.3, send) => {
    const b = E.buses[name]; if (!b) return;
    b.level = level; if (send != null) b.send = send;
    const t = ctx.currentTime;
    b.dry.gain.setTargetAtTime(level, t, tc);
    b.wet.gain.setTargetAtTime(level * b.send, t, tc);
  };

  // Duck the music for a chime: down to `amount` in 80 ms, hold, back up over `release` seconds.
  E.duck = (seconds, amount = 0.55, release = 1.2) => {
    const t = ctx.currentTime;
    for (const p of E.buses.music.ducks) {
      p.cancelScheduledValues(t); p.setValueAtTime(p.value, t);
      p.linearRampToValueAtTime(amount, t + 0.08);
      p.setValueAtTime(amount, t + 0.08 + seconds);
      p.linearRampToValueAtTime(1, t + 0.08 + seconds + release);
    }
  };

  E.ready = () => offline || ctx.state === 'running';

  // Start a voice. o: {bus, peak, dur, pan, wet, pos:{x,y,z}, at, jitter, prio, gain}. Returns the voice or null.
  // gain scales the whole voice (callers' opts.volume).
  E.voice = (o = {}) => {
    if (!E.ready()) return null;
    const busName = E.buses[o.bus] ? o.bus : 'sfx', bus = E.buses[busName];
    const mul = o.gain != null && isFinite(o.gain) ? Math.max(0, Math.min(2, o.gain)) : 1;
    if (mul < 0.001) return null;
    let pan = o.pan || 0, gain = mul, cutoff = 0;
    if (o.pos) {
      const s = spatialize(E.listener, o.pos.x, o.pos.y, o.pos.z);
      if (!s) return null;
      pan = s.pan; gain = s.gain * mul; cutoff = s.cutoff < 16000 ? s.cutoff : 0;
      if (gain < 0.005) return null;
    }
    const now = ctx.currentTime;
    const t = o.at != null ? o.at : now + 0.004 + Math.random() * (o.jitter != null ? o.jitter : 0.01);
    const poolName = BUS_POOL[busName], pool = E.pools[poolName];
    const v = new Voice(E, poolName, busName, t, (o.peak || 0.3) * gain, o.dur || 1, o.prio || 1);
    const victim = chooseVictim(pool, v, now, CAPS[poolName]);
    if (victim === v) { E.stats.rejected++; return null; }
    if (victim) kill(victim);
    v.out = v.gain(gain);
    let tail = v.out;
    if (cutoff) { tail = v.filter('lowpass', cutoff, 0.5); v.out.connect(tail); }
    const p = v.add(ctx.createStereoPanner()); p.pan.value = clamp(pan, -1, 1);
    tail.connect(p); p.connect(bus.dry);
    const wet = o.wet != null ? o.wet : 0.15;
    if (wet > 0) { const s = v.gain(wet); p.connect(s); s.connect(bus.wet); }
    pool.push(v);
    E.stats.plays++;
    if (pool === E.pools.fx) E.stats.maxFx = Math.max(E.stats.maxFx, pool.length);
    else E.stats.maxMusic = Math.max(E.stats.maxMusic, pool.length);
    return v;
  };

  function release(v) {
    for (const n of v.nodes) { try { n.disconnect(); } catch (e) { /* already */ } }
    E.stats.live -= v.nodes.length;
    v.nodes.length = 0; v.sources.length = 0;
  }

  // Fade a voice out fast and stop its sources (used when a pool is over its cap, by stopAll and by the hush).
  function kill(v, fade = 0.02) {
    const pool = E.pools[v.pool], i = pool.indexOf(v);
    if (i >= 0) pool.splice(i, 1);
    if (v.dead) return;
    v.dead = true; E.stats.dropped++;
    const now = ctx.currentTime;
    try { v.out.gain.cancelScheduledValues(now); v.out.gain.setValueAtTime(v.out.gain.value, now); v.out.gain.linearRampToValueAtTime(0, now + fade); } catch (e) { /* ignore */ }
    for (const s of v.sources) { try { s.stop(now + fade + 0.01); } catch (e) { /* not started or already stopped */ } }
    v.end = now + fade + 0.03;
    E.dying.push(v);
  }
  E.kill = kill;
  E.stopAll = (poolName, fade) => { for (const v of [...E.pools[poolName]]) kill(v, fade); };
  // Stop every voice on one bus (the hush stops the ambience's calls, sounding or still to come).
  E.stopBus = (busName, fade) => { for (const name in E.pools) for (const v of [...E.pools[name]]) if (v.bus === busName) kill(v, fade); };

  // Disconnect voices that have finished. Cheap: runs every frame from update().
  E.sweep = () => {
    const now = ctx.currentTime;
    for (const name in E.pools) {
      const pool = E.pools[name];
      for (let i = pool.length - 1; i >= 0; i--) if (pool[i].end + 0.06 < now) { release(pool[i]); pool.splice(i, 1); }
    }
    for (let i = E.dying.length - 1; i >= 0; i--) if (E.dying[i].end + 0.02 < now) { release(E.dying[i]); E.dying.splice(i, 1); }
  };

  E.voices = () => ({ fx: E.pools.fx.length, music: E.pools.music.length, dying: E.dying.length });

  return E;
}
