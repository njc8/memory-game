// Lane H: what blows through the room.
//   createLeaves(ctx)   painted leaves drifting out of your screen (the look of phase 3's leaves at the
//                       blinds: a folded diamond on a short stem), landing on the desk and the carpet,
//                       and the stream of them past the camera during the dive
//   createPages(ctx)    the printer's small paintings (arrival 2): out of the tray, spilling by the printer,
//                       then lifted by a wind with no source and blown down the aisle, slapping flat onto
//                       the other screens, the walls and at last your own; a handful stay for good
// ctx: { group, material, paint, room(), emit(name, payload), rand() }
import * as THREE from 'three';
import { PaintBatch, SheetBatch, LEAVES } from './haunt-mesh.js';
import { paintingsCanvas, PAINTING } from './haunt-art.js';
import { pagePlan, restingPages, pathLength, along, smooth } from './haunt-room.js';

// ---------------------------------------------------------------- leaves
const LEAF_Q = 6, LEAF_MAX = 96;

export function createLeaves(ctx) {
  const batch = new PaintBatch(ctx.material, ctx.group, LEAF_MAX * LEAF_Q, 0);
  const list = [], R = ctx.rand;
  let rate = 0, acc = 0, rushT = 0, rushAcc = 0, n = 0;

  function spawn(rush) {
    const room = ctx.room(), m = room.monitor;
    if (list.length >= LEAF_MAX) {
      const i = list.findIndex(l => l.landed);
      if (i < 0 && !rush) return;
      list.splice(i < 0 ? 0 : i, 1);
    }
    const a = (R() - 0.5) * m.w * (rush ? 1.2 : 0.86), b = (R() - 0.5) * m.h * (rush ? 1.2 : 0.8);
    const l = {
      x: m.x + m.right.x * a + m.normal.x * 0.03, y: m.y + b, z: m.z + m.right.z * a + m.normal.z * 0.03,
      vx: 0, vy: 0, vz: 0, yaw: R() * 6.28, tilt: 0, roll: (R() - 0.5) * 0.8, spin: (R() - 0.5) * (rush ? 9 : 1.8),
      size: (0.042 + R() * 0.02) * (rush ? 1.35 : 1), col: n++ % LEAVES.length, t: 0, ph: R() * 6.28, freq: 0.9 + R() * 0.6, amp: 0.1 + R() * 0.16,
      landed: false, life: 14 + R() * 10, rush, grow: 0,
    };
    const out = rush ? 2.6 + R() * 4.2 : 0.3 + R() * 0.6, side = (R() - 0.5) * (rush ? 2.6 : 1.3), up = rush ? (R() - 0.5) * 1.9 : 0.1 + R() * 0.5;
    l.vx = m.normal.x * out + m.right.x * side; l.vz = m.normal.z * out + m.right.z * side; l.vy = up;
    list.push(l);
  }

  function step(l, dt, room) {
    l.t += dt;
    l.grow = Math.min(1, l.grow + dt * 5);
    if (l.landed) { l.life -= dt; return l.life > 0; }
    if (l.rush) {
      l.x += l.vx * dt; l.y += l.vy * dt; l.z += l.vz * dt;
      l.yaw += l.spin * dt; l.tilt += l.spin * 0.7 * dt; l.roll += l.spin * 0.4 * dt;
      return l.t < 1.5;
    }
    // the push out of the screen dies away; then it falls, hanging at the top of each swing
    const drag = Math.exp(-dt * 1.1), sw = l.t * l.freq + l.ph;
    l.vx *= drag; l.vz *= drag;
    const fall = -(0.1 + 0.15 * (0.5 + 0.5 * Math.cos(sw * 2)));
    l.vy += (fall - l.vy) * Math.min(1, dt * 2.2);
    const swing = Math.cos(sw) * l.amp * l.freq;
    l.x += (l.vx + room.right.x * swing) * dt; l.z += (l.vz + room.right.z * swing) * dt; l.y += l.vy * dt;
    l.tilt = Math.sin(sw) * 0.7; l.yaw += l.spin * dt;
    const b = room.bounds;
    l.x = Math.min(b.x1 - 0.12, Math.max(b.x0 + 0.12, l.x)); l.z = Math.min(b.z1 - 0.12, Math.max(b.z0 + 0.12, l.z));
    const D = room.deskBox, over = l.x > D.x0 && l.x < D.x1 && l.z > D.z0 && l.z < D.z1;
    const ground = (over && l.y > room.deskTop - 0.05 ? room.deskTop : room.floorY) + 0.007;
    if (l.y <= ground) {
      l.y = ground; l.tilt = 0; l.roll = 0; l.landed = true;
      ctx.paint.stamp(l.x, l.z, 0.42, 0.6, false);       // a touch of colour where it lands, soon gone
    }
    return true;
  }

  function draw() {
    let q = 0;
    for (const l of list) {
      const s = l.size * l.grow * (l.landed ? smooth(0, 1.6, l.life) : 1), w = s * 0.5, f = w * 0.28;
      const cy = Math.cos(l.yaw), sy = Math.sin(l.yaw), cx = Math.cos(l.tilt), sx = Math.sin(l.tilt), cz = Math.cos(l.roll), sz = Math.sin(l.roll);
      // rotY(yaw) * rotX(tilt) * rotZ(roll) applied to a point of the leaf's own frame (z along its midrib)
      const at = (px, py, pz, o) => {
        const x1 = px * cz - py * sz, y1 = px * sz + py * cz;
        const y2 = y1 * cx - pz * sx, z2 = y1 * sx + pz * cx;
        o[0] = l.x + x1 * cy + z2 * sy; o[1] = l.y + y2; o[2] = l.z - x1 * sy + z2 * cy;
      };
      // two halves folded a little along the midrib: widest a third of the way up, drawn to a point
      at(0, 0, -s, A); at(0, 0, s, B);
      at(w, f, -s * 0.35, C); at(w * 0.8, f, s * 0.3, D);
      batch.put2(q, A[0], A[1], A[2], C[0], C[1], C[2], D[0], D[1], D[2], B[0], B[1], B[2]);
      at(-w, f, -s * 0.35, C); at(-w * 0.8, f, s * 0.3, D);
      batch.put2(q + 2, A[0], A[1], A[2], B[0], B[1], B[2], D[0], D[1], D[2], C[0], C[1], C[2]);
      at(-0.004, 0, -s * 1.36, B); at(0.004, 0, -s * 1.36, C); at(0.004, 0, -s, D); at(-0.004, 0, -s, E);
      batch.put2(q + 4, B[0], B[1], B[2], C[0], C[1], C[2], D[0], D[1], D[2], E[0], E[1], E[2]);
      const c = LEAVES[l.col];
      batch.tint(q, c); batch.tint(q + 1, c); batch.tint(q + 2, c, DARK[l.col]); batch.tint(q + 3, c, DARK[l.col]); batch.tint(q + 4, DARK[l.col]); batch.tint(q + 5, DARK[l.col]);
      q += LEAF_Q;
    }
    batch.commit(q, true);
  }
  const DARK = LEAVES.map(c => [c[0] * 0.84, c[1] * 0.84, c[2] * 0.84]);
  const A = [0, 0, 0], B = [0, 0, 0], C = [0, 0, 0], D = [0, 0, 0], E = [0, 0, 0];

  function update(dt) {
    if (rate > 0) { acc += rate * dt; while (acc >= 1) { acc -= 1; spawn(false); } }
    if (rushT > 0) { rushT -= dt; rushAcc += 55 * dt; while (rushAcc >= 1) { rushAcc -= 1; spawn(true); } }
    if (!list.length) { if (batch.count) batch.commit(0); return; }
    const room = ctx.room();
    for (let i = list.length - 1; i >= 0; i--) if (!step(list[i], dt, room)) list.splice(i, 1);
    draw();
  }
  return {
    update,
    setRate(v) { rate = Math.min(6, Math.max(0, Number(v) || 0)); if (rate > 0 && acc < 0.6) acc = 0.6; },
    rush(seconds) { rushT = Math.max(rushT, seconds); },
    clear() { list.length = 0; rate = 0; rushT = 0; batch.commit(0); },
    get rate() { return rate; }, get count() { return list.length; },
  };
}

