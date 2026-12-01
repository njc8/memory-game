// Lane C proof: on your feet in the office, for
//   node tests/smoke.mjs --lane C4 --port 8404 --eval tests/walker-proof.eval.js --out <dir>
// Story mode (the default). Real keys and real mouse presses throughout (smoke.mjs __input); the smoke page
// has no pointer lock, so the mouse is drag-look and a tap is a click, as src/player/input.js falls back to.
// Stand up, walk to the cooler, use it, try the door, push at every wall for two seconds, sit down again.
// Every check is PASS or FAIL with what it saw; screenshots on the way.
const log = [];
const check = (name, ok, extra) => log.push((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' ' + JSON.stringify(extra) : ''));
const g = game, w = g.walker, cin = g.cinema, cam = g.renderer.camera, cv = document.getElementById('game');
const O = g.office;
const frame = () => new Promise(r => requestAnimationFrame(() => r()));
const until = async (fn, ms = 8000) => {
  const t0 = performance.now();
  for (;;) {
    let v = null;
    try { v = fn(); } catch (e) { v = null; }
    if (v) return v;
    if (performance.now() - t0 > ms) return null;
    await frame();
  }
};
const r2 = v => +Number(v).toFixed(2);
const at = p => (p ? [r2(p.x), r2(p.y), r2(p.z)] : null);
const wrap = a => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;
const key = async (code, ms = 60) => { await __input('keydown', code); await sleep(ms); await __input('keyup', code); };
// A point of the page where the room itself is under the pointer (not the computer's page on its monitor).
const onRoom = (need = 0) => {
  for (const [x, y] of [[640, 400], [900, 520], [900, 200], [330, 200], [330, 620], [1100, 400], [160, 400]]) {
    if (x - need >= 20 && document.elementFromPoint(x, y) === cv && document.elementFromPoint(x - need, y) === cv) return [x, y];
  }
  return [640, 400];
};
// A real tap on the room: with drag-look that is a left click, and what it uses is under the crosshair.
const click = async () => { const [x, y] = onRoom(); await __input('move', x, y); await __input('down'); await sleep(40); await __input('up'); await sleep(60); };
const heard = { posture: [], use: [], step: [], target: [] };
for (const k of Object.keys(heard)) g.bus.on('office:' + k, e => heard[k].push(e));
const thingOf = kind => (O.things || []).find(t => t.kind === kind) || null;
const middle = t => ({ x: (t.x0 + t.x1) / 2, y: (t.y0 + t.y1) / 2, z: (t.z0 + t.z1) / 2 });
const B = O.bounds, HW = g.config.player.halfWidth;
const inside = p => !!B && p.x >= B.x0 + HW - 1e-3 && p.x <= B.x1 - HW + 1e-3 && p.z >= B.z0 + HW - 1e-3 && p.z <= B.z1 - HW + 1e-3 && Math.abs(p.y - B.floorY) < 0.02;

check('the walker, the cinema and the room are the real ones', !!w && !w.isStub && !!cin && !cin.isStub && !!O && !O.isStub, { walker: !!w && !w.isStub, cinema: !!cin && !cin.isStub, office: !!O && !O.isStub });
check('the room has what walking needs (lane R)', !!B && !!O.ground && typeof O.ground.get === 'function' && Array.isArray(O.things) && !!O.stand,
  { bounds: B, things: (O.things || []).length, boxes: O.ground && O.ground.boxes && O.ground.boxes.length, stand: O.stand });
if (!w || w.isStub || !B) return log;

// ---------------------------------------------------------------- in the chair
// The opening holds you in the chair: W does nothing while the story has the chair locked.
if (g.story && g.story.state && (g.story.state.step === 'opening' || g.story.state.step === 'start')) {
  await until(() => g.story.state.step === 'opening' && w.locked, 3000);
  const held = w.locked;
  await key('KeyW');
  check('while the story holds the chair (the opening) W does not stand you up', held && w.posture === 'seated', { locked: held, posture: w.posture });
  g.story.debug.skip();
}
await until(() => g.story.state.step === 'office' && !w.locked && !cin.active, 6000);
// the walker's proof runs with the director stopped: the office stays as it is, and nothing arrives
const storyUpdate = g.story.update;
g.story.update = () => {};
await sleep(300);
const seat = O.seat;
check('seated: posture, the input off, the pointer free, the camera in the chair', w.posture === 'seated' && g.input.enabled === false && !g.input.locked && cin.drivesCamera
  && Math.hypot(cam.position.x - seat.x, cam.position.y - seat.y, cam.position.z - seat.z) < 0.05,
  { posture: w.posture, input: g.input.enabled, locked: g.input.locked, cam: at(cam.position), seat: at(seat) });
