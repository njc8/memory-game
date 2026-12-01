// Smoke eval for lane E1, the creatures' looks (body of an async function: game, sleep, shot). It poses the
// four night creatures on the flat lawn as puppets (no AI, so they hold still by day too) and screenshots
// them: side by side from 5 and from 20 blocks by day and at night, walking, each one close up, the spider
// crouched and mid-leap, the blot swelling, the burst, the hurt tint and the death puff, and a crowd of 40
// for the frame rate. A friend (the remote player model, bare fists in the first-person arm's skin) stands
// for one close picture by day and one at night.
//   node tests/smoke.mjs --lane E14 --port 8413 --query 'mode=host&relay=loopback' \
//     --out /private/tmp/claude-501/gallery-E14/looks --eval tests/entities-looks.eval.js
const { BLOCKS } = await import('/src/world/blocks.js');
const { TYPES } = await import('/src/entities/types.js');
const E = game.entities, R = game.renderer, me = game.localPlayer, cam = R.camera, eye = game.config.player.eye, W = game.world;
const out = { fps: {}, counts: {} };
const KINDS = ['zombie', 'skeleton', 'blot', 'spider'];
const DAY = 0.3, NIGHT = 0.8;

// hold the camera where it is put, keep the night's own monsters and the lawn's animals out of the picture
game.controller.update = () => { cam.position.set(me.body.pos.x, me.body.pos.y + eye, me.body.pos.z); cam.rotation.set(me.pitch, me.yaw, 0); };
if (game.interaction) game.interaction.update = () => {};
game.time.speed = 0;
game.time.t = DAY;
if (R.setColorLevel) R.setColorLevel(1, { instant: true });
E.spawner.update = () => {};
// the controls panel would stand in front of the left of every picture
{ const st = document.createElement('style'); st.textContent = '.lh-panel { visibility: hidden !important; }'; document.head.appendChild(st); }
const clear = () => { for (const e of [...E.list]) E.remove(e.id); };
clear();

const solid = (x, y, z) => { const b = BLOCKS[W.get(Math.floor(x), Math.floor(y), Math.floor(z))]; return !!(b && b.solid); };
const floorY = (x, z) => { for (let y = W.sy - 2; y > 0; y--) if (solid(x, y, z)) return y + 1; return 1; };
const settle = async () => { for (let i = 0; i < 150 && R.chunks && R.chunks.pending > 0; i++) await sleep(100); await sleep(350); };
const fps = ms => new Promise(res => { let n = 0; const t0 = performance.now(); (function f() { n++; if (performance.now() - t0 < ms) requestAnimationFrame(f); else res(+(n / (ms / 1000)).toFixed(1)); })(); });

// things to do every frame (walk a puppet, hold a hurt flash)
const tasks = new Set();
let last = performance.now(), running = true;
(function tick() { const t = performance.now(), dt = Math.min(0.05, (t - last) / 1000); last = t; for (const f of tasks) f(dt); if (running) requestAnimationFrame(tick); })();

// the stage: a stretch of open lawn, looked at toward +Z when it can be (the sun is then behind the camera)
const sp = W.spawn, G = floorY(sp.x, sp.z);
let stage = null, best = -1;
for (const [fx, fz] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) for (let dz = -36; dz <= 36; dz += 4) for (let dx = -36; dx <= 36; dx += 4) {
  const x = Math.floor(sp.x) + dx + 0.5, z = Math.floor(sp.z) + dz + 0.5;
  let open = 0;
  for (let s = -22; s <= 8; s++) for (let l = -6; l <= 6; l += 2) {
    const cx = x + fx * s - fz * l, cz = z + fz * s + fx * l;
    if (floorY(cx, cz) === G && !W.get(Math.floor(cx), G, Math.floor(cz))) open++;
  }
  const score = open + (fz === 1 ? 6 : 0) - Math.hypot(dx, dz) * 0.05;
  if (score > best) { best = score; stage = { x, z, fx, fz }; }
}
out.stage = stage;
const { fx, fz } = stage, rx = -fz, rz = fx;
const at = (ahead, side) => ({ x: stage.x + fx * ahead + rx * side, z: stage.z + fz * ahead + rz * side });
const facing = Math.atan2(fx, fz);                    // a creature with this yaw looks back along the view

const lookFrom = async (from, to, toY) => {
  const y = floorY(from.x, from.z);
  Object.assign(me.body.pos, { x: from.x, y, z: from.z });
  const dx = to.x - from.x, dz = to.z - from.z;
  me.yaw = Math.atan2(-dx, -dz); me.pitch = Math.atan2(toY - (y + eye), Math.hypot(dx, dz));
  await settle();
};
const put = (type, where, yaw, extra) => {
  const e = E.spawn(type, where.x, floorY(where.x, where.z), where.z, { puppet: true, yaw });
  return Object.assign(e, extra || {});
};
const watch = e => { e.lookAt = { x: me.body.pos.x, y: me.body.pos.y, z: me.body.pos.z, eyeY: me.body.pos.y + eye }; };
const light = async t => { game.time.t = t; await sleep(1300); };
const snap = async name => { await shot(name); out.counts[name] = E.list.length; };

