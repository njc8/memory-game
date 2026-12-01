// Lane C: on your feet in the office (docs/STORY.md "Getting up", docs/PHASE4.md "C").
// No three.js and no DOM: the camera is only moved through its own position / rotation / fov, so node
// tests drive this with plain objects.
//
// createWalker(game) -> walker
//   posture            'seated' (the mouse is the computer's cursor) or 'standing' (pointer locked: W A S D
//                      walks, the mouse looks, left click uses the thing under the crosshair). It reads
//                      'standing' from the moment you start to get up until you are back in the chair.
//   standUp()          out of the chair to office.stand in about 0.7 s, then walking begins. A Promise.
//   sitDown()          back into the chair, ending in the seated view, looking at the screen. A Promise.
//                      Both are the story's to call as well, and neither is held back by lock().
//   lock(on)           the story holds you where you are: seated you cannot stand up, standing you cannot
//                      walk or use things. You can still look, and scripted looks still turn you.
//   pos, eye           feet and eye in island coordinates, updated in place (in the chair: the chair's)
//   yaw, pitch         the view (the Player convention); cinema.look / lookAt turn them while you stand
//   target             the office.things entry under the crosshair within 2.5 m, or null
//   update(dt)         main.js, every frame in the office layer, after the cinema
//
// Events on game.bus:
//   office:posture {posture}            when it changes
//   office:target  {id, kind}           when the thing under the crosshair changes; {id: null} for none
//   office:use     {id, kind, x, y, z}  a left click on a thing, with the point hit. The chair sits you
//                                       down instead. At most one every 0.4 s.
//   office:step    {x, y, z}            one per footstep, every 0.55 m walked
//
// The camera. Seated, and while you get up or sit down, the cinema places it: cinema.rise and
// cinema.settle are the moves, so they ease and never snap. On your feet the walker places it every
// frame. The walker only watches the cinema (drivesCamera, active): when the cinema takes the view back by
// itself (the story seats you, the dive starts while you are across the room) the walker follows it into
// the chair.
//
// Walking is a body from physics.js moved against office.ground and held inside office.bounds, whatever
// the ground says. Until the room has those fields (lane R) the walker falls back to the office's own
// voxel world and placement (fallbackRoom); the fallbacks stay as guards.
import { makeBody, moveBody } from '../player/physics.js';
import { moveIntent, wishVelocity } from '../player/controller.js';
import { BLOCKS } from '../world/blocks.js';

export const EYE = 1.62;             // metres from the feet to the eye, standing
export const WALK_SPEED = 2.2;       // m/s: an office pace. No sprint, no jump.
export const REACH = 2.5;            // metres: how far the crosshair uses things
export const STEP_LENGTH = 0.55;     // metres walked per footstep
export const USE_EVERY = 0.4;        // seconds between two uses
export const STAND_SECONDS = 0.7;    // getting up, and sitting down
export const STAND_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'];
const LOOK = 0.0022;                 // radians per pixel at sensitivity 1 (the controller's)
const PITCH_LIMIT = 1.55;
const ACCEL = 14;                    // 1/s towards the wished velocity (the controller's on the ground)
const BOB = 0.02;                    // metres the eye dips while walking
const BOB_STEPS = 2;                 // one dip every two footsteps: a calm walk, not a scurry
const SIDE_STEP = 0.7;               // metres to the side of the chair, when the room names no place to stand
const SEAT_DROP = 1.18;              // metres from the seated eye down to the floor, when nothing else says

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const finite = v => typeof v === 'number' && Number.isFinite(v);
const wrapAngle = a => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;
const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
const prefersReducedMotion = () => {
  try { return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; }
  catch (e) { return false; }
};

// ---------------------------------------------------------------- pure parts
// The unit vector a view looks along (forward = (-sin yaw cos pitch, sin pitch, -cos yaw cos pitch)).
export function viewDir(yaw, pitch, out = {}) {
  const c = Math.cos(pitch);
  out.x = -Math.sin(yaw) * c; out.y = Math.sin(pitch); out.z = -Math.cos(yaw) * c;
  return out;
}

