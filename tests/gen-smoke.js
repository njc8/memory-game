// Generation smoke script: the story island as you first see it in the game (the yard, the lived-in cabin
// room, the cabin from above), then the same world regenerated as the flat multiplayer lawn (the smoke page
// always boots story), plus the in-browser generation times.
//   node tests/smoke.mjs --lane G --port 8203 --out /private/tmp/claude-501/gallery-G/smoke --eval tests/gen-smoke.js
// Body of an async function receiving game, sleep and shot (see tests/smoke.mjs).
const w = game.world, info = w.genInfo, p = game.localPlayer, s = w.spawn, st = info.story;
const out = { seed: game.seed, mode: info.mode, genMs: info.ms, phases: info.phases, spawn: s, cabin: info.cabin && { torch: info.cabin.torch, chest: info.cabin.chest, table: info.cabin.table } };
// the story's office and its camera stay out of the way: look at the island itself
if (game.story) { game.story.dispose(); game.story.update = () => {}; }
if (game.layer !== 'game') { game.layer = 'game'; game.debugPlay(); }
let pose = null;
(function hold() {
  if (pose) {
    p.body.pos.x = pose.x; p.body.pos.y = pose.y; p.body.pos.z = pose.z;
    p.body.vel.x = p.body.vel.y = p.body.vel.z = 0; p.yaw = pose.yaw; p.pitch = pose.pitch;
  }
  requestAnimationFrame(hold);
})();
// forward = (-sin yaw, 0, -cos yaw): yaw that looks from (x, z) toward (tx, tz)
const yawTo = (x, z, tx, tz) => Math.atan2(-(tx - x), -(tz - z));
await sleep(2500);
pose = { x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: -0.12 };
await sleep(1500);
out.atSpawn = { x: p.body.pos.x, y: p.body.pos.y, z: p.body.pos.z, yaw: p.yaw };
await shot('10-yard');
{
  // in the doorway, looking in at the room: the torch, the chest under the window, the crafting table
  const c = info.cabin, d = c.door;
  pose = { x: d.x + 0.5, y: d.y, z: d.z + 0.5, yaw: yawTo(d.x + 0.5, d.z + 0.5, c.x - 1, c.z + 0.5), pitch: -0.35 };
  await sleep(2500); await shot('11-cabin-room');
}
{
  const c = st.cabin, mx = (c.x0 + c.x1 + 1) / 2, mz = (c.z0 + c.z1 + 1) / 2;
  pose = { x: mx + 9, y: s.y + 14, z: mz + 12, yaw: yawTo(mx + 9, mz + 12, mx, mz), pitch: -0.75 };
  await sleep(3000); await shot('13-cabin-above');
}
const R = game.renderer, colour = level => { if (R && typeof R.setColorLevel === 'function') R.setColorLevel(level); };
// ---- the flat world: regenerate in place, relight, remesh every column
{
  const { generate } = await import('/src/world/gen.js');
  const res = generate(w, game.seed, { mode: 'flat' });
  game.light.computeAll();
  for (let cz = 0; cz < w.cz; cz++) for (let cx = 0; cx < w.cx; cx++) game.renderer.onBlockChanged(cx * 16 + 8, 30, cz * 16 + 8, null);
  colour(1);
  const f = res.spawn, pd = res.info.pond;
  out.flat = { genMs: res.info.ms, phases: res.info.phases, trees: res.info.trees, pond: pd, spawn: f, sea: w.sea };
  pose = { x: f.x, y: f.y, z: f.z, yaw: f.yaw, pitch: -0.12 };
  await sleep(4000); await shot('20-flat-spawn');
  pose = { x: f.x - 30, y: f.y + 34, z: f.z + 40, yaw: yawTo(f.x - 30, f.z + 40, f.x, f.z - 10), pitch: -0.62 };
  await sleep(4500); await shot('21-flat-above');
  // stand at the edge of the nearest copse, looking in
  let best = null;
  for (let z = 20; z < w.sz - 20; z += 2) for (let x = 20; x < w.sx - 20; x += 2) {
    const id = w.get(x, 31, z);
    if (id !== 9 && id !== 12) continue;            // an oak or birch trunk
    const d = Math.hypot(x - f.x, z - f.z);
    if (d > 20 && (!best || d < best.d)) best = { x, z, d };
  }
  if (best) {
    const vx = best.x + 9, vz = best.z + 9;
    pose = { x: vx, y: 31, z: vz, yaw: yawTo(vx, vz, best.x, best.z), pitch: 0.05 };
    await sleep(4000); await shot('22-flat-copse');
  }
  pose = { x: w.sx - 14, y: 40, z: f.z, yaw: yawTo(w.sx - 14, f.z, w.sx + 20, f.z + 6), pitch: -0.3 };
  await sleep(4000); await shot('23-flat-edge');
}
return out;
