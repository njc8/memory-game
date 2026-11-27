// Smoke eval for lane V2 (body of an async function: game, sleep, shot): naming a sheep, snapshots, puppets
// and remote players in the real page.
//   node tests/smoke.mjs --lane V2 --port 8204 --out /private/tmp/claude-501/gallery-V2/shots --eval tests/entities-sync.eval.js
const { BLOCK } = await import('/src/world/blocks.js');
const E = game.entities, R = game.renderer, me = game.localPlayer, cam = R.camera, eye = game.config.player.eye, W = game.world;
const out = {};
const keep = { ctrl: game.controller.update, inter: game.interaction && game.interaction.update, speed: game.time.speed };
game.controller.update = () => { cam.position.set(me.body.pos.x, me.body.pos.y + eye, me.body.pos.z); cam.rotation.set(me.pitch, me.yaw, 0); };
if (game.interaction) game.interaction.update = () => {};
game.time.speed = 0;
game.time.t = 0.3;
if (R.setColorLevel) R.setColorLevel(1, { instant: true });
const frame = () => new Promise(r => requestAnimationFrame(() => r()));
const ground = (x, z) => W.topY(Math.floor(x), Math.floor(z)) + 1;
const settle = async () => { for (let i = 0; i < 150 && R.chunks.pending > 0; i++) await sleep(100); await sleep(300); };

// an open spot on dry ground near the spawn, looking where the land stays low for 12 blocks
const sp = W.spawn;
let spot = null, best = -1;
for (let r = 8; r <= 30; r += 4) for (let k = 0; k < 16; k++) {
  const a = (k / 16) * Math.PI * 2, x = Math.floor(sp.x + Math.cos(a) * r) + 0.5, z = Math.floor(sp.z + Math.sin(a) * r) + 0.5;
  const gy = W.topY(Math.floor(x), Math.floor(z));
  if (gy < 1 || W.get(Math.floor(x), gy, Math.floor(z)) !== BLOCK.grass.id || W.topY(Math.floor(x), Math.floor(z)) !== gy) continue;
  for (let d = 0; d < 8; d++) {
    const yaw = (d / 8) * Math.PI * 2, dx = -Math.sin(yaw), dz = -Math.cos(yaw);
    let open = 0;
    for (let s = 2; s <= 12; s += 2) { const h = W.topY(Math.floor(x + dx * s), Math.floor(z + dz * s)); if (h <= gy + 1 && h >= gy - 3) open++; else break; }
    if (open > best) { best = open; spot = { x, z, yaw }; }
  }
}
out.spot = spot;
const fx = -Math.sin(spot.yaw), fz = -Math.cos(spot.yaw), rx = -fz, rz = fx;
Object.assign(me.body.pos, { x: spot.x, y: ground(spot.x, spot.z), z: spot.z });
me.yaw = spot.yaw; me.pitch = -0.2;
await settle();

// ---------------------------------------------------------------- naming
const sx = spot.x + fx * 3.2, sz = spot.z + fz * 3.2;
const sheep = E.spawn('sheep', sx, ground(sx, sz), sz, { wool: 'wool_pink', yaw: spot.yaw + 2 });
const named = [];
game.bus.on('entity:named', e => named.push(e));
out.setName = E.setName(sheep.id, '  Woolly\n  Bob ', me.id);
out.setNameSame = E.setName(sheep.id, 'Woolly Bob', me.id);
out.named = named.slice();
out.setNameOnArrow = E.setName('nope', 'x');
const cow = E.spawn('cow', spot.x + fx * 5 + rx * 3, ground(spot.x + fx * 5 + rx * 3, spot.z + fz * 5 + rz * 3), spot.z + fz * 5 + rz * 3);
out.interactCow = E.interact(cow.id, me.id);
out.interactOther = E.interact(sheep.id, 'someone-else');
const realEditor = !!(game.notes && typeof game.notes.openNameEditor === 'function');
const opened = [];
const origEditor = realEditor ? game.notes.openNameEditor : null;
game.notes.openNameEditor = id => { opened.push(id); return origEditor ? origEditor(id) : undefined; };
// walk the sheep away first, so "it stands still while you name it" means something
sheep.state = 'wander'; sheep.goal = { x: sx + rx * 8, z: sz + rz * 8 }; sheep.stateT = 10;
await sleep(300);
out.interact = E.interact(sheep.id, me.id);
out.realEditor = realEditor;
out.modeAfterInteract = game.mode;
out.opened = opened.slice();
const p0 = { x: sheep.body.pos.x, z: sheep.body.pos.z };
await sleep(1500);
const want = Math.atan2(-(me.body.pos.x - sheep.body.pos.x), -(me.body.pos.z - sheep.body.pos.z));
const yawErr = Math.abs(Math.atan2(Math.sin(sheep.yaw - want), Math.cos(sheep.yaw - want)));
out.calm = { moved: +Math.hypot(sheep.body.pos.x - p0.x, sheep.body.pos.z - p0.z).toFixed(3), facingErrRad: +yawErr.toFixed(3) };
await shot('v2-naming');
game.notes.openNameEditor = origEditor || undefined;
if (game.closeOverlay) game.closeOverlay();
await sleep(200);
if (game.debugPlay) game.debugPlay();
out.modeClosed = game.mode;

// ---------------------------------------------------------------- PvP by entity id, where no model exists
{
  const h0 = me.health;
  out.pvpSelf = E.damage('player:' + me.id, 2, { by: me.id });
  out.pvpNobody = E.damage('player:nobody', 2, { by: 'x' });
  E.damage('player:' + me.id, 2, { by: 'a-friend' });
  out.pvpHealthDrop = h0 - me.health;     // 0 in story mode when the authority keeps PvP off
  me.health = h0;
}

