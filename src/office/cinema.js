// Lane C: the camera's director in story mode. The seated view in the office, the scripted head turns,
// the dolly into the monitor and the pull-out, and the paint and paper wipes between the two layers.
// No three.js import: the camera is only moved through its own position / rotation / fov, so node tests
// drive this with a plain object (the wipe canvas and the drag listener only exist where there is a DOM).
//
//   seat(pose?, seconds?)       sit in the chair: the office's seat, or in the game layer `pose` (an eye
//                               pose) or wherever the player stands. Seated: no walking; a drag (or a
//                               pointer-locked mouse) looks around within about 110 degrees of the desk.
//   stand(seconds?, to?)        get up out of the chair (the ending), then step out to `to` ({x, z, yaw}) if
//                               given. In the game layer walking comes back
//                               from where the eye ends up, on the floor under the chair; in the office the
//                               view just rises. The office stands in the island's own coordinates, so a flip
//                               to the game once its walls have peeled away keeps the camera in the chair
//                               (no cut), and stand() rises from there; with no chair it sits down where the
//                               story put the player first.
//   look(yaw, pitch, seconds)   turn the head to an absolute view (the Player.yaw / pitch convention)
//   lookAt({x, y, z}, seconds)  turn to face a point in the current layer's space
//   rise(to, seconds)           the office, getting up (lane C's walker asks): from the chair the view rises
//                               and moves to the eye pose `to` ({x, y, z, yaw, pitch}); when it gets there the
//                               walker has the camera (afoot) and the cinema stops placing it
//   settle(seconds)             ... and sitting down: the cinema takes the camera back where the walker has
//                               it and glides into the chair's rest view, looking at the screen
//   dollyIntoMonitor(seconds)   the dive: from the chair, fast, into office.monitor until the screen fills
//                               the view, with a short kick of the field of view and office.haunt.rush();
//                               over the last part paint blooms out of the screen and holds, so the story
//                               can flip game.layer to 'game' unseen, then call wipe('paint'). It only
//                               starts from the chair: on your feet you are sat down first.
//   pullOut(seconds)            after the story flips to 'office': from the screen filling the view (where
//                               the flip put the camera) back to the chair (the ending)
//   leanBack(seconds)           ... the same way back at the end of a chapter, as a person leaning back from
//                               their screen: eased, with the chair pushed back a few centimetres past where it
//                               rests and settling forward into it, while the window is still open on the
//                               screen; the monitor's frame, the desk, the keys and the lamp come into view
//   wipe(kind, seconds, opts)   'paint' | 'paper'. Reveals a held cover (the dolly's paint), otherwise covers
//                               and then reveals; opts.hold keeps it covered until the next wipe() call,
//                               opts.onCovered(fn) runs when the screen is fully covered. The returned
//                               Promise resolves when the wipe has cleared and has .covered (a Promise).
//   active                      true while a move or a wipe runs: main.js holds the player still
//   drivesCamera                true while the cinema places the camera (the office in the chair and on the
//                               way up or down, or seated in the game); false while the walker has it
//   afoot                       true while the walker has the camera. look / lookAt then turn the walker's
//                               own yaw and pitch.
//   diving                      true from the start of a dive until the layer flips or its paint clears:
//                               main.js keeps a locked pointer through it, for the game. A dive nobody
//                               flipped under pulls back out to the chair by itself.
//   update(dt)                  main.js, every frame, after the story and before anything uses the camera
//
// Every move returns a Promise. A new move takes over from wherever the running one got to (its Promise
// resolves then), so the camera never snaps. Getting up and sitting down are the exception: they are short
// and always finish, and a move asked for meanwhile starts when they end. The story director (lane S) owns game.layer; the cinema only
// reacts to it: a flip to the office from the game lands the camera at the screen (and pulls out by itself
// if no pullOut follows), and the game layer's player keeps its own place on game.localPlayer throughout.

