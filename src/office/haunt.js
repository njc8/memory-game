// Lane H: the haunt. Everything that crosses over from the island into the grey office (docs/STORY.md "How
// Memory Game arrives", docs/PHASE4.md "H"). The room is lane R's; this is what happens to it.
//
// createHaunt(game, office) -> haunt       (main.js keeps it at game.office.haunt and calls update(dt))
//   paint.stamp(x, z, r, v, keep)   paint the office's surfaces round island point x, z: radius r blocks,
//                                   strength v 0..1; keep true stays for good, false fades in a few seconds
//   paint.clear()                   back to grey
//   paint.at(x, z)                  how painted that spot is now, 0..1
//   bleed(seconds)                  colour runs out of your screen: over the desk top, off its edge in
//                                   threads, into a pool on the carpet. Stays.
//   pathTo({x, z}, seconds)         a painted path across the carpet from your chair to that point, growing
//                                   from the chair, walking round furniture; a new call re-routes it
//   clearPath()                     it fades (you have sat down)
//   live(on, view)                  the island, live, on your monitor's screen (renderer.islandView), from
//                                   where the island player stands, or from the eye `view` {x, y, z, yaw,
//                                   pitch} (island coordinates) when one is given
//                                   live() renders the view; whether it shows on your screen is the
//                                   computer's say (lane D's desktop:screen {mode}: only 'island'), and for
//                                   a player on their feet it blooms from desktop:soak {seconds, u, v}
//   texture                         the THREE.Texture of that view: finished display colours, so draw it as
//                                   it is (unlit, no displayOut); screenMaterial() makes such a material
//   leaves(rate)                    painted leaves drifting out of your screen, `rate` a second; 0 stops
//   pages(seconds)                  arrival 2: the printer's paintings; resolves as the last lands on your screen
//   grass(seconds)                  arrival 3: grass and small flowers up through the carpet. Stays.
//   sheep(action)                   'walk' | 'idle' | 'sleep' | 'leave' (haunt-sheep.js)
//   fireflies(v), wallGlow(v), sunlight(v)   0..1
//   rush(seconds)                   the dive: leaves and pages rushing past the camera
//   setStage(n, {instant})          the room as arrivals 1 to n left it (haunt-room.js STAGES)
//   update(dt)                      every frame, cheap; stats.ms is what it costs
// Every method is safe in any state; the ones that take time return a Promise that settles (when the thing
// has played, or at once if a later call takes over). Time is update()'s, so it stops with the game.
//
// Events on game.bus (lane A turns them into sound):
//   office:printer {on, x, y, z}     office:page {x, y, z, kind: 'print' | 'slap' | 'land'}
//   office:sheep {kind: 'bleat' | 'step', x, y, z}
//
// Colour in the grey office has two sources (render/materials.js: paint = max(near, memory map, emit)):
// the office's own memory map (render/officePaint.js), which paints the room's own surfaces in their own
// pigments, and emitting vertices, which is how the things that came from the island are in colour.
// Never horror: nothing here has a face to stare with, nothing comes for you, nothing flashes.
import * as THREE from 'three';
import { createOfficePaint } from '../render/officePaint.js';
import { readRoom, findPath, roundPath, resample, bleedPlan, stageOf, screenRule, soakReach, smooth, clamp01, rng } from './haunt-room.js';
import { screenMaterial, windowMaterial, poolMaterial, wallMaterial, sunMaterial, fireflyMaterial } from './haunt-mesh.js';
import { horizonCanvas } from './haunt-art.js';
import { createGrass, createThreads } from './haunt-grow.js';
import { createLeaves, createPages } from './haunt-drift.js';
import { createSheep } from './haunt-sheep.js';

const PATH = { r: 0.62, v: 0.95, step: 0.25 };      // about 1.2 blocks wide with its soft edge
const FLIES = 60;
const PAINT_TOP = [0.3, 0.8];                        // metres above the desk top: where the map's paint starts to thin, and ends

