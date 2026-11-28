// End-to-end playthrough for `node tests/smoke.mjs --eval tests/e2e.eval.js --out <dir>`.
// Drives the real input state (held mouse buttons, aim) and the real authority, UI and mob code through
// the first ten minutes of a new player: tree -> planks -> pickaxe -> stone -> coal -> torch -> sign -> night -> death.
// Story mode boots into the office (docs/STORY.md); this survival loop runs in free play after the ending
// (story.debug.goto(6)): the island, the desk in the meadow, the whole game. The whole story itself is
// tests/e2e-story2.eval.js.
const log = [];
const p = game.localPlayer, W = game.world;
const home = { ...W.spawn };                     // the yard, before free play moves the wake-up spot to the meadow
const B = id => (W.get ? W.get : null);
void B;
const keyAt = (x, y, z) => { const id = W.get(x, y, z); return id; };
const blockKey = id => (game.items.itemOfBlock ? game.items.itemOfBlock(id) : String(id));
const idOf = key => game.items.blockOf(key);
const free = (x, y, z) => { const b = W.get(x, y, z); return b === 0 || blockKey(b) === 'tall_grass' || /flower/.test(blockKey(b) || ''); };
const solid = (x, y, z) => { const b = W.get(x, y, z); return b !== 0 && !['water', 'tall_grass'].includes(blockKey(b)) && !/flower|torch|lantern|sign/.test(blockKey(b) || ''); };

function aim(tx, ty, tz) {
  const ex = p.body.pos.x, ey = p.body.pos.y + game.config.player.eye, ez = p.body.pos.z;
  const dx = tx - ex, dy = ty - ey, dz = tz - ez;
  p.yaw = Math.atan2(-dx, -dz); p.pitch = Math.atan2(dy, Math.hypot(dx, dz));
}
// Stand where the crosshair really lands on block t (the island is random each run: from the first spot that
// fits, another block can be in the way and holding left click mines that one instead).
async function standToHit(t) {
  for (const r of [2, 1, 3]) for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, -r], [r, -r], [-r, r]]) {
    for (const dy of [0, -1, 1, -2, 2]) {
      const x = t.x + dx, z = t.z + dz, y = t.y + dy;
      if (!(solid(x, y - 1, z) && free(x, y, z) && free(x, y + 1, z))) continue;
      p.body.pos.x = x + 0.5; p.body.pos.y = y; p.body.pos.z = z + 0.5; p.body.vel.x = p.body.vel.y = p.body.vel.z = 0;
      aim(t.x + 0.5, t.y + 0.5, t.z + 0.5);
      await sleep(70);
      const tg = game.interaction.target;
      if (tg && tg.kind === 'block' && tg.x === t.x && tg.y === t.y && tg.z === t.z) return true;
    }
  }
  return false;
}
function nearest(pred, radius = 48) {
  const s = home; let best = null;
  for (let y = 4; y < W.sy - 1; y++) for (let z = Math.max(0, Math.floor(s.z - radius)); z < Math.min(W.sz, s.z + radius); z++) for (let x = Math.max(0, Math.floor(s.x - radius)); x < Math.min(W.sx, s.x + radius); x++) {
    if (!pred(x, y, z)) continue;
    const d = Math.hypot(x - s.x, z - s.z);
    if (!best || d < best.d) best = { x, y, z, d };
  }
  return best;
}
async function holdBreak(t, maxMs) {
  aim(t.x + 0.5, t.y + 0.5, t.z + 0.5);
  await sleep(120);
  const before = W.get(t.x, t.y, t.z), t0 = performance.now();
  game.input.buttons.left = true;
  while (W.get(t.x, t.y, t.z) === before && performance.now() - t0 < maxMs) { aim(t.x + 0.5, t.y + 0.5, t.z + 0.5); await sleep(50); }
  game.input.buttons.left = false;
  return { broke: W.get(t.x, t.y, t.z) !== before, ms: Math.round(performance.now() - t0) };
}
const has = k => p.unlocked.has(k);
const check = (name, ok, extra) => log.push((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' ' + JSON.stringify(extra) : ''));
const replay = () => { if (game.mode !== 'play') game.debugPlay(); };