import { hitsWorld } from '../player/physics.js';
import { BLOCKS } from '../world/blocks.js';
import { trackPress } from '../ui/press.js';

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
export const SEATED_LOOK = { yaw: 55 * DEG, up: 30 * DEG, down: 42 * DEG };   // around the chair's rest view
export const SEATED_EYE = 1.18;   // metres from the floor to the eye while sitting
const LOOK = 0.0022;              // radians per pixel at sensitivity 1 (the controller's)
const DRAG_GAIN = 1.4;            // drags are short: a little further per pixel (as input.js)
const DRAG_START_PX = 4;
const DIVE_FOV = 0.86;            // the field of view narrows a little as the camera dives into the screen
const DIVE_KICK = 9;              // degrees it widens for a moment first, as the dive takes off
const DIVE_KICK_OVER = 0.5;       // ... over this much of the dive
const POSE_DIP = 0.09;            // radians the head dips on the way out of the chair and back into it
const FAR_SIT = 2.5;              // metres: a sit-down from further off than this takes longer, in proportion
const FAR_SIT_MOST = 2.6;         // ... up to this many times as long
const COVER_FROM = 0.55;          // the paint starts to bloom out of the screen this far into the dolly
const HOLD_LIMIT = 2.5;           // seconds a held cover waits for its reveal before it reveals by itself
const PULL_WAIT = 1.2;            // seconds after a flip to the office before the cinema pulls out by itself
// The lean back from the screen (leanBack): the eye reaches the chair's distance from the screen this far into
// the move and the head the rest view's angles this far in; how far past the rest view the chair rolls back
// (metres, level, straight back from the desk), how far the eye sinks into the backrest and how much the head
// lifts (radians) at the most, and how late in the move that is (the push peaks at 0.5 ** (1 / late) of the
// way, then settles forward into the rest view by the end).
export const LEAN = { reach: 0.85, turnBy: 0.9, push: 0.05, sink: 0.018, lift: 0.035, late: 2.2 };
const STAND_WAIT = 4;             // seconds seated in the meadow after the peel before standing up by itself
const TITLE_DRIFT = 0.09;         // radians the seated view sways on the title card
const WIPE_SCALE = 4;             // the wipe is drawn at a quarter of the CSS resolution and scaled up softly
const PITCH_LIMIT = 1.55;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const smoother = t => { t = clamp(t, 0, 1); return t * t * t * (t * (t * 6 - 15) + 10); };
const inOutCubic = t => { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
// The dive's own ease: off slowly, then faster and faster, still moving as the paint closes over the view.
export const diveEase = t => { t = clamp(t, 0, 1); return t * t * (1.5 - 0.5 * t); };
// The dive's kick of the field of view, in degrees: up and gone again within the first part of the dive.
export const diveKick = k => { const s = Math.sin(Math.PI * clamp(k / DIVE_KICK_OVER, 0, 1)); return DIVE_KICK * s * s; };
export const wrapAngle = a => a - Math.round(a / TAU) * TAU;
// The push back in the chair over a lean back, 0..1: nothing at either end and still at both (no jolt as it
// starts or as it settles), most of it late in the move.
export const leanPush = k => { const s = Math.sin(Math.PI * Math.pow(clamp(k, 0, 1), LEAN.late)); return s * s; };

// Yaw and pitch that look from `from` to `to` (forward = (-sin yaw cos pitch, sin pitch, -cos yaw cos pitch)).
export function anglesTo(from, to) {
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
  return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
}

function unit(v) {
  const x = Array.isArray(v) ? v[0] : v && v.x, y = Array.isArray(v) ? v[1] : v && v.y, z = Array.isArray(v) ? v[2] : v && v.z;
  const l = Math.hypot(x || 0, y || 0, z || 0);
  return l > 1e-9 ? { x: x / l, y: y / l, z: z / l } : { x: 0, y: 0, z: 1 };
}

// The eye pose in front of the monitor where its screen just fills a camera of this fov and aspect.
// The normal is turned towards `toward` (the chair) if it points into the screen.
export function monitorView(monitor, { fov = 70, aspect = 1.6, fill = 0.94, toward = null } = {}) {
  const n = unit(monitor.normal);
  if (toward && (toward.x - monitor.x) * n.x + (toward.y - monitor.y) * n.y + (toward.z - monitor.z) * n.z < 0) { n.x = -n.x; n.y = -n.y; n.z = -n.z; }
  const t = Math.tan((fov * DEG) / 2);
  const w = monitor.w > 0 ? monitor.w : 0.5, h = monitor.h > 0 ? monitor.h : 0.32;
  const dist = Math.max(0.08, Math.min(h / 2 / t, w / 2 / (t * aspect)) * fill);
  const pos = { x: monitor.x + n.x * dist, y: monitor.y + n.y * dist, z: monitor.z + n.z * dist };
  const a = anglesTo(pos, monitor);
  return { x: pos.x, y: pos.y, z: pos.z, yaw: a.yaw, pitch: a.pitch, dist };
}

// Seated free look along one axis: `rel` is the view's offset from the rest view, `delta` the turn asked for.
// The result stays within [lo, hi]; a view a scripted move left outside (the blinds behind you) is never
// pushed further out and never snaps back, so a drag can only bring it home.
export function seatedLook(rel, delta, lo, hi) {
  return clamp(rel + delta, Math.min(lo, rel), Math.max(hi, rel));
}

// The seated eye for a chair standing on `spot` (feet level), facing spot.yaw, looking down at the desk.
export function chairEye(spot) {
  return { x: spot.x, y: spot.y + SEATED_EYE, z: spot.z, yaw: spot.yaw || 0, pitch: Number.isFinite(spot.pitch) && spot.pitch !== 0 ? spot.pitch : -0.2 };
}

const prefersReducedMotion = () => {
  try { return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; }
  catch (e) { return false; }
};

export function createCinema(game) {
  const cfg = game.config, P = cfg.player;
  const baseFov = (cfg.render && cfg.render.fov) || 70;
  const reduceMotion = prefersReducedMotion();
  const pace = reduceMotion ? 0.7 : 1;
  const layer = () => game.layer || 'game';

  const view = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fov: baseFov };   // the camera while the cinema drives it
  let officeRest = null;      // the chair's rest view in the office (an eye pose)
  let gameSeat = null;        // seated in the game layer (the ending's chair): its rest view
  let tween = null, wipeS = null;
  let clock = 0, drift = 0, seenLayer = layer();
  let pullDue = -1;           // clock time when a flip to the office pulls out by itself, if nothing else moved
  let standDue = -1;          // ... and when the chair left in the meadow stands up by itself
  let dragDX = 0, dragDY = 0;
  // On your feet in the office (lane C's walker): the walker places the camera, and its yaw and pitch are
  // the view a scripted look turns. `posing` is the rise or the settle while it runs: {after: [moves asked
  // for meanwhile]}.
  let afoot = false, posing = null;
  let diving = false;         // a dive is under way: from its start until the flip, or until its paint has cleared
  const painter = createWipePainter();
  const drag = createDragLook();

  // ---------------------------------------------------------------- poses
  function restView() {
    if (officeRest) return officeRest;
    const o = game.office, s = o && o.seat;
    if (s && Number.isFinite(s.x)) return (officeRest = { x: s.x, y: s.y, z: s.z, yaw: s.yaw || 0, pitch: s.pitch || 0 });
    // no office (its lane failed to load): sit at the island's spawn looking at the ground ahead
    const sp = (game.world && game.world.spawn) || { x: 0, y: 0, z: 0, yaw: 0 };
    return { x: sp.x, y: sp.y + SEATED_EYE, z: sp.z, yaw: sp.yaw || 0, pitch: -0.25 };
  }
  function monitor() {
    const m = game.office && game.office.monitor;
    if (m && Number.isFinite(m.x)) return m;
    const r = restView(), d = 0.75;   // no office: a pretend screen just ahead of the chair
    return { x: r.x - Math.sin(r.yaw) * d, y: r.y - 0.1, z: r.z - Math.cos(r.yaw) * d, w: 0.56, h: 0.34, normal: { x: Math.sin(r.yaw), y: 0, z: Math.cos(r.yaw) } };
  }
  // The eye where the screen fills the view: a touch past filling it for the dive (fill < 1), exactly for the
  // cut back from the game, so the screen lands where the game filled the view, edge for edge. The dive ends
  // at its narrowed field of view; the cut back lands at the plain one (see onLayer).
  function screenView(fill = 0.94, fov = baseFov * DIVE_FOV) {
    const cam = game.renderer && game.renderer.camera;
    const aspect = cam && cam.aspect > 0 ? cam.aspect : 1.6;
    return monitorView(monitor(), { fov, aspect, fill, toward: restView() });
  }
  const atRest = r => Math.abs(view.x - r.x) < 1e-4 && Math.abs(view.y - r.y) < 1e-4 && Math.abs(view.z - r.z) < 1e-4
    && Math.abs(wrapAngle(view.yaw - r.yaw)) < 1e-4 && Math.abs(view.pitch - r.pitch) < 1e-4 && Math.abs(view.fov - baseFov) < 1e-4;
  const copyPose = (to, from) => { to.x = from.x; to.y = from.y; to.z = from.z; to.yaw = from.yaw; to.pitch = from.pitch; return to; };

  // A chair where the game layer's player stands (the story puts them on its spot).
  function chairHere() {
    const p = game.localPlayer;
    return p ? chairEye({ x: p.body.pos.x, y: p.body.pos.y, z: p.body.pos.z, yaw: p.yaw, pitch: p.pitch }) : null;
  }

  // The angles a look move turns: the cinema's view while it drives the camera, the walker's on your feet
  // in the office, else the player's own.
  const drives = () => (layer() === 'office' ? !afoot : !!gameSeat);
  const walking = () => (afoot && layer() === 'office' && game.walker ? game.walker : null);
  function angles() {
    const p = game.localPlayer, w = walking();
    if (w) return w;
    if (drives() || !p) return view;
    return p;
  }
  function eye() {
    const p = game.localPlayer, w = walking();
    if (w && w.eye) return w.eye;
    if (drives() || !p) return view;
    return { x: p.body.pos.x, y: p.body.pos.y + P.eye, z: p.body.pos.z };
  }

  // ---------------------------------------------------------------- moves
  function startTween(seconds, step, onEnd) {
    if (tween) endTween(false);
    pullDue = -1; standDue = -1;
    return new Promise(resolve => {
      tween = { t: 0, dur: Math.max(0, (Number(seconds) || 0) * pace), step, onEnd, resolve };
      if (tween.dur === 0) endTween(true);
    });
  }
  function endTween(complete) {
    const tw = tween;
    if (!tw) return;
    tween = null;
    try { if (complete) tw.step(1); if (tw.onEnd) tw.onEnd(complete); }
    catch (e) { console.error('[cinema] a move failed to finish', e); }
    tw.resolve();
  }

  // A flip the cinema has not seen yet (no bus, or set in the same tick) is taken in before any move.
  function syncLayer() { if (layer() !== seenLayer) onLayer(layer(), seenLayer); }

  function look(yaw, pitch, seconds = 0.9) {
    syncLayer();
    if (posing) return whenPosed(() => look(yaw, pitch, seconds));
    const a = angles();
    const y0 = a.yaw, p0 = a.pitch;
    const dy = wrapAngle((Number.isFinite(yaw) ? yaw : y0) - y0);
    const p1 = clamp(Number.isFinite(pitch) ? pitch : p0, -PITCH_LIMIT, PITCH_LIMIT);
    return startTween(seconds, k => {
      const e = smoother(k), t = angles();
      t.yaw = wrapAngle(y0 + dy * e);
      t.pitch = p0 + (p1 - p0) * e;
    });
  }

  function lookAt(point, seconds = 0.9) {
    if (!point || !Number.isFinite(point.x)) return Promise.resolve();
    syncLayer();
    if (posing) return whenPosed(() => lookAt(point, seconds));
    const a = anglesTo(eye(), point);
    return look(a.yaw, a.pitch, seconds);
  }

  // A tween of the view from where it is to `to` (an eye pose), angles first so the head turns as it moves.
  function glide(to, seconds, { turnBy = 0.6, fov = baseFov, ease = inOutCubic, onStep = null, onEnd = null } = {}) {
    const from = { x: view.x, y: view.y, z: view.z, yaw: view.yaw, pitch: view.pitch, fov: view.fov };
    const dy = wrapAngle(to.yaw - from.yaw);
    return startTween(seconds, k => {
      const ka = smoother(k / turnBy), kp = ease(k);
      view.x = from.x + (to.x - from.x) * kp;
      view.y = from.y + (to.y - from.y) * kp;
      view.z = from.z + (to.z - from.z) * kp;
      view.yaw = wrapAngle(from.yaw + dy * ka);
      view.pitch = from.pitch + (to.pitch - from.pitch) * ka;
      view.fov = from.fov + (fov - from.fov) * kp;
      if (onStep) onStep(k);
    }, onEnd);
  }

  function seat(pose = null, seconds = 0.8) {
    syncLayer();
    if (layer() === 'office') {
      if (posing) return whenPosed(() => seat(pose, seconds));
      // on your feet: into the chair first (the walker follows the view there), then on to the pose
      if (afoot) { const down = settle(seconds); return pose && Number.isFinite(pose.x) ? down.then(() => seat(pose, seconds)) : down; }
      gameSeat = null;
      const r = restView();
      if (pose && Number.isFinite(pose.x)) { officeRest = copyPose({}, pose); return glide(officeRest, seconds); }
      // already sitting in the rest view: there is nothing to move, and no move holds up what waits for the
      // camera to be still (the office panel, the computer's next task)
      if (!tween && atRest(r)) return Promise.resolve();
      return glide(r, seconds);
    }
    // the game layer: the given eye pose, else sit where the player stands
    const p = game.localPlayer;
    const at = pose && Number.isFinite(pose.x) ? { ...pose } : chairHere();
    if (!at) return Promise.resolve();
    if (!gameSeat && p) copyPose(view, { x: p.body.pos.x, y: p.body.pos.y + P.eye, z: p.body.pos.z, yaw: p.yaw, pitch: p.pitch });
    gameSeat = { x: at.x, y: at.y, z: at.z, yaw: at.yaw || 0, pitch: at.pitch || 0 };
    view.fov = baseFov;
    return glide(gameSeat, seconds);
  }

  // ---------------------------------------------------------------- getting up and sitting down (the office)
  // A move asked for while a rise or a settle runs waits for it: `run` is called as that move ends, in the
  // same tick, so the cinema stays active from one into the next.
  function whenPosed(run) {
    const p = posing;
    if (!p) return run();
    return new Promise(resolve => p.after.push(() => {
      let r;
      try { r = run(); } catch (e) { console.error('[cinema] a move waiting on the chair failed to start', e); }
      resolve(r);
    }));
  }
  function pose(to, seconds, opts = {}) {
    const p = { after: [] };
    posing = p;
    return glide(to, seconds, {
      turnBy: 0.85, fov: baseFov, ease: smoother,     // a short move: gentler off the mark than a dolly's
      // the head dips a little on the way, and is level again by the end
      onStep: k => { view.pitch -= POSE_DIP * Math.sin(Math.PI * k); },
      onEnd: complete => {
        if (posing === p) posing = null;
        if (opts.onEnd) opts.onEnd(complete);
        for (const next of p.after) next();
      },
    });
  }

  // The cinema takes the camera back from the walker, exactly where the walker has it.
  function takeView() {
    if (!afoot) return;
    afoot = false;
    const w = game.walker, e = w && w.eye;
    if (e && Number.isFinite(e.x) && Number.isFinite(e.y) && Number.isFinite(e.z)) {
      view.x = e.x; view.y = e.y; view.z = e.z;
      view.yaw = wrapAngle(Number(w.yaw) || 0); view.pitch = clamp(Number(w.pitch) || 0, -PITCH_LIMIT, PITCH_LIMIT);
    }
    view.fov = baseFov;
  }

  function rise(to, seconds = 0.7) {
    syncLayer();
    if (layer() !== 'office' || !to || !Number.isFinite(to.x) || !Number.isFinite(to.z)) return Promise.resolve();
    return whenPosed(() => {
      if (layer() !== 'office' || afoot) return Promise.resolve();
      const at = {
        x: to.x, y: Number.isFinite(to.y) ? to.y : view.y, z: to.z,
        yaw: Number.isFinite(to.yaw) ? to.yaw : view.yaw, pitch: Number.isFinite(to.pitch) ? to.pitch : 0,
      };
      return pose(at, seconds, { onEnd: complete => { if (complete) afoot = true; } });
    });
  }

  function settle(seconds = 0.7) {
    syncLayer();
    if (layer() !== 'office') return Promise.resolve();
    return whenPosed(() => {
      if (layer() !== 'office') return Promise.resolve();
      takeView();
      gameSeat = null;
      const r = restView(), far = Math.hypot(r.x - view.x, r.z - view.z);
      return pose(r, seconds * clamp(far / FAR_SIT, 1, FAR_SIT_MOST));
    });
  }

  // Standing up: the eye rises out of the chair, leans back a little as the chair is pushed out, and the
  // head dips towards the desk and comes up again. With `to` ({x, z, yaw?}: feet, in the current layer's
  // space) it then steps out to there, turning to `to.yaw` (the ending: out from behind the desk, whose
  // monitor would hide the lake), over the second half of the move.
  function stand(seconds = 1.6, to = null) {
    syncLayer();
    if (layer() === 'game' && !gameSeat) {
      // the story has put the player on the chair's spot: they are sitting there as the view arrives
      const chair = chairHere();
      if (!chair) return Promise.resolve();
      gameSeat = chair; copyPose(view, chair); view.fov = baseFov;
    }
    const from = { x: view.x, y: view.y, z: view.z, yaw: view.yaw, pitch: view.pitch };
    seatFeet = { x: view.x, z: view.z };
    const floor = layer() === 'game' ? floorUnder(view.x, view.y, view.z) : null;
    const rise = floor !== null ? floor + P.eye - from.y : P.eye - SEATED_EYE;
    // a step back from the desk as the chair is pushed out, so the desk is in view, not just its screen
    const back = 0.3, endPitch = Math.max(-0.1, Math.min(0.06, from.pitch + 0.15));
    const bx = Math.sin(from.yaw) * back, bz = Math.cos(from.yaw) * back;
    const out = to && Number.isFinite(to.x) && Number.isFinite(to.z);
    if (out) {
      // up first (the first 55%), then out to the side with a little sway of the steps, turning as you go
      const tx = to.x - (from.x + bx), tz = to.z - (from.z + bz);
      const dyaw = wrapAngle((Number.isFinite(to.yaw) ? to.yaw : from.yaw) - from.yaw);
      const steps = Math.max(1, Math.round(Math.hypot(tx, tz) / 0.6));
      seatFeet = { x: to.x, z: to.z };
      return startTween(seconds, k => {
        const ku = clamp(k / 0.55, 0, 1), up = smoother((ku - 0.1) / 0.8), eb = smoother(ku);
        const w = smoother((k - 0.42) / 0.58), turn = smoother((k - 0.3) / 0.7);
        view.x = from.x + bx * eb + tx * w; view.z = from.z + bz * eb + tz * w;
        view.y = from.y + rise * up - 0.025 * Math.abs(Math.sin(Math.PI * steps * w)) * (w > 0 && w < 1 ? 1 : 0);
        view.yaw = wrapAngle(from.yaw + dyaw * turn);
        view.pitch = from.pitch + (endPitch - from.pitch) * eb - 0.16 * Math.sin(Math.PI * clamp(ku / 0.7, 0, 1));
      }, () => {
        if (layer() === 'game') release();
        else if (officeRest) { officeRest.y = view.y; officeRest.x = view.x; officeRest.z = view.z; }
      });
    }
    return startTween(seconds, k => {
      const e = smoother(k), up = smoother((k - 0.1) / 0.8);
      view.x = from.x + bx * e; view.z = from.z + bz * e;
      view.y = from.y + rise * up;
      view.pitch = from.pitch + (endPitch - from.pitch) * e - 0.16 * Math.sin(Math.PI * clamp(k / 0.7, 0, 1));
    }, () => {
      if (layer() === 'game') release();
      else if (officeRest) { officeRest.y = view.y; officeRest.x = view.x; officeRest.z = view.z; }
    });
  }

  // The top of the ground under a seated eye in the island (null if there is none within reach).
  function floorUnder(x, y, z) {
    const w = game.world;
    if (!w || typeof w.get !== 'function') return null;
    const fx = Math.floor(x), fz = Math.floor(z), top = Math.floor(y);
    for (let yy = top; yy >= top - 3; yy--) { const b = BLOCKS[w.get(fx, yy, fz)]; if (b && b.solid) return yy + 1; }
    return null;
  }

  // Hand the body back to the walking controller where the eye is (or right on the chair's spot, if the
  // step back from the desk would put it in a wall).
  let seatFeet = null;
  function release() {
    const p = game.localPlayer;
    gameSeat = null;
    if (!p) return;
    const b = p.body, y = view.y - P.eye;
    const w = game.world, blocked = w && w.get && seatFeet && hitsWorld(w, view.x, y, view.z, b.hw, b.h);
    b.pos.x = blocked ? seatFeet.x : view.x; b.pos.y = y; b.pos.z = blocked ? seatFeet.z : view.z;
    seatFeet = null;
    b.vel.x = b.vel.y = b.vel.z = 0;
    p.yaw = wrapAngle(view.yaw); p.pitch = clamp(view.pitch, -PITCH_LIMIT, PITCH_LIMIT);
  }

  function dollyIntoMonitor(seconds = 1.2) {
    syncLayer();
    if (layer() !== 'office') return Promise.resolve();
    // The dive only starts from the chair. On your feet (or on the way up) you are sat down first, and the
    // dive begins the moment you are: the cinema stays active from one into the other.
    if (posing) return whenPosed(() => dollyIntoMonitor(seconds));
    if (afoot) { settle(); return whenPosed(() => dollyIntoMonitor(seconds)); }
    // The click on Play is the gesture the pointer lock needs; asking now (not after the dive) keeps it.
    lockPointer();
    rush(seconds);
    const to = screenView();
    const cover = coverWith('paint', seconds * (1 - COVER_FROM));
    diving = true;
    let started = false;
    const move = glide(to, seconds, {
      turnBy: 0.45, fov: baseFov * DIVE_FOV, ease: diveEase,
      onStep: k => {
        if (!reduceMotion) view.fov += diveKick(k);
        if (!started && k >= COVER_FROM) { started = true; cover.start(); }
      },
    });
    return move.then(() => { if (!started) cover.start(); return cover.covered; });
  }
  // Leaves and pages rushing past the camera for the dive (lane H), when there is a haunt to ask.
  function rush(seconds) {
    const h = game.office && game.office.haunt;
    if (!h || typeof h.rush !== 'function') return;
    try { const r = h.rush(seconds); if (r && typeof r.catch === 'function') r.catch(() => {}); }
    catch (e) { console.error('[cinema] haunt.rush() threw', e); }
  }

  function pullOut(seconds = 1.6) {
    syncLayer();
    if (layer() !== 'office') return Promise.resolve();
    if (wipeS && wipeS.hold) revealWipe(Math.min(0.8, seconds * 0.5));
    gameSeat = null;
    return glide(restView(), seconds, { turnBy: 0.8, fov: baseFov });
  }

  // The end of a chapter: the story has flipped to the office with the game window still open on the screen
  // and the island live on it. You lean back from the monitor into your chair: the way there eased in and out
  // (still for a moment first), the head turning to the chair's rest view as it goes. Over the second half the
  // chair rolls back a few centimetres past where it rests, the eye sinking a touch into the backrest and the
  // head lifting a little, and settles forward into the rest view by the end, still again (leanPush). The
  // field of view eases to the plain one with the eye (the flip lands there already: nothing zooms).
  function leanBack(seconds = 1.8) {
    syncLayer();
    if (layer() !== 'office') return Promise.resolve();
    if (posing) return whenPosed(() => leanBack(seconds));
    if (afoot) return settle(seconds);            // on your feet there is no screen to lean back from
    if (wipeS && wipeS.hold) revealWipe(Math.min(0.8, seconds * 0.5));
    gameSeat = null;
    const to = restView(), from = { x: view.x, y: view.y, z: view.z, yaw: view.yaw, pitch: view.pitch, fov: view.fov };
    const bx = Math.sin(to.yaw), bz = Math.cos(to.yaw);      // straight back from the desk (forward is -sin, -cos)
    const dy = wrapAngle(to.yaw - from.yaw);
    return startTween(seconds, k => {
      const e = smoother(k / LEAN.reach), ka = smoother(k / LEAN.turnBy), push = leanPush(k);
      view.x = from.x + (to.x - from.x) * e + bx * LEAN.push * push;
      view.y = from.y + (to.y - from.y) * e - LEAN.sink * push;
      view.z = from.z + (to.z - from.z) * e + bz * LEAN.push * push;
      view.yaw = wrapAngle(from.yaw + dy * ka);
      view.pitch = from.pitch + (to.pitch - from.pitch) * ka + LEAN.lift * push;
      view.fov = from.fov + (baseFov - from.fov) * e;
    });
  }

  // ---------------------------------------------------------------- wipes
  // One wipe at a time: { kind, phase: 'wait' | 'cover' | 'hold' | 'reveal', t, cover, reveal, hold, held }.
  function makeWipe(kind, coverS, revealS, hold) {
    const w = { kind, phase: 'cover', t: 0, held: 0, cover: Math.max(0.05, coverS * pace), reveal: Math.max(0.05, revealS * pace), hold };
    w.covered = new Promise(r => { w.coveredResolve = r; });
    w.done = new Promise(r => { w.doneResolve = r; });
    w.done.covered = w.covered;
    return w;
  }
  function finishWipe() {
    const w = wipeS;
    if (!w) return;
    wipeS = null;
    // a dive whose paint has cleared with no flip to the game went nowhere: back out to the chair
    if (diving && layer() === 'office') pullDue = clock;
    diving = false;
    w.coveredResolve(); w.doneResolve();
    painter.hide();
  }
  function revealWipe(seconds) {
    const w = wipeS;
    if (!w) return;
    w.hold = false;
    if (Number.isFinite(seconds) && seconds > 0) w.reveal = seconds * pace;
    if (w.phase === 'hold') { w.phase = 'reveal'; w.t = 0; }
  }

  // A cover that waits to be started (the dolly starts it part way in) and then holds.
  function coverWith(kind, seconds) {
    if (wipeS) finishWipe();
    const w = makeWipe(kind, seconds, 1, true);
    w.phase = 'wait';
    wipeS = w;
    return { covered: w.covered, start() { if (w.phase === 'wait') { w.phase = 'cover'; w.t = 0; } } };
  }

  function wipe(kind = 'paint', seconds = 1.2, opts = {}) {
    kind = kind === 'paper' ? 'paper' : 'paint';
    seconds = Number.isFinite(seconds) && seconds > 0 ? seconds : 1.2;
    const w0 = wipeS;
    // A cover that is up (or going up) is revealed by this call: the flip happened under it.
    if (w0 && (w0.phase === 'hold' || w0.phase === 'cover' || w0.phase === 'wait')) {
      if (w0.phase === 'wait') { w0.phase = 'cover'; w0.t = 0; }
      w0.hold = !!opts.hold;
      w0.reveal = seconds * pace;
      if (w0.phase === 'hold' && !w0.hold) { w0.phase = 'reveal'; w0.t = 0; }
      if (typeof opts.onCovered === 'function') w0.covered.then(opts.onCovered);
      return w0.done;
    }
    if (w0) finishWipe();
    const w = makeWipe(kind, seconds * 0.45, seconds * 0.55, !!opts.hold);
    if (opts.from && Number.isFinite(opts.from.x)) w.origin = { x: opts.from.x, y: opts.from.y };
    wipeS = w;
    if (typeof opts.onCovered === 'function') w.covered.then(opts.onCovered);
    return w.done;
  }

  function tickWipe(dt) {
    const w = wipeS;
    if (!w) return;
    if (w.phase === 'wait') return;
    w.t += dt;
    if (w.phase === 'cover' && w.t >= w.cover) {
      w.coveredResolve();
      if (w.hold) { w.phase = 'hold'; w.held = 0; } else { w.phase = 'reveal'; w.t = 0; }
    } else if (w.phase === 'hold') {
      w.held += dt;
      if (w.held > HOLD_LIMIT) revealWipe();     // nobody asked for the reveal: never leave the screen covered
    } else if (w.phase === 'reveal' && w.t >= w.reveal) {
      finishWipe();
    }
  }

  // ---------------------------------------------------------------- the layer, as the story sets it
  function onLayer(next, prev) {
    seenLayer = next;
    diving = false;
    dragDX = dragDY = 0; drag.cancel();
    // A flip while you are getting up, sitting down or on your feet: that ends here, and the view carries on
    // from wherever it is (the walker is back in the chair as far as the story goes).
    if (posing) endTween(false);
    takeView();
    if (next === 'office') {
      gameSeat = null;
      const live = game.mode !== 'boot' && game.mode !== 'title';
      if (prev === 'game' && live) {
        // Back from the game: the screen fills the view, and leanBack() (the end of a chapter) or pullOut()
        // (the ending) takes it back to the chair. At the plain field of view, so the way back is a move of
        // the head and never a zoom (a field of view widening as the eye goes back bends the room round the
        // screen).
        const s = screenView(1, baseFov);
        copyPose(view, s); view.fov = baseFov;
        if (tween) endTween(false);
        pullDue = clock + PULL_WAIT;
      } else { copyPose(view, restView()); view.fov = baseFov; }
      place(0);      // now, not next frame: anything reading the camera between frames sees the office
    } else {
      if (wipeS && wipeS.hold) {
        // into the game under the dolly's paint: wipe('paint') reveals it (or the hold limit does)
        wipeS.held = Math.min(wipeS.held, HOLD_LIMIT - 1.5);
      }
      // The ending: the office's walls have peeled away and it stands in the island's own coordinates, so
      // the chair is already in the meadow. Stay in it: the story's stand() gets up from here.
      const os = game.office && game.office.state;
      const peeled = !!os && (os.placed || os.peel >= 0.99);
      if (prev === 'office' && peeled && game.mode !== 'boot' && game.mode !== 'title') {
        if (tween) endTween(false);
        gameSeat = { x: view.x, y: view.y, z: view.z, yaw: view.yaw, pitch: view.pitch };
        standDue = clock + STAND_WAIT;
      }
    }
  }
  if (game.bus) game.bus.on('layer', ({ layer: next, prev }) => { if (next !== seenLayer) onLayer(next, prev); });

  function lockPointer() {
    const inp = game.input;
    if (!inp || inp.locked || typeof inp.requestLock !== 'function') return;
    // only inside a user gesture: a refused request counts towards input.js giving up on pointer lock.
    // Drag-look (no pointer lock to be had) needs no gesture, and the input says so.
    const ua = typeof navigator !== 'undefined' && navigator.userActivation;
    if (inp.needsGesture !== false && ua && !ua.isActive) return;
    try { inp.requestLock(); } catch (e) { /* main.js asks again when the game layer shows */ }
  }

  // ---------------------------------------------------------------- the frame
  const frozen = () => game.mode === 'paused' || game.mode === 'dead';

  function freeLook() {
    const inp = game.input;
    let dx = dragDX, dy = dragDY;
    dragDX = dragDY = 0;
    if (inp && inp.enabled && inp.locked && inp.lookDelta) { dx += inp.lookDelta.x; dy += inp.lookDelta.y; }
    if (tween || game.mode !== 'play' || (!dx && !dy)) return;
    const rest = gameSeat || restView();
    const s = LOOK * (game.settings && game.settings.sensitivity != null ? game.settings.sensitivity : 1);
    const ry = seatedLook(wrapAngle(view.yaw - rest.yaw), -dx * s, -SEATED_LOOK.yaw, SEATED_LOOK.yaw);
    const rp = seatedLook(view.pitch - rest.pitch, -dy * s, -SEATED_LOOK.down, SEATED_LOOK.up);
    view.yaw = wrapAngle(rest.yaw + ry);
    view.pitch = clamp(rest.pitch + rp, -PITCH_LIMIT, PITCH_LIMIT);
  }

  function place(dt) {
    const cam = game.renderer && game.renderer.camera;
    if (!cam) return;
    const want = game.mode === 'title' && !reduceMotion ? Math.sin(clock * 0.15) * TITLE_DRIFT : 0;
    drift = game.mode === 'title' ? want : drift * Math.exp(-3 * dt);
    cam.position.set(view.x, view.y, view.z);
    if (cam.rotation.order !== 'YXZ') cam.rotation.order = 'YXZ';
    cam.rotation.set(clamp(view.pitch, -PITCH_LIMIT, PITCH_LIMIT), view.yaw + drift, 0);
    if (Math.abs(cam.fov - view.fov) > 1e-4) { cam.fov = view.fov; if (cam.updateProjectionMatrix) cam.updateProjectionMatrix(); }
  }

  function update(dt) {
    dt = Number.isFinite(dt) && dt > 0 ? dt : 0;
    clock += dt;
    syncLayer();
    if (!frozen()) {
      if (tween) {
        tween.t += dt;
        const k = tween.dur > 0 ? Math.min(1, tween.t / tween.dur) : 1;
        tween.step(k);
        if (k >= 1) endTween(true);
      }
      tickWipe(dt);
      if (pullDue > 0 && clock >= pullDue && !tween && layer() === 'office') { pullDue = -1; pullOut(1.4); }
      if (standDue > 0 && clock >= standDue && !tween && gameSeat && layer() === 'game') { standDue = -1; stand(); }
    }
    if (drives()) { freeLook(); place(dt); }
    drag.sync();
    painter.draw(wipeS);
  }

  // ---------------------------------------------------------------- seated drag look (office, no pointer lock)
  function createDragLook() {
    const canvas = typeof document !== 'undefined' ? document.getElementById('game') : null;
    if (!canvas || !canvas.addEventListener) return { cancel() {}, sync() {} };
    let press = null, moved = false, lx = 0, ly = 0, cursor = '';
    // Only while nothing else reads the mouse: the office has input disabled (the real cursor works the desktop).
    const can = () => drives() && game.mode === 'play' && !(game.input && game.input.enabled) && !tween;
    const move = e => {
      const dx = e.clientX - lx, dy = e.clientY - ly;
      if (!moved && Math.hypot(dx, dy) <= DRAG_START_PX) return;
      moved = true;
      if (can()) { dragDX += dx * DRAG_GAIN; dragDY += dy * DRAG_GAIN; }
      lx = e.clientX; ly = e.clientY;
    };
    // The look ends however the press ends (let go, the pointer taken, the window losing focus): a release
    // this page never heard must not leave the room turning with a mouse that is no longer held.
    const end = () => { press = null; moved = false; };
    canvas.addEventListener('pointerdown', e => {
      if (e.button !== 0 || !can() || press) return;
      moved = false; lx = e.clientX; ly = e.clientY;
      press = trackPress(canvas, e, { move, end });
    });
    return {
      cancel() { if (press) press.cancel(); },
      // the open hand while the room can be looked around, the closed one while dragging
      sync() {
        const want = can() ? (press && moved ? 'grabbing' : 'grab') : '';
        // while the input module reads the mouse (the game, or the office on your feet) the cursor is its own
        if (!want && game.input && game.input.enabled) { cursor = ''; return; }
        if (want === cursor && canvas.style.cursor === want) return;
        if (want || cursor) canvas.style.cursor = want;
        cursor = want;
      },
    };
  }

  // The view starts in the chair (the story boots into the office).
  copyPose(view, restView());

  return {
    seat, stand, rise, settle, look, lookAt, dollyIntoMonitor, pullOut, leanBack, wipe, update,
    get active() { return !!tween || !!(wipeS && wipeS.phase !== 'wait'); },
    get drivesCamera() { return drives(); },
    get afoot() { return !!walking(); },
    get diving() { return diving; },
    get seated() { return drives(); },
    get covered() { return !!(wipeS && wipeS.phase === 'hold'); },
    view,
    get wipeState() { return wipeS ? { kind: wipeS.kind, phase: wipeS.phase } : null; },
    stats: painter.stats,
  };
}

