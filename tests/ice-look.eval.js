// Ice and the bouncy castle in the game, for
//   node tests/smoke.mjs --lane ice --port 8170 --relay --query 'mode=parkour' --eval tests/ice-look.eval.js --out <dir>
// Lays a small display beside the parkour start pad (a 5 x 3 ice floor, a 3 x 3 bouncy castle, a raised ice wall
// and castle block behind them, and a 16-block ice lane, on a stone slab clear of the course) with world.set, so the chunks re-mesh as they do in play, and
// photographs it close up and from a few metres in the parkour afternoon and at dusk. Then real keys: a sprint
// (W tapped twice) along the ice lane, let go, and the slide; and a drop onto the castle, photographed at the top
// of the bounce. Every check is PASS or FAIL with what it saw.
const log = [];
const check = (name, ok, extra) => log.push((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' ' + JSON.stringify(extra) : ''));
const until = async (fn, ms = 8000, every = 16) => {
  const t0 = performance.now();
  for (;;) {
    let v = null;
    try { v = fn(); } catch (e) { v = null; }
    if (v) return v;
    if (performance.now() - t0 > ms) return null;
    await sleep(every);
  }
};
const g = game, pk = g.parkour, me = g.localPlayer, b = me.body, W = g.world;
const r2 = v => Math.round(v * 100) / 100;
const where = () => [r2(b.pos.x), r2(b.pos.y), r2(b.pos.z)];
const ICE = 56, BOUNCE = 57, STONE = 3, AIR = 0;
const stand = (x, z, yaw, pitch) => { b.pos.x = x; b.pos.y = Y; b.pos.z = z; b.vel.x = b.vel.y = b.vel.z = 0; b.onGround = true; me.yaw = yaw; me.pitch = pitch; };
const look = (x, y, z) => { const dx = x - b.pos.x, dz = z - b.pos.z, dy = y - (b.pos.y + 1.62); me.yaw = Math.atan2(-dx, -dz); me.pitch = Math.atan2(dy, Math.hypot(dx, dz)); };
async function tap(code, ms = 40) { await __input('keydown', code); await sleep(ms); await __input('keyup', code); }

check('parkour mode, the real module', g.launch.mode === 'parkour' && !!pk && !pk.isStub);
const CP = pk.course.checkpoints, P0 = CP[0], Y = P0.y;

// ---- a spot beside the start pad that touches no stone of the course: 18 x 14 cells
const SX = 18, SZ = 14;
const path = pk.course.path || [];
const clear = (x0, z0) => path.every(s => s.x1 + 2 < x0 || s.x0 - 2 > x0 + SX - 1 || s.z1 + 2 < z0 || s.z0 - 2 > z0 + SZ - 1)
  && Math.abs(x0 + SX / 2 - P0.x) + Math.abs(z0 + SZ / 2 - P0.z) > 6;
let X0 = null, Z0 = null;
for (const [dx, dz] of [[4, -7], [-4 - SX, -7], [-SX / 2, 4], [4, 2], [-4 - SX, 2], [4, -SZ - 4], [-SX / 2, -SZ - 8]]) {
  const x0 = Math.round(P0.x + dx), z0 = Math.round(P0.z + dz);
  if (x0 > 2 && z0 > 2 && x0 + SX < W.sx - 2 && z0 + SZ < W.sz - 2 && clear(x0, z0)) { X0 = x0; Z0 = z0; break; }
}
check('display: a clear spot beside the start pad', X0 !== null, { pad: [P0.x, P0.y, P0.z], at: [X0, Z0] });

// ---- build it: air above, a stone slab, then the ice floor, the castle and the ice lane
for (let x = X0; x < X0 + SX; x++) for (let z = Z0; z < Z0 + SZ; z++) {
  for (let y = Y; y < Y + 8; y++) W.set(x, y, z, AIR);
  W.set(x, Y - 1, z, STONE);
}
const iceFloor = { x0: X0 + 3, x1: X0 + 7, z0: Z0 + 2, z1: Z0 + 4 };          // 5 x 3
const castle = { x0: X0 + 11, x1: X0 + 13, z0: Z0 + 2, z1: Z0 + 4 };          // 3 x 3
const lane = { x0: X0 + 1, x1: X0 + 16, z0: Z0 + 9, z1: Z0 + 11 };            // 16 x 3
for (const [r, k] of [[iceFloor, ICE], [castle, BOUNCE], [lane, ICE]]) for (let x = r.x0; x <= r.x1; x++) for (let z = r.z0; z <= r.z1; z++) W.set(x, Y - 1, z, k);
// behind each floor, standing up so their sides show: an ice wall 3 wide and 2 high, a 2 x 2 castle block
for (let x = iceFloor.x0 + 1; x <= iceFloor.x0 + 3; x++) for (let y = Y; y < Y + 2; y++) W.set(x, y, Z0, ICE);
for (let x = castle.x0 + 1; x <= castle.x0 + 2; x++) for (let z = Z0; z <= Z0 + 1; z++) W.set(x, Y, z, BOUNCE);
check('display: the blocks are in the world', W.get(iceFloor.x0, Y - 1, iceFloor.z0) === ICE && W.get(castle.x1, Y - 1, castle.z1) === BOUNCE && W.get(lane.x1, Y - 1, lane.z0) === ICE);
await sleep(1500);                                         // the chunks re-mesh over a few frames

