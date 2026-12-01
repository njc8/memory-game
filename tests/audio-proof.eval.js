// Lane A structural proof (there is no listening in headless Chrome). Run with:
//   node tests/smoke.mjs --lane A4 --port 8406 --out /private/tmp/claude-501/gallery-A4/proof --eval tests/audio-proof.eval.js
// Options, as URL parameters through smoke's --query:
//   proof=office   only the office's part (phase 4): its live checks and its offline renders
//   wav            also hand back the office's renders as WAV files. Pipe the output through
//                  `node tests/audio-wav.mjs <dir>`, which writes one file per sound and prints the rest:
//   node tests/smoke.mjs --lane A4 --port 8406 --out <dir> --query wav --eval tests/audio-proof.eval.js | node tests/audio-wav.mjs <dir>/wav
// Story mode (the default) boots in the office, so the island's live checks (dusk, dawn, hurt, death) run
// only when the page is in the game layer (--query mode=host).
// This file is the BODY of an async function receiving `game`, `sleep`, `shot` (see tests/smoke.mjs).
// It is not a node test (the name does not match *.test.js).
const audio = game.audio, out = {};
const Q = new URLSearchParams(location.search), ONLY = Q.get('proof'), WAV = Q.has('wav'), ALL = !ONLY;
const offline = await import('/src/audio/offline.js');
const { encodeWav, trimEnd, toBase64 } = await import('/src/audio/wav.js');
const cam = game.renderer.camera.position;
const near = () => ({ x: cam.x + 3, y: cam.y, z: cam.z - 4 });
const USES = ['cooler', 'door', 'printer', 'shredder', 'cabinet'];
const optsFor = name => {
  if (name === 'office:use') return { kind: USES[(Math.random() * USES.length) | 0], ...near() };
  if (name === 'office:wind') return { seconds: 2 };
  if (name.startsWith('mob:') || name.startsWith('office:') || name === 'arrow' || name === 'arrow-hit' || name === 'attack-hit') return near();
  if (name === 'place') return { block: 3, y: Math.floor(cam.y) };
  if (name === 'land') return { speed: 12 };
  return { block: [3, 1, 9, 5, 10, 30, 44, 23, 18, 7][(Math.random() * 10) | 0] };
};
const fine = r => r.nonSilent && r.unclipped && !r.nan;
const round = (x, n = 5) => +(+x).toFixed(n);

// ---- live context
audio.unlock();
await sleep(1300);
const names = audio.names();
out.live = { started: audio.stats(), names: names.length, layer: game.layer, sampleRate: audio.engine.ctx.sampleRate, master: +audio.engine.master.gain.value.toFixed(3) };
// a blot bursts: its event is on the bus, and one voice answers it
{ const p = audio.stats().plays; game.bus.emit('entity:burst', near()); await sleep(80); out.live.burstVoices = audio.stats().plays - p; await sleep(700); }

// The story's opening plays out for real (a fresh story: two lines on black, then lane R's rows stutter on):
// no hum under the black, a clack and a flicker for every row, the hum full when they are all lit.
// Then the story is held still for the rest of the proof: its director would start the break and arrival 1
// in the middle of a measurement. (Its listeners still hear the events emitted here.)
if (game.story && !game.story.isStub && game.story.state) {
  const st = game.story.state, t0 = performance.now(), plays0 = audio.stats().plays, room = audio.room;
  const hum = () => +room.mix(performance.now() / 1000).hum.toFixed(3);
  const seen = { step: st.step, humInTheBlack: st.step === 'opening' || st.step === 'start' ? hum() : null, clacks: 0, on: 0, lights: [] };
  const offs = [game.bus.on('office:clack', e => { seen.clacks++; if (e && e.on) seen.on++; }), game.bus.on('office:lights', e => seen.lights.push(e.lit + '/' + e.of))];
  while ((st.step === 'start' || st.step === 'opening') && performance.now() - t0 < 30000) await sleep(100);
  seen.waitedMs = Math.round(performance.now() - t0); seen.stepAfter = st.step;
  seen.voices = audio.stats().plays - plays0; seen.humAfter = hum();
  for (const off of offs) if (typeof off === 'function') off();
  // (when the eval starts after the opening, or the save skips it, there is nothing to count)
  seen.ok = seen.clacks === 0 ? seen.humAfter === 1 : seen.humInTheBlack === 0 && seen.voices === seen.clacks + seen.on && seen.humAfter === 1;
  out.opening = seen;
  game.story.update = () => {};
}