await shot('walker-01-seated');

// a text field has focus: W is a letter
{
  const field = document.createElement('input');
  field.style.cssText = 'position:fixed;left:8px;top:8px;width:80px;z-index:99';
  document.body.appendChild(field); field.focus();
  await key('KeyW'); await sleep(100);
  check('typing in a text field does not stand you up', w.posture === 'seated' && field.value.toLowerCase() === 'w', { posture: w.posture, typed: field.value });
  field.blur(); field.remove();
}
// a scripted move is running: not now
{
  const look = cin.look(seat.yaw + 0.3, seat.pitch, 0.5);
  await sleep(120); await key('KeyD');
  check('a key during a cinema move does not stand you up', w.posture === 'seated' && cin.active, { posture: w.posture, active: cin.active });
  await look; await cin.look(seat.yaw, seat.pitch, 0.3);
}

// ---------------------------------------------------------------- standing up
const up0 = performance.now();
await __input('keydown', 'KeyW');
const atOnce = { posture: w.posture, input: g.input.enabled, active: cin.active };
await __input('keyup', 'KeyW');
check('a real W keydown stands you up at once: posture, the input on, the rise is a cinema move', atOnce.posture === 'standing' && atOnce.input === true && atOnce.active === true, atOnce);
await sleep(250);
await shot('walker-02-getting-up');
let riseJump = 0;
{
  let last = { x: cam.position.x, y: cam.position.y, z: cam.position.z };
  await until(() => { const d = Math.hypot(cam.position.x - last.x, cam.position.y - last.y, cam.position.z - last.z); riseJump = Math.max(riseJump, d); last = { x: cam.position.x, y: cam.position.y, z: cam.position.z }; return cin.afoot; }, 3000);
}
const upMs = Math.round(performance.now() - up0);
const st = O.stand, eyeY = B.floorY + 1.62;
await sleep(100);
check('on your feet in about 0.7 s: the camera at the eye over the place to stand, 1.62 m up, without a snap',
  cin.afoot && !cin.drivesCamera && Math.hypot(cam.position.x - st.x, cam.position.z - st.z) < 0.05 && Math.abs(cam.position.y - eyeY) < 0.03 && upMs > 500 && upMs < 1400 && riseJump < 0.15,
  { ms: upMs, cam: at(cam.position), stand: at(st), eyeY: r2(eyeY), largestStep: +riseJump.toFixed(3) });
check('standing: the pointer is the view\'s (drag-look here: no pointer lock in a smoke page), play goes on', g.mode === 'play' && g.input.enabled && g.input.locked && g.input.drag === true,
  { mode: g.mode, input: g.input.enabled, locked: g.input.locked, drag: g.input.drag });
check('office:posture said standing, once', heard.posture.length === 1 && heard.posture[0].posture === 'standing', heard.posture);
await shot('walker-03-standing');

// the mouse looks: a real drag across the room
{
  const y0 = w.yaw, [px, py] = onRoom(200);
  await __input('move', px, py); await __input('down');
  await __input('move', px - 200, py, 10); await sleep(80);
  await __input('up'); await sleep(80);
  check('dragging the room looks around (drag-look, the pointer-lock fallback)', Math.abs(wrap(w.yaw - y0)) > 0.3 && Math.abs(wrap(cam.rotation.y - w.yaw)) < 1e-6, { turned: r2(wrap(w.yaw - y0)) });
}