// 0. free play: the game layer, on your feet beside the meadow desk
{
  const st = game.story;
  check('story mode boots into the office', game.layer === 'office', { layer: game.layer });
  if (st && st.debug && st.debug.goto) st.debug.goto(6); else game.layer = 'game';
  const t0 = performance.now();
  while ((game.layer !== 'game' || (game.cinema && game.cinema.active)) && performance.now() - t0 < 10000) await sleep(100);
  replay(); await sleep(300);
  check('free play: the game layer, standing, controls on', game.layer === 'game' && game.mode === 'play' && game.input.enabled && !(game.cinema && game.cinema.drivesCamera),
    { layer: game.layer, mode: game.mode, story: st && st.state && { chapter: st.state.chapter, done: st.state.done } });
}

// 1. a tree
const logT = nearest((x, y, z) => blockKey(W.get(x, y, z)) === 'oak_log' && solid(x, y - 1, z));
check('found an oak trunk near spawn', !!logT, logT);
if (logT && await standToHit(logT)) {
  await sleep(300);
  const r = await holdBreak(logT, 6000);
  check('broke the log by holding left click', r.broke, r);
  check('remembered oak_log and it is in the satchel', has('oak_log') && p.inventory.has('oak_log'));
  await shot('e2e-01-after-log');
}

// 2. craft planks from the Remembered tab (through the authority, as the Craft button does)
game.openInventory('remembered'); await sleep(500); await shot('e2e-02-remembered-tab');
check('oak planks craftable', game.memories.state(p, 'oak_planks') === 'craftable');
game.authority.craft(p.id, 'oak_planks'); await sleep(400);
check('woodworking remembered (wooden pickaxe, sign, stick)', has('wood_pickaxe') && has('sign') && has('stick'));
await shot('e2e-03-crafted-planks');
game.closeOverlay(); await sleep(900); replay(); await sleep(200);

// 3. wooden pickaxe -> stone
game.authority.setSlot(p.id, 0, 'wood_pickaxe'); game.authority.selectSlot(p.id, 0); await sleep(300);
const stoneT = nearest((x, y, z) => blockKey(W.get(x, y, z)) === 'stone' && free(x, y + 1, z) && y > W.sea);
check('found exposed stone near spawn', !!stoneT, stoneT);
if (stoneT && await standToHit(stoneT)) {
  await sleep(300);
  const r = await holdBreak(stoneT, 4000);
  check('mined stone with a wooden pickaxe in about a second', r.broke && r.ms < 2500, r);
  check('stoneworking remembered', has('cobblestone') && has('stone_pickaxe') && has('furnace'));
  await shot('e2e-04-after-stone');
}

// 4. coal from a boulder -> torch
const coalT = nearest((x, y, z) => blockKey(W.get(x, y, z)) === 'coal_ore' && (free(x + 1, y, z) || free(x - 1, y, z) || free(x, y + 1, z) || free(x, y, z + 1) || free(x, y, z - 1)) && y > W.sea - 2, 40);
check('found visible coal near spawn', !!coalT, coalT);
if (coalT && await standToHit(coalT)) {
  await sleep(300);
  const r = await holdBreak(coalT, 5000);
  check('mined coal', r.broke && has('coal'), r);
  check('torch craftable', game.memories.state(p, 'torch') === 'craftable');
  game.authority.craft(p.id, 'torch');
  check('torch remembered', has('torch'));
}