// ---------------------------------------------------------------- the office, live (phase 4)
// A tap on what leaves the engine for the speakers: Chrome is muted, but the graph renders.
if (game.office && !game.office.isStub && game.layer === 'office' && audio.office) {
  const O = {}, E = audio.engine, room = audio.room, off = audio.office, bus = game.bus;
  const tap = E.ctx.createAnalyser(); tap.fftSize = 8192; E.out.connect(tap);
  const buf = new Float32Array(tap.fftSize);
  const level = () => { tap.getFloatTimeDomainData(buf); let p = 0, s = 0; for (const x of buf) { const a = x < 0 ? -x : x; if (a > p) p = a; s += x * x; } return { peak: round(p, 6), rms: round(Math.sqrt(s / buf.length), 6) }; };
  const plays = () => audio.stats().plays;
  const mix = () => { const m = room.mix(performance.now() / 1000); return { hushed: m.hushed, hum: round(m.hum, 3), air: m.air, fan: m.fan, shimmer: m.shimmer, warm: m.warm, birds: m.birds }; };
  // what the other lanes' own code emits while this runs (the story is live): listed, so a reading that was
  // disturbed can be told from one that was not
  const others = [];
  let mine = false;
  for (const t of ['office:lights', 'office:clack', 'office:step', 'office:use', 'office:printer', 'office:page', 'office:sheep', 'desktop:task', 'desktop:break', 'layer']) bus.on(t, () => { if (!mine) others.push(t + '@' + Math.round(performance.now())); });
  const emit = (t, e) => { mine = true; try { bus.emit(t, e); } finally { mine = false; } };
  const pos = (dx, dy, dz) => ({ x: cam.x + dx, y: cam.y + dy, z: cam.z + dz });

  O.levels = { island: audio.state.island, office: audio.state.office };
  // the room tone with every row lit
  emit('office:lights', { lit: 5, of: 5 });
  await sleep(1500);
  O.lit = { mix: mix(), heard: level() };
  // the hush: asked for by name, as the story does
  const cuts0 = off.state.cuts;
  audio.play('office:hush');
  await sleep(300);
  O.hush = { mix: mix(), heard: level(), cuts: off.state.cuts - cuts0 };
  O.hush.ok = O.hush.mix.hushed && O.hush.cuts === 1 && O.hush.heard.peak < 1e-5 && O.lit.heard.rms > 0.002;
  // the rows going out: a clack each, no flicker, and the room stays silent between them
  let p0 = plays();
  for (let k = 0; k < 5; k++) { emit('office:clack', { row: k, ...pos(2, 1.3, -10 + k * 2) }); emit('office:lights', { lit: 4 - k, of: 5 }); await sleep(120); }
  O.out = { mix: mix(), played: plays() - p0 };
  await sleep(900);
  O.out.heardAfter = level();
  O.out.ok = O.out.played === 5 && O.out.mix.hushed && O.out.mix.hum === 0 && O.out.heardAfter.peak < 1e-5;
  // the rows coming back on: a clack and a flicker each, and the hush is over
  p0 = plays();
  for (let k = 0; k < 5; k++) { emit('office:clack', { row: k, ...pos(2, 1.3, -10 + k * 2) }); emit('office:lights', { lit: k + 1, of: 5 }); await sleep(120); }
  O.on = { mix: mix(), played: plays() - p0 };
  await sleep(1500);
  O.on.heardAfter = level();
  O.on.ok = O.on.played === 10 && !O.on.mix.hushed && O.on.mix.hum === 1 && O.on.heardAfter.rms > 0.002;
  // a hush with a hold: the lights coming on inside it wait for it to end
  audio.play('office:hush', { seconds: 1.2 });
  emit('office:lights', { lit: 0, of: 5 });
  emit('office:lights', { lit: 5, of: 5 });
  await sleep(500);
  const held = mix().hushed, heldHeard = level();
  await sleep(1100);
  O.hold = { held, heldHeard, after: mix().hushed, ok: held && heldHeard.peak < 1e-5 && !mix().hushed };
  // things, pages, the sheep: one event each, one voice each (events the story does not act on)
  O.events = {};
  const once = async (label, t, e, want = 1) => { const p = plays(); emit(t, e); await sleep(60); O.events[label] = plays() - p; return plays() - p === want; };
  let eventsOk = true;
  eventsOk = await once('step', 'office:step', pos(0, -1.6, 0)) && eventsOk;
  eventsOk = await once('page', 'office:page', { kind: 'land', ...pos(1, 0, -2) }) && eventsOk;
  eventsOk = await once('sheep bleat', 'office:sheep', { kind: 'bleat', ...pos(-2, -1, -2) }) && eventsOk;
  eventsOk = await once('sheep step', 'office:sheep', { kind: 'step', ...pos(-2, -1.5, -2) }) && eventsOk;
  eventsOk = await once('sheep other', 'office:sheep', { kind: 'blink', ...pos(-2, -1.5, -2) }, 0) && eventsOk;
  eventsOk = await once('break closed', 'desktop:break', { open: false }, 0) && eventsOk;
  eventsOk = await once('break open', 'desktop:break', { open: true }) && eventsOk;
  { const p = plays(); audio.play('office:wind', { seconds: 1.5 }); await sleep(60); O.events.wind = plays() - p; eventsOk = O.events.wind === 1 && eventsOk; }
  O.eventsOk = eventsOk;
  // the printer: pages while it is on, faster and faster, and it stops when it is told to
  emit('office:printer', { on: true, ...pos(2, -0.5, -2) });
  await sleep(3200);
  const pages = off.state.pages, printing = off.state.printing;
  emit('office:printer', { on: false, ...pos(2, -0.5, -2) });
  await sleep(400);
  O.printer = { pages, printing, stopped: !off.state.printing, ok: printing && pages >= 3 && !off.state.printing };
  // per-frame cost in the office, and the most voices it has had at once
  await sleep(600);
  let u0 = performance.now();
  for (let i = 0; i < 4000; i++) audio.update(0.016);
  O.updateMicroseconds = round((performance.now() - u0) / 4000 * 1000, 2);
  O.voices = { now: audio.stats().voices, maxFx: audio.stats().maxFx };
  O.others = others.slice(0, 40);
  O.ok = !!(O.hush.ok && O.out.ok && O.on.ok && O.hold.ok && O.eventsOk && O.printer.ok);
  E.out.disconnect(tap);
  out.officeLive = O;
} else out.officeLive = { skipped: 'no office here (layer ' + game.layer + ')' };

