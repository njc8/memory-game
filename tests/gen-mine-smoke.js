// Lane W smoke script (phases 3 and 4): the kid's old mine and the ending's desk spot, as you would see them.
//   node tests/smoke.mjs --lane W4 --port 8416 --out /private/tmp/claude-501/gallery-W4/mine --eval tests/gen-mine-smoke.js
// Body of an async function receiving game, sleep and shot (see tests/smoke.mjs). Story mode boots into the
// office; this goes straight to free play on the island (story.debug.goto(6), as lane C's e2e does), then
// holds the camera at each spot: the cave mouth, the rubble in the doorway from the cave side, the doorway
// once the rubble is broken, along the tunnel, the steps, the iron, the room with the chest and the sign,
// and the desk spot in the meadow.
const w = game.world, info = w.genInfo, m = info.story && info.story.mine, d = info.story && info.story.meadowDesk;
const out = { seed: game.seed, genMs: info.ms, phases: info.phases, mine: m && { mouth: m.mouth, entrance: m.entrance, rubble: m.rubble, chest: m.chest, sign: m.sign, diamond: m.diamond, tunnel: m.tunnel, route: m.route.length }, meadowDesk: d, meadowView: info.meadowView };
if (!m || !d) return { ...out, error: 'no mine or no meadow desk in world.genInfo.story' };
const st = game.story;
if (st && st.debug && st.debug.goto) st.debug.goto(6); else game.layer = 'game';
const t0 = performance.now();
while ((game.layer !== 'game' || (game.cinema && game.cinema.active)) && performance.now() - t0 < 10000) await sleep(100);
if (game.mode !== 'play' && game.debugPlay) game.debugPlay();
out.layer = game.layer;
const R = game.renderer;
if (R && typeof R.setColorLevel === 'function') R.setColorLevel(1);
const p = game.localPlayer;
let pose = null;
(function hold() {
  if (pose) {
    p.body.pos.x = pose.x; p.body.pos.y = pose.y; p.body.pos.z = pose.z;
    p.body.vel.x = p.body.vel.y = p.body.vel.z = 0; p.yaw = pose.yaw; p.pitch = pose.pitch;
  }
  requestAnimationFrame(hold);
})();
// forward = (-sin yaw, 0, -cos yaw); pitch from the eye down or up to a point
const EYE = game.config.player.eye;
const look = (from, to) => {
  const dx = to.x - from.x, dz = to.z - from.z, dy = to.y - (from.y + EYE);
  return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
};
const at = (c, to, extra = {}) => {
  const from = { x: c.x + 0.5, y: c.y, z: c.z + 0.5 }, l = look(from, to);
  pose = { ...from, yaw: l.yaw, pitch: l.pitch, ...extra };
};
const centre = c => ({ x: c.x + 0.5, y: c.y + 0.5, z: c.z + 0.5 });
const snap = async (name, ms = 2500) => { await sleep(ms); await shot(name); };
const r = m.route, door = r.findIndex(c => c.x === m.entrance.x && c.y === m.entrance.y && c.z === m.entrance.z);
const tunnel = r.slice(door, door + m.tunnel);

const { BLOCKS } = await import('/src/world/blocks.js');
const clearTo = (a, b) => {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) * 8);
  for (let k = 1; k < n; k++) {
    const t = k / n, id = w.get(Math.floor(a.x + (b.x - a.x) * t), Math.floor(a.y + (b.y - a.y) * t), Math.floor(a.z + (b.z - a.z) * t));
    if (BLOCKS[id].solid && !(Math.floor(a.x + (b.x - a.x) * t) === Math.floor(b.x) && Math.floor(a.z + (b.z - a.z) * t) === Math.floor(b.z))) return false;
  }
  return true;
};
// straight runs of the tunnel: [first, last] index pairs
const runs = [];
for (let i = 0; i < tunnel.length - 1;) {
  const dx = tunnel[i + 1].x - tunnel[i].x, dz = tunnel[i + 1].z - tunnel[i].z;
  let j = i + 1;
  while (j + 1 < tunnel.length && tunnel[j + 1].x - tunnel[j].x === dx && tunnel[j + 1].z - tunnel[j].z === dz) j++;
  runs.push([i, j]);
  i = j;
}
const eyeOf = c => ({ x: c.x + 0.5, y: c.y + EYE, z: c.z + 0.5 });