// ---------------------------------------------------------------- side by side, 5 and 20 blocks, day and night
const SIDE = { zombie: -3.1, skeleton: -1.3, blot: 0.5, spider: 2.7 };
let row = KINDS.map(k => put(k, at(0, SIDE[k]), facing + 0.45));
for (const [name, t] of [['day', DAY], ['night', NIGHT]]) {
  await light(t);
  for (const d of [5, 20]) {
    await lookFrom(at(-d, 0), at(0, 0), G + 0.95);
    row.forEach(watch);
    await sleep(700);
    await snap('lineup-' + name + '-' + String(d).padStart(2, '0'));
  }
}
// from behind and from the side at 5 blocks, so nothing reads only from the front
await light(DAY);
row.forEach(e => { e.yaw = facing + Math.PI * 0.5; e.lookAt = null; });
await lookFrom(at(-5, 0), at(0, 0), G + 0.95);
await sleep(500);
await snap('lineup-day-05-side');

// ---------------------------------------------------------------- walking: the shuffle, the scuttle, the wobble
clear();
const pace = { zombie: TYPES.zombie.chase, skeleton: TYPES.skeleton.chase, blot: TYPES.blot.chase, spider: TYPES.spider.chase };
// each in its own stretch of the lawn, seen from the side, walking to the right at most of its chasing pace
const from = { zombie: -5.2, skeleton: -2.6, blot: -0.2, spider: 2.4 };
const walkers = KINDS.map(k => put(k, at(k === 'spider' ? -0.6 : 0, from[k]), Math.atan2(-rx, -rz)));
const walk = dt => { for (const e of walkers) { e.body.pos.x += rx * pace[e.type] * dt * 0.6; e.body.pos.z += rz * pace[e.type] * dt * 0.6; } };
await lookFrom(at(-7, 0.4), at(0, 0.4), G + 0.9);
tasks.add(walk);
for (let i = 1; i <= 3; i++) { await sleep(330); await snap('walk-' + i); }
tasks.delete(walk);

// ---------------------------------------------------------------- each one close up
clear();
const portrait = async (type, name, extra, dist = 3.2, lift = 0) => {
  clear();
  const e = put(type, at(0, 0), facing + 0.55, extra);
  e.body.pos.y += lift;
  await lookFrom(at(-dist, 0), at(0, 0), G + TYPES[type].h * 0.55 + lift * 0.6);
  watch(e);
  await sleep(900);
  await snap(name);
  return e;
};
await portrait('player', 'close-friend-day', { name: 'Ada', scarf: '#c4574a' });
await portrait('zombie', 'close-zombie');
await portrait('skeleton', 'close-skeleton');
await portrait('skeleton', 'close-skeleton-aim', { aim: 1 });
await portrait('spider', 'close-spider');
await portrait('spider', 'spider-leap-06', { leap: 0.6 });
await portrait('spider', 'spider-leap-10', { leap: 1 }, 3.6, 0.9);
await portrait('blot', 'close-blot');
await portrait('blot', 'blot-swell-05', { swell: 0.5 });
const swollen = await portrait('blot', 'blot-swell-095', { swell: 0.95 });
out.swollen = { scale: +(1 + 0.5 * swollen.look.swell).toFixed(3) };

// ---------------------------------------------------------------- the burst: ink out, down, and on the ground
// the particle clock is held for each screenshot, so every picture is of one moment
const P = E.view.particles, runParticles = P.update.bind(P);
let flow = 1;
P.update = (dt, h) => runParticles(dt * flow, h);
const burstAt = async (name, t) => {
  await light(t);
  clear();
  const e = put('blot', at(0, 0), facing + 0.55, { swell: 1 });
  await lookFrom(at(-5, 0), at(0, 0), G + 0.5);
  await sleep(400);
  const live0 = P.live;
  game.bus.emit('entity:burst', { x: e.body.pos.x, y: e.body.pos.y + e.body.h * 0.5, z: e.body.pos.z });
  E.remove(e.id);
  out.counts[name + '-particles'] = P.live - live0;
  let was = 0;
  for (const ms of [110, 380, 900, 2600]) { flow = 1; await sleep(ms - was); flow = 0; was = ms; await sleep(60); await snap(name + '-' + String(ms).padStart(4, '0')); }
  flow = 1;
  await sleep(4200);
  out.counts[name + '-left-after-7s'] = P.live;
};
await burstAt('burst-day', DAY);
await burstAt('burst-night', NIGHT);