if (ALL) {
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
    const o = n === 'office:use' ? { kind: 'door', ...L } : n === 'office:wind' ? { seconds: 3 }
      : n.startsWith('mob:') || n.startsWith('office:') || n === 'arrow' || n === 'arrow-hit' || n === 'attack-hit' ? L : n === 'place' ? { block: 3, y: 30 } : n === 'land' ? { speed: 12 } : { block: 3 };
    const r = await offline.renderSound(n, o, { seconds: n === 'death' || n === 'wake' ? 8 : 4, sampleRate: 32000 });
    out.sounds[n] = { peak: r.peak, rms: r.rms, s: r.audibleSeconds, ok: fine(r) };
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
    out.ambience[name] = { peak: r.peak, rms: r.rms, calls: r.stats.plays, liveNodesOverBaseline: r.stats.live - r.stats.baseline, ok: fine(r) };
  }
  out.allAmbienceOk = Object.values(out.ambience).every(s => s.ok);

  // ---- offline renders: music driven by a scripted clock through the real scheduler
  const sunset = now => (now < 1 ? { phase: 'day', night: 0 } : now < 37 ? { phase: 'dusk', night: (now - 1) / 36 } : { phase: 'night', night: 1 });
  const m = {};
  let r = await offline.renderMusic(sunset, 75);
  m.duskPiece = { peak: r.peak, rms: r.rms, audibleSeconds: r.audibleSeconds, counts: r.info, maxMusicVoices: r.stats.maxMusic, dropped: r.stats.dropped, ok: fine(r) };
  r = await offline.renderMusic(now => (now < 1 ? { phase: 'night', night: 1 } : { phase: 'dawn', night: Math.max(0, 1 - (now - 1) / 6) }), 12, { withAmbience: true });
  m.dawn = { peak: r.peak, rms: r.rms, counts: r.info, calls: r.stats.plays, ok: fine(r) };
  r = await offline.renderMusic(() => ({ phase: 'day', night: 0 }), 150);
  m.day150s = { peak: r.peak, rms: r.rms, audibleSeconds: r.audibleSeconds, counts: r.info, ok: fine(r) };
  // Stress: the dusk piece, the ambience and a break + place + step every quarter second, at full volume.
  const { SOUNDS } = await import('/src/audio/sfx.js');
  r = await offline.renderMusic(sunset, 40, {
    withAmbience: true, volume: 1,
    each(E, S, now) { SOUNDS.break(E, { block: 3 }, S); SOUNDS.place(E, { block: 30, y: 30 + (now * 4) % 12 }, S); SOUNDS.step(E, { block: 1 }, S); if (now % 2 < 0.25) SOUNDS.group(E, {}, S); },
  });
  m.stressFullVolume = { peak: r.peak, rms: r.rms, maxFx: r.stats.maxFx, maxMusic: r.stats.maxMusic, dropped: r.stats.dropped, rejected: r.stats.rejected, ok: fine(r) };
  out.music = m;
  out.allMusicOk = Object.values(m).every(x => x.ok);

  // ---- story mode: the Memory Game's tune (soft in the office, full at the ending), its hook, and the office
  const story = {};
  r = await offline.renderStory('first-colour', { full: false }, 18);
  story.firstSoft = { peak: r.peak, rms: r.rms, audibleSeconds: r.audibleSeconds, maxMusic: r.stats.maxMusic, dropped: r.stats.dropped, ok: fine(r) };
  r = await offline.renderStory('first-colour', { full: true }, 58);
  story.firstFull = { peak: r.peak, rms: r.rms, audibleSeconds: r.audibleSeconds, maxMusic: r.stats.maxMusic, dropped: r.stats.dropped, ok: fine(r) && r.stats.dropped === 0 };
  r = await offline.renderStory('window', {}, 5);
  story.windowHook = { peak: r.peak, rms: r.rms, ok: fine(r) };
  // the office: its room tone alone, then with a bird now and then outside, then the night's shimmer; and
  // in the island (level 0) it is silent
  r = await offline.renderOffice({ stage: 0 }, 12);
  story.officeRoom = { peak: r.peak, rms: r.rms, calls: r.stats.plays, ok: fine(r) && r.stats.plays === 0 };
  r = await offline.renderOffice({ stage: 2, glow: 1 }, 30);
  story.officeBirds = { peak: r.peak, rms: r.rms, calls: r.stats.plays, ok: fine(r) && r.stats.plays > 0 };
  r = await offline.renderOffice({ stage: 4, glow: 1, lamp: false }, 12);
  story.officeNight = { peak: r.peak, rms: r.rms, calls: r.stats.plays, ok: fine(r) && r.stats.plays > 3 };
  r = await offline.renderOffice({ stage: 2, glow: 1, level: 0 }, 8);
  story.officeAway = { peak: r.peak, calls: r.stats.plays, ok: r.peak < 0.002 && r.stats.plays === 0 };
  for (const n of ['story:birds', 'office:key', 'office:click']) {
    r = await offline.renderSound(n, {}, { seconds: n === 'story:birds' ? 10 : 1 });
    story[n] = { peak: r.peak, rms: r.rms, ok: fine(r) };
  }
  out.story = story;
  out.allStoryOk = Object.values(story).every(x => x.ok);
}

