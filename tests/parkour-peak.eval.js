// The snowy peak's look (src/world/gen-parkour-peak.js), for
//   node tests/smoke.mjs --lane peak --port 8163 --relay --query 'mode=parkour&level=peak' --eval tests/parkour-peak.eval.js --out <dir>
// Into play, then a debug teleport to each checkpoint in turn (in order, so none counts as a fall) and a shot of
// the way on from its pad, as a player waking there sees it; then the whole mountain from far off (south-east
// and west), a look along the ridge and down the chimney, and last the summit looking at the trophy (touching
// it may finish the climb). Returns what it saw: the level, each checkpoint and where every shot was taken.
const g = game, pk = g.parkour, me = g.localPlayer, b = me.body, run = pk && pk.run;
const C = pk.course, CP = C.checkpoints, cx = g.world.sx / 2, cz = g.world.sz / 2;
const r1 = v => Math.round(v * 10) / 10;
const until = async (fn, ms = 3000, every = 50) => {
  const t0 = performance.now();
  for (;;) { if (fn()) return true; if (performance.now() - t0 > ms) return false; await sleep(every); }
};
const local = p => [r1(p.x - cx), r1(p.y), r1(p.z - cz)];
const yawTo = (x, z, tx, tz) => Math.atan2(-(tx - x), -(tz - z));
// hold the body still in the air for a shot (it would fall otherwise), until the frame settles
async function hover(x, y, z, yaw, pitch, ms = 1600) {
  const t0 = performance.now();
  while (performance.now() - t0 < ms) {
    b.pos.x = x; b.pos.y = y; b.pos.z = z; b.vel.x = b.vel.y = b.vel.z = 0;
    me.yaw = yaw; me.pitch = pitch;
    await sleep(16);
  }
}

if (g.mode !== 'play' && g.debugPlay) g.debugPlay();
await until(() => g.mode === 'play', 3000);
const seen = {
  level: g.config.parkour && g.config.parkour.level, stub: !!pk.isStub, mode: g.mode, sections: C.sections.map(s => s.name),
  genMs: g.world.genInfo && g.world.genInfo.ms, trees: g.world.genInfo && g.world.genInfo.trees, stones: C.path.length,
  climb: C.path[C.path.length - 1].top - C.path[0].top, shots: [],
};

for (let n = 1; n <= CP.length; n++) {
  pk.teleport(n);
  const got = await until(() => run.checkpoint === n, 2500);
  await sleep(1200);
  await shot('peak-cp' + n);
  seen.shots.push({ name: 'peak-cp' + n, counted: got, at: local(b.pos), checkpoint: run.checkpoint, falling: run.falling });
}

// The whole mountain from far off: from the south-east over the wood (the course climbs the south face), and
// from the west. Then along the ridge from above the chimney, and down into the chimney.
{
  const peak = { x: cx - 15, z: cz - 12 };
  const views = [
    ['peak-overview', cx + 40, 62, cz + 62, yawTo(cx + 40, cz + 62, cx - 2, cz - 2), -0.32],
    ['peak-overview-west', cx - 62, 58, cz + 30, yawTo(cx - 62, cz + 30, cx, cz - 4), -0.22],
    ['peak-overview-north', cx + 10, 66, cz - 66, yawTo(cx + 10, cz - 66, cx, cz - 6), -0.28],
    ['peak-ridge', cx + 22, 64, cz - 16, yawTo(cx + 22, cz - 16, peak.x, peak.z), -0.3],
    ['peak-chimney', cx + 16.5, 70, cz + 8, yawTo(cx + 16.5, cz + 8, cx + 16.5, cz - 4), -1.0],
  ];
  for (const [name, x, y, z, yaw, pitch] of views) {
    await hover(x, y, z, yaw, pitch);
    await shot(name);
    seen.shots.push({ name, at: local({ x, y, z }) });
  }
}

// the summit, last: from just off the corner of its small flat top, at a standing eye's height, looking at the
// trophy with the cairn behind it (on the summit itself the trophy is too close for a picture)
{
  const t = C.trophy, x = t.x + 4.2, z = t.z + 3.4, s = C.path[C.path.length - 1];
  await hover(x, s.top, z, yawTo(x, z, t.x, t.z), -0.12, 1400);
  await shot('peak-summit');
  seen.shots.push({ name: 'peak-summit', at: local(b.pos), state: run.state });
}

return seen;
