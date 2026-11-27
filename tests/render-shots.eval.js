// Smoke eval for lane R (body of an async function: game, sleep, shot). Screenshots of the look at the
// key moments, with fps and renderer stats for each:
//   node tests/smoke.mjs --lane R --port 8103 --out /private/tmp/claude-501/gallery-R/shots --eval tests/render-shots.eval.js
const { BLOCK } = await import('/src/world/blocks.js');
const R = game.renderer, me = game.localPlayer, cam = R.camera, eye = game.config.player.eye, W = game.world;
const out = { shots: {} };
const keep = { ctrl: game.controller.update, inter: game.interaction && game.interaction.update, speed: game.time.speed };
// hold the camera where we put it: no physics, no targeting from input
game.controller.update = () => { cam.position.set(me.body.pos.x, me.body.pos.y + eye, me.body.pos.z); cam.rotation.set(me.pitch, me.yaw, 0); };
if (game.interaction) game.interaction.update = () => {};
game.time.speed = 0;
const fps = ms => new Promise(res => { let n = 0; const t0 = performance.now(); (function f() { n++; if (performance.now() - t0 < ms) requestAnimationFrame(f); else res(Math.round(n / (ms / 1000))); })(); });
const settle = async () => { for (let i = 0; i < 150 && R.chunks.pending > 0; i++) await sleep(100); await sleep(400); };
const go = async (x, y, z, yaw, pitch) => { Object.assign(me.body.pos, { x, y, z }); me.yaw = yaw; me.pitch = pitch; await settle(); };
const snap = async name => {
  const f = await fps(1200);
  await shot(name);
  const s = R.stats;
  out.shots[name] = { fps: f, updateMs: +s.updateMs.toFixed(2), gpuMs: +s.gpuMs.toFixed(2), calls: s.calls, tris: s.triangles, chunkVerts: s.chunks.vertices, meshMaxMs: +s.chunks.maxMs.toFixed(2) };
};
const tAt = target => { for (let t = 0.3; t < 0.7; t += 0.002) if (game.time.look(t) >= target) return t; return 0.6; };
const sp = W.spawn;

// day, golden hour, night at spawn
game.time.t = 0.3;
await go(sp.x, sp.y, sp.z, sp.yaw, -0.05);
out.boot = { chunksBuilt: R.chunks.stats.built, meshMaxMs: +R.chunks.stats.maxMs.toFixed(2) };
await snap('r-01-day');
game.time.t = tAt(0.4); await sleep(500); await snap('r-02-golden');
game.time.t = 0.8; await sleep(500); await snap('r-03-night');
// a wider view from the spawn looking the other way, by day
game.time.t = 0.3; await go(sp.x, sp.y, sp.z, sp.yaw + Math.PI * 0.85, -0.12); await snap('r-04-day-away');

// a cave: an enclosed open spot with no sky light near spawn, then a torch placed in front
let best = null;
for (let z = Math.floor(sp.z) - 48; z <= sp.z + 48; z += 2) for (let x = Math.floor(sp.x) - 48; x <= sp.x + 48; x += 2) {
  const top = W.topY(x, z);
  for (let y = 6; y < top - 6; y++) {
    if (W.get(x, y, z) || W.get(x, y + 1, z) || !W.get(x, y - 1, z) || game.light.getSky(x, y, z) > 1) continue;
    let open = 0;
    for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) for (let dy = 0; dy <= 2; dy++) if (!W.get(x + dx, y + dy, z + dz)) open++;
    if (!best || open > best.open) best = { x, y, z, open };
  }
}
out.cave = best;
if (best) {
  // face the most open horizontal direction
  let dir = [1, 0], most = -1;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { let n = 0; for (let k = 1; k <= 4; k++) if (!W.get(best.x + dx * k, best.y, best.z + dz * k)) n++; if (n > most) { most = n; dir = [dx, dz]; } }
  const yaw = Math.atan2(-dir[0], -dir[1]);
  await go(best.x + 0.5, best.y, best.z + 0.5, yaw, -0.25);
  await snap('r-05-cave-dark');
  me.unlocked.add('torch');
  let tx = best.x + dir[0] * 2, tz = best.z + dir[1] * 2, ty = best.y;
  while (ty > 1 && !W.get(tx, ty - 1, tz)) ty--;
  out.torchPlaced = game.authority.placeBlock(me.id, tx, ty, tz, 'torch');
  out.torchAt = [tx, ty, tz];
  // step back and look at the flame
  const ex = best.x + 0.5 - dir[0] * 0.8, ez = best.z + 0.5 - dir[1] * 0.8, dy = ty + 0.6 - (best.y + eye);
  await go(ex, best.y, ez, yaw, Math.atan2(dy, Math.hypot(tx + 0.5 - ex, tz + 0.5 - ez)) * 0.8);
  await sleep(600);
  await snap('r-06-cave-torch');
}

// breaking: cracks on the block in front of the spawn
game.time.t = 0.3;
await go(sp.x, sp.y, sp.z, sp.yaw, -0.62);
{
  const fx = -Math.sin(sp.yaw), fz = -Math.cos(sp.yaw);
  const bx = Math.floor(sp.x + fx * 2), bz = Math.floor(sp.z + fz * 2), by = W.topY(bx, bz);
  R.effects.setHighlight({ x: bx, y: by, z: bz });
  R.effects.setBreaking({ x: bx, y: by, z: bz, progress: 0.35 }); await sleep(200); await shot('r-07-cracks-35');
  R.effects.setBreaking({ x: bx, y: by, z: bz, progress: 0.8 }); await sleep(200); await snap('r-08-cracks-80');
  R.effects.burst(bx, by, bz, W.get(bx, by, bz), 14);
  await sleep(90); await shot('r-09-burst');
  R.effects.setBreaking(null); R.effects.setHighlight(null);
}

