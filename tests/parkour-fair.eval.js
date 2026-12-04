// The winter fair's look (src/world/gen-parkour-fair.js), for
//   node tests/smoke.mjs --lane fair --port 8168 --relay --query 'mode=parkour&level=fair' --eval tests/parkour-fair.eval.js --out <dir>
// Into play, then a debug teleport to each checkpoint in turn (in order, so none counts as a fall), a shot of the
// way on from its pad as a player waking there sees it, and the frames per second there (requestAnimationFrame
// callbacks counted over 1.5 s). Then the whole fair from high up on the start side with the big wheel ahead,
// riding a wheel car near the top, the carousel turning, the jack lifting, a bounce in the castle's courtyard,
// and last the summit looking at the trophy. Returns what it saw: each checkpoint, its fps, where every shot was.
const g = game, pk = g.parkour, me = g.localPlayer, b = me.body, run = pk && pk.run, M = pk.movers;
const C = pk.course, CP = C.checkpoints, cx = g.world.sx / 2, cz = g.world.sz / 2;
const r1 = v => Math.round(v * 10) / 10;
const until = async (fn, ms = 3000, every = 50) => {
  const t0 = performance.now();
  for (;;) { if (fn()) return true; if (performance.now() - t0 > ms) return false; await sleep(every); }
};
const local = p => [r1(p.x - cx), r1(p.y), r1(p.z - cz)];
const yawTo = (x, z, tx, tz) => Math.atan2(-(tx - x), -(tz - z));
const fps = () => new Promise(res => { let n = 0; const t0 = performance.now(); (function f() { n++; if (performance.now() - t0 < 1500) requestAnimationFrame(f); else res(Math.round(n / 1.5)); })(); });
// hold the body still in the air for a shot (it would fall otherwise), until the frame settles
async function hover(x, y, z, yaw, pitch, ms = 1600) {
  const t0 = performance.now();
  while (performance.now() - t0 < ms) {
    b.pos.x = x; b.pos.y = y; b.pos.z = z; b.vel.x = b.vel.y = b.vel.z = 0;
    me.yaw = yaw; me.pitch = pitch;
    await sleep(16);
  }
}
const boxOf = id => M.boxOf(id);
const phaseOf = id => M.phase(id);

if (g.mode !== 'play' && g.debugPlay) g.debugPlay();
await until(() => g.mode === 'play', 3000);
const seen = {
  level: g.config.parkour && g.config.parkour.level, stub: !!pk.isStub, mode: g.mode, sections: C.sections.map(s => s.name),
  genMs: g.world.genInfo && g.world.genInfo.ms, stones: C.path.length, movers: (C.movers || []).length,
  climb: C.path[C.path.length - 1].top - C.path[0].top, fps: {}, shots: [],
};