// ---------------------------------------------------------------- the wipe painter
// A canvas over the game (above the HUD and the desktop, below the menus), drawn at a quarter resolution
// into an ImageData and scaled up softly, so the edges stay wet. Paint: pigments bloom out from the centre
// with a noisy, darker drying edge, then recede outwards like a wash soaking into the page. Paper: a sheet
// with a torn edge slides across from the right and on out to the left, its shadow running ahead of it.
const rgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
// The paint's own paper (the first colour is bright, whatever the hour) and its pigments: the island's sky
// wash, lake, grass and leaves, and the golden-hour sun (src/render/palette.js, src/world/blocks.js).
const PAINT_GROUND = rgb('#f8f1e3');
const SKY = rgb('#7fb0dc'), LAKE = rgb('#4f9cc0'), MEADOW = rgb('#7fbf5a'), DEEP = rgb('#4f8f48'), SUN = rgb('#ffc46e');

function hash(i, j, s) {
  let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, y, s) {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(i, j, s), b = hash(i + 1, j, s), c = hash(i, j + 1, s), d = hash(i + 1, j + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, s, oct) {
  let t = 0, n = 0, a = 0.5, f = 1;
  for (let k = 0; k < oct; k++) { t += a * vnoise(x * f, y * f, s + k * 17); n += a; a *= 0.5; f *= 2.03; }
  return t / n;
}

function readRgb(name, fallback) {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim().split(',').map(Number);
    if (v.length === 3 && v.every(Number.isFinite)) return v;
  } catch (e) { /* no CSS */ }
  return fallback;
}

