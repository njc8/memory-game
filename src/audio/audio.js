// Lane A: all sound and music, synthesized in the browser with the Web Audio API.
//
// createAudio(game) -> { unlock(), play(name, opts), update(dt), setEnabled(bool), setVolume(0..1) }
//   unlock()      from a user gesture (Begin / Resume): creates or resumes the AudioContext, fades in over 1 s.
//   play(n, o)    a named sound (list in docs/lanes/A.md and SOUNDS in sfx.js); unknown names are ignored.
//                 o.block = block id (material family), o.x/y/z = positional relative to the camera.
//   update(dt)    listener, voice cleanup, ambience (ambience.js) and day-shaped music (music.js).
//                 Cheap: a few microseconds a frame, plus the voices a due note creates.
// Extras: stats() and names() for the structural proofs (offline.js renders through an OfflineAudioContext).
//
// The module also listens on game.bus for the sounds no other lane plays: "you remember" chimes
// (item:unlocked, memory:group), hurt, death, wake, and a blot's burst (entity:burst). The first five are
// de-duplicated, so a lane that also calls play('unlock') directly never doubles them.
//
// The office (story mode) is heard from events too: the lanes that build the room emit what happens in it
// (office-model.js EVENTS) and this module turns each into its sound. The story itself asks for two things
// by name: play('office:hush', {seconds}) and play('office:wind', {seconds}). What the room should sound
// like (the lights' hum, the hush, the stage) is kept in a room model that hears every event even while
// sound is off, so turning it on later finds the room as it is.
import { createEngine, clamp } from './engine.js';
import { SOUNDS } from './sfx.js';
import { createAmbience } from './ambience.js';
import { createMusic } from './music.js';
import { createOfficeSound } from './office.js';
import { createRoomModel, soundForEvent, EVENTS } from './office-model.js';

// Names that start one of the story's pieces of music (music.js playStory) rather than a one-shot.
const PIECES = { 'story:first-colour': 'first-colour', 'story:window': 'window' };

// Minimum seconds between two plays of the same name (bursts of events merge into one sound).
const DEDUPE = { unlock: 0.45, group: 0.8, hurt: 0.2, death: 3, wake: 3, 'office:chime': 0.15, 'office:alert': 0.5 };

// One way to play a name, shared by the game (createAudio) and the offline proof renders (offline.js):
// the room model hears it first (the hush, the lights, the printer and the clacks are its business), then
// the story's pieces, then the one-shots. parts() -> {E, mus, off}, any of them null until the engine runs;
// gate() says whether one-shots may sound now.
export function createPlayer(parts, S, room, clock, { gate = () => true, warn = () => {} } = {}) {
  const lastPlayed = new Map();
  function one(name, o) {
    const { E, mus } = parts();
    if (!E || !gate()) return;
    if (PIECES[name]) { if (mus) { try { mus.playStory(PIECES[name], o); } catch (e) { warn(name + ' failed', e); } } return; }
    const fn = SOUNDS[name];
    if (!fn) return;
    const gap = DEDUPE[name];
    if (gap) {
      const now = E.ctx.currentTime, last = lastPlayed.get(name);
      if (last != null && now - last < gap) return;
      lastPlayed.set(name, now);
    }
    try { fn(E, o, S); } catch (e) { warn(name + ' failed', e); }
  }
  return function play(name, opts) {
    const o = opts || {};
    const heard = room.hear(name, o, clock());
    if (!heard) { one(name, o); return; }
    const { off } = parts();
    if (off && gate()) { try { off.sync(); } catch (e) { warn(name + ' failed', e); } }      // a hush cuts now, not a frame later
    for (let i = 0; i < heard.length; i++) one(heard[i].name, heard[i].opts);
  };
}