// the moments that belong to a section are taken while its checkpoint is the current one (a look from lower down
// would count as a fall from a later one)
const extras = {
  // a bounce in the castle's courtyard: dropped onto the cushions, a shot near the top of the bounce
  async 3() {
    const x = cx + 28.5, z = cz - 20.5;
    b.pos.x = x; b.pos.y = 37; b.pos.z = z; b.vel.x = b.vel.y = b.vel.z = 0; b.onGround = false;
    me.yaw = yawTo(x, z, cx + 33, cz - 26); me.pitch = -0.15;
    const bounced = await until(() => b.vel.y > 5, 3000, 5);
    await until(() => b.vel.y < 1, 1500, 5);
    await shot('fair-castle-bounce');
    seen.shots.push({ name: 'fair-castle-bounce', bounced, at: local(b.pos) });
  },
  // the jack lift punching up (its own time 2.4 to 2.65 is the punch, then it stays up)
  async 5() {
    const lift = boxOf('lift'), lx = (lift.x0 + lift.x1) / 2, lz = (lift.z0 + lift.z1) / 2, x = lx + 5, z = lz + 6;
    await hover(x, 41, z, yawTo(x, z, lx, lz), -0.15, 300);
    await until(() => phaseOf('lift') > 2.7 && phaseOf('lift') < 3.2, 6000, 10);
    await hover(x, 41, z, yawTo(x, z, lx, lz), -0.15, 150);
    await shot('fair-jack-up');
    seen.shots.push({ name: 'fair-jack-up', phase: r1(phaseOf('lift')) });
  },
  // the carousel turning, two moments apart, from outside its canopy
  async 6() {
    const ox = cx - 18, oz = cz - 17, x = ox + 10, z = oz + 7, y = 43.5;
    await hover(x, y, z, yawTo(x, z, ox, oz), -0.1, 1200);
    await shot('fair-carousel-a');
    await hover(x, y, z, yawTo(x, z, ox, oz), -0.1, 900);
    await shot('fair-carousel-b');
    seen.shots.push({ name: 'fair-carousel', at: local({ x, y, z }) });
  },
  // riding a wheel car: the car a quarter of the way round (half way up the rising side), the body on it, looking
  // out over the fair as a rider would; then on round to the top, looking at the bridge to the trophy
  async 9() {
    let best = null;
    for (const m of M.movers) if (/^car-\d$/.test(m.id)) { const u = phaseOf(m.id), d = Math.abs(u - 9.5); if (!best || d < best.d) best = { id: m.id, d }; }
    const ride = async () => { const q = boxOf(best.id); b.pos.x = (q.x0 + q.x1) / 2; b.pos.y = q.y1; b.pos.z = (q.z0 + q.z1) / 2; b.vel.x = b.vel.y = b.vel.z = 0; b.onGround = true; };
    await ride();
    me.yaw = yawTo(b.pos.x, b.pos.z, cx - 2, cz + 6); me.pitch = -0.3;
    await sleep(1200);
    await shot('fair-wheel-ride');
    const q2 = boxOf(best.id);
    seen.shots.push({ name: 'fair-wheel-ride', car: best.id, phase: r1(phaseOf(best.id)), at: local(b.pos), onCar: Math.abs(b.pos.y - q2.y1) < 0.1 });
    await until(() => phaseOf(best.id) > 15.6, 9000, 50);
    me.yaw = yawTo(b.pos.x, b.pos.z, cx + 15, cz - 32); me.pitch = -0.15;
    await sleep(300);
    await shot('fair-wheel-top');
    seen.shots.push({ name: 'fair-wheel-top', at: local(b.pos), onCar: Math.abs(b.pos.y - boxOf(best.id).y1) < 0.1 });
  },
};

for (let n = 1; n <= CP.length; n++) {
  pk.teleport(n);
  const got = await until(() => run.checkpoint === n, 2500);
  await sleep(1200);
  await shot('fair-cp' + n);
  seen.fps['cp' + n] = await fps();
  seen.shots.push({ name: 'fair-cp' + n, counted: got, at: local(b.pos), checkpoint: run.checkpoint, falling: run.falling });
  if (extras[n]) await extras[n]();
}

// the whole fair from high over the start, the big wheel ahead on its hill; and from the east and the west
{
  const views = [
    ['fair-overview', cx + 2, 66, cz + 62, yawTo(cx + 2, cz + 62, cx, cz - 20), -0.36],
    ['fair-overview-east', cx + 62, 60, cz + 20, yawTo(cx + 62, cz + 20, cx - 4, cz - 14), -0.3],
    ['fair-overview-west', cx - 60, 58, cz + 10, yawTo(cx - 60, cz + 10, cx + 4, cz - 16), -0.28],
    ['fair-overview-low', cx + 6, 30, cz + 50, yawTo(cx + 6, cz + 50, cx, cz - 30), -0.02],
  ];
  for (const [name, x, y, z, yaw, pitch] of views) {
    await hover(x, y, z, yaw, pitch);
    await shot(name);
    seen.fps[name] = await fps();
    seen.shots.push({ name, at: local({ x, y, z }) });
  }
}

// the summit last: from off the bridge's end, looking at the trophy on its tower
{
  const t = C.trophy, s = C.path[C.path.length - 1], x = t.x - 6, z = t.z + 0.3;
  await hover(x, s.top, z, yawTo(x, z, t.x, t.z), -0.12, 1400);
  await shot('fair-summit');
  seen.shots.push({ name: 'fair-summit', at: local(b.pos), state: run.state });
}

return seen;