// ---------------------------------------------------------------- the hurt tint and the death puff
await light(NIGHT);
await portrait('player', 'close-friend-night', { name: 'Ada', scarf: '#c4574a' });
clear();
row = KINDS.map(k => put(k, at(0, SIDE[k]), facing + 0.45));
await lookFrom(at(-5, 0), at(0, 0), G + 0.95);
row.forEach(watch);
const flash = () => { for (const e of row) e.hurtTime = game.clock() - 0.05; };
tasks.add(flash);
await sleep(400);
await snap('hurt-night');
tasks.delete(flash);
await sleep(500);
for (const e of row) E.damage(e.id, 999, {});
await sleep(140); flow = 0; await sleep(60);
await snap('death-puff-night');
flow = 1;
await sleep(1200);

// ---------------------------------------------------------------- in real play: the behaviour drives the looks
// No puppets here: lane E2's own spider crouches and leaps at you, and its own blot swells and bursts.
out.play = {};
{
  clear();
  await lookFrom(at(-6, 0), at(0, 0), G + 0.5);
  const frame = () => new Promise(r => requestAnimationFrame(() => r()));
  const until = async (test, ms) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { if (test()) return true; await frame(); } return false; };
  const health = me.health;
  const a = at(-1.5, 0.5);
  const spider = E.spawn('spider', a.x, floorY(a.x, a.z), a.z, { yaw: facing });
  let crouch = 0;
  const seen = () => { if (spider.state !== 'leap') crouch = Math.max(crouch, spider.look.arm); };
  tasks.add(seen);
  const leapt = await until(() => spider.state === 'leap', 6000);
  tasks.delete(seen);
  await snap('play-spider-leap');
  out.play.spider = { leapt, deepestCrouch: +crouch.toFixed(2), flung: +spider.look.fling.toFixed(2) };
  await until(() => spider.state !== 'leap', 3000);
  E.remove(spider.id);

  const b = at(-4, 0);
  let burst = null;
  const off = game.bus.on('entity:burst', ev => { burst = ev; });
  const live0 = P.live;
  const blot = E.spawn('blot', b.x, floorY(b.x, b.z), b.z, { yaw: facing });
  await until(() => blot.swell > 0.55, 6000);
  await snap('play-blot-swelling');
  const burstSeen = await until(() => burst, 6000);
  await sleep(160); flow = 0; await sleep(60);
  await snap('play-blot-burst');
  out.play.blot = { burst: burstSeen, at: burst && { x: +burst.x.toFixed(2), y: +burst.y.toFixed(2), z: +burst.z.toFixed(2) }, particles: P.live - live0, healthLost: health - me.health };
  flow = 1;
  off();
  me.health = health;
  await sleep(1500);
}

// ---------------------------------------------------------------- forty at once
clear();
await light(DAY);
await lookFrom(at(-13, 0), at(0, 0), G + 0.6);
await sleep(600);
out.fps.empty = await fps(3000);
const crowd = [];
for (let i = 0; i < 40; i++) {
  const col = i % 8, line = Math.floor(i / 8);
  const e = put(KINDS[i % 4], at(-5 + line * 2.6, (col - 3.5) * 2.2), facing + i);
  e.home = { x: e.body.pos.x, z: e.body.pos.z, a: i * 1.3 };
  if (e.type === 'skeleton' && i % 8 === 1) e.aim = 1;
  crowd.push(e);
}
const mill = dt => {
  for (const e of crowd) {
    const w = pace[e.type] / 0.8; e.home.a += w * dt;
    const x = e.home.x + Math.cos(e.home.a) * 0.8, z = e.home.z + Math.sin(e.home.a) * 0.8;
    e.yaw = Math.atan2(-(x - e.body.pos.x), -(z - e.body.pos.z));
    e.body.pos.x = x; e.body.pos.z = z;
  }
};
tasks.add(mill);
await sleep(1500);
out.fps.fortyDay = await fps(3000);
out.entitiesMs = { mean: +E.stats.ms.toFixed(3), last: +E.stats.last.toFixed(3), count: E.stats.count };
if (R.stats) out.render = { calls: R.stats.calls, tris: R.stats.triangles, gpuMs: +(R.stats.gpuMs || 0).toFixed(2), updateMs: +(R.stats.updateMs || 0).toFixed(2) };
await snap('crowd-day');
await light(NIGHT);
out.fps.fortyNight = await fps(3000);
await snap('crowd-night');
tasks.delete(mill);
clear();
await sleep(300);
out.fps.emptyNight = await fps(2000);

running = false;
return out;
