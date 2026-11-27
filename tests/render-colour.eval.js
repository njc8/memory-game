// Smoke eval for lane V2 (body of an async function: game, sleep, shot). Proof of the colour level and of
// painted places losing their ink lines:
//   node tests/smoke.mjs --lane V2 --port 8204 --out /private/tmp/claude-501/gallery-V2/shots --eval tests/render-colour.eval.js
// The page boots in story mode (the desk start). "before" shots patch the live memory material back to the
// phase 1 ink rule (lines and ink patterns in painted places too) by editing its compiled shader text, so
// before and after are the same frame of the same world. The story may change the colour level or start
// the clock on its own (leaving the cabin, ticks), so every shot re-pins the level and the time it wants.
const { BLOCK } = await import('/src/world/blocks.js');
const R = game.renderer, me = game.localPlayer, cam = R.camera, eye = game.config.player.eye, W = game.world;
const out = { shots: {} };
const keep = { ctrl: game.controller.update, inter: game.interaction && game.interaction.update, speed: game.time.speed };
game.controller.update = () => { cam.position.set(me.body.pos.x, me.body.pos.y + eye, me.body.pos.z); cam.rotation.set(me.pitch, me.yaw, 0); };
if (game.interaction) game.interaction.update = () => {};
const fps = ms => new Promise(res => { let n = 0; const t0 = performance.now(); (function f() { n++; if (performance.now() - t0 < ms) requestAnimationFrame(f); else res(Math.round(n / (ms / 1000))); })(); });
const settle = async () => { for (let i = 0; i < 150 && R.chunks.pending > 0; i++) await sleep(100); await sleep(400); };
const ground = (x, z) => W.topY(Math.floor(x), Math.floor(z)) + 1;
const want = { level: null, t: null };
const pin = () => {
  game.time.speed = 0;
  if (want.t != null) game.time.t = want.t;
  if (want.level != null && Math.abs(R.colorLevel - want.level) > 1e-6) R.setColorLevel(want.level, { instant: true });
};
const go = async (x, z, yaw, pitch, lift = 0, y = null) => { Object.assign(me.body.pos, { x, y: y ?? ground(x, z) + lift, z }); me.yaw = yaw; me.pitch = pitch; pin(); await settle(); };
const snap = async name => {
  pin(); await sleep(120); pin();
  const f = await fps(1000);
  await shot(name);
  out.shots[name] = { fps: f, updateMs: +R.stats.updateMs.toFixed(2), gpuMs: +R.stats.gpuMs.toFixed(2), calls: R.stats.calls, level: +R.colorLevel.toFixed(3), t: +game.time.t.toFixed(3) };
};