export function createHaunt(game, office) {
  const R = (game && game.renderer) || {};
  if (!R.officeScene) console.warn('[haunt] the renderer has no office layer: the haunt is built but not drawn');
  const scene = R.officeScene || new THREE.Scene();
  const time = (R.officeUniforms && R.officeUniforms.uTime) || { value: 0 };
  const material = (R.officeMaterials && R.officeMaterials.solid) || new THREE.MeshBasicMaterial({ color: 0x7fb36a });
  const view = R.islandView || null;
  const bus = game && game.bus;
  const rand = rng(90210);
  const group = new THREE.Group();
  group.name = 'haunt';
  scene.add(group);
  const emit = (name, payload) => { try { if (bus) bus.emit(name, payload); } catch (e) { console.error('[haunt] a listener of ' + name + ' threw', e); } };

  // ---------------------------------------------------------------- the room and its paint
  let room = readRoom(office);
  const refresh = () => { room = readRoom(office); return room; };
  const map = createOfficePaint(room.bounds);
  // paint reaches the carpet, the desks and the lower walls: full to a little over the desk top (so
  // everything standing on the desk's edge is covered), gone well below the ceiling
  const paintTex = typeof R.setOfficePaint === 'function' ? R.setOfficePaint(map, { top: [room.deskTop + PAINT_TOP[0], room.deskTop + PAINT_TOP[1]] }) : null;
  const ctx = {
    game, group, material, paint: map, room: () => room, emit, rand,
    island: R.scene && R.materials && R.materials.solid ? { scene: R.scene, material: R.materials.solid } : null,
  };
  const threads = createThreads(ctx), grass = createGrass(ctx), leaves = createLeaves(ctx), pages = createPages(ctx), sheep = createSheep(ctx);

  // ---------------------------------------------------------------- things that take time
  // name -> {t, dur, step(k, dt), end, resolve}: stepped by update(); a new job of the same name ends the old.
  const jobs = new Map();
  function end(name) { const j = jobs.get(name); if (j) { jobs.delete(name); j.resolve(); } }
  function run(name, seconds, step, done) {
    end(name);
    return new Promise(resolve => jobs.set(name, { t: 0, dur: Math.max(0.01, Number(seconds) || 0.01), step, end: done || null, resolve }));
  }

  // ---------------------------------------------------------------- the stain (arrival 1)
  function stainNow() {
    const plan = bleedPlan(room);
    for (const s of plan.stamps) map.stamp(s.x, s.z, s.r, s.v, true);
    return plan;
  }
  function bleed(seconds = 3) {
    refresh();
    const plan = bleedPlan(room), stamps = plan.stamps.map(s => ({ ...s, done: false }));
    threads.set(plan);
    return run('bleed', seconds, k => {
      for (const s of stamps) {
        if (s.at > k) break;
        if (s.done) continue;
        const a = smooth(0, 0.14, k - s.at);
        map.stamp(s.x, s.z, s.r, s.v * Math.max(0.15, a), true);
        if (a >= 1) s.done = true;
      }
      threads.play(k);
    }, () => { for (const s of stamps) if (!s.done) map.stamp(s.x, s.z, s.r, s.v, true); threads.finish(); });
  }

  // ---------------------------------------------------------------- the painted path back to the chair
  function pathTo(target, seconds = 3) {
    if (!target || !Number.isFinite(target.x) || !Number.isFinite(target.z)) return Promise.resolve();
    refresh();
    const b = room.bounds, to = { x: Math.min(b.x1 - 0.2, Math.max(b.x0 + 0.2, target.x)), z: Math.min(b.z1 - 0.2, Math.max(b.z0 + 0.2, target.z)) };
    const pts = resample(roundPath(findPath(b, room.boxes, room.chair, to, { clear: 0.45 }), 2), PATH.step);
    const len = pts[pts.length - 1].d || 0.01;
    // a path already there is let go; whatever of the new one is painted already is simply kept
    map.release();
    for (const p of pts) { p.done = map.at(p.x, p.z) > 0.5; if (p.done) map.hold(p.x, p.z, PATH.r, PATH.v); }
    return run('path', seconds, k => {
      const front = (len + 0.7) * k;
      for (const p of pts) {
        if (p.d > front) break;
        if (p.done) continue;
        const a = smooth(0, 0.7, front - p.d);
        map.hold(p.x, p.z, PATH.r, PATH.v * a);
        if (a >= 1) p.done = true;
      }
    });
  }
  function clearPath() { end('path'); map.release(); }

  // ---------------------------------------------------------------- the screen as a window
  const basis = new THREE.Matrix4(), vx = new THREE.Vector3(), vy = new THREE.Vector3(), vz = new THREE.Vector3();
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), view ? windowMaterial(view.texture) : new THREE.MeshBasicMaterial({ color: 0x000000 }));
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), poolMaterial(new THREE.Vector3(0.46, 0.66, 0.42)));
  for (const o of [screen, pool]) { o.frustumCulled = false; o.visible = false; group.add(o); }
  screen.renderOrder = 3; pool.renderOrder = 4;
  function placeScreen() {
    const m = room.monitor;
    vx.set(m.right.x, m.right.y || 0, m.right.z); vy.set(m.up.x, m.up.y, m.up.z); vz.set(m.normal.x, m.normal.y || 0, m.normal.z);
    screen.quaternion.setFromRotationMatrix(basis.makeBasis(vx, vy, vz));
    screen.scale.set(m.w * 0.994, m.h * 0.994, 1);        // a hair inside the screen, so none of it shows round lane D's page
    screen.position.set(m.x + vz.x * 0.0014, m.y + vz.y * 0.0014, m.z + vz.z * 0.0014);
    // its light on the desk: from the screen's foot out toward the chair, just above the keys
    const reach = 0.62, wide = m.w + 0.7;
    pool.quaternion.setFromRotationMatrix(basis.makeBasis(vx.clone().negate(), vz, vy));
    pool.scale.set(wide, reach, 1);
    pool.position.set(m.x + vz.x * (reach / 2 + 0.02), room.deskTop + 0.034, m.z + vz.z * (reach / 2 + 0.02));
  }
  let liveOn = false, stage = 0;
  // eye (optional): {x, y, z, yaw, pitch} in island coordinates, the eye the view is drawn from instead
  // of the island player's (the ending looks out over the lake from the desk while the island player still
  // stands in the mine). It lasts until the next live() call.
  let liveEye = null;
  function live(on, eye) {
    liveOn = !!on;
    liveEye = liveOn && eye && [eye.x, eye.y, eye.z, eye.yaw].every(Number.isFinite) ? { x: eye.x, y: eye.y, z: eye.z, yaw: eye.yaw, pitch: Number.isFinite(eye.pitch) ? eye.pitch : 0 } : null;
    if (liveOn) { refresh(); placeScreen(); }
    // lane R's other monitors show this texture from stage 5 on, whether or not yours does
    if (view) view.set(liveOn || stage >= 5, liveEye);
    // whether the quad itself is drawn is the computer's say (showScreen, every frame)
  }

  // What the computer is showing (lane D): 'work' | 'dot' | 'dark' | 'island', said on the bus and kept at
  // game.desktop.screenMode; null until some computer has said, and then the quad shows whenever live is on,
  // as it always did. A soak (desktop:soak) is the island coming through: for a player on their feet, whose
  // page lane D does not draw, the quad blooms from the soak's origin by itself.
  let screenMode = null, bloom = null, quadAlpha = 0;
  const win = view ? screen.material.uniforms : null;
  const seatedNow = () => { const w = game && game.walker; return !w || w.posture !== 'standing'; };
  function showScreen(dt) {
    const dk = game && game.desktop;
    if (dk && typeof dk.screenMode === 'string') screenMode = dk.screenMode;
    if (bloom) { bloom.t += dt; if (bloom.t >= bloom.dur) bloom = null; }
    const seated = seatedNow(), r = screenRule({ live: liveOn && !!view, mode: screenMode, seated, bloom });
    if (r.show) quadAlpha = 1;
    else quadAlpha = seated ? 0 : Math.max(0, quadAlpha - dt / 0.3);       // on your feet it fades; at the desk the page has it
    screen.visible = quadAlpha > 0.004 && !!view;
    if (win && screen.visible) {
      win.uAlpha.value = quadAlpha;
      if (r.show) {
        win.uReveal.value = r.reveal;
        if (bloom && r.reveal < 1) { const m = room.monitor, asp = m.w / m.h; win.uOrigin.value.set(bloom.u, bloom.v); win.uAspect.value = asp; win.uReach.value = soakReach(bloom.u, bloom.v, asp); }
      }
    }
    return r;
  }

  // ---------------------------------------------------------------- light: the far wall, the sun, fireflies
  const want = { flies: 0, wall: 0, sun: 0 }, shown = { flies: 0, wall: 0, sun: 0, pool: 0 };
  let horizon = null;
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), null);
  wall.frustumCulled = false; wall.visible = false; wall.renderOrder = 4;
  function placeWall() {
    if (!wall.material) {
      horizon = new THREE.CanvasTexture(horizonCanvas());
      wall.material = wallMaterial(horizon, time);
      group.add(wall);
    }
    const w = room.farWall;
    vz.set(w.nx, 0, w.nz); vy.set(0, 1, 0); vx.crossVectors(vy, vz);
    wall.quaternion.setFromRotationMatrix(basis.makeBasis(vx, vy, vz));
    wall.scale.set(w.len, w.height, 1);
    wall.position.set(w.x + w.nx * 0.02, w.y, w.z + w.nz * 0.02);
  }
  // the shafts: a sheet on the carpet from under the blinds out into the room
  const sunGeo = new THREE.BufferGeometry();
  sunGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3));
  sunGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
  sunGeo.setIndex([0, 1, 2, 0, 2, 3]);
  const sun = new THREE.Mesh(sunGeo, sunMaterial(time));
  sun.material.side = THREE.DoubleSide;
  sun.frustumCulled = false; sun.visible = false; sun.renderOrder = 4;
  group.add(sun);
  let sunArea = null, sunPainted = 0;
  function placeSun() {
    const bl = room.blinds, b = room.bounds;
    let wide = bl.width;
    const thing = office && Array.isArray(office.things) ? office.things.find(t => t && t.kind === 'blinds') : null;
    if (thing) wide = Math.max(1, Math.abs(bl.tx) * (thing.x1 - thing.x0) + Math.abs(bl.tz) * (thing.z1 - thing.z0));
    const depth = Math.abs(bl.nx) * (b.x1 - b.x0) + Math.abs(bl.nz) * (b.z1 - b.z0), len = Math.min(9.5, depth * 0.66), half = wide / 2 + 0.35;
    // the foot of the wall under the blinds
    const fx = bl.nx ? (bl.nx > 0 ? b.x0 : b.x1) : bl.x, fz = bl.nz ? (bl.nz > 0 ? b.z0 : b.z1) : bl.z, y = room.floorY + 0.008;
    const P = sunGeo.attributes.position.array;
    const put = (i, along, out) => { P[i * 3] = fx + bl.tx * along + bl.nx * out; P[i * 3 + 1] = y; P[i * 3 + 2] = fz + bl.tz * along + bl.nz * out; };
    put(0, -half, 0.05); put(1, half, 0.05); put(2, half * 1.25, len); put(3, -half * 1.25, len);
    sunGeo.attributes.position.needsUpdate = true;
    sun.material.uniforms.uBars.value = Math.max(4, Math.round(wide * 1.6));
    sunArea = { fx, fz, half, len, bl };
  }
  // the carpet the light falls on paints, and stays painted
  function sunPaint(v) {
    if (!sunArea || !(v > 0.05)) return;
    const { fx, fz, half, len, bl } = sunArea;
    for (let out = 0.7; out < len * 0.86; out += 0.8) for (let a = -half; a <= half + 0.01; a += 0.8) {
      const k = 1 - 0.5 * (out / len);
      map.stamp(fx + bl.tx * a * (1 + 0.25 * out / len) + bl.nx * out, fz + bl.tz * a * (1 + 0.25 * out / len) + bl.nz * out, 0.8, v * 0.8 * k, true);
    }
    sunPainted = v;
  }

  const flyGeo = new THREE.BufferGeometry(), flyPos = new Float32Array(FLIES * 3), flyData = new Float32Array(FLIES * 2), flies = [];
  flyGeo.setAttribute('position', new THREE.BufferAttribute(flyPos, 3).setUsage(THREE.DynamicDrawUsage));
  flyGeo.setAttribute('aFly', new THREE.BufferAttribute(flyData, 2));
  const flyPoints = new THREE.Points(flyGeo, fireflyMaterial(time));
  flyPoints.frustumCulled = false; flyPoints.visible = false; flyPoints.renderOrder = 6;
  group.add(flyPoints);
  // Where each firefly lives: over a tuft of the grass when there is grass, else round the chair and the aisle.
  function layFlies() {
    const F = rng(31), tufts = grass.tufts, b = room.bounds;
    flies.length = 0;
    for (let i = 0; i < FLIES; i++) {
      let x, z;
      if (tufts.length) { const t = tufts[Math.floor(F() * tufts.length)]; x = t.x; z = t.z; }
      else { const p = i % 3 ? room.chair : room.aisle[Math.floor(F() * room.aisle.length)]; x = p.x + (F() - 0.5) * 4; z = p.z + (F() - 0.5) * 4; }
      flies.push({
        x: Math.min(b.x1 - 0.3, Math.max(b.x0 + 0.3, x)), z: Math.min(b.z1 - 0.3, Math.max(b.z0 + 0.3, z)), h: 0.35 + F() * 1.5, a: 0.25 + F() * 0.7,
        fx: 0.21 + F() * 0.3, fy: 0.5 + F() * 0.7, fz: 0.19 + F() * 0.3, p: F() * 6.28, th: (i / FLIES) * 0.8,
      });
      flyData[i * 2] = F(); flyData[i * 2 + 1] = flies[i].th;
    }
    flyGeo.attributes.aFly.needsUpdate = true;
  }
  function moveFlies(v) {
    const t = clock, y0 = room.floorY + 0.05;
    for (let i = 0; i < flies.length; i++) {
      const f = flies[i], rise = smooth(f.th, f.th + 0.32, v);
      flyPos[i * 3] = f.x + Math.sin(t * f.fx + f.p) * f.a * rise;
      flyPos[i * 3 + 1] = y0 + rise * (f.h + Math.sin(t * f.fy + f.p * 2.3) * 0.16);
      flyPos[i * 3 + 2] = f.z + Math.cos(t * f.fz + f.p * 1.7) * f.a * rise;
    }
    flyGeo.attributes.position.needsUpdate = true;
  }

  function fireflies(v) { want.flies = clamp01(v); if (want.flies > 0 && !flies.length) { refresh(); layFlies(); } }
  function wallGlow(v) { want.wall = clamp01(v); if (want.wall > 0 && !wall.visible) { refresh(); placeWall(); } }
  function sunlight(v) {
    want.sun = clamp01(v);
    if (want.sun > 0 && !sunArea) { refresh(); placeSun(); }
    if (want.sun >= sunPainted + 0.12 || (want.sun >= 1 && sunPainted < 1)) sunPaint(want.sun);
  }

  // ---------------------------------------------------------------- arrivals
  function leavesAt(rate) { refresh(); leaves.setRate(rate); }
  function pagesFor(seconds = 8) {
    refresh();
    end('pages');
    return new Promise(resolve => {
      let settled = false;
      const done = () => { if (!settled) { settled = true; jobs.delete('pages'); resolve(); } };
      const plan = pages.start(seconds, done);
      // a guard on the same clock: if the room changes under the pages, the promise still settles
      jobs.set('pages', { t: 0, dur: plan.seconds + 0.5, step() {}, end: null, resolve: done });
    });
  }
  function grassFor(seconds = 5) {
    refresh();
    grass.grow(seconds);
    return run('grass', seconds, () => {}, () => { if (!flies.length || want.flies === 0) layFlies(); });
  }
  function sheepDo(action) {
    refresh();
    try { return Promise.resolve(sheep.act(String(action || ''))); } catch (e) { console.error('[haunt] the sheep would not ' + action, e); return Promise.resolve(); }
  }
  function rush(seconds = 1) {
    refresh();
    const s = Math.max(0.2, Number(seconds) || 1);
    leaves.rush(s); pages.rush(s);
    return run('rush', s, () => {});
  }

  // ---------------------------------------------------------------- stages
  function setStage(n, opts = {}) {
    n = Math.max(0, Math.min(5, Math.round(Number(n) || 0)));
    const S = stageOf(n), instant = !!opts.instant;
    stage = n;
    refresh();
    for (const k of ['bleed', 'path', 'pages', 'grass']) end(k);
    map.clear();
    if (S.stain) threads.rest(stainNow()); else threads.clear();
    if (n === 0) pages.reset();
    pages.setRest(S.pages);
    grass.setGrown(S.grass);
    leaves.clear();
    if (!S.sheep) sheep.hide();
    else if (S.sheep === 'sleep') { if (instant || (sheep.mode !== 'sleep' && sheep.mode !== 'bed')) sheep.act('sleep', { instant }); }
    else if (sheep.mode !== 'idle') sheep.act('idle');
    want.flies = S.fireflies; want.wall = S.wallGlow; want.sun = S.sunlight;
    layFlies();
    if (want.wall > 0) placeWall();
    sunPainted = 0;
    if (want.sun > 0) { placeSun(); sunPaint(want.sun); }
    if (instant) { shown.flies = want.flies; shown.wall = want.wall; shown.sun = want.sun; }
    if (view) view.set(liveOn || stage >= 5, liveEye);
    return Promise.resolve();
  }

  // ---------------------------------------------------------------- per frame
  const stats = { ms: 0, maxMs: 0, frames: 0 };
  let clock = 0, handed = false;
  const toward = (a, b, rate, dt) => (a < b ? Math.min(b, a + rate * dt) : Math.max(b, a - rate * dt));

  function update(dt) {
    const t0 = performance.now();
    dt = Math.min(0.1, Math.max(0, Number(dt) || 0));
    clock += dt;
    let peel = 0, placed = false, black = false;
    try { const st = office && office.state; peel = st && Number.isFinite(st.peel) ? st.peel : 0; placed = !!(office && (office.placed || (st && st.placed))); black = !!(st && st.blackout); } catch (e) { /* the room is not there */ }
    // lane R's blackout (arrival 4's two seconds of black): painted things glow by themselves, so for that
    // long they are simply not drawn
    group.visible = !black;

    for (const [name, j] of jobs) {
      j.t += dt;
      const k = Math.min(1, j.t / j.dur);
      try { j.step(k, dt); } catch (e) { console.error('[haunt] ' + name + ' failed', e); }
      if (k >= 1) { jobs.delete(name); if (j.end) j.end(); j.resolve(); }
    }
    // While you are inside the island the room waits as you left it: the sheep does not wander (or step, for
    // lane A to hear) and nothing drifts. Promises above still settle.
    const here = R.layer !== 'game';
    if (here) {
      threads.update(dt);
      grass.update(dt);
      leaves.update(dt);
      pages.update(dt, peel);
      sheep.update(dt);
    }
    // the office is gone for good: its grass stands in the meadow (the sheep is still here until it leaves)
    if (placed && !handed) { handed = true; grass.toIsland(); }

    // light: the fireflies fade as the walls go, the far wall goes with its paper, and the island's own sun
    // takes over from the shafts
    // (the story asks for the fireflies and the wall at full; they come up gently, the fireflies one by one)
    shown.flies = toward(shown.flies, want.flies, 0.4, dt);
    shown.wall = toward(shown.wall, want.wall, 0.5, dt);
    shown.sun = toward(shown.sun, want.sun, 1.4, dt);
    // the screen's light on the desk comes with the picture: with the bloom when you can see it open, over a
    // few seconds when the page is masking it
    const scr = showScreen(dt);
    shown.pool = toward(shown.pool, scr.show ? scr.reveal : 0, scr.show && scr.reveal >= 1 ? 0.3 : 1.5, dt);
    // (the night's things give way to the morning as the sunlight rises)
    const fv = shown.flies * (1 - 0.75 * shown.sun) * (1 - smooth(0.02, 0.3, peel)) * (placed ? 0 : 1);
    flyPoints.visible = fv > 0.004 && flies.length > 0;
    if (flyPoints.visible && here) {
      moveFlies(shown.flies);
      const u = flyPoints.material.uniforms, cam = R.camera, h = R.gl && R.gl.domElement ? R.gl.domElement.height : 800;
      u.uV.value = fv;
      u.uPx.value = h / (2 * Math.tan(((cam ? cam.fov : 70) * Math.PI) / 360));
    }
    const wv = shown.wall * (1 - shown.sun) * (1 - smooth(0, 0.12, peel));
    wall.visible = wv > 0.004 && !!wall.material;
    if (wall.visible) wall.material.uniforms.uV.value = wv;
    const sv = shown.sun * (1 - smooth(0.25, 0.6, peel));
    sun.visible = sv > 0.004 && !!sunArea;
    if (sun.visible) sun.material.uniforms.uV.value = sv;
    pool.visible = shown.pool > 0.004 && peel < 0.5;
    if (pool.visible) pool.material.uniforms.uV.value = shown.pool * 0.42;

    if (map.update(dt) && paintTex) paintTex.needsUpdate = true;
    const ms = performance.now() - t0;
    stats.ms = stats.frames ? stats.ms * 0.95 + ms * 0.05 : ms;
    if (stats.frames > 5 && ms > stats.maxMs) stats.maxMs = ms;
    stats.frames++;
  }

  if (bus && typeof bus.on === 'function') {
    bus.on('desktop:screen', e => { if (e && typeof e.mode === 'string') screenMode = e.mode; });
    bus.on('desktop:soak', e => {
      const sec = e && Number(e.seconds);
      bloom = sec > 0 ? { t: 0, dur: sec, u: clamp01(e.u == null ? 0.5 : e.u), v: clamp01(e.v == null ? 0.5 : e.v) } : null;
    });
  }
  // The story cuts to the island with the office gone (the ending): wherever the sheep had got to on its
  // way out, it is one of the island's sheep from here. (A dive into the game mid-story leaves it be.)
  if (bus && typeof bus.on === 'function') bus.on('layer', e => { if (e && e.layer === 'game' && handed && sheep.visible) sheep.join(); });

  // Compile every program the haunt can need now (three's compile() skips what is hidden), so no arrival
  // hitches on its first frame.
  placeScreen(); placeWall(); placeSun(); layFlies();
  if (R.gl && typeof R.gl.compileAsync === 'function' && R.camera) {
    const was = [];
    group.traverse(o => { if (o !== group) { was.push([o, o.visible]); o.visible = true; } });
    try { R.gl.compileAsync(scene, R.camera).catch(() => {}); } catch (e) { /* compiled on first use instead */ }
    for (const [o, v] of was) o.visible = v;
  }

  return {
    paint: { stamp: (x, z, r, v = 1, keep = false) => map.stamp(x, z, r, v, keep), clear: () => map.clear(), at: (x, z) => map.at(x, z), map },
    bleed, pathTo, clearPath, live, leaves: leavesAt, pages: pagesFor, grass: grassFor, sheep: sheepDo,
    fireflies, wallGlow, sunlight, rush, setStage, update, stats,
    screenMaterial: () => (view ? screenMaterial(view.texture) : null),
    get texture() { return view ? view.texture : null; },
    get stage() { return stage; },
    get room() { return room; },
    get state() {
      return {
        stage, live: liveOn, liveEye, screen: { mode: screenMode, shown: screen.visible, reveal: win ? win.uReveal.value : 1, alpha: quadAlpha, blooming: !!bloom }, leaves: leaves.count, leafRate: leaves.rate, pages: pages.count, printing: pages.running, grass: grass.grown, growing: grass.growing,
        tufts: grass.tufts.length, sheep: sheep.mode, sheepAt: sheep.visible ? sheep.pos : null, fireflies: shown.flies, wallGlow: shown.wall, sunlight: shown.sun,
        threads: threads.count, jobs: [...jobs.keys()], holding: map.holding, inMeadow: grass.moved,
      };
    },
  };
}