// by day for the mouth; the mine is lit by its own torches
game.time.t = 0.22;
{
  // from the meadow on the way in, a little above it, looking down into the mouth
  const rim = r.findIndex(c => Math.abs(c.x - m.mouth.x) <= 6 && Math.abs(c.z - m.mouth.z) <= 6);
  const c = r[Math.max(0, rim - 5)];
  at({ x: c.x, y: c.y + 2.5, z: c.z }, { x: m.mouth.x + 0.5, y: m.mouth.y - 4, z: m.mouth.z + 0.5 });
  await snap('30-mine-mouth', 3500);
}
{
  // the doorway in the cave wall, face on: from straight back out in the cave, as far as it can be seen.
  // First as you find it, fallen in (two blocks of rubble); then with the rubble broken, the first torch
  // showing.
  const P = r[door - 1], fx = m.entrance.x - P.x, fz = m.entrance.z - P.z;
  const target = { x: m.entrance.x + 0.5, y: m.entrance.y + 1, z: m.entrance.z + 0.5 };
  let c = P;
  for (let k = 5; k >= 1; k--) {
    const q = { x: P.x - fx * k, y: P.y, z: P.z - fz * k };
    if (!BLOCKS[w.get(q.x, q.y, q.z)].solid && !BLOCKS[w.get(q.x, q.y + 1, q.z)].solid && clearTo(eyeOf(q), target)) { c = q; break; }
  }
  out.rubble = (m.rubble || []).map(o => BLOCKS[w.get(o.x, o.y, o.z)].key);
  at(c, target);
  await snap('31-mine-rubble');
  for (const o of m.rubble || []) w.set(o.x, o.y, o.z, 0);
  await snap('31b-mine-doorway-open');
}
{
  // down the longest straight stretch, torches in their notches
  const [a, b] = runs.reduce((x, y) => (y[1] - y[0] > x[1] - x[0] ? y : x));
  at(tunnel[a], { x: tunnel[b].x + 0.5, y: tunnel[b].y + 1.3, z: tunnel[b].z + 0.5 });
  await snap('32-mine-tunnel');
}
{
  // a straight stretch with a step down in it, from just above the step
  const run = runs.find(([a, b]) => { for (let k = a + 1; k <= b; k++) if (tunnel[k].y < tunnel[k - 1].y) return true; return false; });
  if (run) {
    let s = run[0] + 1;
    while (tunnel[s].y === tunnel[s - 1].y) s++;
    const c = tunnel[Math.max(run[0], s - 2)], end = tunnel[run[1]];
    at(c, { x: end.x + 0.5, y: end.y + 0.5, z: end.z + 0.5 });
    await snap('33-mine-steps');
  }
}
{
  // the iron in the wall, from up to three cells back along its straight stretch
  const o = m.iron[0], k = tunnel.findIndex(t => Math.abs(t.x - o.x) + Math.abs(t.z - o.z) === 1);
  const run = runs.find(([a, b]) => k >= a && k <= b) || [k, k];
  at(tunnel[Math.max(run[0], k - 3)], centre(o));
  await snap('34-mine-iron');
}
{
  const c = tunnel[tunnel.length - 1];
  at(c, { x: m.chest.x + 0.5, y: m.chest.y + 0.6, z: m.chest.z + 0.5 });
  await snap('35-mine-room');
}
{
  const c = r[r.length - 2];
  at(c, { x: (m.chest.x + m.sign.x) / 2 + 0.5, y: m.chest.y + 0.7, z: (m.chest.z + m.sign.z) / 2 + 0.5 });
  await snap('36-mine-chest');
  at(r[r.length - 1], centre(m.diamond));
  await snap('37-mine-diamond');
}
out.noteShown = !!document.querySelector('.lh-note') && [...document.querySelectorAll('.lh-note')].some(n => n.style.opacity !== '0' && /DONT TELL ANYONE/.test(n.textContent));
// the ending's spot at golden hour: where the story stands you, a step and a half behind the desk
game.time.t = 0.56;
{
  const fx = -Math.sin(d.yaw), fz = -Math.cos(d.yaw);
  pose = { x: d.x + 0.5 - fx * 1.5, y: d.y, z: d.z + 0.5 - fz * 1.5, yaw: d.yaw, pitch: -0.08 };
  await snap('40-meadow-desk', 4000);
  pose = { x: d.x + 0.5 - fx * 12, y: d.y + 9, z: d.z + 0.5 - fz * 12, yaw: d.yaw, pitch: -0.38 };
  await snap('41-meadow-desk-behind', 3500);
}
return out;