// Where a ray (origin o, unit direction d) enters the axis-aligned box q {x0, y0, z0, x1, y1, z1}: the
// distance along it (0 when it starts inside), or -1 when it misses or the box is further than `max`.
export function rayBox(o, d, q, max = Infinity) {
  let t0 = 0, t1 = max, a, b, s;
  if (Math.abs(d.x) < 1e-9) { if (o.x < q.x0 || o.x > q.x1) return -1; }
  else { a = (q.x0 - o.x) / d.x; b = (q.x1 - o.x) / d.x; if (a > b) { s = a; a = b; b = s; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) return -1; }
  if (Math.abs(d.y) < 1e-9) { if (o.y < q.y0 || o.y > q.y1) return -1; }
  else { a = (q.y0 - o.y) / d.y; b = (q.y1 - o.y) / d.y; if (a > b) { s = a; a = b; b = s; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) return -1; }
  if (Math.abs(d.z) < 1e-9) { if (o.z < q.z0 || o.z > q.z1) return -1; }
  else { a = (q.z0 - o.z) / d.z; b = (q.z1 - o.z) / d.z; if (a > b) { s = a; a = b; b = s; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) return -1; }
  return t0;
}

// The nearest of `things` (boxes) the view ray meets within `reach`: {thing, distance, x, y, z} (the point
// hit), or null.
export function pickThing(eye, dir, things, reach = REACH, out = {}) {
  if (!Array.isArray(things)) return null;
  let best = null, at = reach;
  for (const th of things) {
    if (!th) continue;
    const t = rayBox(eye, dir, th, at);
    if (t >= 0 && (best === null || t < at)) { best = th; at = t; }
  }
  if (!best) return null;
  out.thing = best; out.distance = at;
  out.x = eye.x + dir.x * at; out.y = eye.y + dir.y * at; out.z = eye.z + dir.z * at;
  return out;
}

// The last word on where a body may be: inside bounds {x0, z0, x1, z1, floorY, ceilY}, on or above its
// floor. True when it had to be put back.
export function keepInside(body, b) {
  const p = body.pos, v = body.vel, m = body.hw + 1e-3;
  let held = false;
  if (p.x < b.x0 + m) { p.x = b.x0 + m; if (v.x < 0) v.x = 0; held = true; }
  else if (p.x > b.x1 - m) { p.x = b.x1 - m; if (v.x > 0) v.x = 0; held = true; }
  if (p.z < b.z0 + m) { p.z = b.z0 + m; if (v.z < 0) v.z = 0; held = true; }
  else if (p.z > b.z1 - m) { p.z = b.z1 - m; if (v.z > 0) v.z = 0; held = true; }
  if (finite(b.floorY) && p.y < b.floorY) { p.y = b.floorY; if (v.y < 0) v.y = 0; body.onGround = true; held = true; }
  else if (finite(b.ceilY) && finite(b.floorY) && p.y + body.h > b.ceilY && p.y > b.floorY) { p.y = Math.max(b.floorY, b.ceilY - body.h); if (v.y > 0) v.y = 0; held = true; }
  return held;
}

// An element text is typed into: its W, A, S, D and Space are letters, not walking.
export function isTyping(el) {
  if (!el) return false;
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  return tag === 'INPUT' || tag === 'TEXTAREA' || el.isContentEditable === true;
}

// The stand-up rule (docs/PHASE4.md "Posture"): a W, A, S, D or Space keydown while seated in the office,
// when no text field has focus, no cinema move is running, the game is in play and the story has not
// locked the chair. A held key's repeats and shortcuts (Cmd+W, Ctrl+S) never count.
export function mayStandUp({ code, repeat = false, shortcut = false, layer = 'office', mode, posture, locked = false, moving = false, typing = false } = {}) {
  return STAND_KEYS.includes(code) && !repeat && !shortcut && layer === 'office' && mode === 'play'
    && posture === 'seated' && !locked && !moving && !typing;
}