// ---------------------------------------------------------------- walking
// A way round the furniture: a breadth-first walk over a quarter-metre grid of the floor, the boxes grown
// by the body's half width.
const RES = 0.25, GROW = HW + 0.1;
const nx = Math.ceil((B.x1 - B.x0) / RES), nz = Math.ceil((B.z1 - B.z0) / RES);
const boxes = ((O.ground && O.ground.boxes) || []).filter(q => q.y0 < B.floorY + 1.8 && q.y1 > B.floorY + 0.01);
const cellAt = (x, z) => [Math.min(nx - 1, Math.max(0, Math.floor((x - B.x0) / RES))), Math.min(nz - 1, Math.max(0, Math.floor((z - B.z0) / RES)))];
const pointOf = (ix, iz) => ({ x: B.x0 + (ix + 0.5) * RES, z: B.z0 + (iz + 0.5) * RES });
const open = new Uint8Array(nx * nz);
for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
  const { x, z } = pointOf(ix, iz);
  let ok = x >= B.x0 + GROW && x <= B.x1 - GROW && z >= B.z0 + GROW && z <= B.z1 - GROW;
  for (const q of boxes) if (ok && x > q.x0 - GROW && x < q.x1 + GROW && z > q.z0 - GROW && z < q.z1 + GROW) ok = false;
  open[iz * nx + ix] = ok ? 1 : 0;
}
function nearestOpen(x, z) {
  let best = -1, bd = Infinity;
  for (let i = 0; i < open.length; i++) {
    if (!open[i]) continue;
    const p = pointOf(i % nx, Math.floor(i / nx)), d = Math.hypot(p.x - x, p.z - z);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}
function routeTo(x, z) {
  const from = nearestOpen(w.pos.x, w.pos.z), to = nearestOpen(x, z);
  if (from < 0 || to < 0) return null;
  const prev = new Int32Array(open.length).fill(-1), queue = [from];
  prev[from] = from;
  for (let h = 0; h < queue.length && prev[to] < 0; h++) {
    const i = queue[h], ix = i % nx, iz = Math.floor(i / nx);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const jx = ix + dx, jz = iz + dz;
      if (jx < 0 || jz < 0 || jx >= nx || jz >= nz) continue;
      const j = jz * nx + jx;
      if (!open[j] || prev[j] >= 0) continue;
      if (dx && dz && (!open[iz * nx + jx] || !open[jz * nx + ix])) continue;      // no cutting a corner
      prev[j] = i; queue.push(j);
    }
  }
  if (prev[to] < 0) return null;
  const path = [];
  for (let i = to; i !== from; i = prev[i]) path.push(pointOf(i % nx, Math.floor(i / nx)));
  return path.reverse();
}
// Walk there with W held (a real key), steering the view at each point of the way.
async function walkTo(x, z, { stop = 0.3, ms = 30000 } = {}) {
  const path = routeTo(x, z);
  if (!path) return { ok: false, why: 'no way there' };
  const t0 = performance.now(), from = { x: w.pos.x, z: w.pos.z };
  let walked = 0, last = { x: w.pos.x, z: w.pos.z }, out = 0, fastest = 0, lastT = performance.now();
  await __input('keydown', 'KeyW');
  for (const p of path) {
    for (;;) {
      const dx = p.x - w.pos.x, dz = p.z - w.pos.z;
      if (Math.hypot(dx, dz) < 0.18 || Math.hypot(x - w.pos.x, z - w.pos.z) < stop) break;
      w.yaw = Math.atan2(-dx, -dz); w.pitch = 0;
      await frame();
      const now = performance.now(), d = Math.hypot(w.pos.x - last.x, w.pos.z - last.z);
      walked += d;
      if (now - lastT > 4) fastest = Math.max(fastest, d / ((now - lastT) / 1000));
      last = { x: w.pos.x, z: w.pos.z }; lastT = now;
      if (!inside(w.pos)) out++;
      if (now - t0 > ms) { await __input('keyup', 'KeyW'); return { ok: false, why: 'took too long', at: at(w.pos) }; }
    }
    if (Math.hypot(x - w.pos.x, z - w.pos.z) < stop) break;
  }
  await __input('keyup', 'KeyW');
  await sleep(250);
  return { ok: true, walked, seconds: (performance.now() - t0) / 1000, out, fastest, from };
}
// Turn to a thing with the cinema (a scripted look turns the standing view), then say what is under the crosshair.
async function face(t) {
  await cin.lookAt(middle(t), 0.35);
  await sleep(80);
  return w.target;
}

