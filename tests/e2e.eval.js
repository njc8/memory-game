// End-to-end playthrough for `node tests/smoke.mjs --eval tests/e2e.eval.js --out <dir>`.
// Drives the real input state (held mouse buttons, aim) and the real authority, UI and mob code through
// the first ten minutes of a new player: tree -> planks -> pickaxe -> stone -> coal -> torch -> the kid's
// chest -> sign -> a block put down -> night -> death.
// Story mode boots into the office (docs/STORY.md); this survival loop runs in free play after the ending
// (story.debug.goto(6)): the island, the desk in the meadow, the whole game. The whole story itself is
// tests/e2e-story2.eval.js.
// The rules it holds the game to (docs/STORY.md "Clicks, the satchel and chests"):
//   - a thing you gather never lands in an empty hand; a thing you craft or take from a chest lands in it;
//   - a tool or an empty hand breaks on a held left click, a held block is put down by a left click;
//   - a click opens a chest, and the satchel or a chest closes straight back into play;
//   - the old house by the yard is a ruin with no torch on it: the kid's torch is in its chest, once.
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
const held = () => p.inventory.slots[p.inventory.selected] || null;
const check = (name, ok, extra) => log.push((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' ' + JSON.stringify(extra) : ''));
const replay = () => { if (game.mode !== 'play') game.debugPlay(); };
// Take a remembered thing to hand the way a click on the satchel's card does: the first empty hotbar slot.
function toHand(key) {
  const at = p.inventory.slots.indexOf(key);
  let i = at >= 0 && at < 9 ? at : p.inventory.slots.findIndex((k, n) => n < 9 && k == null);
  if (i < 0) i = p.inventory.selected;
  if (at !== i) game.authority.setSlot(p.id, i, key);
  game.authority.selectSlot(p.id, i);
}
// A real click on the canvas (smoke.mjs __input). The smoke page has no pointer lock, so once play has asked
// for the pointer the mouse is drag-look, where a tap is one left click (src/player/input.js).
async function tap() { await __input('move', 640, 400); await __input('down'); await sleep(50); await __input('up'); await sleep(90); }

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
  check('broke the log by holding left click, with an empty hand', r.broke, r);
  check('remembered oak_log and it is in the satchel', has('oak_log') && p.inventory.has('oak_log'));
  check('what you gather never lands in an empty hand: the log is packed, the hand still empty', held() === null && p.inventory.slots.indexOf('oak_log') !== p.inventory.selected,
    { held: held(), logSlot: p.inventory.slots.indexOf('oak_log'), selected: p.inventory.selected });
  await shot('e2e-01-after-log');
}

// 2. craft planks from the Remembered tab (through the authority, as the Craft button does)
game.openInventory('remembered'); await sleep(500); await shot('e2e-02-remembered-tab');
check('oak planks craftable', game.memories.state(p, 'oak_planks') === 'craftable');
game.authority.craft(p.id, 'oak_planks'); await sleep(400);
check('woodworking remembered (wooden pickaxe, sign, stick)', has('wood_pickaxe') && has('sign') && has('stick'));
check('what you craft lands in your hand: the planks', held() === 'oak_planks', { held: held() });
await shot('e2e-03-crafted-planks');
game.closeOverlay();
check('the satchel closes straight back into play (no card, no pause)', game.mode === 'play', { mode: game.mode });
await sleep(900); replay(); await sleep(200);

// 3. wooden pickaxe -> stone (the tools came back with woodworking: one is taken to hand, not crafted)
check('a remembered tool is not crafted again', game.authority.craft(p.id, 'wood_pickaxe') === false);
toHand('wood_pickaxe'); await sleep(300);
check('the wooden pickaxe is in the hand, the planks still carried', held() === 'wood_pickaxe' && p.inventory.has('oak_planks'), { held: held() });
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
  check('torch remembered, and in the hand', has('torch') && held() === 'torch', { held: held() });
}