// every pattern: a two-high wall of the patterned blocks in front of the spawn (test fixture: world.set)
{
  const keys = ['cobblestone', 'gravel', 'clay', 'coal_ore', 'iron_ore', 'gold_ore', 'diamond_ore', 'iron_block', 'gold_block', 'diamond_block',
    'coal_block', 'stone_bricks', 'bricks', 'sandstone', 'glass', 'crafting_table', 'furnace', 'chest', 'bookshelf', 'hay_bale', 'pumpkin',
    'wool_white', 'wool_red', 'wool_yellow', 'wool_green', 'wool_blue', 'wool_purple', 'wool_pink', 'wool_charcoal', 'pine_log', 'pine_leaves',
    'birch_log', 'snow', 'path', 'sand', 'oak_planks'];
  // behind the spawn (it faces the cabin), in the open
  const fx = Math.sin(sp.yaw), fz = Math.cos(sp.yaw), rx = -Math.cos(sp.yaw), rz = Math.sin(sp.yaw), byaw = sp.yaw + Math.PI;
  const cx = sp.x + fx * 9, cz = sp.z + fz * 9, half = keys.length / 4;
  keys.forEach((k, i) => {
    const col = (i % (keys.length / 2)) - half, row = i < keys.length / 2 ? 0 : 1;
    const x = Math.floor(cx + rx * col), z = Math.floor(cz + rz * col), y = W.topY(x, z) + 1 + row;
    if (row === 0) { for (let yy = y; yy < y + 3; yy++) W.set(x, yy, z, 0); }
    W.set(x, y, z, BLOCK[k].id);
  });
  // a sign and a lantern beside the wall
  const sx = Math.floor(sp.x + fx * 5 + rx * 2), sz = Math.floor(sp.z + fz * 5 + rz * 2);
  W.set(sx, W.topY(sx, sz) + 1, sz, BLOCK.sign.id);
  const lx = Math.floor(sp.x + fx * 5 - rx * 2), lz = Math.floor(sp.z + fz * 5 - rz * 2);
  W.set(lx, W.topY(lx, lz) + 1, lz, BLOCK.lantern.id);
  const ground = (x, z) => W.topY(Math.floor(x), Math.floor(z)) + 1;
  game.time.t = 0.3;
  await go(sp.x, ground(sp.x, sp.z) + 1, sp.z, byaw, -0.12);
  await snap('r-11-patterns');
  const nx = sp.x + fx * 5.5 + rx * 2, nz = sp.z + fz * 5.5 + rz * 2;
  await go(nx, ground(nx, nz), nz, byaw, -0.05);
  await snap('r-12-patterns-close');
  const mx = sp.x + fx * 5.5 - rx * 3, mz = sp.z + fz * 5.5 - rz * 3;
  await go(mx, ground(mx, mz), mz, byaw, -0.05);
  await shot('r-12b-patterns-close');
  game.time.t = 0.8;
  await go(sp.x, ground(sp.x, sp.z) + 1, sp.z, byaw, -0.12);
  await snap('r-13-patterns-night');
  game.time.t = 0.3;
}

// a block popping into place: placed through the authority, then the grow pop, caught halfway
{
  const fx = -Math.sin(sp.yaw), fz = -Math.cos(sp.yaw);
  const px = Math.floor(sp.x + fx * 3), pz = Math.floor(sp.z + fz * 3), py = W.topY(px, pz) + 1;
  game.time.t = 0.3;
  await go(sp.x, sp.y, sp.z, sp.yaw, -0.35);
  me.unlocked.add('oak_planks');
  out.popPlaced = game.authority.placeBlock(me.id, px, py, pz, 'oak_planks');
  R.effects.popBlock(px, py, pz, BLOCK.oak_planks.id, true);
  R.effects.burst(px, py, pz, BLOCK.oak_planks.id, 6);
  await sleep(110); await shot('r-15-pop-mid');
  await sleep(500); await shot('r-16-pop-done');
}

// the nearest open water, seen from its shore
{
  let wbest = null;
  for (let z = Math.floor(sp.z) - 70; z <= sp.z + 70; z += 2) for (let x = Math.floor(sp.x) - 70; x <= sp.x + 70; x += 2) {
    const y = W.topY(x, z);
    if (W.get(x, y, z) !== BLOCK.water.id) continue;
    const d = Math.hypot(x - sp.x, z - sp.z);
    if (!wbest || d < wbest.d) wbest = { x, y, z, d };
  }
  out.water = wbest;
  if (wbest) {
    const ax = wbest.x - (wbest.x - sp.x) / wbest.d * 7, az = wbest.z - (wbest.z - sp.z) / wbest.d * 7;
    const yaw = Math.atan2(-(wbest.x - ax), -(wbest.z - az));
    await go(ax, W.topY(Math.floor(ax), Math.floor(az)) + 1, az, yaw, -0.22);
    await snap('r-14-water');
  }
}

// walk a loop around the spawn so the memory map paints a trail, then look down from 40 blocks up
for (let i = 0; i < 70; i++) {
  const a = (i / 70) * Math.PI * 2, x = sp.x + Math.cos(a) * 18 + Math.sin(a * 3) * 4, z = sp.z + Math.sin(a) * 14;
  Object.assign(me.body.pos, { x, y: W.topY(Math.floor(x), Math.floor(z)) + 1, z });
  await sleep(70);
}
await go(sp.x, sp.y + 40, sp.z + 22, 0, -1.15);
await sleep(600);
await snap('r-10-trail-above');

game.controller.update = keep.ctrl;
if (keep.inter) game.interaction.update = keep.inter;
game.time.speed = keep.speed;
out.memory = { bytes: R.memory.toBytes().length };
return out;