// ---------------------------------------------------------------- pages
const HW = 0.297 / 2, HH = 0.21 / 2;       // an A4 sheet on its side

export function createPages(ctx) {
  const tex = new THREE.CanvasTexture(paintingsCanvas());
  tex.anisotropy = 4;
  const batch = new SheetBatch(tex, PAINTING.n, ctx.group, 48, 2);
  const R = ctx.rand;
  let sheets = [], rushers = [], run = null, blown = false;
  const q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), m4 = new THREE.Matrix4(), ex = new THREE.Vector3(), ey = new THREE.Vector3(), ez = new THREE.Vector3(), v = new THREE.Vector3();

  // The way a sheet lies or sticks at {nx, ny, nz, roll}: painted side along the normal.
  function poseQuat(e, out) {
    if (Math.abs(e.ny) > 0.9) { ez.set(0, 1, 0); ey.set(Math.sin(e.roll), 0, Math.cos(e.roll)); }
    else { ez.set(e.nx, 0, e.nz).normalize(); ey.set(0, 1, 0); }
    ex.crossVectors(ey, ez).normalize(); ey.crossVectors(ez, ex);
    out.setFromRotationMatrix(m4.makeBasis(ex, ey, ez));
    if (Math.abs(e.ny) <= 0.9 && e.roll) out.multiply(q2.setFromAxisAngle(v.set(0, 0, 1), e.roll));
    return out;
  }
  const resting = e => ({ pos: new THREE.Vector3(e.x, e.y, e.z), quat: poseQuat(e, new THREE.Quaternion()), pic: e.pic, fade: 1, seed: (e.x * 7.3 + e.z * 3.1) % 1, state: 'rest', stays: true });

  // The handful that stay, at once (a stage restored, or the room reset).
  function setRest(on) {
    run = null; rushers = [];
    sheets = [];
    if (on && !blown) for (const e of restingPages(ctx.room())) { sheets.push(resting(e)); ctx.paint.stamp(e.x, e.z, 0.55, 0.75, true); }
    draw();
  }

  // Arrival 2. Returns the plan; update() plays it and calls done() when the last page is on your screen.
  function start(seconds, done) {
    const room = ctx.room(), plan = pagePlan(room, seconds), a = room.aisle, len = pathLength(a);
    const out = along(a, Math.min(0.6, len));                              // the way the tray faces: down the aisle's start
    const o = { x: (a[0].x - room.tray.x) || out.dx, z: (a[0].z - room.tray.z) || out.dz }, ol = Math.hypot(o.x, o.z) || 1;
    o.x /= ol; o.z /= ol;
    sheets = plan.pages.map((p, k) => {
      const spill = { x: room.tray.x + o.x * (0.4 + R() * 0.55) - o.z * (R() - 0.5) * 0.8, y: room.floorY + 0.008 + k * 0.0012, z: room.tray.z + o.z * (0.4 + R() * 0.55) + o.x * (R() - 0.5) * 0.8 };
      // the flight: up off the floor, down the aisle (wandering from side to side), then in to where it ends
      const pts = [new THREE.Vector3(spill.x, spill.y, spill.z), new THREE.Vector3(spill.x + o.x * 0.35, room.floorY + 0.5 + R() * 0.3, spill.z + o.z * 0.35)];
      const ph = p.seed * 0.001, reach = len * p.reach;
      for (let d = 1.2; d < reach - 0.6; d += 1.25) {
        const s = along(a, d), side = Math.sin(ph * 9 + d * 0.9) * 0.5, h = 0.55 + 0.4 * Math.sin(ph * 5 + d * 1.3) + 0.25 * (d / Math.max(1, len));
        pts.push(new THREE.Vector3(s.x - s.dz * side, room.floorY + Math.max(0.25, h), s.z + s.dx * side));
      }
      const e = p.end;
      if (Math.abs(e.ny) > 0.9) pts.push(new THREE.Vector3(e.x + (R() - 0.5) * 0.5, e.y + 0.45, e.z + (R() - 0.5) * 0.5));
      else pts.push(new THREE.Vector3(e.x + e.nx * 0.6, e.y + 0.08, e.z + e.nz * 0.6));
      pts.push(new THREE.Vector3(e.x, e.y, e.z));
      const flat = { nx: 0, ny: 1, nz: 0, roll: R() * 6.28 };
      return {
        p, k, state: 'wait', pos: new THREE.Vector3(room.tray.x, room.tray.y, room.tray.z), quat: new THREE.Quaternion(), pic: p.pic, fade: 1, seed: (p.seed % 97) / 97,
        tray: new THREE.Vector3(room.tray.x - o.x * 0.1, room.tray.y, room.tray.z - o.z * 0.1), lip: new THREE.Vector3(room.tray.x + o.x * 0.2, room.tray.y - 0.02, room.tray.z + o.z * 0.2),
        spill: pts[0].clone(), pts, curve: null, qFlat: poseQuat(flat, new THREE.Quaternion()), qEnd: poseQuat(e, new THREE.Quaternion()),
        qTray: poseQuat({ nx: 0, ny: 1, nz: 0, roll: Math.atan2(o.x, o.z) }, new THREE.Quaternion()),
        axis: new THREE.Vector3(Math.sin(p.seed), 0.35, Math.cos(p.seed)).normalize(), turns: 1.5 + R() * 1.8,
        qRest: p.rest ? poseQuat(p.rest, new THREE.Quaternion()) : null, stays: !!p.stays, printed: false, landed: false, t1: 0,
      };
    });
    run = { t: 0, plan, done, printer: false, off: false };
    blown = false;
    return plan;
  }

  function stepRun(dt) {
    const T = run.t += dt, plan = run.plan;
    if (!run.printer) { run.printer = true; ctx.emit('office:printer', { on: true, ...trayPoint() }); }
    if (!run.off && T >= plan.printerOff) { run.off = true; ctx.emit('office:printer', { on: false, ...trayPoint() }); }
    let alive = 0;
    for (const s of sheets) {
      const p = s.p;
      if (!p) continue;
      if (T < p.emit) { s.state = 'wait'; alive++; continue; }
      if (!s.printed) { s.printed = true; ctx.emit('office:page', { x: s.tray.x, y: s.tray.y, z: s.tray.z, kind: 'print' }); }
      if (T < p.emit + 0.35) {                                  // out of the tray
        const k = (T - p.emit) / 0.35;
        s.state = 'print'; s.pos.lerpVectors(s.tray, s.lip, k * k * (3 - 2 * k)); s.quat.copy(s.qTray); alive++;
      } else if (T < p.emit + 0.75 && T < p.lift) {             // over the lip and down onto the carpet
        const k = (T - p.emit - 0.35) / 0.4, e = k * k;
        s.state = 'spill'; s.pos.lerpVectors(s.lip, s.spill, k); s.pos.y = s.lip.y + (s.spill.y - s.lip.y) * e + Math.sin(k * 3.14) * 0.05;
        s.quat.slerpQuaternions(s.qTray, s.qFlat, k).multiply(q2.setFromAxisAngle(v.set(1, 0, 0), Math.sin(k * 6.3) * 0.35 * (1 - k))); alive++;
      } else if (T < p.lift) {                                  // lying by the printer; the wind begins to worry it
        const near = smooth(p.lift - 0.45, p.lift, T);
        s.state = 'heap'; s.pos.copy(s.spill); s.pos.y += near * (0.02 + 0.02 * Math.sin(T * 31 + s.k));
        s.quat.copy(s.qFlat).multiply(q2.setFromAxisAngle(v.set(1, 0, 0), near * 0.22 * Math.sin(T * 23 + s.k * 2))); alive++;
      } else if (T < p.land) {                                  // blown down the aisle
        const k = (T - p.lift) / (p.land - p.lift), u = Math.pow(k, 1.3);
        if (!s.curve) { s.pts[0].copy(s.pos); s.curve = new THREE.CatmullRomCurve3(s.pts, false, 'centripetal'); }   // from wherever the wind found it
        s.state = 'fly'; s.curve.getPointAt(Math.min(1, u), s.pos);
        q.copy(s.qFlat).multiply(q2.setFromAxisAngle(s.axis, u * s.turns * 6.2832));
        s.quat.slerpQuaternions(q, s.qEnd, smooth(0.76, 1, k));
        if (p.role === 'gone') s.fade = 1 - smooth(0.62, 1, k);
        alive++;
      } else {
        if (!s.landed) {
          s.landed = true; s.t1 = p.land;
          const e = p.end;
          s.pos.set(e.x, e.y, e.z); s.quat.copy(s.qEnd);
          if (p.role !== 'gone') ctx.emit('office:page', { x: e.x, y: e.y, z: e.z, kind: p.role === 'floor' ? 'land' : 'slap' });
          if (p.role === 'floor' || p.role === 'wall') ctx.paint.stamp(e.x, e.z, 0.55, 0.75, true);
          else if (p.role === 'monitor') ctx.paint.stamp(e.x, e.z, 0.5, 0.6, false);
        }
        const since = T - s.t1;
        if (p.role === 'gone') { s.state = 'done'; s.fade = 0; }
        else if (p.role === 'screen') {                         // flat on your screen, then it soaks in
          s.state = since < 0.9 ? 'stuck' : 'done'; s.fade = 1 - smooth(0.3, 0.9, since); alive += since < 0.9 ? 1 : 0;
        } else if (p.role === 'monitor') {
          const fall = since - p.hold;
          if (fall < 0) s.state = 'stuck';
          else if (fall < 1.1) {                                // it lets go, slides and flutters down
            const k = fall / 1.1, r = p.rest;
            s.state = 'fall';
            s.pos.set(p.end.x + (r.x - p.end.x) * k * k, p.end.y + (r.y - p.end.y) * Math.pow(k, 1.6) + Math.sin(k * 3.14) * 0.06, p.end.z + (r.z - p.end.z) * k * k);
            s.quat.slerpQuaternions(s.qEnd, s.qRest, smooth(0.1, 1, k)).multiply(q2.setFromAxisAngle(v.set(1, 0, 0), Math.sin(k * 7) * 0.4 * (1 - k)));
          } else {
            if (s.state !== 'lie' && s.state !== 'done') { s.state = 'lie'; ctx.emit('office:page', { x: p.rest.x, y: p.rest.y, z: p.rest.z, kind: 'land' }); }
            s.pos.set(p.rest.x, p.rest.y, p.rest.z); s.quat.copy(s.qRest);
            s.fade = 1 - smooth(4, 5.4, fall);                  // and in a while soaks into the carpet
            if (s.fade <= 0) s.state = 'done';
          }
          alive += s.state === 'done' ? 0 : 1;
        } else s.state = 'rest';
      }
    }
    if (run.done && T >= plan.seconds) { const d = run.done; run.done = null; d(); }
    if (!alive && T >= plan.seconds) {                          // only the ones that stay are left
      sheets = sheets.filter(s => s.stays);
      for (const s of sheets) s.p = null;
      if (!run.off) ctx.emit('office:printer', { on: false, ...trayPoint() });
      run = null;
    }
  }
  const trayPoint = () => { const t = ctx.room().tray; return { x: t.x, y: t.y, z: t.z }; };

  // The dive: a few pages tumbling out of the screen and past the camera.
  function rush(seconds) {
    const m = ctx.room().monitor, n = Math.max(4, Math.round(seconds * 7));
    for (let k = 0; k < n; k++) {
      const a = (R() - 0.5) * m.w * 1.1, b = (R() - 0.5) * m.h * 1.1, out = 2.4 + R() * 3.4, side = (R() - 0.5) * 2.4;
      rushers.push({
        delay: (k / n) * seconds * 0.85, t: 0, pos: new THREE.Vector3(m.x + m.right.x * a + m.normal.x * 0.02, m.y + b, m.z + m.right.z * a + m.normal.z * 0.02),
        vel: new THREE.Vector3(m.normal.x * out + m.right.x * side, (R() - 0.5) * 1.8, m.normal.z * out + m.right.z * side),
        axis: new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).normalize(), spin: 5 + R() * 7, quat: new THREE.Quaternion(), pic: k % 3, fade: 1, seed: R(), state: 'rush', grow: 0,
      });
    }
  }

  // The walls are peeling: what lay on the carpet and stuck to the walls lifts and blows away.
  function blow(peel, dt) {
    if (peel <= 0.03) return;
    blown = true;
    sheets.forEach((s, k) => {
      if (s.state !== 'rest' && s.state !== 'blow') return;
      if (s.state === 'rest') { if (peel < 0.03 + k * 0.012) return; s.state = 'blow'; s.t1 = 0; s.vel = new THREE.Vector3((R() - 0.5) * 2.5, 1.2 + R() * 1.4, (R() - 0.5) * 2.5); s.axis = new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).normalize(); }
      s.t1 += dt;
      s.pos.addScaledVector(s.vel, dt); s.vel.y += 0.6 * dt;
      s.quat.multiply(q2.setFromAxisAngle(s.axis, dt * 5));
      s.fade = 1 - smooth(0.5, 1.7, s.t1);
    });
    sheets = sheets.filter(s => !(s.state === 'blow' && s.fade <= 0));
  }

  function draw() {
    let n = 0;
    const one = (s, scale) => {
      if (n >= batch.max) return;
      ex.set(HW * scale, 0, 0).applyQuaternion(s.quat); ey.set(0, HH * scale, 0).applyQuaternion(s.quat);
      batch.put(n++, s.pos, ex, ey, s.pic, s.fade, s.seed);
    };
    for (const s of sheets) if (s.state !== 'wait' && s.state !== 'done' && s.fade > 0) one(s, 1);
    for (const s of rushers) if (s.t > 0) one(s, s.grow);
    batch.commit(n);
  }

  function update(dt, peel = 0) {
    if (!sheets.length && !rushers.length && !run) { if (batch.mesh.visible) batch.commit(0); return; }
    const moving = !!run || rushers.length > 0 || (peel > 0.03 && sheets.length > 0);
    if (run) stepRun(dt);
    if (peel > 0.03 && !run) blow(peel, dt);
    for (let i = rushers.length - 1; i >= 0; i--) {
      const s = rushers[i];
      if (s.delay > 0) { s.delay -= dt; continue; }
      s.t += dt; s.grow = Math.min(1, s.t * 6);
      s.pos.addScaledVector(s.vel, dt);
      s.quat.multiply(q2.setFromAxisAngle(s.axis, s.spin * dt));
      s.fade = 1 - smooth(0.9, 1.4, s.t);
      if (s.t > 1.4) rushers.splice(i, 1);
    }
    if (moving) draw();
  }

  return {
    start, setRest, rush, update,
    get running() { return !!run; }, get count() { return sheets.length; }, get blown() { return blown; },
    reset() { blown = false; },
    get sheets() { return sheets; },
  };
}