// to the water cooler, in the far corner
const cooler = thingOf('cooler');
let pace = null;
if (!cooler) check('the room has a water cooler to walk to (lane R)', false, { kinds: [...new Set((O.things || []).map(t => t.kind))] });
else {
  const c = middle(cooler), steps0 = heard.step.length, d0 = Math.hypot(c.x - w.pos.x, c.z - w.pos.z);
  const half = routeTo(c.x, c.z);
  const walk = await walkTo(c.x, c.z, { stop: 1.3 });
  pace = walk;
  const d1 = Math.hypot(c.x - w.pos.x, c.z - w.pos.z), steps = heard.step.length - steps0;
  check('W walks you across the floor to the cooler, round the desks, never outside the room', walk.ok && d1 < 1.6 && walk.out === 0,
    { from: r2(d0), to: r2(d1), walked: walk.ok && r2(walk.walked), seconds: walk.ok && r2(walk.seconds), outside: walk.out, why: walk.why, waypoints: half && half.length });
  check('at an office pace: about 2.2 m/s, never faster', walk.ok && walk.walked / walk.seconds > 1.5 && walk.fastest < 2.6, walk.ok ? { average: r2(walk.walked / walk.seconds), fastest: r2(walk.fastest) } : undefined);
  check('a footstep every 0.55 m (office:step)', walk.ok && Math.abs(steps - walk.walked / 0.55) <= 2 && steps > 5, { steps, walked: walk.ok && r2(walk.walked), expected: walk.ok && r2(walk.walked / 0.55) });
  await shot('walker-04-walked-to-the-cooler');
  const tgt = await face(cooler);
  check('looking at the cooler from within 2.5 m: it is the target, and office:target said so', !!tgt && tgt.kind === 'cooler' && heard.target.some(e => e.kind === 'cooler'), { target: tgt && tgt.id, heard: heard.target.slice(-3) });
  await shot('walker-05-the-cooler-under-the-crosshair');
  const uses0 = heard.use.length;
  await click();
  const use = heard.use[uses0];
  check('a left click uses it: office:use with the thing and the point hit', heard.use.length === uses0 + 1 && !!use && use.kind === 'cooler' && use.id === cooler.id
    && use.x >= cooler.x0 - 0.01 && use.x <= cooler.x1 + 0.01 && use.y >= cooler.y0 - 0.01 && use.y <= cooler.y1 + 0.01 && use.z >= cooler.z0 - 0.01 && use.z <= cooler.z1 + 0.01,
  { uses: heard.use.length - uses0, use: use && { id: use.id, kind: use.kind, at: at(use) } });
  await sleep(300);
  await shot('walker-06-used-the-cooler');
  // clicks in a hurry: at most one use every 0.4 s
  const n0 = heard.use.length, t0 = performance.now();
  for (let i = 0; i < 6; i++) await click();
  const dt = (performance.now() - t0) / 1000, n = heard.use.length - n0;
  check('six quick clicks: no more than one use every 0.4 s', n >= 1 && n <= Math.floor(dt / 0.4) + 1, { uses: n, seconds: r2(dt) });
  check('with your back to the desk at the cooler, as the first arrival wants', (() => { const f = { x: -Math.sin(w.yaw), z: -Math.cos(w.yaw) }, toDesk = { x: seat.x - w.pos.x, z: seat.z - w.pos.z }; return f.x * toDesk.x + f.z * toDesk.z < 0; })());
}

// the door: a thing you use, never a way through
const door = thingOf('door');
if (!door) check('the room has a door to try (lane R)', false);
else {
  const d = middle(door);
  const walk = await walkTo(d.x, d.z, { stop: 1.4 });
  const tgt = await face(door);
  const uses0 = heard.use.length;
  await click();
  const use = heard.use[uses0];
  check('the door: walked to, under the crosshair, and a click uses it', walk.ok && !!tgt && tgt.kind === 'door' && !!use && use.kind === 'door', { walk: walk.ok || walk.why, target: tgt && tgt.id, use: use && use.kind });
  await sleep(300);
  await shot('walker-07-the-door');
  // lean on it for two seconds
  const into = Math.atan2(-(d.x - w.pos.x), -(d.z - w.pos.z));
  await __input('keydown', 'KeyW');
  let out = 0;
  for (const t0 = performance.now(); performance.now() - t0 < 2000;) { w.yaw = into; w.pitch = 0; await frame(); if (!inside(w.pos)) out++; }
  await __input('keyup', 'KeyW');
  check('two seconds walking into the door: still in the room', out === 0 && inside(w.pos), { at: at(w.pos), outside: out });
}

