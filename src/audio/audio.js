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
// (item:unlocked, memory:group), hurt, death and wake. Those names are de-duplicated, so a lane that
// also calls play('unlock') directly never doubles them.
import { createEngine, clamp } from './engine.js';
import { SOUNDS } from './sfx.js';
import { createAmbience } from './ambience.js';
import { createMusic } from './music.js';
import { createOfficeSound } from './office.js';

// Names that start one of the story's pieces of music (music.js playStory) rather than a one-shot.
const PIECES = { 'story:first-colour': 'first-colour', 'story:window': 'window' };

// Minimum seconds between two plays of the same name (bursts of events merge into one sound).
const DEDUPE = { unlock: 0.45, group: 0.8, hurt: 0.2, death: 3, wake: 3 };

export function createAudio(game) {
  const settings = game.settings || {};
  let enabled = settings.sound !== false;
  let volume = clamp(Number(settings.volume != null ? settings.volume : 0.8) || 0, 0, 1);
  let E = null, amb = null, mus = null, off = null, ambLevel = 1, unlocked = false, hidden = typeof document !== 'undefined' && document.hidden, suspendTimer = 0, warned = 0;
  const lastPlayed = new Map();

  // Shared state the sounds read (night softens the build notes, dim follows death and water).
  const S = {
    night: 0, sea: game.world ? game.world.sea : 26, dimmed: false, underwater: false, cutoff: 20000,
    island: 1, office: 0,          // story mode: how much of each place is heard (see layers() below)
    sneak: false, sprint: false, stepSide: 1,
    dimWorld(on) { S.dimmed = on; applyDim(); setLevels(); },
    duck(seconds) { if (E) E.duck(seconds); },
  };

  const target = () => (enabled && !hidden ? volume * volume : 0);
  const warn = (what, e) => { if (warned++ < 6) console.warn('[audio] ' + what, e); };

  function ensure() {
    if (E) return true;
    const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return false;
    try { E = createEngine(new AC({ latencyHint: 'interactive' })); }
    catch (e) { warn('could not start the audio engine', e); E = null; return false; }
    try { amb = createAmbience(E, game, S); } catch (e) { warn('ambience failed to start', e); amb = null; }
    try { mus = createMusic(E, game, S, amb); } catch (e) { warn('music failed to start', e); mus = null; }
    if (game.office) { try { off = createOfficeSound(E, game, S); } catch (e) { warn('the office sound failed to start', e); off = null; } }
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
  }

  const api = {
    unlock() {
      unlocked = true;
      if (!enabled || hidden) return;
      wakeUp(1.0);
    },

    play(name, opts) {
      if (!E || !enabled || hidden || !E.ready()) return;
      if (PIECES[name]) { if (mus) { try { mus.playStory(PIECES[name], opts || {}); } catch (e) { warn(name + ' failed', e); } } return; }
      const fn = SOUNDS[name];
      if (!fn) return;
      const gap = DEDUPE[name];
      if (gap) {
        const now = E.ctx.currentTime, last = lastPlayed.get(name);
        if (last != null && now - last < gap) return;
        lastPlayed.set(name, now);
      }
      try { fn(E, opts || {}, S); } catch (e) { warn(name + ' failed', e); }
    },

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
    // the story's music, however it is asked for (music.js plays a piece asked for twice at once only once)
    bus.on('story:music', e => { if (e && e.name) api.play('story:' + e.name, { full: !!e.full }); });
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
