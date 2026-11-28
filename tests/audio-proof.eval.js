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
await sleep(250);
out.live.masterAtHalf = +audio.engine.master.gain.value.toFixed(3);   // volume squared: 0.25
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

// ---- offline renders: music driven by a scripted clock through the real scheduler
const sunset = now => (now < 1 ? { phase: 'day', night: 0 } : now < 37 ? { phase: 'dusk', night: (now - 1) / 36 } : { phase: 'night', night: 1 });
const m = {};
let r = await offline.renderMusic(sunset, 75);
m.duskPiece = { peak: r.peak, rms: r.rms, audibleSeconds: r.audibleSeconds, counts: r.info, maxMusicVoices: r.stats.maxMusic, dropped: r.stats.dropped, ok: r.nonSilent && r.unclipped && !r.nan };
r = await offline.renderMusic(now => (now < 1 ? { phase: 'night', night: 1 } : { phase: 'dawn', night: Math.max(0, 1 - (now - 1) / 6) }), 12, { withAmbience: true });
m.dawn = { peak: r.peak, rms: r.rms, counts: r.info, calls: r.stats.plays, ok: r.nonSilent && r.unclipped && !r.nan };
r = await offline.renderMusic(() => ({ phase: 'day', night: 0 }), 150);
m.day150s = { peak: r.peak, rms: r.rms, audibleSeconds: r.audibleSeconds, counts: r.info, ok: r.nonSilent && r.unclipped && !r.nan };
// Stress: the dusk piece, the ambience and a break + place + step every quarter second, at full volume.
const { SOUNDS } = await import('/src/audio/sfx.js');
r = await offline.renderMusic(sunset, 40, {
  withAmbience: true, volume: 1,
  each(E, S, now) { SOUNDS.break(E, { block: 3 }, S); SOUNDS.place(E, { block: 30, y: 30 + (now * 4) % 12 }, S); SOUNDS.step(E, { block: 1 }, S); if (now % 2 < 0.25) SOUNDS.group(E, {}, S); },
});
m.stressFullVolume = { peak: r.peak, rms: r.rms, maxFx: r.stats.maxFx, maxMusic: r.stats.maxMusic, dropped: r.stats.dropped, rejected: r.stats.rejected, ok: r.nonSilent && r.unclipped && !r.nan };
out.music = m;
out.allMusicOk = Object.values(m).every(x => x.ok);

// ---- story mode: the Memory Game's tune (soft in the office, full at the ending), its hook, and the office
const story = {};
r = await offline.renderStory('first-colour', { full: false }, 18);
story.firstSoft = { peak: r.peak, rms: r.rms, audibleSeconds: r.audibleSeconds, maxMusic: r.stats.maxMusic, dropped: r.stats.dropped, ok: r.nonSilent && r.unclipped && !r.nan };
r = await offline.renderStory('first-colour', { full: true }, 58);
story.firstFull = { peak: r.peak, rms: r.rms, audibleSeconds: r.audibleSeconds, maxMusic: r.stats.maxMusic, dropped: r.stats.dropped, ok: r.nonSilent && r.unclipped && !r.nan && r.stats.dropped === 0 };
r = await offline.renderStory('window', {}, 5);
story.windowHook = { peak: r.peak, rms: r.rms, ok: r.nonSilent && r.unclipped && !r.nan };
// the office: its room tone alone, then with the birds outside, then the crickets of the night; and in the
// island (level 0) it is silent
r = await offline.renderOffice({ stage: 0 }, 12);
story.officeRoom = { peak: r.peak, rms: r.rms, calls: r.stats.plays, ok: r.nonSilent && r.unclipped && !r.nan && r.stats.plays === 0 };
r = await offline.renderOffice({ stage: 2, glow: 1 }, 30);
story.officeBirds = { peak: r.peak, rms: r.rms, calls: r.stats.plays, ok: r.nonSilent && r.unclipped && !r.nan && r.stats.plays > 0 };
r = await offline.renderOffice({ stage: 4, glow: 1, lamp: false }, 12);
story.officeNight = { peak: r.peak, rms: r.rms, calls: r.stats.plays, ok: r.nonSilent && r.unclipped && !r.nan && r.stats.plays > 3 };
r = await offline.renderOffice({ stage: 2, glow: 1, level: 0 }, 8);
story.officeAway = { peak: r.peak, calls: r.stats.plays, ok: r.peak < 0.002 && r.stats.plays === 0 };
for (const n of ['story:birds', 'office:key', 'office:click']) {
  r = await offline.renderSound(n, {}, { seconds: n === 'story:birds' ? 10 : 1 });
  story[n] = { peak: r.peak, rms: r.rms, ok: r.nonSilent && r.unclipped && !r.nan };
}
out.story = story;
out.allStoryOk = Object.values(story).every(x => x.ok);

// ---- live: cross into dusk and later into dawn in the running game
if (audio.state.dimmed) { audio.play('wake'); await sleep(200); }
game.time.t = 0.6195;
await sleep(1500);
const mu = audio.music;
out.live.dusk = { phase: game.time.phase(), piece: mu.state.piece, queued: mu.queued, counts: { ...mu.state.counts } };
await sleep(6000);
out.live.duskPlaying = { musicVoices: audio.stats().voices.music, maxMusic: audio.stats().maxMusic };
game.time.t = 0.9595;
await sleep(1500);
out.live.dawn = { phase: game.time.phase(), piece: mu.state.piece, chorus: audio.ambience.state.chorusUntil > audio.engine.ctx.currentTime, counts: { ...mu.state.counts } };

// ---- live: the event-driven sounds (no other lane plays these)
const me = game.localPlayer, ev = {};
const plays0 = audio.stats().plays;
game.memories.collect(me, ['oak_planks'], { source: 'block' });
await sleep(250);
ev.unlockChimed = audio.stats().plays > plays0;
ev.musicDucked = +audio.engine.buses.music.ducks[0].value.toFixed(2);
game.authority.damagePlayer(me.id, 3, { type: 'test' });
await sleep(100);
ev.hurtPlayed = audio.stats().plays > plays0 + 1;
game.authority.damagePlayer(me.id, 999, { type: 'test' });
await sleep(1500);
ev.deadDimmed = audio.state.dimmed;
ev.dimCutoff = Math.round(audio.engine.dim.frequency.value);
ev.musicQueueAfterDeath = audio.music.queued;
game.wake();
await sleep(2500);
ev.wokeUndimmed = !audio.state.dimmed;
ev.dimCutoffAfterWake = Math.round(audio.engine.dim.frequency.value);
out.live.events = ev;
await sleep(9000);
audio.update(0.016);
out.live.final = audio.stats();
return out;