export function createAudio(game) {
  const settings = game.settings || {};
  let enabled = settings.sound !== false;
  let volume = clamp(Number(settings.volume != null ? settings.volume : 0.8) || 0, 0, 1);
  let E = null, amb = null, mus = null, off = null, ambLevel = 1, unlocked = false, hidden = typeof document !== 'undefined' && document.hidden, suspendTimer = 0, warned = 0;
  const room = createRoomModel();
  const clock = () => performance.now() / 1000;          // the room model's clock (it runs while sound is off)

  // Shared state the sounds read (night softens the build notes, dim follows death and water).
  const S = {
    night: 0, sea: game.world ? game.world.sea : 26, dimmed: false, underwater: false, cutoff: 20000,
    island: 1, office: 0,          // story mode: how much of each place is heard (see layers() below)
    officeNow: null,               // game.office.state as read this frame (office.js reads the stage from it)
    sneak: false, sprint: false, stepSide: 1,
    dimWorld(on) { S.dimmed = on; applyDim(); setLevels(); },
    duck(seconds) { if (E) E.duck(seconds); },
  };

  const target = () => (enabled && !hidden ? volume * volume : 0);
  const warn = (what, e) => { if (warned++ < 6) console.warn('[audio] ' + what, e); };
  const parts = { E: null, mus: null, off: null };
  const play = createPlayer(() => parts, S, room, clock, { gate: () => enabled && !hidden && E.ready(), warn });

  function ensure() {
    if (E) return true;
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return false;
    try { E = createEngine(new AC({ latencyHint: 'interactive' })); }
    catch (e) { warn('could not start the audio engine', e); E = null; return false; }
    try { amb = createAmbience(E, game, S); } catch (e) { warn('ambience failed to start', e); amb = null; }
    try { mus = createMusic(E, game, S, amb); } catch (e) { warn('music failed to start', e); mus = null; }
    if (game.office) {
      try { off = createOfficeSound(E, game, S, room, { clock, onHush: fade => { if (mus) mus.hush(fade); } }); }
      catch (e) { warn('the office sound failed to start', e); off = null; }
    }
    parts.E = E; parts.mus = mus; parts.off = off;
    applyDim(); setLevels();                     // a death or a dive that happened while sound was off
    return true;
  }

  function fadeTo(v, seconds) {
    if (!E) return;
    const t = E.ctx.currentTime, g = E.master.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(Math.max(0.0001, g.value), t);
    g.linearRampToValueAtTime(v, t + seconds);
  }
  function wakeUp(fade) {
    clearTimeout(suspendTimer);
    if (!ensure()) return;
    fadeTo(target(), fade);
    if (E.ctx.state !== 'running') E.ctx.resume().catch(() => {});
  }
  function sleep(fade) {
    if (!E) return;
    fadeTo(0, fade);
    clearTimeout(suspendTimer);
    suspendTimer = setTimeout(() => {
      if (E && target() === 0 && E.ctx.state === 'running') E.ctx.suspend().catch(() => {});
    }, fade * 1000 + 150);
  }

  function applyDim() {
    if (!E) return;
    const cut = S.dimmed ? 650 : S.underwater ? 750 : 20000;
    if (cut === S.cutoff) return;
    S.cutoff = cut;
    E.dim.frequency.setTargetAtTime(cut, E.ctx.currentTime, S.dimmed ? 0.9 : S.underwater ? 0.06 : 0.35);
  }

  // The world's ambience steps back while paused or dimmed (death).
  function setLevels() {
    if (!E) return;
    const live = game.mode === 'play' || game.mode === 'inventory' || game.mode === 'note' || game.mode === 'resuming';
    const a = (S.dimmed ? 0.35 : 1) * (live || game.mode === 'dead' ? 1 : 0.6);
    if (a !== ambLevel) { ambLevel = a; E.setBus('amb', a, 0.8); }
  }

  // Story mode has two places. The island is heard in the game layer; the grey office at the desk. At the
  // ending the walls peel away and one gives way to the other with them.
  function layers() {
    const o = game.office, os = o && !o.isStub && o.state;
    const peel = os ? (os.placed ? 1 : Number(os.peel) || 0) : 0;
    const inOffice = !!game.layer && game.layer !== 'game';
    S.island = inOffice ? peel : 1;
    S.office = inOffice && os ? 1 - peel : 0;
    S.officeNow = os || null;
  }

  const api = {
    unlock() {
      unlocked = true;
      if (!enabled || hidden) return;
      wakeUp(1.0);
    },

    play,

    update(dt) {
      if (!E) return;
      try {
        const cam = game.renderer && game.renderer.camera, L = E.listener;
        if (cam) { L.x = cam.position.x; L.y = cam.position.y; L.z = cam.position.z; L.yaw = cam.rotation.y; }
        E.sweep();
        if (game.time && game.time.nightAmount) S.night = game.time.nightAmount();
        const me = game.localPlayer, under = !!(me && me.body && me.body.headInWater);
        if (me) { S.sneak = !!(me.sneaking || (me.body && me.body.sneak)); S.sprint = !!me.sprinting; }
        if (under !== S.underwater) { S.underwater = under; applyDim(); }
        setLevels();
        layers();
        if (E.ready()) {
          if (amb) amb.update(dt);
          if (mus) mus.update(dt);
          if (off) off.update(dt);
        }
      } catch (e) { warn('update failed', e); }
    },

    setEnabled(on) {
      enabled = !!on;
      if (enabled) { if (unlocked) wakeUp(0.4); }
      else sleep(0.15);
    },

    setVolume(v) {
      volume = clamp(Number(v) || 0, 0, 1);
      if (E && E.ctx.state === 'running') fadeTo(target(), 0.08);
    },

    // ---- extras for proofs and debugging
    names: () => Object.keys(SOUNDS),
    stats() {
      if (!E) return { started: false };
      return { started: true, state: E.ctx.state, ...E.stats, voices: E.voices() };
    },
    get engine() { return E; },
    get ambience() { return amb; },
    get music() { return mus; },
    get office() { return off; },
    get room() { return room; },
    get state() { return S; },
  };

  // ---- bus wiring
  const bus = game.bus;
  if (bus) {
    const isMe = id => !game.localPlayer || id === game.localPlayer.id;
    bus.on('settings:changed', ({ key, value }) => {
      if (key === 'sound') api.setEnabled(!!value);
      else if (key === 'volume') api.setVolume(value);
    });
    bus.on('item:unlocked', e => { if (e && isMe(e.id) && e.source !== 'group') api.play('unlock'); });
    bus.on('memory:group', e => { if (e && isMe(e.id)) api.play('group', { delay: 0.3 }); });
    bus.on('player:damaged', e => { if (e && isMe(e.id)) api.play('hurt', { amount: e.amount }); });
    // The dim state follows the events themselves, so it never depends on a sound being heard
    // (sound off, or a de-duplicated repeat).
    bus.on('player:died', e => { if (e && isMe(e.id)) { S.dimWorld(true); api.play('death'); } });
    bus.on('player:respawned', e => { if (e && isMe(e.id)) { S.dimWorld(false); api.play('wake'); } });
    // a blot bursting (lanes E1 and E2 emit where; the creatures' own calls they play themselves)
    bus.on('entity:burst', e => { if (e) api.play('mob:burst', e); });
    // the story's music, however it is asked for (music.js plays a piece asked for twice at once only once)
    bus.on('story:music', e => { if (e && e.name) api.play('story:' + e.name, { full: !!e.full }); });
    // the office: what happens in the room, as the lanes that build it say it
    const places = { get monitor() { return game.office && game.office.monitor; } };
    const hear = (type, e) => { const s = soundForEvent(type, e, places); if (s) api.play(s.name, s.opts); };
    // a use is decided once every listener has heard the click: the errand may have taken it (e.taken)
    for (const type of EVENTS) bus.on(type, type === 'office:use' ? e => queueMicrotask(() => hear(type, e)) : e => hear(type, e));
    // back at the desk from the game: the room is as its stage rests it, and any hush is over
    bus.on('layer', e => { if (e && e.layer === 'office') room.enter(); });
    // the story's opening is black: no row is lit until the rows say so themselves
    bus.on('story:step', e => { if (e) room.opening(e.step === 'opening'); });
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      hidden = document.hidden;
      if (hidden) sleep(0.2);
      else if (unlocked && enabled) wakeUp(0.6);
    });
  }

  return api;
}