// ---------------------------------------------------------------- the office, offline (phase 4)
// Every new sound through the real engine, at the game's default volume, with the listener at the origin
// looking down -z. With `wav` in the URL each render also comes back as a WAV file.
{
  const F = {}, wav = {}, SR = 44100;
  const P = (x, y, z) => ({ x, y, z });
  const keep = (file, r, { whole = false } = {}) => {
    if (WAV) wav[file] = toBase64(encodeWav(whole ? r.channels : trimEnd(r.channels, r.sampleRate, 0.4), r.sampleRate));
  };
  const note = r => ({ peak: r.peak, rms: r.rms, s: r.audibleSeconds, voices: r.stats.maxFx });
  const render = { sampleRate: SR, keep: true };

  // the island, for comparison: the office must stay under it. A noisy sound's peak is a roll of the dice,
  // so the island's are rendered five times and the QUIETEST kept (six grass steps each time, as there are
  // six carpet steps below): the office's loudest must still be under it.
  const each = (n, f) => Array.from({ length: n }, (_, k) => f(k));
  const ref = {};
  for (const [k, n, o] of [['step', 'step', each(6, i => ({ block: 1, at: 0.1 + i * 0.52 }))], ['place', 'place', { block: 9, y: 30 }], ['break', 'break', { block: 3 }], ['unlock', 'unlock', {}], ['sheep', 'mob:sheep', P(-2, -1, -2.5)], ['skeleton', 'mob:skeleton', P(0, -1.2, -3)]]) {
    let peak = Infinity, rms = 0;
    for (let i = 0; i < 5; i++) { const r = await offline.renderSound(n, o, { seconds: 4, sampleRate: SR }); if (r.peak < peak) { peak = r.peak; rms = r.rms; } }
    ref[k] = { peak, rms };
  }
  { const r = await offline.renderAmbience({}, 20, { sampleRate: SR }); ref.dayAmbience = { peak: r.peak, rms: r.rms }; }
  {
    const r = await offline.renderScene(4.5, async (E, S) => {
      const { SOUNDS } = await import('/src/audio/sfx.js');
      SOUNDS.step(E, { block: 1, at: 0.2 }, S); SOUNDS.step(E, { block: 1, at: 0.7 }, S);
      SOUNDS.place(E, { block: 9, y: 30, at: 1.4 }, S); SOUNDS.break(E, { block: 3, at: 2.6 }, S);
    }, render);
    keep('reference-island-step-place-break', r);
  }
  F.reference = ref;

  // one-shots: [file, name, opts (or a list, each with its own `at`), seconds]
  const shots = [
    ['clack', 'office:clack', P(1.5, 1.4, -3), 1.5],
    ['flicker', 'office:flicker', P(1.5, 1.4, -3), 2],
    ['step', 'office:step', each(6, k => ({ ...P(0, -1.6, 0), at: 0.1 + k * 0.52 })), 4],
    ['use-cooler', 'office:use', { kind: 'cooler', ...P(0.6, -0.4, -1) }, 1.5],
    ['use-door', 'office:use', { kind: 'door', ...P(-0.8, -0.3, -1) }, 1.5],
    ['use-printer', 'office:use', { kind: 'printer', ...P(0.5, -0.5, -0.9) }, 1],
    ['use-shredder', 'office:use', { kind: 'shredder', ...P(-0.6, -0.8, -0.9) }, 1.5],
    ['use-cabinet', 'office:use', { kind: 'cabinet', ...P(-1, -0.6, -0.8) }, 1.5],
    ['chime', 'office:chime', P(0, -0.2, -0.6), 1.5],
    ['alert', 'office:alert', P(0, -0.2, -0.6), 1.5],
    ['page-flutter', 'office:page', each(3, k => ({ kind: 'flutter', ...P(-2 + k * 2, 0, -2), at: 0.1 + k * 0.8 })), 3],
    ['page-slap', 'office:page', each(3, k => ({ kind: 'slap', ...P(-2 + k * 2, 0, -2), at: 0.1 + k * 0.8 })), 3],
    ['page-land', 'office:page', each(3, k => ({ kind: 'land', ...P(-2 + k * 2, -1.5, -2), at: 0.1 + k * 0.8 })), 3],
    ['sheep-hooves', 'office:hoof', each(8, k => ({ ...P(-4 + k * 0.6, -1.5, -3), at: 0.1 + k * 0.3 + (k % 2) * 0.08 })), 3.2],
    ['sheep-bleat', 'mob:sheep', P(-2, -1, -2.5), 2],
    ['wind', 'office:wind', { seconds: 6 }, 7.5],
    ['wind-dive', 'office:wind', { seconds: 1.8 }, 3],
    // the island's two new night creatures (part 2): the spider's call three times, a blot bursting twice
    ['spider', 'mob:spider', each(3, k => ({ ...P(-2 + k * 2, -1.2, -3), at: 0.1 + k * 1.0 })), 3.6],
    ['blot-burst', 'mob:burst', each(2, k => ({ ...P(-1.5 + k * 3, -1, -3), at: 0.1 + k * 1.3 })), 3.2],
    // phase 5: the errand at the printer and the shredder (the job light's tick, one page printed, a page
    // shredded), and the stamp chore's rubber stamp (under your hand, not placed)
    ['job-light', 'office:job', each(3, k => ({ ...P(0.5, -0.5, -0.9), at: 0.1 + k * 1.2 })), 3.8],
    ['print-one-page', 'office:whir', P(0.5, -0.5, -0.9), 2],
    ['shred-a-page', 'office:shred', P(-0.6, -0.8, -0.9), 2],
    ['stamp', 'office:stamp', each(3, k => ({ at: 0.1 + k * 0.7 })), 2.4],
  ];
  // how much of a render lies under `hz` (rms after four one-pole lowpasses over the left channel, against the
  // whole): near 0 none of it, near 1 all of it
  const lowShare = (r, hz) => {
    const k = Math.exp(-2 * Math.PI * hz / r.sampleRate), y = [0, 0, 0, 0];
    let lo = 0, all = 0;
    for (const x of r.channels[0]) { let v = x; for (let i = 0; i < 4; i++) v = y[i] = y[i] * k + v * (1 - k); lo += v * v; all += x * x; }
    return all ? round(Math.sqrt(lo / all), 3) : 0;
  };
  // Every repeat of a noisy sound differs, so each is rendered eight more times and its range of peaks kept:
  // the loudest is what the island is compared with below. (The computer's two are the same every time, and
  // the wind and the bleat are long: once each.)
  const ONCE = new Set(['chime', 'alert', 'wind', 'wind-dive', 'sheep-bleat']);
  F.sounds = {};
  for (const [file, name, o, seconds] of shots) {
    const r = await offline.renderSound(name, o, { seconds, ...render });
    F.sounds[file] = { ...note(r), under120Hz: lowShare(r, 120), ok: fine(r) };
    keep(file, r);
    if (ONCE.has(file)) continue;
    let least = r.peak, most = r.peak;
    for (let k = 0; k < 8; k++) { const x = await offline.renderSound(name, o, { seconds, sampleRate: SR }); least = Math.min(least, x.peak); most = Math.max(most, x.peak); }
    F.sounds[file].range = [least, most];
  }
  const loudest = file => (F.sounds[file].range ? F.sounds[file].range[1] : F.sounds[file].peak);
  // a kind that makes no sound makes none
  { const r = await offline.renderSound('office:use', { kind: 'plant', ...P(1, 0, -1) }, { seconds: 1, sampleRate: SR }); F.sounds['use-plant (silent)'] = { peak: r.peak, ok: r.peak === 0 && r.stats.plays === 0 }; }
  // the two chimes are the same every time: render the chime twice and compare sample for sample
  {
    const a = await offline.renderSound('office:chime', {}, { seconds: 1, ...render }), b = await offline.renderSound('office:chime', {}, { seconds: 1, ...render });
    let diff = 0;
    for (let i = 0; i < a.channels[0].length; i++) diff = Math.max(diff, Math.abs(a.channels[0][i] - b.channels[0][i]));
    F.sounds['chime twice'] = { diff, ok: diff < 1e-6 };
  }

  // scenes: the room itself. Five rows of lights: the far one first, the last one overhead.
  const lit = n => ({ lit: n, of: 5 });
  const rowAt = k => P(3 - k * 0.6, 1.4, -13 + k * 3);
  const rows = (t0, f, every = 1) => each(5, k => f(k, t0 + k * every)).flat();
  const scenes = [
    ['room-tone', 9, [], {}],
    // the opening as lanes S and R play it: black (no row lit, only the building's air), then the rows
    // stutter on 0.42 s apart, each with its clack and its flicker, and the hum builds
    ['lights-on', 9, [{ t: 0, opening: true }, { t: 2.5, bus: 'office:lights', e: lit(0) },
      ...rows(2.5, (k, t) => [{ t, bus: 'office:clack', e: { row: k, on: true, ...rowAt(k) } }, { t, bus: 'office:lights', e: lit(k + 1) }], 0.42), { t: 5.2, opening: false }], {}],
    ['lights-out', 10, rows(3, (k, t) => [{ t, bus: 'office:clack', e: { row: k, on: false, ...rowAt(k) } }, { t, bus: 'office:lights', e: lit(4 - k) }]), {}],
    ['hush', 8, [{ t: 4, name: 'office:hush' }], {}],
    // (lane H's event says where the tray is)
    ['printer-running', 11, [{ t: 0.5, bus: 'office:printer', e: { on: true, ...P(1.5, -0.5, -2) } }, { t: 8.5, bus: 'office:printer', e: { on: false, ...P(1.5, -0.5, -2) } }], {}],
    ['stage-4-fireflies', 14, [], { stage: 4 }],
    ['stage-5-morning', 16, [], { stage: 5, glow: 1, dawn: 1 }],
    // arrival 1: the room, the cooler's glug, the hush, the five rows going out a second apart, silence,
    // and the first sound that is not the office
    ['arrival-1', 29, [
      { t: 4, bus: 'office:use', e: { kind: 'cooler', ...P(0.5, -0.4, -1) } },
      { t: 4.75, name: 'office:hush' },
      ...rows(6, (k, t) => [{ t, bus: 'office:clack', e: { row: k, on: false, ...rowAt(k) } }, { t, bus: 'office:lights', e: lit(4 - k) }]),
      { t: 14, name: 'story:first-colour', opts: { full: false } },
    ], {}],
  ];
  F.scenes = {};
  const kept = {};
  for (const [file, seconds, events, scene] of scenes) {
    const r = await offline.renderOfficeScene(seconds, events, scene, render);
    F.scenes[file] = { ...note(r), plays: r.stats.plays, dropped: r.stats.dropped, rejected: r.stats.rejected, overBaseline: r.stats.live - r.stats.baseline, ok: fine(r) };
    kept[file] = r;
    keep(file, r, { whole: true });
  }
  // the silences are true silences: not one sample above nothing
  const quiet = (file, from, to) => round(offline.peakBetween(kept[file], from, to), 7);
  const S1 = F.scenes;
  S1.hush.before = round(offline.peakBetween(kept.hush, 2, 4), 5);
  S1.hush.after = quiet('hush', 4.1, 8);
  S1.hush.ok = S1.hush.ok && S1.hush.before > 0.005 && S1.hush.after < 1e-6;
  const a1 = S1['arrival-1'];
  a1.silences = { afterHush: quiet('arrival-1', 4.85, 5.95), betweenClacks: Math.max(...each(4, k => quiet('arrival-1', 6.6 + k, 6.95 + k))), beforeTune: quiet('arrival-1', 10.6, 13.95) };
  a1.clacks = each(5, k => round(offline.peakBetween(kept['arrival-1'], 6 + k, 6.5 + k), 4));
  a1.tune = round(offline.peakBetween(kept['arrival-1'], 14, 29), 4);
  a1.ok = a1.ok && Object.values(a1.silences).every(x => x < 1e-6) && a1.clacks.every(x => x > 0.01) && a1.tune > 0.02;
  // lights out without a hush: the hum goes, the building's air stays; lights on: the hum builds
  S1['lights-out'].end = round(offline.peakBetween(kept['lights-out'], 8.5, 10), 5);
  S1['lights-on'].dark = round(offline.peakBetween(kept['lights-on'], 1.5, 2.4), 5);
  S1['lights-on'].litUp = round(offline.peakBetween(kept['lights-on'], 7.5, 9), 5);
  S1['lights-on'].ok = S1['lights-on'].ok && S1['lights-on'].litUp > S1['lights-on'].dark && S1['lights-on'].plays === 10;
  S1['lights-out'].ok = S1['lights-out'].ok && S1['lights-out'].plays === 5 && S1['lights-out'].end > 0.001;
  S1['printer-running'].pages = kept['printer-running'].info.office.pages;
  S1['printer-running'].ok = S1['printer-running'].ok && S1['printer-running'].pages >= 10;
  S1['stage-4-fireflies'].ok = S1['stage-4-fireflies'].ok && S1['stage-4-fireflies'].plays > 3;
  S1['stage-5-morning'].ok = S1['stage-5-morning'].ok && S1['stage-5-morning'].plays > 3;

  // the office is quieter than the island: each sound under its nearest relative there
  // (the bleat is not in the list: in the room it is the island's own 'mob:sheep', untouched)
  const s = F.sounds, sc = F.scenes;
  F.quieter = {
    'carpet step < grass step': [loudest('step'), ref.step.peak],
    'clack < breaking stone': [loudest('clack'), ref.break.peak],
    'flicker < its clack': [loudest('flicker'), s.clack.range[0]],
    'chime < the "you remember" chime': [s.chime.peak, ref.unlock.peak],
    'alert < the "you remember" chime': [s.alert.peak, ref.unlock.peak],
    'cooler < placing a block': [loudest('use-cooler'), ref.place.peak],
    'door < placing a block': [loudest('use-door'), ref.place.peak],
    'printer button < placing a block': [loudest('use-printer'), ref.place.peak],
    'shredder < placing a block': [loudest('use-shredder'), ref.place.peak],
    'cabinet < placing a block': [loudest('use-cabinet'), ref.place.peak],
    'page < placing a block': [Math.max(loudest('page-flutter'), loudest('page-slap'), loudest('page-land')), ref.place.peak],
    'hooves < grass step': [loudest('sheep-hooves'), ref.step.peak],
    'wind < breaking stone': [s.wind.peak, ref.break.peak],
    'spider < the skeleton\'s rattle': [loudest('spider'), ref.skeleton.peak],
    'blot bursting < breaking stone (no bang)': [loudest('blot-burst'), ref.break.peak],
    'blot bursting: almost nothing under 120 Hz (no thump)': [s['blot-burst'].under120Hz, 0.05],
    'printer running < breaking stone': [sc['printer-running'].peak, ref.break.peak],
    'room tone (rms) < the island by day (rms)': [sc['room-tone'].rms, ref.dayAmbience.rms],
    'stage 4 (rms) < the room tone (rms)': [sc['stage-4-fireflies'].rms, sc['room-tone'].rms],
    'stage 5 (rms) < the island by day (rms)': [sc['stage-5-morning'].rms, ref.dayAmbience.rms],
  };
  F.quieterOk = Object.values(F.quieter).every(([a, b]) => a < b);
  F.ok = Object.values(F.sounds).every(x => x.ok) && Object.values(F.scenes).every(x => x.ok) && F.quieterOk;
  out.office = F;
  if (WAV) out.wav = wav;
}