// ---------------------------------------------------------------- a remote friend
const tNet = () => performance.now() / 1000;
let friendRun = true;
const friendPos = t => ({ x: spot.x + fx * (5 + Math.cos(t * 0.9)) - rx * (2.2 + Math.sin(t * 0.9) * 1.2), z: spot.z + fz * (5 + Math.cos(t * 0.9)) - rz * (2.2 + Math.sin(t * 0.9) * 1.2) });
// naming ticked the story's sheep doodle, which lowered the colour level: back to full colour for the friend
if (R.setColorLevel) R.setColorLevel(1, { instant: true });
(async () => {
  const t0 = tNet();
  while (friendRun) {
    const t = tNet() - t0, p = friendPos(t);
    E.upsertPlayer('p2', { name: 'Sam', x: p.x, y: ground(p.x, p.z), z: p.z, yaw: spot.yaw + Math.PI + Math.sin(t) * 0.6, pitch: 0.35, held: 'oak_planks', health: 20 });
    await sleep(66 + (Math.random() - 0.5) * 30);
  }
})();
await sleep(1200);
const friend = E.get('player:p2');
out.friend = friend ? { id: friend.id, playerId: friend.playerId, name: friend.name, scarf: friend.scarf, puppet: friend.puppet, samples: friend.track.s.length } : null;
await shot('v2-remote-player');
friendRun = false;
await sleep(150);
{
  const p = friend.body.pos;
  E.upsertPlayer('p2', { x: p.x, y: p.y, z: p.z, health: 14 });
  out.friendHurtFlash = game.clock() - friend.hurtTime < 0.1;
  E.upsertPlayer('p2', { x: p.x, y: p.y, z: p.z, health: 0, dead: true });
  out.friendHiddenWhenDown = friend.hidden === true && E.raycast({ x: cam.position.x, y: cam.position.y, z: cam.position.z }, { x: p.x - cam.position.x, y: p.y + 1 - cam.position.y, z: p.z - cam.position.z }, 20)?.entity !== friend;
  await sleep(400);
  await shot('v2-remote-player-down');
  E.upsertPlayer('p2', { x: spot.x + fx * 4, y: ground(spot.x + fx * 4, spot.z + fz * 4), z: spot.z + fz * 4, health: 20, dead: false });
  await sleep(300);
  out.friendBack = !friend.hidden && Math.hypot(friend.body.pos.x - (spot.x + fx * 4), friend.body.pos.z - (spot.z + fz * 4)) < 0.01;
  out.removePlayer = E.removePlayer('p2');
  out.friendGone = !E.get('player:p2');
}

// ---------------------------------------------------------------- snapshot -> mirror -> smooth puppets
const snap = E.snapshot();
out.snapshot = { count: snap.length, bytes: JSON.stringify(snap).length, sheep: snap.find(s => s.id === sheep.id) };
const locals = E.list.filter(e => !e.puppet).length;
out.apply = E.applySnapshot(snap);
out.mirroring = E.mirroring;
out.mirror = { locals, puppets: E.list.filter(e => e.puppet).length, sheepNamed: E.get(sheep.id) && E.get(sheep.id).name, spawnerOff: true };
// a synthetic host walks the named sheep in a circle at 10 Hz with jittered arrival; record the drawn position
const others = snap.filter(s => s.id !== sheep.id);
const circle = t => ({ x: sx + Math.cos(t * 0.8) * 3, z: sz + Math.sin(t * 0.8) * 3 });
let hostRun = true;
(async () => {
  const t0 = tNet();
  while (hostRun) {
    const t = tNet() - t0, c = circle(t);
    E.applySnapshot(others.concat([{ ...out.snapshot.sheep, x: c.x, y: ground(c.x, c.z), z: c.z, yaw: Math.atan2(Math.sin(t * 0.8), Math.cos(t * 0.8) * -1), state: 'wander' }]));
    await sleep(100 + (Math.random() - 0.5) * 50);
  }
})();
// step back so the whole circle is in view
Object.assign(me.body.pos, { x: spot.x - fx * 4, y: ground(spot.x - fx * 4, spot.z - fz * 4), z: spot.z - fz * 4 });
me.pitch = -0.25;
await sleep(600);
const rec = [];
const tr0 = performance.now();
while (performance.now() - tr0 < 2500) { await frame(); const e = E.get(sheep.id); if (e) rec.push([performance.now(), e.body.pos.x, e.body.pos.z]); }
hostRun = false;
const steps = [];
for (let i = 1; i < rec.length; i++) steps.push(Math.hypot(rec[i][1] - rec[i - 1][1], rec[i][2] - rec[i - 1][2]) / Math.max(1e-3, (rec[i][0] - rec[i - 1][0]) / 1000));
steps.sort((a, b) => a - b);
out.smooth = {
  frames: rec.length, expectedSpeed: 2.4,
  speedP10: +steps[Math.floor(steps.length * 0.1)].toFixed(2), speedMedian: +steps[Math.floor(steps.length * 0.5)].toFixed(2), speedP90: +steps[Math.floor(steps.length * 0.9)].toFixed(2),
  stalls: steps.filter(v => v < 0.2).length,
};
out.levelAtPuppets = R.colorLevel;
await shot('v2-puppets');
out.entityMs = +E.stats.ms.toFixed(3);

game.controller.update = keep.ctrl;
if (keep.inter) game.interaction.update = keep.inter;
game.time.speed = keep.speed;
return out;
