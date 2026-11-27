// Lane A structural proof (there is no listening in headless Chrome). Run with:
//   node tests/smoke.mjs --lane A --port 8108 --out /private/tmp/claude-501/gallery-A --eval tests/audio-proof.eval.js
// This file is the BODY of an async function receiving `game`, `sleep`, `shot` (see tests/smoke.mjs).
// It is not a node test (the name does not match *.test.js).
const audio = game.audio, out = {};
const offline = await import('/src/audio/offline.js');
const cam = game.renderer.camera.position;
const near = () => ({ x: cam.x + 3, y: cam.y, z: cam.z - 4 });
const optsFor = name => {
  if (name.startsWith('mob:') || name === 'arrow' || name === 'arrow-hit' || name === 'attack-hit') return near();
  if (name === 'place') return { block: 3, y: Math.floor(cam.y) };
  if (name === 'land') return { speed: 12 };
  return { block: [3, 1, 9, 5, 10, 30, 44, 23, 18, 7][(Math.random() * 10) | 0] };
};

// ---- live context
audio.unlock();
await sleep(1300);
const names = audio.names();
out.live = { started: audio.stats(), names: names.length };
for (const n of names) { audio.play(n, optsFor(n)); await sleep(90); }
out.live.afterEachOnce = audio.stats();
audio.play('no-such-sound', {});              // must be ignored silently
audio.play('break');                           // missing block id: falls back to the soft family
const t0 = performance.now();
for (let i = 0; i < 200; i++) {
  const n = names[i % names.length];
  audio.play(n, optsFor(n));
  if (i % 8 === 7) await sleep(16);
}
out.live.floodMs = +(performance.now() - t0).toFixed(1);
out.live.afterFlood = audio.stats();
await sleep(8000);
audio.update(0.016);
out.live.settled = audio.stats();

// Per-frame cost of update() and of a typical play().
let u0 = performance.now();
for (let i = 0; i < 2000; i++) audio.update(0.016);
out.live.updateMsPerCall = +((performance.now() - u0) / 2000).toFixed(4);
u0 = performance.now();
for (let i = 0; i < 20; i++) audio.play('break', { block: 3 });
out.live.breakPlayMs = +((performance.now() - u0) / 20).toFixed(3);
u0 = performance.now();
for (let i = 0; i < 20; i++) audio.play('step', { block: 1 });
out.live.stepPlayMs = +((performance.now() - u0) / 20).toFixed(3);

// Settings: off suspends, on resumes.
game.setSetting('sound', false);
await sleep(600);
out.live.soundOff = audio.stats().state;
game.setSetting('sound', true);
await sleep(600);
out.live.soundOn = audio.stats().state;
game.setSetting('volume', 0.5);
out.live.masterAtHalf = +audio.engine.master.gain.value.toFixed(3);
game.setSetting('volume', 0.8);

// ---- offline renders: every sound alone
out.sounds = {};
const L = { x: 3, y: 0, z: -4 };
for (const n of names) {
  const o = n.startsWith('mob:') || n === 'arrow' || n === 'arrow-hit' || n === 'attack-hit' ? L : n === 'place' ? { block: 3, y: 30 } : n === 'land' ? { speed: 12 } : { block: 3 };
  const r = await offline.renderSound(n, o, { seconds: n === 'death' || n === 'wake' ? 8 : 4, sampleRate: 32000 });
  out.sounds[n] = { peak: r.peak, rms: r.rms, s: r.audibleSeconds, ok: r.nonSilent && r.unclipped && !r.nan };
}
out.materials = {};
for (const [fam, id] of Object.entries({ soft: 1, sand: 5, wood: 9, stone: 3, clay: 7, leaf: 10, glass: 30, wool: 44, metal: 23, snow: 18 })) {
  const b = await offline.renderSound('break', { block: id }, { seconds: 2, sampleRate: 32000 });
  const p = await offline.renderSound('place', { block: id, y: 30 }, { seconds: 3, sampleRate: 32000 });
  const s = await offline.renderSound('step', { block: id }, { seconds: 1, sampleRate: 32000 });
  out.materials[fam] = { break: [b.peak, b.rms], place: [p.peak, p.rms], step: [s.peak, s.rms] };
}
out.allSoundsOk = Object.values(out.sounds).every(s => s.ok);

// ---- offline renders: ambience beds in stand-in worlds (20 s each, the real update loop every 0.25 s)
out.ambience = {};
const scenes = { day: {}, night: { night: 1 }, cave: { cave: true }, shore: { water: true }, heights: { height: 30 }, dawnChorus: { chorus: true } };
for (const [name, scene] of Object.entries(scenes)) {
  const r = await offline.renderAmbience(scene, 20);
  out.ambience[name] = { peak: r.peak, rms: r.rms, calls: r.stats.plays, liveNodesOverBaseline: r.stats.live - r.stats.baseline, ok: r.nonSilent && r.unclipped && !r.nan };
}
out.allAmbienceOk = Object.values(out.ambience).every(s => s.ok);
return out;