// The same rule for a keydown event `e`, with the facts read off the game and the focused element.
export function standsYouUp(game, e, focused) {
  const w = game && game.walker, cin = game && game.cinema;
  if (!w || !e) return false;
  return mayStandUp({
    code: e.code, repeat: !!e.repeat, shortcut: !!(e.metaKey || e.ctrlKey || e.altKey),
    layer: game.layer, mode: game.mode, posture: w.posture, locked: !!w.locked,
    moving: !!(cin && cin.active), typing: isTyping(focused),
  });
}

const okBounds = b => !!b && finite(b.x0) && finite(b.z0) && finite(b.x1) && finite(b.z1) && finite(b.floorY) && b.x1 > b.x0 && b.z1 > b.z0;
const okSpot = s => !!s && finite(s.x) && finite(s.z);
const okGround = g => !!g && typeof g.get === 'function';

// A place to stand beside a chair: SIDE_STEP to the right of the seated eye `seat`, on the floor, inside
// `bounds`, facing the way the chair faces.
export function besideSeat(seat, bounds) {
  const yaw = seat.yaw || 0, m = 0.35;
  return {
    x: clamp(seat.x + Math.cos(yaw) * SIDE_STEP, bounds.x0 + m, bounds.x1 - m),
    y: bounds.floorY,
    z: clamp(seat.z - Math.sin(yaw) * SIDE_STEP, bounds.z0 + m, bounds.z1 - m),
    yaw,
  };
}

// What walking needs, read off an office that only has phase 3's fields: its voxel `world`, its
// `placement` (toLocal / toWorld between the office's blocks and the island's) and its `seat`.
// Returns {bounds, ground, stand, things} in island coordinates, or null when there is no such room.
export function fallbackRoom(office) {
  const w = office && office.world, pl = office && office.placement, seat = office && office.seat;
  if (!w || typeof w.get !== 'function' || !pl || typeof pl.toLocal !== 'function' || typeof pl.toWorld !== 'function' || !okSpot(seat) || !finite(seat.y)) return null;
  const solid = (x, y, z) => { const b = BLOCKS[w.get(x, y, z)]; return !!(b && b.solid); };
  const s = pl.toLocal(seat), cx = Math.floor(s.x), cz = Math.floor(s.z);
  // the floor under the chair, the open cells along the feet's row out to each wall, and up to the ceiling
  let fy = Math.floor(s.y);
  while (fy > 0 && !solid(cx, fy - 1, cz)) fy--;
  if (!solid(cx, fy - 1, cz) || solid(cx, fy, cz)) return null;
  let x0 = cx, x1 = cx, z0 = cz, z1 = cz, cy = fy;
  while (x0 > 0 && !solid(x0 - 1, fy, cz)) x0--;
  while (x1 < w.sx - 1 && !solid(x1 + 1, fy, cz)) x1++;
  while (z0 > 0 && !solid(cx, fy, z0 - 1)) z0--;
  while (z1 < w.sz - 1 && !solid(cx, fy, z1 + 1)) z1++;
  while (cy < w.sy && !solid(cx, cy, cz)) cy++;
  const a = pl.toWorld({ x: x0, y: fy, z: z0 }), b = pl.toWorld({ x: x1 + 1, y: cy, z: z1 + 1 });
  const bounds = { x0: Math.min(a.x, b.x), z0: Math.min(a.z, b.z), x1: Math.max(a.x, b.x), z1: Math.max(a.z, b.z), floorY: a.y, ceilY: b.y };
  // an island cell is an office cell (a quarter turn and a whole-block offset); past the office's own
  // blocks there is only more wall
  const wall = w.get(cx, fy - 1, cz), at = { x: 0, y: 0, z: 0 }, local = { x: 0, y: 0, z: 0 };
  const inside = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < w.sx && y < w.sy && z < w.sz;
  const ground = {
    boxes: [],
    get(x, y, z) {
      at.x = x + 0.5; at.y = y + 0.5; at.z = z + 0.5;
      pl.toLocal(at, local);
      const lx = Math.floor(local.x), ly = Math.floor(local.y), lz = Math.floor(local.z);
      return inside(lx, ly, lz) ? w.get(lx, ly, lz) : wall;
    },
  };
  return { bounds, ground, stand: besideSeat(seat, bounds), things: [] };
}

