// Smoke eval for the creatures in the real page (body of an async function: game, sleep, shot).
//   node tests/smoke.mjs --lane E24 --port 8414 --out /private/tmp/claude-501/gallery-E24/shots --eval tests/entities-sync.eval.js
// Phase 4 (lane E2) first: the spider's crouch and leap, the blot's swell and burst, the horde, and what
// entities.update costs with a horde of 14 and with 40 monsters. Then phase 2 (lane V2): naming a sheep,
// snapshots, puppets and remote players. The mirror comes last, because it turns this page's own creatures off.
// Each half reports its own failure (out.phase4.failed, out.failed) so one never hides the other's numbers.
const { BLOCK, BLOCKS } = await import('/src/world/blocks.js');
const { TYPES } = await import('/src/entities/types.js');
const out = {};
const until = async (fn, ms = 10000, every = 50) => {
  const t0 = performance.now();
  for (;;) {
    let v = null;
    try { v = fn(); } catch (e) { v = null; }
    if (v) return v;
    if (performance.now() - t0 > ms) return null;
    await sleep(every);
  }
};
// Story mode starts in the office: go to free play after the ending, where the island is the whole game.
if (game.layer === 'office' && game.story && game.story.debug && game.story.debug.goto) {
  game.story.debug.goto(6);
  out.island = !!(await until(() => game.layer === 'game' && (!game.cinema || !game.cinema.active), 15000, 100));
  if (game.mode !== 'play' && game.debugPlay) game.debugPlay();
  await sleep(500);
}
const E = game.entities, R = game.renderer, me = game.localPlayer, cam = R.camera, eye = game.config.player.eye, W = game.world;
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

