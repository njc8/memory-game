// Generation smoke script: the story island's old house as you find it (the ruin from the yard point, the
// fallen corner, the room from the doorway, the sky through the roof, the roof from above), the same house
// with every sketched cell filled in (the ivy, the ragged eave and the fallen bricks stay), then the same
// world regenerated as the flat multiplayer lawn (the smoke page always boots story), plus the in-browser
// generation times.
//   node tests/smoke.mjs --lane W4 --port 8416 --out /private/tmp/claude-501/gallery-W4/rough --eval tests/gen-smoke.js
// Body of an async function receiving game, sleep and shot (see tests/smoke.mjs). Story mode boots into the
// office; this goes straight to free play on the island (story.debug.goto(6)) and holds the camera at each spot.
const w = game.world, info = w.genInfo, p = game.localPlayer, s = w.spawn, st = info.story, c = info.cabin, house = st.house;
const out = {
  seed: game.seed, mode: info.mode, genMs: info.ms, phases: info.phases, spawn: s,
  house: house && { door: house.door, chest: house.chest, sketch: house.sketch.length, inside: house.inside },
  cabin: c && { table: c.table, rubble: c.rubble, grass: c.grass, ivy: c.ivy && c.ivy.length, eave: c.eave && c.eave.length, strays: c.strays && c.strays.length, grown: c.grown },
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
const mid = { x: c.x + 0.5, z: c.z + 0.5 }, floor = house ? house.floorY : c.y + 1;
const houseShots = async tag => {
  // the yard point, where the story first puts you, looking at the house
  at({ x: s.x, y: s.y, z: s.z }, { x: mid.x, y: floor + 2.6, z: mid.z });
  await snap('10-yard' + tag, 3500);
  // the fallen corner, from a few steps south of it
  at({ x: c.x + 4.5, y: floor, z: c.z + 7.5 }, { x: c.x + 2.3, y: floor + 2.1, z: c.z + 2.5 });
  await snap('11-house-corner' + tag);
  // in the doorway, looking in: the kid's chest straight ahead under the window
  const d = house ? house.door : c.door, ch = house ? house.chest : c.chest;
  at({ x: d.x + 0.5, y: d.y, z: d.z + 0.5 }, { x: ch.x + 0.5, y: ch.y + 0.7, z: ch.z + 0.5 });
  await snap('12-house-doorway' + tag);
  // on the floor in the room's far corner, looking up through the roof
  at({ x: c.x - 0.35, y: floor, z: c.z - 0.35 }, { x: c.x + 2.1, y: floor + 3.5, z: c.z + 2.1 });
  await snap('13-house-hole' + tag);
  // the roof from above the yard
  pose = { x: mid.x + 7, y: floor + 11, z: mid.z + 10, yaw: yawTo(mid.x + 7, mid.z + 10, mid.x, mid.z), pitch: -0.72 };
  await snap('14-house-above' + tag, 3000);
};
await houseShots('');
out.atSpawn = { x: s.x, y: s.y, z: s.z, yaw: s.yaw };
// the house with every sketched cell filled in with the block it had (what chapter 3 leaves)
if (house) {
  for (const k of house.sketch) w.set(k.x, k.y, k.z, k.id);
  await houseShots('-mended');
}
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