// ---------------------------------------------------------------- the walker
const NO_THINGS = [];
const STILL = { fwd: 0, str: 0 };

export function createWalker(game) {
  const P = (game.config && game.config.player) || {};
  const baseFov = (game.config && game.config.render && game.config.render.fov) || 70;
  const gravity = P.gravity || 26;
  const reduceMotion = prefersReducedMotion();
  const layer = () => game.layer || 'game';
  const emit = (type, payload) => { if (game.bus) game.bus.emit(type, payload); };

  const body = makeBody({ halfWidth: P.halfWidth || 0.3, height: P.height || 1.8, stepUp: false });   // nobody climbs a desk
  const eye = { x: 0, y: 0, z: 0 }, dir = { x: 0, y: 0, z: -1 }, hit = {};
  const stats = { updateMs: 0, frames: 0 };
  // 'seated' -> 'rising' -> 'standing' -> 'sitting' -> 'seated'. The cinema has the camera in all but 'standing'.
  let phase = 'seated', locked = false;
  let clock = 0, lastUse = -9, walked = 0, bobPhase = 0, bobAmount = 0, placedInChair = false;
  let upWaiters = [], downWaiters = [];

  const walker = {
    standUp, sitDown, lock, update,
    pos: body.pos, eye, yaw: 0, pitch: 0, target: null, stats,
    get posture() { return phase === 'seated' ? 'seated' : 'standing'; },
    get locked() { return locked; },
  };

  // ---------------------------------------------------------------- the room
  // lane R's fields where they are there, the fallbacks where they are not
  const room = { bounds: null, ground: null, stand: null, things: NO_THINGS };
  let fallback = null, fallbackFor = null;
  function readRoom() {
    const o = game.office;
    if (!o) return null;
    let fb = null;
    if (!okBounds(o.bounds) || !okGround(o.ground)) {
      if (fallbackFor !== o) { fallbackFor = o; try { fallback = fallbackRoom(o); } catch (e) { fallback = null; console.error('[walker] the office gave no room to walk in', e); } }
      fb = fallback;
    }
    room.bounds = okBounds(o.bounds) ? o.bounds : fb && fb.bounds;
    room.ground = okGround(o.ground) ? o.ground : fb && fb.ground;
    if (!room.bounds || !room.ground) return null;
    room.stand = okSpot(o.stand) ? o.stand : okSpot(o.seat) ? besideSeat(o.seat, room.bounds) : null;
    room.things = Array.isArray(o.things) ? o.things : NO_THINGS;
    return room;
  }

  // ---------------------------------------------------------------- posture
  function setTarget(t) {
    const was = walker.target;
    walker.target = t || null;
    if ((was ? was.id : null) !== (t ? t.id : null)) emit('office:target', t ? { id: t.id, kind: t.kind } : { id: null });
  }

  function lock(on) { locked = !!on; }

  function standUp() {
    if (phase === 'standing') return Promise.resolve();
    if (phase === 'rising') return new Promise(resolve => upWaiters.push(resolve));
    if (phase === 'sitting') return new Promise(resolve => downWaiters.push(resolve)).then(standUp);
    const r = layer() === 'office' ? readRoom() : null;
    if (!r || !r.stand) return Promise.resolve();
    const st = r.stand, b = body;
    b.pos.x = st.x; b.pos.y = finite(st.y) ? st.y : r.bounds.floorY; b.pos.z = st.z;
    b.vel.x = b.vel.y = b.vel.z = 0; b.onGround = true;
    keepInside(b, r.bounds);
    walked = 0; bobPhase = 0; bobAmount = 0; lastUse = clock;
    const yaw = finite(st.yaw) ? st.yaw : walker.yaw;
    phase = 'rising';
    const up = new Promise(resolve => upWaiters.push(resolve));
    const cin = game.cinema;
    if (cin && typeof cin.rise === 'function') {
      try { cin.rise({ x: b.pos.x, y: b.pos.y + EYE, z: b.pos.z, yaw, pitch: 0 }, STAND_SECONDS); }
      catch (e) { console.error('[walker] the cinema could not lift the view', e); }
    }
    walker.yaw = yaw; walker.pitch = 0;
    emit('office:posture', { posture: 'standing' });
    return up;
  }

  function sitDown() {
    if (phase === 'seated') return Promise.resolve();
    if (phase === 'rising') return new Promise(resolve => upWaiters.push(resolve)).then(sitDown);
    const down = new Promise(resolve => downWaiters.push(resolve));
    if (phase === 'standing') {
      beginSit();
      const cin = game.cinema;
      if (cin && typeof cin.settle === 'function') {
        try { cin.settle(STAND_SECONDS); } catch (e) { console.error('[walker] the cinema could not settle the view', e); }
      }
    }
    return down;
  }

  // The cinema has the view from here; no more walking.
  function beginSit() {
    phase = 'sitting';
    body.vel.x = body.vel.y = body.vel.z = 0;
    bobAmount = 0;
    setTarget(null);
  }

  // On your feet: the cinema's rise has ended where the body stands, and the view is the walker's.
  function arrive() {
    phase = 'standing';
    const v = game.cinema && game.cinema.view;
    if (v && finite(v.yaw)) { walker.yaw = wrapAngle(v.yaw); walker.pitch = clamp(v.pitch || 0, -PITCH_LIMIT, PITCH_LIMIT); }
    const ups = upWaiters; upWaiters = [];
    for (const resolve of ups) resolve();
  }

  // In the chair, however you got there (sat down, seated by the story, pulled back by a layer flip).
  function seatNow() {
    const was = phase;
    phase = 'seated';
    body.vel.x = body.vel.y = body.vel.z = 0;
    bobAmount = 0;
    setTarget(null);
    placedInChair = false;
    followCinema();
    const ups = upWaiters, downs = downWaiters;
    upWaiters = []; downWaiters = [];
    if (was !== 'seated') emit('office:posture', { posture: 'seated' });
    for (const resolve of ups) resolve();
    for (const resolve of downs) resolve();
  }

  // Not on your feet: the eye and the view are the cinema's (or the chair's, with no cinema to ask), and
  // in the chair the feet are on the floor under it.
  function followCinema() {
    const v = game.cinema && game.cinema.view, seat = game.office && game.office.seat;
    const s = v && finite(v.x) ? v : okSpot(seat) && finite(seat.y) ? seat : null;
    if (!s) return;
    eye.x = s.x; eye.y = s.y; eye.z = s.z;
    walker.yaw = s.yaw || 0; walker.pitch = s.pitch || 0;
    if (phase !== 'seated' || placedInChair) return;
    const c = okSpot(seat) ? seat : s, r = readRoom();
    body.pos.x = c.x; body.pos.z = c.z;
    body.pos.y = r ? r.bounds.floorY : (finite(c.y) ? c.y : s.y) - SEAT_DROP;
    placedInChair = true;
  }

  if (game.bus) game.bus.on('layer', () => { if (phase !== 'seated') seatNow(); });

  // ---------------------------------------------------------------- on your feet
  function look(inp) {
    const d = inp.lookDelta;
    if (!d || (!d.x && !d.y)) return;
    const s = LOOK * (game.settings && game.settings.sensitivity != null ? game.settings.sensitivity : 1);
    walker.yaw = wrapAngle(walker.yaw - d.x * s);
    walker.pitch = clamp(walker.pitch - d.y * s, -PITCH_LIMIT, PITCH_LIMIT);
  }

  function walk(dt, r, busy) {
    const inp = game.input, playing = game.mode === 'play', b = body;
    const can = playing && !busy && !!inp;     // a card, a pause or a scripted move: stand still
    const free = can && !locked;               // the story's lock: look, but no walking and no using
    if (can) look(inp);
    if (playing) {
      const it = free ? moveIntent(inp.keys || STILL) : STILL;
      const wish = wishVelocity(walker.yaw, it.fwd, it.str, WALK_SPEED);
      const k = 1 - Math.exp(-ACCEL * dt);
      b.vel.x += (wish.x - b.vel.x) * k; b.vel.z += (wish.z - b.vel.z) * k;
      if (!it.fwd && !it.str && Math.abs(b.vel.x) < 0.02 && Math.abs(b.vel.z) < 0.02) b.vel.x = b.vel.z = 0;
      const px = b.pos.x, pz = b.pos.z;
      moveBody(r.ground, b, dt, { gravity });
      keepInside(b, r.bounds);
      b.landSpeed = 0;
      const moved = Math.hypot(b.pos.x - px, b.pos.z - pz), speed = dt > 0 ? moved / dt : 0;
      const walking = b.onGround && speed > 0.3;
      if (b.onGround && moved > 1e-5) {
        walked += moved;
        while (walked >= STEP_LENGTH) { walked -= STEP_LENGTH; emit('office:step', { x: b.pos.x, y: b.pos.y, z: b.pos.z }); }
      }
      bobAmount = walking ? Math.min(1, speed / WALK_SPEED) : bobAmount * Math.exp(-10 * dt);
      if (walking) {
        bobPhase += moved * Math.PI / (STEP_LENGTH * BOB_STEPS);
        if (bobPhase > 400 * Math.PI) bobPhase -= 400 * Math.PI;
      }
    }
    eye.x = b.pos.x; eye.z = b.pos.z;
    eye.y = b.pos.y + EYE + b.eyeOffset - (reduceMotion ? 0 : BOB * Math.cos(2 * bobPhase) * Math.min(1, bobAmount));

    if (!free) { setTarget(null); return; }
    const h = pickThing(eye, viewDir(walker.yaw, walker.pitch, dir), r.things, REACH, hit);
    setTarget(h ? h.thing : null);
    if (!h || typeof inp.clicked !== 'function' || !inp.clicked('left')) return;
    if (h.thing.kind === 'chair') { sitDown(); return; }
    if (clock - lastUse < USE_EVERY) return;
    lastUse = clock;
    emit('office:use', { id: h.thing.id, kind: h.thing.kind, x: h.x, y: h.y, z: h.z });
  }

  function place() {
    const cam = game.renderer && game.renderer.camera;
    if (!cam) return;
    cam.position.set(eye.x, eye.y, eye.z);
    if (cam.rotation.order !== 'YXZ') cam.rotation.order = 'YXZ';
    cam.rotation.set(clamp(walker.pitch, -PITCH_LIMIT, PITCH_LIMIT), walker.yaw, 0);
    if (Math.abs(cam.fov - baseFov) > 1e-4) { cam.fov = baseFov; if (cam.updateProjectionMatrix) cam.updateProjectionMatrix(); }
  }

  function update(dt) {
    const t0 = now();
    dt = finite(dt) && dt > 0 ? dt : 0;
    clock += dt;
    if (layer() !== 'office') { if (phase !== 'seated') seatNow(); return; }
    const cin = game.cinema, drives = !!(cin && cin.drivesCamera), busy = !!(cin && cin.active);
    if (phase === 'rising') {
      if (!drives) arrive();               // the rise handed the view over (or there is no cinema to rise with)
      else if (!busy) seatNow();           // the rise never ran: still in the chair
    } else if (phase === 'standing' && drives) beginSit();   // the cinema took the view back by itself
    if (phase === 'sitting' && (!drives || !busy)) seatNow();
    if (phase === 'standing') {
      const r = readRoom();
      if (!r) seatNow();
      else { walk(dt, r, busy); if (phase === 'standing') place(); }
    }
    if (phase !== 'standing') followCinema();
    const ms = now() - t0;
    stats.updateMs = stats.frames ? stats.updateMs * 0.95 + ms * 0.05 : ms; stats.frames++;
  }

  followCinema();
  return walker;
}
