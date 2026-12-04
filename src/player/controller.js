// Movement and the first-person camera for the local player. No three.js import: the camera is only
// positioned and rotated through its own methods, so node tests can drive this with a plain object.
//
// Controls: W A S D walk, double-tap W (keep holding it) to sprint, Shift crouches (slow, never walks
// off an edge, dives in water), Space jumps and swims up. Nothing is bound to Ctrl: Ctrl+W closes the tab.
// Creative (config.creative, multiplayer): double-tap Space toggles flying; Space rises, Shift sinks,
// double-tap W flies faster, and touching down on the ground ends the flight.
// Feel (from prototypes/memory-walk.html): snappy acceleration on the ground, floaty in the air,
// a slow swim. The camera bobs once per footstep (one footstep sound at the bottom of each dip),
// widens a little while sprinting, tilts when hurt, and drifts on the title screen.
// Parkour blocks: ice (a block with slip) has little grip, slow to speed up and slow to stop, and is faster
// on top; a run off it keeps its speed through the air until you touch other ground (b.iceRun). The bouncy
// castle (a block with bounce) springs you back up when you land on it, unless you hold Shift.
// update(dt, {hold: true}) keeps the body under physics but takes no keys or looks: story mode's camera
// moves and wipes (lane C) hold the player still while they run. Story mode's office layer never runs this:
// the cinema seats the camera there, on your feet the office's own walker (src/office/walker.js) walks a
// body of its own with moveIntent and wishVelocity from here, and the island player keeps its place on
// game.localPlayer.
import { moveBody, hitsWorld } from './physics.js';
import { BLOCKS } from '../world/blocks.js';

const LOOK = 0.0022;            // radians per pixel at sensitivity 1
const PITCH_LIMIT = 1.55;
const CROUCH_DROP = 0.15;       // metres the eye lowers while crouching
const STRIDE = 1.9;             // metres per footstep
const BOB = 0.03;               // camera bob amplitude (metres)
const SPRINT_FOV = 6;           // degrees added while sprinting
const SWIM_UP = 3.4;            // m/s rising while Space is held in water
const SWIM_PUSH = 30;           // m/s^2 towards that speed
const BANK_CLIMB = 7.2;         // m/s up when swimming at the surface into a bank, so you can climb out
const LAND_SOUND = 9.5;         // landing speed (m/s) that makes a thud; a normal jump lands at ~8.6
const ACCEL = { ground: 14, air: 4, water: 6, fly: 10 };
const FLY_LIFT = 12;            // 1/s: how fast the climb or sink speed follows Space and Shift
const SETTLE_RATE = 3;          // 1/s: how fast the view turns back from the title drift once play starts
const ICE_BOOST = 1.5;          // walking speed on slippery ground, times the usual (a sprint on ice is ~9.3 m/s)
const ICE_AIR_DRAG = 0.2;       // 1/s: how fast a run off ice loses its speed above a normal run, in the air
const BOUNCE_MIN = 3;           // landing speed (m/s) on a bouncy block that springs you up; walking onto one does not
const BOUNCE_KEEP = 0.92;       // share of the landing speed a bounce gives back
const BOUNCE_LOW = 10.5;        // m/s up: the least a bounce launches you at (higher than a jump's 8.6)
const BOUNCE_HIGH = 15;         // m/s up: the most

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// What the controller reads while held still: nothing pressed, nothing moved.
const STILL = { keys: {}, pressed: () => false, lookDelta: { x: 0, y: 0 } };
const smooth01 = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const prefersReducedMotion = () => {
  try { return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; }
  catch (e) { return false; }
};

// Movement keys to a forward / strafe intent in -1..1. Arrow keys work as well as WASD.
export function moveIntent(keys) {
  const k = c => !!keys[c];
  return {
    fwd: (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0),
    str: (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0),
  };
}

// World-space velocity for a forward / strafe intent at `yaw` (forward = (-sin yaw, 0, -cos yaw)).
export function wishVelocity(yaw, fwd, str, speed) {
  const sy = Math.sin(yaw), cy = Math.cos(yaw);
  let x = -sy * fwd + cy * str, z = -cy * fwd - sy * str;
  const len = Math.hypot(x, z);
  if (len > 0) { x = (x / len) * speed; z = (z / len) * speed; }
  return { x, z };
}