function createWipePainter() {
  const stats = { drawMs: 0, frames: 0 };
  if (typeof document === 'undefined' || !document.createElement) return { draw() {}, hide() {}, stats };
  const canvas = document.createElement('canvas');
  canvas.className = 'cinema-wipe';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:8;pointer-events:none;display:none';
  (document.getElementById('ui') || document.body).appendChild(canvas);
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, img = null, px = null, n1 = null, n2 = null, n3 = null, grain = null;
  let tear = null, tear2 = null, soft = null, soft2 = null;   // a torn edge (fibres) and its smooth line (shadows)
  let shown = false, paper = [245, 235, 219], ink = [79, 63, 53], forWipe = null;

  function fit() {
    const w = Math.max(64, Math.ceil(innerWidth / WIPE_SCALE)), h = Math.max(40, Math.ceil(innerHeight / WIPE_SCALE));
    if (w === W && h === H) return;
    W = w; H = h; canvas.width = W; canvas.height = H;
    img = ctx.createImageData(W, H); px = new Uint32Array(img.data.buffer);
    n1 = new Float32Array(W * H); n2 = new Float32Array(W * H); n3 = new Float32Array(W * H); grain = new Float32Array(W * H);
    const sc = 1 / H;
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
      const u = x * sc, v = y * sc;
      n1[i] = fbm(u * 3.2, v * 3.2, 11, 5);
      n2[i] = fbm(u * 2.6 + 9, v * 2.6, 23, 5);
      n3[i] = fbm(u * 1.4, v * 1.4 + 4, 37, 3);
      grain[i] = hash(x, y, 5);
    }
    tear = new Float32Array(H); tear2 = new Float32Array(H); soft = new Float32Array(H); soft2 = new Float32Array(H);
    for (let y = 0; y < H; y++) {
      soft[y] = fbm(y * sc * 5, 0.5, 41, 3); soft2[y] = fbm(y * sc * 5, 3.5, 47, 3);
      tear[y] = soft[y] + 0.25 * (fbm(y * sc * 40, 1.5, 43, 2) - 0.5) + 0.07 * (hash(y, 1, 43) - 0.5);
      tear2[y] = soft2[y] + 0.25 * (fbm(y * sc * 40, 2.5, 53, 2) - 0.5) + 0.07 * (hash(y, 2, 53) - 0.5);
    }
  }

  function hide() { if (shown) { canvas.style.display = 'none'; shown = false; } }
  // The noise fields take a few tens of ms: build them while the title card is up, not on a wipe's first frame.
  const soon = typeof requestIdleCallback === 'function' ? f => requestIdleCallback(f, { timeout: 3000 }) : f => setTimeout(f, 1200);
  soon(fit);

  // 0..1 progress of the cover (c) and the reveal (r) for a wipe's phase
  function progress(w) {
    if (w.phase === 'cover') return { c: smooth(w.t / w.cover), r: 0 };
    if (w.phase === 'hold') return { c: 1, r: 0 };
    return { c: 1, r: smooth(w.t / w.reveal) };
  }

  // Watercolour on warm paper: each pigment darkens the paper by its density (heavier where the wash dries at
  // its edge, grainy inside). Sky above, the lake's blue across the middle, meadow greens below, and a golden
  // bloom where the paint comes from: the island, before it is the island.
  // Everything but the moving edges is fixed for a wipe, so it is worked out once when the wipe starts: the
  // two fronts (fC where the bloom reaches, fR where it soaks away) and the colour as A - edge * B (the
  // density is linear in the edge term). A frame then only compares and blends.
  let fC = null, fR = null, cA = null, cB = null, prepared = null;
  function preparePaint(w) {
    const n = W * H;
    if (!fC || fC.length !== n) { fC = new Float32Array(n); fR = new Float32Array(n); cA = new Float32Array(n * 3); cB = new Float32Array(n * 3); }
    const origin = w.origin, ox = origin ? origin.x : 0.5, oy = origin ? origin.y : 0.5, asp = W / H;
    const far = Math.max(Math.hypot(ox * asp, oy), Math.hypot((1 - ox) * asp, oy), Math.hypot(ox * asp, 1 - oy), Math.hypot((1 - ox) * asp, 1 - oy));
    const [gr, gg, gb] = PAINT_GROUND, EDGE = 0.38;
    for (let y = 0, i = 0; y < H; y++) {
      const fy = y / H, dy = fy - oy;
      for (let x = 0; x < W; x++, i++) {
        const dx = (x / W - ox) * asp, rad = Math.sqrt(dx * dx + dy * dy) / far;
        fC[i] = rad + (n1[i] - 0.5) * 0.75;
        fR[i] = rad + (n2[i] - 0.5) * 0.75;
        // which wash: by height in the frame, bent by a slow field
        const v = fy + (n3[i] - 0.5) * 0.34;
        const toLake = smooth((v - 0.3) / 0.16), toMeadow = smooth((v - 0.47) / 0.12), toDeep = smooth((v - 0.7) / 0.25 + (n2[i] - 0.5) * 0.6) * 0.7;
        let pr = SKY[0] + (LAKE[0] - SKY[0]) * toLake, pg = SKY[1] + (LAKE[1] - SKY[1]) * toLake, pb = SKY[2] + (LAKE[2] - SKY[2]) * toLake;
        pr += (MEADOW[0] - pr) * toMeadow; pg += (MEADOW[1] - pg) * toMeadow; pb += (MEADOW[2] - pb) * toMeadow;
        pr += (DEEP[0] - pr) * toDeep; pg += (DEEP[1] - pg) * toDeep; pb += (DEEP[2] - pb) * toDeep;
        const sun = Math.max(0, 1 - rad / 0.42) * (0.75 + 0.25 * n1[i]), s2 = sun * sun;
        pr += (SUN[0] - pr) * s2; pg += (SUN[1] - pg) * s2; pb += (SUN[2] - pb) * s2;
        // density: granulation inside and a breath of grain, plus EDGE more at a drying rim
        const d = Math.min(1 - EDGE, 0.72 + 0.3 * (n1[i] - 0.5) + 0.05 * (grain[i] - 0.5)), j = i * 3;
        cA[j] = gr * (1 - d * (1 - pr / 255)); cB[j] = gr * EDGE * (1 - pr / 255);
        cA[j + 1] = gg * (1 - d * (1 - pg / 255)); cB[j + 1] = gg * EDGE * (1 - pg / 255);
        cA[j + 2] = gb * (1 - d * (1 - pb / 255)); cB[j + 2] = gb * EDGE * (1 - pb / 255);
      }
    }
  }
  function drawPaint(c, r) {
    const thrC = -0.4 + c * 1.85, thrR = -0.4 + r * 1.85, reveal = r > 0;
    for (let i = 0, n = W * H; i < n; i++) {
      const eC = thrC - fC[i];
      if (eC <= 0) { px[i] = 0; continue; }
      let a = eC < 0.03 ? eC / 0.03 : 1, edge = eC < 0.09 ? 1 - eC / 0.09 : 0;
      if (reveal) {
        const eR = fR[i] - thrR;
        if (eR <= 0) { px[i] = 0; continue; }
        if (eR < 0.03) a *= eR / 0.03;
        if (eR < 0.09 && 1 - eR / 0.09 > edge) edge = 1 - eR / 0.09;
      }
      const j = i * 3;
      px[i] = ((a * 255) << 24) | ((cA[j + 2] - edge * cB[j + 2]) << 16) | ((cA[j + 1] - edge * cB[j + 1]) << 8) | (cA[j] - edge * cB[j]);
    }
  }

  function drawPaper(c, r) {
    const lead = 1.06 - c * 1.16, trail = r > 0 ? 1.06 - r * 1.16 : 2, SH = 0.035;
    const [pr, pg, pb] = paper, [ir, ig, ib] = ink;
    for (let y = 0, i = 0; y < H; y++) {
      const e1 = lead + (tear[y] - 0.5) * 0.05, e2 = trail + (tear2[y] - 0.5) * 0.05;
      const s1 = lead + (soft[y] - 0.5) * 0.05, s2 = trail + (soft2[y] - 0.5) * 0.05;
      for (let x = 0; x < W; x++, i++) {
        const u = x / W;
        const inSheet = u > e1 && u < e2;
        if (!inSheet) {
          // the sheet's soft shadow on what it is about to cover (ahead) and what it has just left (behind)
          const d = Math.max(0, u <= e1 ? s1 - u : u - s2);
          if (d < SH) { const a = 0.24 * (1 - d / SH); px[i] = ((a * 255) << 24) | (ib << 16) | (ig << 8) | ir; }
          else px[i] = 0;
          continue;
        }
        const fibre = 0.94 + 0.05 * n1[i] + 0.03 * grain[i];
        const de = Math.min(u - e1, e2 - u), deckle = de < 0.005 ? 0.22 : 0;
        const R = (pr * fibre) * (1 - deckle) + ir * deckle, G = (pg * fibre) * (1 - deckle) + ig * deckle, B = (pb * fibre) * (1 - deckle) + ib * deckle;
        px[i] = (255 << 24) | (clamp(B, 0, 255) << 16) | (clamp(G, 0, 255) << 8) | clamp(R, 0, 255);
      }
    }
  }

  let drawnC = -1, drawnR = -1;
  function draw(w) {
    if (!w) { hide(); return; }
    const t0 = performance.now();
    if (forWipe !== w) {
      forWipe = w; drawnC = drawnR = -1;
      paper = readRgb('--paper-rgb', paper); ink = readRgb('--ink-rgb', ink);
    }
    const size = W * H;
    fit();
    // the dolly's cover waits for its moment: get the paint ready meanwhile
    if (w.kind === 'paint' && (prepared !== w || size !== W * H)) { preparePaint(w); prepared = w; drawnC = -1; }
    if (w.phase === 'wait') { hide(); return; }
    const { c, r } = progress(w);
    if (c === drawnC && r === drawnR && shown) return;        // a held cover does not change
    drawnC = c; drawnR = r;
    if (w.kind === 'paper') drawPaper(c, r); else drawPaint(c, r);
    ctx.putImageData(img, 0, 0);
    if (!shown) { canvas.style.display = 'block'; shown = true; }
    const ms = performance.now() - t0;
    stats.drawMs = stats.frames ? stats.drawMs * 0.9 + ms * 0.1 : ms; stats.frames++;
  }

  return { draw, hide, stats };
}
