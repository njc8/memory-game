// Offline renders for the structural proof (there is no listening in headless Chrome): render sounds into
// an OfflineAudioContext through the real engine and measure peak, RMS and NaNs.
//
//   renderSound(name, opts?, {seconds, sampleRate, volume})          one named sound, alone
//   renderScene(seconds, setup, {sampleRate, volume, step})           anything: setup(E, S, ctx) may return
//                                                                    tick(now) which runs every `step` s
//                                                                    while rendering (music, ambience, floods)
//   renderAmbience(scene, seconds)    the ambience in a stand-in world: scene {night, cave, water, height, chorus}
//   renderMusic(script, seconds)      the music scheduler with a scripted clock: script(now) -> {phase, night}
//   renderStory(name, opts, seconds)  one of the story's pieces (music.js playStory) through the scheduler,
//                                    heard from the office (opts.layer, default 'office') or the island
//   renderOffice(scene, seconds)      the office's sound (office.js): scene {stage, glow, lamp, dawn, level}
import { createEngine } from './engine.js';
import { SOUNDS } from './sfx.js';
import { createAmbience } from './ambience.js';
import { createMusic } from './music.js';
import { createOfficeSound } from './office.js';
import { WATER } from '../world/blocks.js';

export function makeState(E, extra = {}) {
  return {
    night: 0, sea: 26, sneak: false, sprint: false, stepSide: 1, dimmed: false, underwater: false,
    dimWorld(on) { this.dimmed = on; },
    duck(seconds) { E.duck(seconds); },
    ...extra,
  };
}

export function analyse(buf) {
  let peak = 0, sum = 0, nan = 0, loud = 0;
  const n = buf.length, ch = buf.numberOfChannels;
  for (let c = 0; c < ch; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < n; i++) {
      const x = d[i];
      if (x !== x) { nan++; continue; }
      const a = x < 0 ? -x : x;
      if (a > peak) peak = a;
      if (a > 0.001) loud++;
      sum += x * x;
    }
  }
  const rms = Math.sqrt(sum / (n * ch));
  return {
    peak: +peak.toFixed(4), rms: +rms.toFixed(5), nan,
    audibleSeconds: +(loud / ch / buf.sampleRate).toFixed(2),
    nonSilent: peak > 0.002, unclipped: peak < 1.0,
  };
}

export async function renderScene(seconds, setup, { sampleRate = 44100, volume = 0.8, step = 0.25 } = {}) {
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * sampleRate), sampleRate);
  const E = createEngine(ctx, { offline: true });
  E.master.gain.value = volume * volume;
  const S = makeState(E);
  const tick = await setup(E, S, ctx);
  if (typeof tick === 'function') {
    for (let t = step; t < seconds; t += step) {
      const at = t;
      ctx.suspend(at).then(() => { try { E.sweep(); tick(at); } finally { ctx.resume(); } });
    }
  }
  const buf = await ctx.startRendering();
  return { ...analyse(buf), stats: { ...E.stats, voices: E.voices() }, info: S.info || null };
}

export function renderSound(name, opts = {}, { seconds = 3, sampleRate = 44100, volume = 0.8 } = {}) {
  return renderScene(seconds, (E, S) => {
    if (!SOUNDS[name]) throw new Error('no sound ' + name);
    SOUNDS[name](E, { ...opts, at: 0.05 }, S);
  }, { sampleRate, volume });
}

// A stand-in game for ambience renders: open ground, a cave (stone all round, no sky light), or a shore.
export function fakeGame({ cave = false, water = false, height = 0 } = {}) {
  const feet = 27 + height;
  return {
    mode: 'play',
    world: { sea: 26, get: (x, y, z) => (cave ? 3 : water ? (y <= 25 ? WATER : 0) : y <= 26 ? 1 : 0) },
    light: { getSky: () => (cave ? 0 : 15) },
    localPlayer: { body: { pos: { x: 100.5, y: feet, z: 100.5 } } },
  };
}

export function renderAmbience(scene = {}, seconds = 20, opts = {}) {
  return renderScene(seconds, (E, S) => {
    S.night = scene.night || 0;
    const amb = createAmbience(E, fakeGame(scene), S);
    if (scene.chorus) amb.dawnChorus(seconds);
    let last = 0;
    return now => { amb.update(now - last); last = now; };
  }, { sampleRate: 22050, ...opts });
}

export function renderMusic(script, seconds = 70, opts = {}) {
  return renderScene(seconds, (E, S) => {
    let cur = script(0);
    const game = { time: { phase: () => cur.phase, nightAmount: () => cur.night } };
    const mus = createMusic(E, game, S, opts.withAmbience ? createAmbience(E, fakeGame({}), S) : null);
    S.info = mus.state.counts;
    return now => { cur = script(now); S.night = cur.night; mus.update(); if (opts.each) opts.each(E, S, now); };
  }, { sampleRate: 22050, ...opts });
}

export function renderStory(name, opts = {}, seconds = 20, render = {}) {
  return renderScene(seconds, (E, S) => {
    const game = { layer: opts.layer || 'office', time: { phase: () => 'day', nightAmount: () => 0 } };
    const mus = createMusic(E, game, S, null);
    mus.playStory(name, opts, 0.1);
    S.info = { counts: mus.state.counts, storyEnd: mus.state.storyEnd };
    return () => { mus.update(); };
  }, { sampleRate: 22050, step: 0.1, ...render });
}

export function renderOffice(scene = {}, seconds = 20, render = {}) {
  return renderScene(seconds, (E, S) => {
    S.office = scene.level == null ? 1 : scene.level;
    const game = { office: { state: { stage: scene.stage || 0, glow: scene.glow || 0, lamp: scene.lamp !== false, dawn: scene.dawn || 0 } } };
    const off = createOfficeSound(E, game, S);
    let last = 0;
    return now => { off.update(now - last); last = now; };
  }, { sampleRate: 22050, ...render });
}