// ---- the memory materials (chunks share one per variant), and the phase 1 ink rule as a shader patch
const mats = new Set();
R.scene.traverse(o => { if (o.isMesh && o.material && o.material.customProgramCacheKey && /^lantern-memory-/.test(o.material.customProgramCacheKey())) mats.add(o.material); });
const orig = new Map([...mats].map(m => [m, { obc: m.onBeforeCompile, key: m.customProgramCacheKey }]));
const OLD = [
  ['hatch * 0.22 * inkK', 'hatch * 0.22'],
  ['* 0.42) * inkK)', '* 0.42))'],
  [/vec3 painted = col \* \(1\.0 - [0-9.]+ \* pigK[^;]*;\s*painted = mix\(painted, inkP, max\(L \* 0\.55, patP \* 0\.38\) \* soft \* dark\);/, 'vec3 painted = mix(col, inkP, max(L * 0.55, patP * 0.38) * soft);'],
  ['col *= 1.0 - 0.12 * rim;', 'col *= 1.0 - 0.17 * rim;'],
];
let patched = 0;
function phase1Ink(on) {
  for (const m of mats) {
    const o = orig.get(m);
    if (on) {
      m.onBeforeCompile = (sh, r) => { o.obc(sh, r); for (const [a, b] of OLD) if (typeof a === 'string' ? sh.fragmentShader.includes(a) : a.test(sh.fragmentShader)) { sh.fragmentShader = sh.fragmentShader.replace(a, b); patched++; } };
      m.customProgramCacheKey = () => o.key() + '|phase1-ink';
    } else { m.onBeforeCompile = o.obc; m.customProgramCacheKey = o.key; }
    m.needsUpdate = true;
  }
}
const pair = async name => { phase1Ink(true); await sleep(700); await snap(name + '-before'); phase1Ink(false); await sleep(700); await snap(name + '-after'); };
out.materials = mats.size;

// ---- 1. the story's opening as it boots: at the desk, then turned around toward the open door and the flower
const sp = W.spawn;
out.storyLevelAtBoot = R.colorLevel;
out.places = game.places && game.places.flower ? { flower: game.places.flower, desk: game.places.desk } : null;
await go(sp.x, sp.z, sp.yaw, -0.12, 0, sp.y);
await snap('v2-story-desk');
await go(sp.x, sp.z, sp.yaw + Math.PI, -0.1, 0, sp.y);
await snap('v2-story-door');

// ---- 2. colour levels 0, 0.5, 1 at an open spot 28-50 blocks from the spawn (dry, low ground, open view)
want.t = 0.3;
want.level = 0;
let spot = null, bestOpen = -1;
const keyOf = id => Object.keys(BLOCK).find(k => BLOCK[k].id === id) || '';
for (let r = 28; r <= 50; r += 6) for (let k = 0; k < 24; k++) {
  const a = (k / 24) * Math.PI * 2, x = Math.floor(sp.x + Math.cos(a) * r) + 0.5, z = Math.floor(sp.z + Math.sin(a) * r) + 0.5;
  const gy = W.topY(Math.floor(x), Math.floor(z));
  if (gy < 1 || /water|leaves|log/.test(keyOf(W.get(Math.floor(x), gy, Math.floor(z))))) continue;
  for (let d = 0; d < 8; d++) {
    const yaw = (d / 8) * Math.PI * 2, dx = -Math.sin(yaw), dz = -Math.cos(yaw);
    let open = 0;
    for (let s = 3; s <= 24; s += 3) { const h = W.topY(Math.floor(x + dx * s), Math.floor(z + dz * s)); if (h <= gy + 1 && h >= gy - 6) open++; else break; }
    if (open > bestOpen) { bestOpen = open; spot = { x, z, yaw, open }; }
  }
}
out.spot = spot;
const fx = -Math.sin(spot.yaw), fz = -Math.cos(spot.yaw), rx = -fz, rz = fx;
await go(spot.x, spot.z, spot.yaw, -0.18);
// a stamped memory in view (like the story's coloured flower by the door) and two sheep
R.memory.stamp(spot.x + fx * 9 + rx * 4, spot.z + fz * 9 + rz * 4, 3, 1, true);
const sheep = [];
for (const [d, side, wool] of [[5, -1.6, 'wool_white'], [7, 1.2, 'wool_red']]) {
  const x = spot.x + fx * d + rx * side, z = spot.z + fz * d + rz * side;
  const e = game.entities.spawn('sheep', x, ground(x, z), z, { wool, yaw: spot.yaw + 1.2 });
  if (e) { e.state = 'graze'; e.stateT = 60; sheep.push(e); }
}
await snap('v2-colour-0');
want.level = 0.5; await sleep(400); await snap('v2-colour-0.5');
want.level = 1; await sleep(400); await snap('v2-colour-1');
// the ease: 0 -> 1 takes 2 s and is halfway at 1 s
want.level = null;
R.setColorLevel(0, { instant: true });
R.setColorLevel(1);
const t0 = performance.now();
await sleep(1000);
out.ease = { atMs: Math.round(performance.now() - t0), mid: +R.colorLevel.toFixed(3) };
await sleep(1300);
out.ease.end = R.colorLevel;
for (const e of sheep) game.entities.remove(e.id);

// ---- 3. painted places lose their ink (before = phase 1 rule, after = now), at full colour
want.level = 1;
await go(spot.x, spot.z, spot.yaw, -0.12);
await pair('v2-painted-open');
// a wall of patterned blocks 5 blocks ahead (test fixture: world.set)
{
  const keys = ['oak_planks', 'oak_log', 'bricks', 'stone', 'iron_ore', 'cobblestone', 'birch_log', 'stone_bricks', 'bookshelf', 'wool_red', 'sandstone', 'gold_ore'];
  const cx = spot.x + fx * 5, cz = spot.z + fz * 5, gy = ground(cx, cz);
  keys.forEach((k, i) => {
    const col = (i % 6) - 2.5, row = i < 6 ? 0 : 1;
    const x = Math.floor(cx + rx * col), z = Math.floor(cz + rz * col);
    if (row === 0) for (let yy = gy; yy < gy + 3; yy++) W.set(x, yy, z, 0);
    W.set(x, gy + row, z, BLOCK[k].id);
  });
}
await go(spot.x + fx * 1.5, spot.z + fz * 1.5, spot.yaw, -0.08);
await pair('v2-painted-wall');
// a remembered trail seen from above, outside the paint around you
for (let i = 0; i < 60; i++) {
  const a = (i / 60) * Math.PI * 2, x = spot.x + fx * 8 + Math.cos(a) * 12, z = spot.z + fz * 8 + Math.sin(a) * 9;
  Object.assign(me.body.pos, { x, y: ground(x, z), z });
  pin();
  await sleep(60);
}
await go(spot.x - fx * 6, spot.z - fz * 6, spot.yaw, -0.55, 16);
await pair('v2-trail-above');
want.t = 0.8;
await go(spot.x, spot.z, spot.yaw, -0.08);
await pair('v2-painted-night');
want.t = 0.3;

// ---- 4. a cave: pitch-dark spots keep their chalk lines; a torch's pool is watercolour
let cave = null;
for (let z = Math.floor(sp.z) - 48; z <= sp.z + 48; z += 2) for (let x = Math.floor(sp.x) - 48; x <= sp.x + 48; x += 2) {
  const top = W.topY(x, z);
  for (let y = 6; y < top - 6; y++) {
    if (W.get(x, y, z) || W.get(x, y + 1, z) || !W.get(x, y - 1, z) || game.light.getSky(x, y, z) > 1) continue;
    let open = 0;
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) for (let dy = 0; dy <= 2; dy++) if (!W.get(x + dx, y + dy, z + dz)) open++;
    if (!cave || open > cave.open) cave = { x, y, z, open };
  }
}
out.cave = cave;
if (cave) {
  let dir = [1, 0], most = -1;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { let n = 0; for (let k = 1; k <= 4; k++) if (!W.get(cave.x + dx * k, cave.y, cave.z + dz * k)) n++; if (n > most) { most = n; dir = [dx, dz]; } }
  const yaw = Math.atan2(-dir[0], -dir[1]);
  await go(cave.x + 0.5, cave.z + 0.5, yaw, -0.25, 0, cave.y);
  await pair('v2-cave-dark');
  let tx = cave.x + dir[0] * 2, tz = cave.z + dir[1] * 2, ty = cave.y;
  while (ty > 1 && !W.get(tx, ty - 1, tz)) ty--;
  W.set(tx, ty, tz, BLOCK.torch.id);
  await sleep(300);
  await pair('v2-cave-torch');
}

out.patchedLines = patched;
game.controller.update = keep.ctrl;
if (keep.inter) game.interaction.update = keep.inter;
game.time.speed = keep.speed;
return out;