// 4b. the old house by the yard: a ruin with no torch on it, and the kid's chest inside it. A click opens the
// chest on the satchel's card, a click takes the torch (to hand, and gone from the shelf for good), and the
// card closes straight back into play.
{
  const house = game.places.house, c = house && house.chest;
  const isTorch = (x, y, z) => /torch|lantern/.test(blockKey(W.get(x, y, z)) || '');
  let lights = 0;
  if (house) for (let y = house.floorY - 1; y <= house.floorY + 5; y++) for (let z = house.z0 - 2; z <= house.z1 + 2; z++) for (let x = house.x0 - 2; x <= house.x1 + 2; x++) if (isTorch(x, y, z)) lights++;
  const shelf0 = c && W.chestAt ? W.chestAt(c.x, c.y, c.z) : null;
  check('the old house has no torch on or around it, and the kid\'s torch is in its chest', !!house && lights === 0 && !!shelf0 && shelf0.items.includes('torch') && shelf0.once === true,
    { lights, chest: c, shelf: shelf0 && shelf0.items, sketched: house && house.sketch && house.sketch.length });
  toHand('wood_pickaxe'); await sleep(200);
  if (c && await standToHit(c)) {
    await sleep(200);
    await tap();
    for (let i = 0; i < 20 && !game.inventoryScreen.isChestOpen; i++) await sleep(100);
    check('a click on the chest opens it on the satchel\'s card (it is not broken)', game.mode === 'inventory' && game.inventoryScreen.isChestOpen === true && blockKey(W.get(c.x, c.y, c.z)) === 'chest', { mode: game.mode, open: game.inventoryScreen.isChestOpen });
    await shot('e2e-04b-the-kids-chest');
    const slot = document.querySelector('.inv-card .inv-slot[data-shelf][data-key="torch"]');
    if (slot) { const r = slot.getBoundingClientRect(); await __input('move', r.left + r.width / 2, r.top + r.height / 2); await __input('down'); await sleep(50); await __input('up'); await sleep(300); }
    const shelf1 = W.chestAt(c.x, c.y, c.z);
    check('a click on the shelf takes the torch: it is in the hand, and the chest does not have it any more', !!slot && held() === 'torch' && !(shelf1 && shelf1.items.includes('torch')), { held: held(), shelf: shelf1 && shelf1.items });
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true }));
    const atOnce = game.mode;
    document.dispatchEvent(new KeyboardEvent('keyup', { code: 'Escape', key: 'Escape', bubbles: true }));
    await sleep(900);
    check('Esc closes the chest straight back into play, and no card follows', atOnce === 'play' && game.mode === 'play' && !game.inventoryScreen.isOpen, { atOnce, mode: game.mode });
  } else check('the kid\'s chest can be stood at', false, { chest: c });
}

// 5. place a sign and write on it (real right click, real editor)
toHand('sign'); await sleep(300);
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

// 5b. holding a block, a left click puts it down (and breaks nothing); holding a tool, a right click places nothing
{
  toHand('oak_planks'); await sleep(250);
  const spot = await groundNearby();
  if (spot) {
    const y = W.topY(spot.x, spot.z), under = W.get(spot.x, y, spot.z);
    game.input.buttons.left = true; await sleep(120); game.input.buttons.left = false; await sleep(400);
    check('holding a block, a left click puts it down, and the block under it is not broken', blockKey(W.get(spot.x, y + 1, spot.z)) === 'oak_planks' && W.get(spot.x, y, spot.z) === under,
      { placed: blockKey(W.get(spot.x, y + 1, spot.z)), under: blockKey(W.get(spot.x, y, spot.z)) });
    toHand('wood_pickaxe'); await sleep(250);
    aim(spot.x + 0.5, y + 1.5, spot.z + 0.5); await sleep(250);
    const before = W.edits.size;
    game.input.buttons.right = true; await sleep(150); game.input.buttons.right = false; await sleep(300);
    check('holding a tool, a right click places nothing', W.edits.size === before, { edits: W.edits.size - before });
    const r = await holdBreak({ x: spot.x, y: y + 1, z: spot.z }, 4000);
    check('and a held left click with the tool breaks the block again', r.broke, r);
  } else check('open ground to put a block down on', false);
}

// 6. night falls
game.time.t = 0.74; await sleep(7000);
const NIGHT = ['zombie', 'skeleton', 'spider', 'blot'];
const hostile = game.entities.list.filter(e => NIGHT.includes(e.type)).length;
check('night monsters spawned', hostile > 0, { hostile, kinds: [...new Set(game.entities.list.filter(e => NIGHT.includes(e.type)).map(e => e.type))], total: game.entities.list.length });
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
const left = game.entities.list.filter(e => NIGHT.includes(e.type)).length;
check('monsters gone after dawn', left === 0, { left });

// 9. save round trip
check('save writes', game.save.write(game));
const loaded = game.save.load();
check('save loads with edits, unlocks and the sign', !!loaded && loaded.edits.idx.length > 0 && loaded.player.unlocked.includes('torch') && loaded.notes.length > 0, loaded && { edits: loaded.edits.idx.length, notes: loaded.notes.length });
// the story's save is the third one: its own key, the story at v 3, and the chests with it (the torch taken stays taken)
{
  const key = game.config.save.key, raw = localStorage.getItem(key);
  let saved = null; try { saved = JSON.parse(raw); } catch (e) { saved = null; }
  const c = game.places.house && game.places.house.chest;
  check('the save is written under memory-game-save-v3, with the story at v 3 and the chests', key === 'memory-game-save-v3' && !!saved && !!saved.story && saved.story.v === 3 && saved.story.done === true && !!saved.chests
    && ['memory-game-save-v2', 'memory-game-save-v1'].every(k => localStorage.getItem(k) === null),
    { key, story: saved && saved.story && { v: saved.story.v, done: saved.story.done }, chests: saved && JSON.stringify(saved.chests).slice(0, 160), houseChest: c });
  check('the saved chests no longer hold the kid\'s torch', !!saved && !!saved.chests && !/torch/.test(JSON.stringify(saved.chests)), { chests: saved && JSON.stringify(saved.chests).slice(0, 160) });
}

return log;
