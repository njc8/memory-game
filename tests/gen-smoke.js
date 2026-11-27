// Lane G smoke script: screenshots of the generated island and the in-browser generation time.
//   node tests/smoke.mjs --lane G --port 8101 --out /private/tmp/claude-501/gallery-G/smoke --eval tests/gen-smoke.js
// Body of an async function receiving game, sleep and shot (see tests/smoke.mjs).
const w = game.world, info = w.genInfo, p = game.localPlayer, s = w.spawn;
const out = { seed: game.seed, genMs: info.ms, phases: info.phases, ores: info.ores, trees: info.trees, mouths: info.mouths.map(m => m.d), notes: w.notes.size, spawn: s };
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
await shot('10-spawn-cabin');
pose = { x: s.x, y: s.y + 40, z: s.z + 16, yaw: 0, pitch: -1.05 };
await sleep(3500); await shot('11-above-spawn');
const m = info.mouths.slice().sort((a, b) => a.d - b.d)[0];
{
  const dx = s.x - m.x, dz = s.z - m.z, dl = Math.hypot(dx, dz);
  const vx = m.x + 0.5 + dx / dl * 6, vz = m.z + 0.5 + dz / dl * 6;
  pose = { x: vx, y: m.y + 5, z: vz, yaw: yawTo(vx, vz, m.x + 0.5, m.z + 0.5), pitch: -0.72 };
  await sleep(3500); await shot('12-cave-mouth');
}
{
  const hx = w.sx / 2 - 46, hz = w.sz / 2 - 42, vx = s.x - 14, vz = s.z - 10;
  pose = { x: vx, y: w.topY(Math.floor(vx), Math.floor(vz)) + 4, z: vz, yaw: yawTo(vx, vz, hx, hz), pitch: 0.12 };
  await sleep(3500); await shot('13-mountain');
}
{
  const n = [...w.notes.entries()].find(([, v]) => v.text.startsWith('From up here'));
  const [lx, ly, lz] = n[0].split(',').map(Number);
  pose = { x: lx + 0.5 + 1.2, y: ly + 0.2, z: lz + 0.5 + 1.2, yaw: yawTo(lx, lz, s.x, s.z), pitch: -0.22 };
  await sleep(3500); await shot('14-lookout');
}
return out;