export function createController(game) {
  const P = game.config.player;
  const baseFov = (game.config.render && game.config.render.fov) || 70;
  const reduceMotion = prefersReducedMotion();
  const audio = (name, opts) => { const a = game.audio; if (a && a.play) a.play(name, opts); };

  // Read by the hand (bob in step with the camera, dip on landing). Updated in place.
  const motion = { bobPhase: 0, amount: 0, landKick: 0, crouch: 0, sprint: 0 };
  let fovKick = 0, hurtAge = 9, hurtSide = 1, deathAge = 0, drift = 0, clock = 0;
  let settle = 0;          // what is left of the title drift to turn back after play starts
  let outOfWater = 9, stepSide = 1;
  let playTime = 0, lastForwardTap = -1e9, sprinting = false;
  let flying = false, lastSpaceTap = -1e9;
  const tapWindow = (P.sprintTapMs || 300) / 1000;

  if (game.bus) {
    game.bus.on('player:damaged', e => {
      const p = game.localPlayer;
      if (!p || e.id !== p.id) return;
      hurtAge = 0;
      const d = e.source && e.source.dir;
      // Roll away from the hit: the push direction against the view's right vector.
      const side = d ? d.x * Math.cos(p.yaw) - d.z * Math.sin(p.yaw) : (Math.random() < 0.5 ? -1 : 1);
      hurtSide = side >= 0 ? -1 : 1;
    });
    game.bus.on('player:respawned', e => { if (game.localPlayer && e.id === game.localPlayer.id) { deathAge = 0; settle = 0; setFlying(game.localPlayer, false); game.localPlayer.body.iceRun = false; } });
    // The title screen drifts the view. When play starts the heading is kept (the camera never snaps),
    // then eased back over about a second, so the composed spawn view (the story's desk) comes back.
    game.bus.on('mode', ({ mode, prev }) => {
      if (prev === 'title' && mode !== 'title' && game.localPlayer) { game.localPlayer.yaw += drift; settle = drift; drift = 0; }
      if (mode === 'title') settle = 0;
    });
    // Coming back from (or going to) the office: no sprint, bob or landing dip carried across the cut.
    game.bus.on('layer', () => {
      sprinting = false; lastForwardTap = -1e9; lastSpaceTap = -1e9;
      motion.amount = 0; motion.landKick = 0; motion.sprint = 0; fovKick = 0;
      if (game.localPlayer) game.localPlayer.sprinting = false;
    });
  }

  function look(p, inp) {
    const s = LOOK * (game.settings && game.settings.sensitivity != null ? game.settings.sensitivity : 1);
    p.yaw -= inp.lookDelta.x * s;
    if (p.yaw > Math.PI || p.yaw < -Math.PI) p.yaw -= Math.round(p.yaw / (2 * Math.PI)) * 2 * Math.PI;
    p.pitch = clamp(p.pitch - inp.lookDelta.y * s, -PITCH_LIMIT, PITCH_LIMIT);
  }

  // A body that ends up inside a block (something placed into it) climbs to the first free space.
  function unstick(b) {
    const w = game.world;
    if (!hitsWorld(w, b.pos.x, b.pos.y, b.pos.z, b.hw, b.h)) return;
    for (let i = 1; i <= 3; i++) {
      const y = Math.floor(b.pos.y) + i;
      if (!hitsWorld(w, b.pos.x, y, b.pos.z, b.hw, b.h)) { b.pos.y = y; b.vel.y = 0; return; }
    }
  }

  // The world is finite and its outside is air all the way down: an invisible wall at the border.
  // Flying stops a little above the top of the world, where the paper runs out.
  function keepInWorld(p, creative) {
    const b = p.body, w = game.world, m = b.hw + 1e-3;
    if (b.pos.x < m) { b.pos.x = m; b.vel.x = 0; } else if (b.pos.x > w.sx - m) { b.pos.x = w.sx - m; b.vel.x = 0; }
    if (b.pos.z < m) { b.pos.z = m; b.vel.z = 0; } else if (b.pos.z > w.sz - m) { b.pos.z = w.sz - m; b.vel.z = 0; }
    const ceiling = creative ? w.sy + (creative.flyCeiling || 16) : Infinity;
    if (b.pos.y > ceiling) { b.pos.y = ceiling; b.vel.y = Math.min(0, b.vel.y); }
    if (b.pos.y < -8 && game.authority) game.authority.respawn(p.id);
  }

  function setFlying(p, on) {
    flying = on;
    if (p) p.flying = on;
  }

  // Creative only: a second Space press inside the tap window toggles flying.
  function flyToggle(p, inp, creative) {
    if (!creative || p.dead) { if (flying) setFlying(p, false); return; }
    if (!inp.pressed('Space')) return;
    if (playTime - lastSpaceTap <= (creative.flyTapMs || 300) / 1000) {
      setFlying(p, !flying);
      lastSpaceTap = -1e9;                                  // a third press starts a new double tap
    } else {
      lastSpaceTap = playTime;
    }
  }

  // The grip of the ground under a standing body: 0 for ordinary ground, a block's slip for ice.
  function slipUnder(b) {
    const id = groundUnder(b);
    return id >= 0 ? BLOCKS[id].slip : 0;
  }

  function groundUnder(b) {
    const w = game.world, y = Math.floor(b.pos.y - 0.05);
    const id = w.get(Math.floor(b.pos.x), y, Math.floor(b.pos.z));
    if (BLOCKS[id].solid) return id;
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const c = w.get(Math.floor(b.pos.x + dx * b.hw), y, Math.floor(b.pos.z + dz * b.hw));
      if (BLOCKS[c].solid) return c;
    }
    return -1;
  }

  function update(dt, opts) {
    const p = game.localPlayer, real = game.input;
    if (!p || !real) return;
    const inp = opts && opts.hold ? STILL : real;
    const b = p.body, keys = inp.keys;
    look(p, inp);

    playTime += dt;
    const creative = game.config.creative;
    flyToggle(p, inp, creative);
    const { fwd, str } = moveIntent(keys);
    const crouchKey = !!(keys.ShiftLeft || keys.ShiftRight);
    const jump = !!keys.Space || inp.pressed('Space');
    const moving = fwd !== 0 || str !== 0;
    b.sneak = crouchKey && !b.inWater && !flying;          // Shift sinks while flying instead of crouching
    p.sneaking = b.sneak;

    // Sprint: a second forward press inside the tap window; it lasts while forward is held.
    const forwardHeld = !!(keys.KeyW || keys.ArrowUp);
    if (inp.pressed('KeyW') || inp.pressed('ArrowUp')) {
      if (playTime - lastForwardTap <= tapWindow) sprinting = true;
      lastForwardTap = playTime;
    }
    if (!forwardHeld || fwd <= 0 || (crouchKey && !flying)) sprinting = false;
    p.sprinting = sprinting;

    // Ice: standing on a block with slip scales the grip by it and raises the speed.
    const slip = b.onGround && !flying && !b.inWater ? slipUnder(b) : 0;

    let speed = flying ? (p.sprinting ? creative.flySprint : creative.fly)
      : b.sneak ? P.sneak : p.sprinting ? P.sprint : P.walk;
    if (b.inWater && !flying) speed *= 0.7;
    if (slip > 0) speed *= ICE_BOOST;
    const wish = wishVelocity(p.yaw, fwd, str, speed);
    const grip = flying ? ACCEL.fly : b.inWater ? ACCEL.water : b.onGround ? (slip > 0 ? ACCEL.ground * slip : ACCEL.ground) : ACCEL.air;
    const k = 1 - Math.exp(-grip * dt);
    const was = Math.hypot(b.vel.x, b.vel.z);
    b.vel.x += (wish.x - b.vel.x) * k;
    b.vel.z += (wish.z - b.vel.z) * k;
    // In the air after an ice run, the speed above a normal run is kept (fading at ICE_AIR_DRAG) instead of
    // being pulled back at the air's rate; steering still turns it.
    if (b.iceRun && !b.onGround && !flying && !b.inWater && was > speed) {
      const now = Math.hypot(b.vel.x, b.vel.z), keep = Math.max(speed, was * Math.exp(-ICE_AIR_DRAG * dt));
      if (now < keep && now > 1e-6) { b.vel.x *= keep / now; b.vel.z *= keep / now; }
    }

    if (flying) {
      const lift = (keys.Space ? 1 : 0) - (crouchKey ? 1 : 0);
      b.vel.y += (lift * creative.flyRise - b.vel.y) * (1 - Math.exp(-FLY_LIFT * dt));
    } else if (jump && b.onGround && !b.headInWater) {
      b.vel.y = b.inWater ? P.jump * 0.8 : P.jump;
    } else if (b.inWater) {
      if (jump) {
        b.vel.y = Math.min(b.vel.y + SWIM_PUSH * dt, SWIM_UP + P.gravity * 0.25 * dt);
        if (b.hitWall && !b.headInWater && moving) b.vel.y = Math.max(b.vel.y, BANK_CLIMB);
      } else if (crouchKey) {
        b.vel.y -= 10 * dt;            // Shift dives; moveBody caps the sinking speed
      }
    }

    const wasInWater = b.inWater, wasFlying = flying;
    unstick(b);
    moveBody(game.world, b, dt, { gravity: P.gravity, fly: flying });
    // Sinking onto the ground ends a flight, and the body stands there.
    if (flying && b.landSpeed > 0) { setFlying(p, false); b.onGround = true; }
    keepInWorld(p, creative);
    // Running into a wall ends a sprint; sliding along one at a shallow angle does not.
    if (sprinting && b.hitWall && Math.hypot(b.vel.x, b.vel.z) < P.walk * 0.8) { sprinting = false; p.sprinting = false; }

    // An ice run: standing on ice starts one; standing on any other ground (the castle too), swimming or
    // flying ends it. In the air it carries on, and keeps the speed it had (above).
    if (flying || b.inWater) b.iceRun = false;
    else if (b.onGround) b.iceRun = slipUnder(b) > 0;

    // The bouncy castle: landing on it (a fall or a jump, not a step onto it) springs the body back up, a
    // little less fast than it came down but never less than BOUNCE_LOW. Holding Shift lands softly.
    const under = b.landSpeed >= BOUNCE_MIN && b.onGround && !wasFlying && !b.inWater && !crouchKey ? groundUnder(b) : -1;
    if (under >= 0 && BLOCKS[under].bounce) {
      b.vel.y = Math.min(BOUNCE_HIGH, Math.max(BOUNCE_LOW, b.landSpeed * BOUNCE_KEEP));
      b.onGround = false;
      audio('land', { speed: 3, block: under });             // a soft cushioned thump, not the hard landing
    } else if (b.landSpeed > LAND_SOUND) audio('land', { speed: b.landSpeed });
    if (b.landSpeed > 4) motion.landKick = Math.max(motion.landKick, Math.min(1, b.landSpeed / 14));
    b.landSpeed = 0;

    if (b.inWater && !wasInWater && outOfWater > 0.5) audio('splash');
    outOfWater = b.inWater ? 0 : outOfWater + dt;

    // One footstep per stride, at the bottom of the camera's bob. Gliding on ice with no key held is no walk.
    const hs = Math.hypot(b.vel.x, b.vel.z);
    const walking = b.onGround && !b.inWater && hs > 0.8 && (moving || slip === 0);
    motion.amount = walking ? Math.min(1.4, hs / P.walk) : motion.amount * Math.exp(-10 * dt);
    if (walking) {
      const before = Math.floor(motion.bobPhase / Math.PI);
      motion.bobPhase += hs * dt * Math.PI / STRIDE;
      if (Math.floor(motion.bobPhase / Math.PI) !== before) {
        const id = groundUnder(b);
        if (id >= 0) { stepSide = -stepSide; audio('step', { block: id, side: stepSide, volume: p.sneaking ? 0.45 : 1 }); }
      }
      if (motion.bobPhase > 400 * Math.PI) motion.bobPhase -= 400 * Math.PI;
    }
    motion.sprint = p.sprinting && hs > P.walk + 0.3 ? 1 : 0;

    place(dt, true);
  }

  function place(dt, playing) {
    const p = game.localPlayer, cam = game.renderer && game.renderer.camera;
    if (!p || !cam) return;
    const b = p.body;
    clock += dt;
    if (!playing) { motion.amount *= Math.exp(-10 * dt); motion.sprint = 0; }
    motion.crouch += ((p.sneaking ? 1 : 0) - motion.crouch) * (1 - Math.exp(-14 * dt));
    motion.landKick *= Math.exp(-9 * dt);

    if (settle && game.mode !== 'title') {
      const step = Math.abs(settle) < 1e-4 ? settle : settle * (1 - Math.exp(-SETTLE_RATE * dt));
      p.yaw -= step; settle -= step;
    }
    let yaw = p.yaw, roll = 0, pitch = p.pitch, eye = P.eye + b.eyeOffset - CROUCH_DROP * motion.crouch;
    if (!reduceMotion) {
      eye += -BOB * Math.cos(2 * motion.bobPhase) * Math.min(1, motion.amount);
      eye -= 0.09 * Math.sin(Math.min(1, motion.landKick) * Math.PI * 0.5);
    }
    if (game.mode === 'title' && !reduceMotion) { drift = Math.sin(clock * 0.15) * 0.22; yaw += drift; }

    hurtAge += dt;
    const hurt = hurtAge < 0.06 ? hurtAge / 0.06 : Math.exp(-(hurtAge - 0.06) * 7);
    roll += hurtSide * 0.09 * hurt * (reduceMotion ? 0.4 : 1);
    pitch -= 0.025 * hurt;

    // Losing the thread: the view sinks and tilts slowly behind the death card.
    deathAge = p.dead ? deathAge + dt : 0;
    if (deathAge > 0) { const d = smooth01(deathAge / 1.1); eye -= d * 1.0; roll += d * 0.35; }

    const wantFov = reduceMotion ? 0 : motion.sprint * SPRINT_FOV;
    fovKick += (wantFov - fovKick) * (1 - Math.exp(-8 * dt));
    const fov = baseFov + fovKick;
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; if (cam.updateProjectionMatrix) cam.updateProjectionMatrix(); }

    cam.position.set(b.pos.x, b.pos.y + eye, b.pos.z);
    if (cam.rotation.order !== 'YXZ') cam.rotation.order = 'YXZ';
    cam.rotation.set(clamp(pitch, -PITCH_LIMIT, PITCH_LIMIT), yaw, roll);
  }

  return {
    update,
    placeCamera: dt => place(dt, false),
    motion,
    get flying() { return flying; },
  };
}
