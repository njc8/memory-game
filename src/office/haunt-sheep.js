// Lane H: the sheep that walks out from behind the filing cabinets (arrival 3) and lives on the office
// floor from then on. One sheep in full colour, the island's own model (haunt-mesh.js buildSheep), with a
// simple walk: its legs swing with the distance it covers, its head turns to what it looks at.
//   act('walk')    out of the gap, between the desks, stopping about 2 m from your chair to look at you
//   act('idle')    wandering slowly from spot to spot, grazing in between; it never comes for you
//   act('sleep')   to the place beside your chair, and down
//   act('leave')   up, round the desk and out over the meadow as the walls go (it joins the island's flock)
//   hide()         not here (an earlier stage)
// Each returns a Promise that settles when the sheep has done it.
// ctx: { group, material, paint, room(), emit(name, payload), rand(), game }
import { buildSheep } from './haunt-mesh.js';
import { sheepWalk, sheepBed, sheepExit, wanderSpot, findPath, roundPath, pathLength, along } from './haunt-room.js';

const WALK = 1.15, AMBLE = 0.42, TROT = 1.35, STRIDE = 1.5, LOW = 0.36;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const yawOf = (dx, dz) => Math.atan2(-dx, -dz);       // the model faces -z

export function createSheep(ctx) {
  const S = buildSheep(ctx.material), R = ctx.rand;
  S.root.visible = false;
  S.head.rotation.order = 'YXZ';
  ctx.group.add(S.root);
  const legY = S.legs.map(l => l.position.y);
  const st = { mode: null, x: 0, z: 0, y: 0, yaw: 0, way: null, d: 0, len: 0, speed: 0, then: null, phase: 0, amp: 0, lie: 0, headYaw: 0, headPitch: 0, wait: 0, graze: 0, step: 0, t: 0 };
  let settle = null;
  const done = () => { if (settle) { const r = settle; settle = null; r(); } };
  const promise = () => { done(); return new Promise(r => { settle = r; }); };

  function place(x, z, yaw) { st.x = x; st.z = z; st.yaw = yaw; st.y = ctx.room().floorY; S.root.visible = true; pose(); }
  function go(way, speed, then) {
    st.way = way && way.length > 1 ? way : null; st.len = st.way ? pathLength(st.way) : 0; st.d = 0; st.speed = speed; st.then = then || null;
    if (!st.way && then) then();
  }
  const say = kind => ctx.emit('office:sheep', { kind, x: st.x, y: st.y + (kind === 'bleat' ? 0.9 : 0), z: st.z });

  function act(action, opts = {}) {
    const room = ctx.room();
    if (action === 'walk') {
      const w = sheepWalk(room), a = w.way[0], b = w.way[1] || a;
      place(a.x, a.z, yawOf(b.x - a.x, b.z - a.z));
      st.mode = 'walk'; st.lie = 0;
      const p = promise();
      go(w.way, WALK, () => { st.mode = 'look'; st.wait = 0; say('bleat'); done(); });
      return p;
    }
    if (action === 'idle') {
      if (!S.root.visible || st.mode === 'gone') { const w = sheepWalk(room), s = w.stop; place(s.x, s.z, yawOf(room.chair.x - s.x, room.chair.z - s.z)); }
      st.mode = 'idle'; st.way = null; st.wait = 1.5 + R() * 2; st.graze = 0;
      done();
      return Promise.resolve();
    }
    if (action === 'sleep') {
      const bed = sheepBed(room);
      if (opts.instant || !S.root.visible || st.mode === 'gone') {
        place(bed.x, bed.z, bed.yaw);
        st.mode = 'sleep'; st.way = null; st.lie = 1; pose();
        done();
        return Promise.resolve();
      }
      const p = promise();
      st.mode = 'bed';
      go(roundPath(findPath(room.bounds, room.boxes, { x: st.x, z: st.z }, bed, { clear: 0.45, wall: 0.4 }), 1), 0.75, () => { st.mode = 'sleep'; st.bedYaw = bed.yaw; });
      return p;
    }
    if (action === 'leave') {
      if (!S.root.visible || st.mode === 'gone') { done(); return Promise.resolve(); }
      const p = promise();
      st.mode = 'leave';
      go(sheepExit(room, { x: st.x, z: st.z }), TROT, join);
      return p;
    }
    done();
    return Promise.resolve();
  }

  // Out on the meadow it is one of the island's sheep from here on.
  function join() {
    if (st.mode === 'gone') return;
    st.mode = 'gone'; st.way = null; st.then = null;
    S.root.visible = false;
    const g = ctx.game, E = g && g.entities, w = g && g.world;
    try {
      if (E && typeof E.spawn === 'function' && w) {
        const top = typeof w.topY === 'function' ? w.topY(Math.floor(st.x), Math.floor(st.z)) + 1 : st.y;
        E.spawn('sheep', st.x, Number.isFinite(top) && Math.abs(top - st.y) < 6 ? top : st.y, st.z, { yaw: st.yaw, wool: 'wool_white' });
      }
    } catch (e) { /* the island has sheep of its own */ }
    done();                                    // whoever asked it to leave is not kept waiting
  }
  // The meadow's own height once it is out past where the walls were (the room's floor inside them).
  function groundAt(x, z, room) {
    const b = room.bounds, w = ctx.game && ctx.game.world;
    if ((x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) || !w || typeof w.topY !== 'function') return room.floorY;
    const top = w.topY(Math.floor(x), Math.floor(z)) + 1;
    return Number.isFinite(top) && Math.abs(top - room.floorY) <= 2 ? top : room.floorY;
  }
  function hide() { st.mode = null; st.way = null; st.lie = 0; S.root.visible = false; done(); }

  function pose() {
    const lie = st.lie, breathe = 1 + 0.015 * Math.sin(st.t * (st.mode === 'sleep' ? 1.3 : 2.2));
    S.root.position.set(st.x, st.y, st.z);
    S.root.rotation.y = st.yaw;
    S.body.position.y = -LOW * lie;
    S.body.scale.y = breathe;
    S.head.rotation.set(st.headPitch, st.headYaw, 0);
    for (let k = 0; k < 4; k++) {
      const leg = S.legs[k];
      leg.position.y = legY[k] - LOW * lie;
      leg.scale.y = 1 - 0.72 * lie;
      leg.rotation.x = Math.sin(st.phase + (k === 1 || k === 2 ? Math.PI : 0)) * st.amp * (1 - lie);
    }
  }

  function update(dt) {
    if (!S.root.visible) return;
    st.t += dt;
    const room = ctx.room();
    // down beside the chair, or back up on its feet before it goes anywhere
    const wantLie = st.mode === 'sleep' && !st.way ? 1 : 0;
    st.lie += Math.sign(wantLie - st.lie) * Math.min(Math.abs(wantLie - st.lie), dt / 1.3);
    if (st.mode === 'sleep' && st.lie >= 0.98) done();
    let moving = false;
    if (st.way && st.lie < 0.05) {
      moving = true;
      st.d = Math.min(st.len, st.d + st.speed * dt);
      const p = along(st.way, st.d);
      st.x = p.x; st.z = p.z;
      if (st.mode === 'leave') st.y += (groundAt(st.x, st.z, room) - st.y) * Math.min(1, dt * 6);
      if (p.dx || p.dz) st.yaw += wrap(yawOf(p.dx, p.dz) - st.yaw) * Math.min(1, dt * 6);
      st.phase += st.speed * dt * Math.PI * 2 / STRIDE;
      // a hoof comes down twice a stride: a soft step, and a touch of colour on the carpet that soon fades
      const steps = Math.floor(st.phase / Math.PI);
      if (steps !== st.step) { st.step = steps; say('step'); if (st.mode !== 'leave') ctx.paint.stamp(st.x, st.z, 0.5, 0.55, false); }
      if (st.d >= st.len) { const then = st.then; st.way = null; st.then = null; if (then) then(); }
    }
    st.amp += ((moving ? 0.14 + 0.26 * Math.min(1, st.speed / 1.4) : 0) - st.amp) * Math.min(1, dt * 8);
    if (st.mode === 'sleep' && !st.way && Number.isFinite(st.bedYaw)) st.yaw += wrap(st.bedYaw - st.yaw) * Math.min(1, dt * 3);

    // where it goes next when it lives here: a spot somewhere on the floor, never toward you on purpose
    if (st.mode === 'idle' && !st.way) {
      st.wait -= dt;
      if (st.wait <= 0) {
        const spot = wanderSpot(room, R, { x: st.x, z: st.z });
        if (spot) go(roundPath(findPath(room.bounds, room.boxes, { x: st.x, z: st.z }, spot, { clear: 0.5, wall: 0.45 }), 1), AMBLE, () => { st.wait = 3 + R() * 6; st.graze = R() < 0.65 ? 1 : 0; });
        else st.wait = 2;
      }
    }
    // the head: at you when it has just arrived, down in the grass when it grazes, tucked when it sleeps
    let hy = 0, hp = 0;
    if (st.lie > 0.5) { hy = 0.55; hp = -0.5; }
    else if (st.mode === 'look' || (st.mode === 'idle' && !st.way && !st.graze)) {
      const dx = room.seat.x - st.x, dz = room.seat.z - st.z, dist = Math.hypot(dx, dz);
      if (st.mode === 'look') st.yaw += wrap(yawOf(dx, dz) - st.yaw) * Math.min(1, dt * 2.5);
      hy = Math.max(-1, Math.min(1, wrap(yawOf(dx, dz) - st.yaw)));
      hp = st.mode === 'look' || dist < 4 ? Math.max(-0.4, Math.min(0.5, Math.atan2(room.seat.y - (st.y + 1.0), dist))) : 0.05 * Math.sin(st.t * 0.4);
      if (st.mode === 'idle' && dist >= 4) hy = 0.3 * Math.sin(st.t * 0.37) * Math.sin(st.t * 0.11);
    } else if (st.mode === 'idle' && !st.way && st.graze) { hp = -0.92 + 0.06 * Math.sin(st.t * 5); hy = 0.12 * Math.sin(st.t * 1.7); }
    const kh = 1 - Math.exp(-dt * 5);
    st.headYaw += (hy - st.headYaw) * kh; st.headPitch += (hp - st.headPitch) * kh;
    pose();
  }

  return {
    act, hide, join, update,
    get mode() { return st.mode; },
    get visible() { return S.root.visible; },
    get pos() { return { x: st.x, y: st.y, z: st.z, yaw: st.yaw }; },
    get root() { return S.root; },
  };
}