// ---------------------------------------------------------------- phase 4: the spider, the blot, the horde
try {
  const P4 = out.phase4 = {};
  const KINDS = ['zombie', 'skeleton', 'spider', 'blot'];
  const monsters = () => E.list.filter(e => TYPES[e.type].kind === 'monster' && !e.dying && !e.gone && e.state !== 'dissolve');
  const pin = () => { game.time.speed = 0; game.time.t = 0.8; };                  // deep night, held
  if (R.setColorLevel) R.setColorLevel(1, { instant: true });
  const r2 = v => Math.round(v * 100) / 100;
  // The world is new on every boot, and a spider will not leap at someone far above or below it: stand the
  // player at one end of the nearest strip of level open ground, three cells wide and ten long, looking along
  // it, and a block clear of the desk left in the meadow (nothing leaps through its chair).
  const strip = (() => {
    const desk = (x, z) => (W.boxes || []).some(q => x + 2 > q.x0 && x - 1 < q.x1 && z + 2 > q.z0 && z - 1 < q.z1);
    const level = (x, z, y) => { if (W.topY(x, z) !== y || desk(x, z)) return false; const b = BLOCKS[W.get(x, y, z)]; return b.solid && b.sound !== 'leaf'; };
    const cx = Math.floor(sp.x), cz = Math.floor(sp.z), cells = [];
    for (let dz = -48; dz <= 48; dz++) for (let dx = -48; dx <= 48; dx++) cells.push([Math.hypot(dx, dz), cx + dx, cz + dz]);
    cells.sort((a, b) => a[0] - b[0]);
    for (const [, x, z] of cells) {
      const y = W.topY(x, z);
      if (y < 1 || !level(x, z, y)) continue;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        let ok = true;
        for (let i = -1; i <= 8 && ok; i++) for (let j = -1; j <= 1 && ok; j++) ok = level(x + dx * i - dz * j, z + dz * i + dx * j, y);
        if (ok) return { x: x + 0.5, y: y + 1, z: z + 0.5, ax: dx, az: dz };
      }
    }
    return null;
  })();
  const stand = strip || { x: spot.x, y: ground(spot.x, spot.z), z: spot.z, ax: fx, az: fz };
  P4.levelStrip = !!strip;
  Object.assign(me.body.pos, { x: stand.x, y: stand.y, z: stand.z });
  me.yaw = Math.atan2(-stand.ax, -stand.az); me.pitch = -0.2;
  await settle();
  const at = ahead => { const x = stand.x + stand.ax * ahead, z = stand.z + stand.az * ahead; return [x, ground(x, z), z]; };
  // Turn the player toward where most of the monsters are, so a screenshot and a frame count have them in view.
  const inView = yaw => monsters().filter(e => { const dx = e.body.pos.x - me.body.pos.x, dz = e.body.pos.z - me.body.pos.z, d = Math.hypot(dx, dz) || 1; return (-Math.sin(yaw) * dx - Math.cos(yaw) * dz) / d > 0.67; }).length;
  const faceMost = () => {
    let best = me.yaw, n = -1;
    for (let k = 0; k < 24; k++) { const yaw = (k / 24) * Math.PI * 2 - Math.PI, c = inView(yaw); if (c > n) { n = c; best = yaw; } }
    me.yaw = best; me.pitch = -0.3;
    return n;
  };
  const seen = [];
  const offs = ['entity:burst', 'entity:died', 'entity:spawned', 'player:damaged'].map(k => game.bus.on(k, e => seen.push([k, e])));
  const of = k => seen.filter(([name]) => name === k).map(([, e]) => e);
  let edits = 0;
  const offEdits = W.addListener(() => { edits++; });
  const mem = R.memory, erased = [];
  const realErase = mem && typeof mem.erase === 'function' ? mem.erase : null;
  if (realErase) mem.erase = (x, z, r) => { erased.push([r2(x), r2(z), r]); return realErase.call(mem, x, z, r); };
  // the ordinary paper puff of a death: a burst must not throw one into its ink
  const parts = E.view && E.view.particles, realPuff = parts && parts.puff;
  let puffs = 0;
  if (realPuff) parts.puff = (...a) => { puffs++; return realPuff.apply(parts, a); };
  // keep the player on their feet through all of it (this eval is about the creatures)
  let healing = true;
  (function heal() { if (!healing) return; if (!me.dead) me.health = me.maxHealth; requestAnimationFrame(heal); })();

  // a horde of nothing keeps the ordinary night's monsters away while two are looked at alone
  pin();
  E.horde({ types: [], alive: 0, around: { x: stand.x, z: stand.z }, ring: [9, 20] });
  for (const e of monsters()) E.remove(e.id);
  P4.types = Object.fromEntries(['spider', 'blot'].map(k => [k, { kind: TYPES[k].kind, hp: TYPES[k].hp, hw: TYPES[k].hw, h: TYPES[k].h, chase: TYPES[k].chase, call: TYPES[k].call || null }]));
  P4.drawn = Object.fromEntries(KINDS.map(k => [k, !!(E.view && E.view.batches && E.view.batches[k])]));
  P4.memoryErase = !!realErase;

  // the spider: five blocks ahead, it crouches for half a second and leaps. A watcher writes down each change
  // on the game's own clock, frame by frame, because the two screenshots hold the page for a moment each.
  {
    const sp = E.spawn('spider', ...at(5)), log = { top: 0 };
    let was = sp.state, watching = true;
    (async () => {
      while (watching) {
        const st = sp.state, c = game.clock(), p = sp.body.pos;
        if (st === 'crouch' && was !== 'crouch' && !log.from) { log.crouchAt = c; log.from = { x: p.x, y: p.y, z: p.z }; }
        if (st === 'leap' && was !== 'leap' && !log.leapAt) log.leapAt = c;
        if (st === 'leap' && log.from) log.top = Math.max(log.top, p.y - Math.max(log.from.y, me.body.pos.y));
        if (st !== 'leap' && was === 'leap' && !log.landAt) { log.landAt = c; log.landed = { x: p.x, z: p.z }; }
        was = st;
        await new Promise(r => requestAnimationFrame(r));
      }
    })();
    await until(() => sp.state === 'crouch', 4000, 8);
    await sleep(300);
    const leapMid = sp.leap;
    await shot('e2-spider-crouch');
    await until(() => sp.state === 'leap', 3000, 8);
    await sleep(100);
    await shot('e2-spider-leap');
    await until(() => log.landAt, 3000, 8);
    await sleep(60);
    const hit = of('player:damaged').filter(d => d.source && d.source.type === 'spider');
    await sleep(500);
    watching = false;
    const m = me.body.pos, flat = (u, v) => r2(Math.hypot(u.x - v.x, u.z - v.z));
    P4.spider = {
      leapMidCrouch: r2(leapMid), crouchSeconds: log.leapAt != null ? r2(log.leapAt - log.crouchAt) : null, flightSeconds: log.landAt != null ? r2(log.landAt - log.leapAt) : null,
      from: log.from ? flat(log.from, m) : null, playerAbove: log.from ? r2(m.y - log.from.y) : null,
      leapt: log.landed ? flat(log.landed, log.from) : null, clearedBy: r2(log.top),
      landedFromPlayer: log.landed ? flat(log.landed, m) : null,
      hits: hit.map(d => d.amount), leapAfter: r2(sp.leap), stateAfter: sp.state,
    };
    E.remove(sp.id);
  }

  // the blot: two blocks ahead, it swells for a second and a half and bursts
  {
    seen.length = 0; edits = 0; erased.length = 0; puffs = 0;
    const b = E.spawn('blot', ...at(2.2)), t0 = performance.now(), bx = b.body.pos.x, bz = b.body.pos.z;
    await until(() => b.swell > 0.75, 4000, 8);
    await shot('e2-blot-swell');
    await until(() => of('entity:burst').length > 0, 4000, 4);
    const tBurst = performance.now();
    await sleep(90);
    await shot('e2-blot-burst');
    await sleep(400);
    const died = of('entity:died')[0], hurt = of('player:damaged')[0];
    P4.blot = {
      swellMs: Math.round(tBurst - t0), moved: r2(Math.hypot(b.body.pos.x - bx, b.body.pos.z - bz)),
      order: seen.map(([k]) => k).filter(k => k !== 'entity:spawned'),
      burstAt: of('entity:burst').map(e => [r2(e.x), r2(e.y - ground(e.x, e.z)), r2(e.z)]),
      damage: hurt && hurt.amount, pushed: hurt && hurt.source && hurt.source.dir && r2(Math.hypot(hurt.source.dir.x, hurt.source.dir.z)),
      diedBy: died ? died.by : 'no death', diedType: died && died.type, blocksChanged: edits, erased: erased.slice(), paperPuffs: puffs, gone: !E.get(b.id),
    };
    // hit one while it swells: back to nothing, and two hits of the wooden sword's weight beat it
    const b2 = E.spawn('blot', ...at(2.2));
    await until(() => b2.swell > 0.4, 3000, 8);
    const before = b2.swell, sword = game.items.damageOf('wood_sword');
    E.damage(b2.id, sword, { by: me.id, dir: { x: stand.ax, z: stand.az } });
    const after = b2.swell;
    await sleep(250);
    const back = (b2.body.pos.x - stand.x) * stand.ax + (b2.body.pos.z - stand.z) * stand.az;
    seen.length = 0; puffs = 0;
    E.damage(b2.id, sword, { by: me.id, dir: { x: stand.ax, z: stand.az } });
    P4.blotHit = { sword, swellBefore: r2(before), swellAfter: after, knockedTo: r2(back), secondHit: of('entity:died').map(d => [d.type, d.by === me.id]), burst: of('entity:burst').length, paperPuffs: puffs };
    await sleep(400);
  }

  // the horde: fourteen, two hits each, in the ring round this spot and out of view, never in the light
  {
    seen.length = 0;
    const around = { x: stand.x, z: stand.z }, placed = [];
    const offSpawn = game.bus.on('entity:spawned', ev => {
      const e = E.get(ev.id);
      if (!e || TYPES[e.type].kind !== 'monster') return;
      const p = e.body.pos, dx = p.x - me.body.pos.x, dz = p.z - me.body.pos.z, d = Math.hypot(dx, dz) || 1;
      const cx = Math.floor(p.x), cy = Math.floor(p.y), cz = Math.floor(p.z);
      placed.push({
        ring: Math.hypot(p.x - around.x, p.z - around.z), light: game.light.getBlock(cx, cy, cz), unseen: (-Math.sin(me.yaw) * dx - Math.cos(me.yaw) * dz) / d < 0.5,
        fromPlayer: d, onGround: p.y === cy && BLOCKS[W.get(cx, cy - 1, cz)].solid && !BLOCKS[W.get(cx, cy, cz)].solid,
      });
    });
    const t0 = performance.now();
    P4.hordeSet = E.horde({ types: KINDS, alive: 14, around, ring: [9, 20], twoHits: true });
    await until(() => monsters().length >= 14, 15000, 30);
    const filledMs = Math.round(performance.now() - t0), first = monsters();
    const measure = async ms => {
      const ts = [], t1 = performance.now();
      let frames = 0, most = 0;
      while (performance.now() - t1 < ms) { await new Promise(r => requestAnimationFrame(r)); frames++; pin(); ts.push(E.stats.last); most = Math.max(most, monsters().length); }
      ts.sort((a, b) => a - b);
      return {
        fps: r2(frames / ((performance.now() - t1) / 1000)), updateMsMean: r2(ts.reduce((a, b) => a + b, 0) / ts.length), updateMsP95: r2(ts[Math.floor(ts.length * 0.95)]),
        updateMsMax: r2(ts[ts.length - 1]), monsters: monsters().length, most, entities: E.list.length, inViewAtEnd: inView(me.yaw),
      };
    };
    const h14 = { kinds: Object.fromEntries(KINDS.map(k => [k, first.filter(e => e.type === k).length])), health: [...new Set(first.map(e => e.health))], filledMs };
    await sleep(2500);                 // let them come in
    h14.inViewAtStart = faceMost();
    await sleep(400);
    await shot('e2-horde-14');
    Object.assign(h14, await measure(4000));
    h14.placed = {
      n: placed.length, ringMin: r2(Math.min(...placed.map(p => p.ring))), ringMax: r2(Math.max(...placed.map(p => p.ring))),
      lightMax: Math.max(...placed.map(p => p.light)), unseen: placed.filter(p => p.unseen).length, onGround: placed.filter(p => p.onGround).length,
      nearestToPlayer: r2(Math.min(...placed.map(p => p.fromPlayer))),
    };
    P4.horde14 = h14;
    // two hits each, and each kill is the player's
    const kills = {};
    for (const k of KINDS) {
      const e = monsters().find(m => m.type === k && m.health === 2 * game.items.damageOf('wood_sword'));
      if (!e) { kills[k] = 'none at full health'; continue; }
      seen.length = 0;
      let hits = 0;
      while (!e.dying && !e.gone && hits < 9) { E.damage(e.id, game.items.damageOf('wood_sword'), { by: me.id, dir: { x: stand.ax, z: stand.az } }); hits++; }
      kills[k] = { hits, by: of('entity:died').filter(d => d.id === e.id).map(d => d.by === me.id) };
    }
    P4.twoHits = kills;
    // a full tally: the story asks again without that kind, and it stops coming
    placed.length = 0;
    E.horde({ types: ['spider', 'blot'], alive: 14, around, ring: [9, 20], twoHits: true });
    const cameAfter = [];
    const offKinds = game.bus.on('entity:spawned', ev => { if (TYPES[ev.type].kind === 'monster') cameAfter.push(ev.type); });
    for (const e of monsters().filter(m => m.type === 'zombie' || m.type === 'skeleton')) E.remove(e.id);
    await until(() => monsters().length >= 14, 8000, 30);
    offKinds();
    P4.dropped = { came: [...new Set(cameAfter)].sort(), count: cameAfter.length, alive: monsters().length };
    // stop: no one new comes
    P4.hordeStopped = E.horde(null);
    E.horde({ types: [], alive: 0, around, ring: [9, 20] });      // (and keep the ordinary night out of the next count)
    offSpawn();

    // forty at once: what entities.update costs with every kind awake around the player
    for (const e of monsters()) E.remove(e.id);
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2, r = 7 + (i % 5) * 2.2, x = Math.floor(stand.x + Math.cos(a) * r) + 0.5, z = Math.floor(stand.z + Math.sin(a) * r) + 0.5;
      E.spawn(KINDS[i % 4], x, ground(x, z), z);
    }
    await sleep(1500);
    const fortyInView = faceMost();
    await sleep(400);
    await shot('e2-forty');
    P4.forty = { inViewAtStart: fortyInView, ...(await measure(4000)) };
    E.horde(null);
    me.yaw = Math.atan2(-stand.ax, -stand.az); me.pitch = -0.2;
  }

  // the sun comes up: whatever is left dissolves, and nobody's tally moves
  seen.length = 0;
  const left = monsters().length;
  game.time.t = 0.3;
  await sleep(700);
  await shot('e2-dawn');
  const gone = await until(() => E.list.every(e => TYPES[e.type].kind !== 'monster'), 8000, 50);
  P4.dawn = { left, allGone: !!gone, deaths: of('entity:died').length };

  healing = false;
  for (const off of offs) off();
  offEdits();
  if (realErase) mem.erase = realErase;
  if (realPuff) parts.puff = realPuff;
  me.health = me.maxHealth;
} catch (err) {
  out.phase4 = { ...(out.phase4 || {}), failed: String((err && err.stack) || err) };
  try { E.horde(null); } catch (e) { /* nothing more to stop */ }
}
game.time.speed = 0;
game.time.t = 0.3;
if (R.setColorLevel) R.setColorLevel(1, { instant: true });
Object.assign(me.body.pos, { x: spot.x, y: ground(spot.x, spot.z), z: spot.z });
me.yaw = spot.yaw; me.pitch = -0.2;
await settle();

// ---------------------------------------------------------------- phase 2: naming, friends, the mirror
try {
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
} catch (err) {
  out.failed = String((err && err.stack) || err);
}

game.controller.update = keep.ctrl;
if (keep.inter) game.interaction.update = keep.inter;
game.time.speed = keep.speed;
return out;