// every wall: walk to it, then two seconds of W straight into it
{
  const mid = { x: (B.x0 + B.x1) / 2, z: (B.z0 + B.z1) / 2 };
  // forward = (-sin yaw, -cos yaw)
  const walls = [
    { name: 'the wall at x0', x: B.x0 + 0.8, z: mid.z, yaw: Math.PI / 2, gap: p => p.x - B.x0 },
    { name: 'the wall at x1', x: B.x1 - 0.8, z: mid.z, yaw: -Math.PI / 2, gap: p => B.x1 - p.x },
    { name: 'the wall at z0', x: mid.x, z: B.z0 + 0.8, yaw: 0, gap: p => p.z - B.z0 },
    { name: 'the wall at z1', x: mid.x, z: B.z1 - 0.8, yaw: Math.PI, gap: p => B.z1 - p.z },
  ];
  const seen = [];
  let shotOne = false;
  for (const wall of walls) {
    const walk = await walkTo(wall.x, wall.z, { stop: 0.35 });
    let out = walk.ok ? walk.out : 1;
    await __input('keydown', 'KeyW');
    for (const t0 = performance.now(); performance.now() - t0 < 2000;) { w.yaw = wall.yaw; w.pitch = 0; await frame(); if (!inside(w.pos)) out++; }
    if (!shotOne) { shotOne = true; await shot('walker-08-pushing-at-a-wall'); }
    await __input('keyup', 'KeyW');
    await sleep(120);
    seen.push({ wall: wall.name, gap: r2(wall.gap(w.pos)), outside: out, walked: walk.ok || walk.why });
  }
  check('two seconds of W into each of the four walls: never outside the bounds', seen.every(s => s.outside === 0) && inside(w.pos), seen);
  check('and it is the wall that stops you (half a body from it), where nothing stands in the way', seen.filter(s => Math.abs(s.gap - HW) < 0.03).length >= 2, seen.map(s => s.gap));
}

// Esc on your feet pauses, like the island; coming back takes the pointer again
{
  await key('Escape'); await sleep(150);
  const paused = { mode: g.mode, locked: g.input.locked, posture: w.posture };
  const p0 = at(w.pos);
  await __input('keydown', 'KeyW'); await sleep(400); await __input('keyup', 'KeyW');
  const still = JSON.stringify(at(w.pos)) === JSON.stringify(p0);
  await shot('walker-09-paused-on-your-feet');
  g.resume(); await sleep(250);
  check('Esc on your feet pauses (nothing walks), and resuming takes the pointer again, still standing', paused.mode === 'paused' && !paused.locked && paused.posture === 'standing' && still
    && g.mode === 'play' && g.input.locked && g.input.enabled && w.posture === 'standing', { paused, still, after: { mode: g.mode, locked: g.input.locked, input: g.input.enabled, posture: w.posture } });
}

// the story's lock, on your feet: look, but no walking and no using
{
  w.lock(true);
  const p0 = { x: w.pos.x, z: w.pos.z }, y0 = w.yaw;
  await __input('keydown', 'KeyW'); await sleep(500); await __input('keyup', 'KeyW');
  const [px, py] = onRoom(100);
  await __input('move', px, py); await __input('down'); await __input('move', px - 100, py, 6); await sleep(60); await __input('up'); await sleep(60);
  check('walker.lock(true) on your feet: no walking, but the mouse still looks', Math.hypot(w.pos.x - p0.x, w.pos.z - p0.z) < 0.02 && Math.abs(wrap(w.yaw - y0)) > 0.1 && w.target === null,
    { moved: r2(Math.hypot(w.pos.x - p0.x, w.pos.z - p0.z)), turned: r2(wrap(w.yaw - y0)) });
  w.lock(false);
}