// 5. place a sign and write on it (real right click, real editor)
game.authority.setSlot(p.id, 1, 'sign'); game.authority.selectSlot(p.id, 1); await sleep(300);
// an open patch of ground at the player's level, 2-3 blocks away (the world is random per run), with the
// crosshair on its top face: on a slope the ray can meet another block first, so wait for the real target
async function groundNearby() {
  const fy = Math.floor(p.body.pos.y);
  for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2], [3, 0], [0, 3], [-3, 0], [0, -3], [2, 2], [-2, -2]]) {
    const x = Math.floor(p.body.pos.x) + dx, z = Math.floor(p.body.pos.z) + dz;
    if (!(W.topY(x, z) === fy - 1 && W.get(x, fy, z) === 0 && W.get(x, fy + 1, z) === 0)) continue;
    aim(x + 0.5, fy, z + 0.5);
    for (let i = 0; i < 12; i++) {
      await sleep(50);
      const t = game.interaction.target;
      if (t && t.kind === 'block' && t.x === x && t.y === fy - 1 && t.z === z && t.py === fy) return { x, z };
    }
  }
  return null;
}
let ground = await groundNearby();
if (!ground) {
  // mining can leave you on a slope with no level cell around: step over to the nearest flat strip of three
  const flat = nearest((x, y, z) => y === W.topY(x, z) && [0, 1, 2].every(k => W.topY(x + k, z) === y && solid(x + k, y, z) && W.get(x + k, y + 1, z) === 0 && W.get(x + k, y + 2, z) === 0), 40);
  if (flat) { p.body.pos.x = flat.x + 0.5; p.body.pos.y = flat.y + 1; p.body.pos.z = flat.z + 0.5; p.body.vel.x = p.body.vel.y = p.body.vel.z = 0; await sleep(200); ground = await groundNearby(); }
}
const fy = Math.floor(p.body.pos.y);
check('found open ground with the crosshair on it', !!ground, { at: [Math.floor(p.body.pos.x), fy, Math.floor(p.body.pos.z)] });
if (!ground) { ground = { x: Math.floor(p.body.pos.x) + 2, z: Math.floor(p.body.pos.z) }; aim(ground.x + 0.5, fy, ground.z + 0.5); await sleep(200); }
const gy = W.topY(ground.x, ground.z);
game.input.buttons.right = true; await sleep(120); game.input.buttons.right = false; await sleep(600);
const signPos = { x: ground.x, y: gy + 1, z: ground.z };
const placed = blockKey(W.get(signPos.x, signPos.y, signPos.z)) === 'sign';
check('placed a sign with right click', placed, { at: signPos, got: blockKey(W.get(signPos.x, signPos.y, signPos.z)) });
check('placing a sign opened the editor', game.mode === 'note', { mode: game.mode });
const ta = document.querySelector('#ui textarea');
if (ta) {
  ta.value = 'we built this on the first night'; ta.dispatchEvent(new Event('input', { bubbles: true }));
  const btn = [...document.querySelectorAll('#ui button')].find(b => /write it/i.test(b.textContent));
  if (btn) btn.click();
  await sleep(600);
}
check('the words are on the sign', W.notes.has(signPos.x + ',' + signPos.y + ',' + signPos.z));
replay(); await sleep(400); aim(signPos.x + 0.5, signPos.y + 1.2, signPos.z + 0.5); await sleep(500);
await shot('e2e-05-sign');

// 6. night falls
game.time.t = 0.74; await sleep(7000);
const hostile = game.entities.list.filter(e => e.type === 'zombie' || e.type === 'skeleton').length;
check('night monsters spawned', hostile > 0, { hostile, total: game.entities.list.length });
await shot('e2e-06-night');

// 7. losing the thread keeps the satchel
const before = JSON.stringify(p.inventory.toJSON());
game.authority.damagePlayer(p.id, 25, { type: 'test' }); await sleep(800);
check('death shows the wake-up card', game.mode === 'dead');
await shot('e2e-07-death');
game.wake(); await sleep(900); replay(); await sleep(300);
check('woke up with full health and the same satchel', p.health === p.maxHealth && JSON.stringify(p.inventory.toJSON()) === before);

// 8. dawn: monsters dissolve
game.time.t = 0.995; await sleep(6000);
const left = game.entities.list.filter(e => e.type === 'zombie' || e.type === 'skeleton').length;
check('monsters gone after dawn', left === 0, { left });

// 9. save round trip
check('save writes', game.save.write(game));
const loaded = game.save.load();
check('save loads with edits, unlocks and the sign', !!loaded && loaded.edits.idx.length > 0 && loaded.player.unlocked.includes('torch') && loaded.notes.length > 0, loaded && { edits: loaded.edits.idx.length, notes: loaded.notes.length });

return log;
