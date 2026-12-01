// Generation smoke script: the story island's yard (open grass with no house on it, the kid's old chest
// standing in it: from the yard point, close by the chest, and from above), then the same world regenerated
// as the flat multiplayer lawn (the smoke page always boots story), plus the in-browser generation times.
//   node tests/smoke.mjs --lane house5 --port 8145 --out /private/tmp/claude-501/gallery-house5/gen --eval tests/gen-smoke.js
// Body of an async function receiving game, sleep and shot (see tests/smoke.mjs). Story mode boots into the
// office; this goes straight to free play on the island (story.debug.goto(6)) and holds the camera at each spot.
const w = game.world, info = w.genInfo, p = game.localPlayer, st = info.story, c = info.cabin, chest = st.oldChest;
const yard = game.places && game.places.yard;
const out = {
  seed: game.seed, mode: info.mode, genMs: info.ms, phases: info.phases, yard, oldChest: chest, lawn: info.yard,
  chests: game.places && game.places.chests,
};
const story = game.story;
if (story && story.debug && story.debug.goto) story.debug.goto(6); else game.layer = 'game';
const t0 = performance.now();
while ((game.layer !== 'game' || (game.cinema && game.cinema.active)) && performance.now() - t0 < 10000) await sleep(100);
if (game.mode !== 'play' && game.debugPlay) game.debugPlay();
out.layer = game.layer;
const R = game.renderer, colour = level => { if (R && typeof R.setColorLevel === 'function') R.setColorLevel(level); };
colour(1);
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
const EYE = game.config.player.eye;
// stand with your feet at `from` and look at the point `to`
const at = (from, to) => {
  const dx = to.x - from.x, dz = to.z - from.z, dy = to.y - (from.y + EYE);
  pose = { ...from, yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
};
const snap = async (name, ms = 2500) => { await sleep(ms); await shot(name); };
game.time.t = 0.3;   // by day
const mid = { x: c.x + 0.5, z: c.z + 0.5 }, feet = c.y + 1;
// the yard point, where the story first puts you, looking over the yard at the chest
at({ x: yard.x, y: yard.y, z: yard.z }, { x: chest.x + 0.5, y: chest.y + 0.4, z: chest.z + 0.5 });
await snap('10-yard', 3500);
// two steps from the chest, looking down at it: the kid's old chest on the grass, its flowers behind it
at({ x: chest.x + 1.8, y: feet, z: chest.z + 2.3 }, { x: chest.x + 0.5, y: chest.y + 0.5, z: chest.z + 0.5 });
await snap('11-old-chest');
// the yard from above
pose = { x: mid.x + 9, y: feet + 12, z: mid.z + 16, yaw: yawTo(mid.x + 9, mid.z + 16, mid.x, mid.z + 3), pitch: -0.7 };
await snap('12-yard-above', 3000);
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