// ---------------------------------------------------------------- sitting down
const chair = thingOf('chair');
if (!chair) check('the room has your chair to click (lane R)', false);
else {
  const c = middle(chair);
  const walk = await walkTo(O.stand.x, O.stand.z, { stop: 0.25 });
  const dist = Math.hypot(c.x - w.pos.x, c.z - w.pos.z);
  const tgt = await face(chair);
  check('back at your desk: your chair is under the crosshair from within 2.5 m', walk.ok && dist < 2.5 && !!tgt && tgt.kind === 'chair', { walk: walk.ok || walk.why, distance: r2(dist), target: tgt && tgt.id });
  await shot('walker-10-your-chair');
  const uses0 = heard.use.length, down0 = performance.now();
  await click();
  const mid = { posture: w.posture, active: cin.active, drives: cin.drivesCamera };
  let sitJump = 0, last = { x: cam.position.x, y: cam.position.y, z: cam.position.z };
  await until(() => { const d = Math.hypot(cam.position.x - last.x, cam.position.y - last.y, cam.position.z - last.z); sitJump = Math.max(sitJump, d); last = { x: cam.position.x, y: cam.position.y, z: cam.position.z }; return w.posture === 'seated'; }, 4000);
  const downMs = Math.round(performance.now() - down0);
  await sleep(150);
  check('a click on your chair sits you down (it is not "used"): the cinema glides the view into the chair', heard.use.length === uses0 && mid.active && mid.drives && w.posture === 'seated' && downMs < 1500 && sitJump < 0.15,
    { uses: heard.use.length - uses0, during: mid, ms: downMs, largestStep: +sitJump.toFixed(3) });
  check('seated again: phase 3\'s seated view, looking at the screen', Math.hypot(cam.position.x - seat.x, cam.position.y - seat.y, cam.position.z - seat.z) < 0.02 && Math.abs(wrap(cam.rotation.y - seat.yaw)) < 0.01 && Math.abs(cam.rotation.x - seat.pitch) < 0.01 && Math.abs(cam.fov - g.config.render.fov) < 0.01,
    { cam: at(cam.position), yaw: r2(cam.rotation.y), pitch: r2(cam.rotation.x), seat: { at: at(seat), yaw: r2(seat.yaw), pitch: r2(seat.pitch) } });
  check('office:posture said standing then seated', heard.posture.map(e => e.posture).join(',') === 'standing,seated', heard.posture);
  check('the pointer is let go and the input off: the mouse is the computer\'s cursor again', g.mode === 'play' && !g.input.locked && g.input.enabled === false, { mode: g.mode, locked: g.input.locked, input: g.input.enabled });
  // the computer's page is under the real pointer again, on the monitor, and takes a press
  {
    const m = O.monitor, v = g.renderer.project ? g.renderer.project({ x: m.x, y: m.y, z: m.z }) : null;
    const el = v ? document.elementFromPoint(v.x, v.y) : null, onDesk = !!el && !!el.closest && !!el.closest('.dk-screen');
    let pressed = 0;
    const scr = document.querySelector('.dk-screen'), onDown = () => { pressed++; };
    if (scr) scr.addEventListener('pointerdown', onDown, true);
    if (v) { await __input('move', v.x, v.y); await __input('down'); await sleep(40); await __input('up'); }
    if (scr) scr.removeEventListener('pointerdown', onDown, true);
    check('the desktop works again: the computer\'s page is under the pointer and takes the press', onDesk && pressed === 1 && w.posture === 'seated', { at: v && [Math.round(v.x), Math.round(v.y)], element: el && (el.className || el.tagName), pressed });
  }
  await shot('walker-11-seated-again');
  // and you can get up again, with Space this time, and be seated by the story
  await key('Space');
  await until(() => cin.afoot, 3000);
  const upAgain = w.posture === 'standing' && cin.afoot;
  const sat = w.sitDown();
  await sat; await sleep(100);
  check('Space stands you up too, and walker.sitDown() (the story\'s way) seats you', upAgain && w.posture === 'seated' && !cin.active, { upAgain, posture: w.posture });
}

// ---------------------------------------------------------------- the cost
{
  // on your feet, walking, for two seconds
  await key('KeyW'); await until(() => cin.afoot, 3000);
  const route = cooler ? middle(cooler) : { x: (B.x0 + B.x1) / 2, z: (B.z0 + B.z1) / 2 };
  let frames = 0;
  const t0 = performance.now();
  const count = () => { frames++; if (performance.now() - t0 < 2000) requestAnimationFrame(count); };
  requestAnimationFrame(count);
  await walkTo(route.x, route.z, { stop: 1.3, ms: 2000 });
  await until(() => performance.now() - t0 >= 2000, 3000);
  const fps = frames / ((performance.now() - t0) / 1000);
  // walker.update by itself, on your feet with W held: 2000 calls
  g.input.keys.KeyW = true;
  const n = 2000, c0 = performance.now();
  for (let i = 0; i < n; i++) w.update(1 / 600);
  const each = (performance.now() - c0) / n;
  g.input.keys.KeyW = false;
  check('60 fps on your feet at 1280 x 800, and walker.update is cheap', fps > 55 && each < 0.05, { fps: Math.round(fps), walkerUpdateUs: +(each * 1000).toFixed(1), emaUs: +(w.stats.updateMs * 1000).toFixed(1) });
  await w.sitDown();
}

g.story.update = storyUpdate;
return log;