// ---- live: cross into dusk and later into dawn in the running game, and the event-driven island sounds
if (ALL && game.layer === 'game') {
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

  // the event-driven sounds (no other lane plays these)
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
}

// ---- last, because the story acts on these too: using things and finishing a task, as the lanes emit them
if (out.officeLive && !out.officeLive.skipped) {
  const plays = () => audio.stats().plays, W = {};
  if (audio.state.dimmed) { audio.play('wake'); await sleep(200); }
  const once = async (label, t, e, want) => { const p = plays(); game.bus.emit(t, e); await sleep(80); W[label] = plays() - p; return W[label] >= want[0] && W[label] <= want[1]; };
  let ok = true;
  // (the story may answer with sounds of its own, so "at least one" for the kinds that sound)
  for (const kind of USES) ok = await once('use ' + kind, 'office:use', { id: kind, kind, ...near() }, [1, 3]) && ok;
  ok = await once('use plant', 'office:use', { id: 'plant', kind: 'plant', ...near() }, [0, 0]) && ok;
  ok = await once('task started', 'desktop:task', { name: 'proof', done: false }, [0, 0]) && ok;
  await sleep(300);
  ok = await once('task done', 'desktop:task', { name: 'proof', done: true }, [1, 3]) && ok;
  W.ok = ok;
  out.officeLive.wired = W;
  out.officeLive.ok = out.officeLive.ok && ok;
}
return out;