const mid = r => ({ x: (r.x0 + r.x1 + 1) / 2, z: (r.z0 + r.z1 + 1) / 2 });
const iceM = mid(iceFloor), casM = mid(castle);
// ---- the look: close up and from a few metres, at the parkour afternoon and at dusk
const afternoon = g.time.t;
for (const [when, t] of [['afternoon', afternoon], ['dusk', 0.665]]) {
  g.time.t = t;
  // close: standing at the near edge of each, looking down onto it
  stand(iceM.x, iceFloor.z1 + 1 + 0.9, 0, 0); look(iceM.x - 0.4, Y - 0.2, iceM.z);
  await sleep(500); await shot('ice-' + when + '-01-ice-close');
  stand(casM.x, castle.z1 + 1 + 0.9, 0, 0); look(casM.x, Y - 0.2, casM.z);
  await sleep(500); await shot('ice-' + when + '-02-castle-close');
  // a few metres off: both together, the stone slab and the island around
  stand((iceFloor.x0 + castle.x1 + 1) / 2, castle.z1 + 1 + 5.5, 0, 0); look((iceFloor.x0 + castle.x1 + 1) / 2, Y - 0.5, iceM.z);
  await sleep(500); await shot('ice-' + when + '-03-both-few-metres');
  // the side faces: from the slab beside the castle, low
  stand(castle.x1 + 1 + 3.5, casM.z + 2.5, 0, 0); look(iceFloor.x1, Y - 0.6, iceM.z);
  await sleep(500); await shot('ice-' + when + '-04-low-along');
}
g.time.t = afternoon;

// ---- real keys on the ice lane: W tapped twice and held, then let go, and the slide
{
  stand(lane.x0 + 0.6, mid(lane).z, -Math.PI / 2, -0.35);
  await sleep(300);
  await tap('KeyW', 40); await sleep(50);
  await __input('keydown', 'KeyW');
  const t0 = performance.now();
  await until(() => b.pos.x > lane.x0 + 9.5, 8000);
  const secs = (performance.now() - t0) / 1000, v0 = Math.hypot(b.vel.x, b.vel.z), sprinting = me.sprinting, iceRun = b.iceRun;
  await __input('keyup', 'KeyW');
  const x0 = b.pos.x;
  await sleep(200);
  await shot('ice-05-mid-slide');
  const stopped = await until(() => Math.hypot(b.vel.x, b.vel.z) < 0.02, 8000);
  const slid = b.pos.x - x0;
  check('slide: a real sprint on the ice (W tapped twice), faster than a sprint on stone, built up over seconds', sprinting && iceRun && v0 > g.config.player.sprint + 0.3 && secs > 1.2, { v: r2(v0), secsFor9m: r2(secs) });
  check('slide: let go of W and the ice carries you on, then stops', !!stopped && slid > 2.5 && b.onGround && b.pos.y === Y, { slid: r2(slid), at: where() });
}

// ---- a drop onto the castle from 3 blocks up, photographed at the top of the bounce
{
  stand(casM.x, casM.z, 0, -1.2);
  b.pos.y = Y + 3; b.onGround = false;
  await sleep(16);
  const bounced = await until(() => b.vel.y > 5 && b.pos.y < Y + 1.5, 3000, 4);
  let apex = 0;
  const near = await until(() => { apex = Math.max(apex, b.pos.y - Y); return b.vel.y < 2.5; }, 2000, 4);
  await shot('ice-06-castle-top-of-bounce');
  await until(() => { apex = Math.max(apex, b.pos.y - Y); return b.vel.y < 0; }, 2000, 4);
  check('castle: a drop from 3 blocks bounces you up again', !!bounced && !!near && apex > 2.0, { apex: r2(apex) });
  // it keeps bouncing until you hold Shift (a landing at 10.5 m/s springs again); Shift lands softly
  const more = await until(() => b.vel.y > 5 && b.pos.y < Y + 1, 3000, 4);
  await __input('keydown', 'ShiftLeft');
  const settled = await until(() => b.onGround && b.pos.y === Y, 4000);
  b.pos.y = Y + 3; b.onGround = false; b.vel.y = 0;
  await sleep(1200);
  check('castle: it bounces on, and holding Shift lands softly from the bounce and from a 3-block drop', !!more && !!settled && b.onGround && b.pos.y === Y, { at: where() });
  await __input('keyup', 'ShiftLeft');
}

return { pass: log.filter(l => l.startsWith('PASS')).length, fail: log.filter(l => l.startsWith('FAIL')).length, display: { X0, Z0, Y }, log };
