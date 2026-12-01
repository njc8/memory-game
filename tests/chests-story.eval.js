// Chests in the story's island, on a real boot:
//   node tests/smoke.mjs --lane K4 --port 8415 --eval tests/chests-story.eval.js --out <dir>
// The page is story mode. Generation lists the story's two chests (the kid's torch in the old house, the
// kid's diamond in the mine) and main.js fills world.chests from that list. This walks into the island,
// opens the house's chest with game.openChest, takes the torch with a real click, saves, and boots the
// game a second time (an iframe on the same save) to see that the torch stays taken and the diamond stays.
// Every check is PASS or FAIL with what it saw.
const log = [];
const check = (name, ok, extra) => { log.push((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' ' + JSON.stringify(extra) : '')); return ok; };
const done = () => { const failed = log.filter(l => l.startsWith('FAIL')); return { passed: log.length - failed.length, failed: failed.length, log }; };
const until = async (fn, ms = 8000, every = 50) => {
  const t0 = performance.now();
  for (;;) {
    let v = null;
    try { v = fn(); } catch (e) { v = null; }
    if (v) return v;
    if (performance.now() - t0 > ms) return null;
    await sleep(every);
  }
};
const S = game.story, W = game.world, me = game.localPlayer, scr = game.inventoryScreen, P = game.places || {};
const CHEST = game.items.blockOf('chest');
const at = (w, c) => JSON.stringify(w.chestAt(c.x, c.y, c.z));
const hc = P.house && P.house.chest, mc = P.mine && P.mine.chest;
const TORCH = '{"items":["torch"],"once":true}', DIAMOND = '{"items":["diamond"],"once":true}', EMPTY = '{"items":[],"once":true}';

check('story mode, with the real chest screen and main.js\'s game.openChest', game.launch.mode === 'story' && typeof scr.openChest === 'function' && typeof game.openChest === 'function');
check('generation lists the story\'s two chests', Array.isArray(P.chests) && P.chests.length === 2 && !!hc && !!mc, P.chests);
if (!hc || !mc || typeof game.openChest !== 'function') return done();
check('main.js filled them: the torch in the old house, the diamond in the mine, each there once',
  W.get(hc.x, hc.y, hc.z) === CHEST && W.get(mc.x, mc.y, mc.z) === CHEST && at(W, hc) === TORCH && at(W, mc) === DIAMOND, { house: W.chestAt(hc.x, hc.y, hc.z), mine: W.chestAt(mc.x, mc.y, mc.z) });

// ---------------------------------------------------------------- into the island, beside the old house's chest
S.debug.goto(6);
await until(() => game.layer === 'game', 6000);
await sleep(1500);
if (game.mode !== 'play') game.debugPlay();
// a cell to stand in: air for the feet and the head, something under them
const free = (x, y, z) => W.get(x, y, z) === 0 && W.get(x, y + 1, z) === 0 && W.get(x, y - 1, z) !== 0;
let spot = null;
for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1], [2, 0], [0, 2], [-2, 0], [0, -2]]) {
  if (!spot && free(hc.x + dx, hc.y, hc.z + dz)) spot = { x: hc.x + dx, z: hc.z + dz };
}
check('a place to stand beside the chest', !!spot, spot);
if (!spot) return done();
const b = me.body;
b.pos.x = spot.x + 0.5; b.pos.y = hc.y; b.pos.z = spot.z + 0.5; b.vel.x = b.vel.y = b.vel.z = 0;
const ex = hc.x + 0.5 - b.pos.x, ez = hc.z + 0.5 - b.pos.z;
me.yaw = Math.atan2(-ex, -ez); me.pitch = -0.75;
await sleep(500);
const had = me.unlocked.has('torch');
if (me.inventory.has('torch')) game.authority.setSlot('local', me.inventory.indexOf('torch'), null);

// ---------------------------------------------------------------- open it, take the torch
game.openChest(hc.x, hc.y, hc.z);
await sleep(400);
const shelf = () => [...scr.root.querySelectorAll('.inv-slot--shelf')].map(x => x.dataset.key || null).filter(Boolean);
check('the old chest opens on its one torch', scr.isChestOpen && JSON.stringify(scr.chestAt) === JSON.stringify({ x: hc.x, y: hc.y, z: hc.z }) && shelf().join() === 'torch' && game.mode === 'inventory', { shelf: shelf(), mode: game.mode });
await window.__input('move', 6, 6);
await shot('story-01-kids-chest');
const taken = [];
game.bus.on('chest:taken', e => taken.push(e));
const torch = scr.root.querySelector('.inv-slot--shelf[data-key="torch"]');
if (torch) {
  const r = torch.getBoundingClientRect();
  await window.__input('move', r.left + r.width / 2, r.top + r.height / 2, 3);
  await window.__input('down'); await window.__input('up');
  await sleep(200);
}
check('a click takes the torch: remembered, in the satchel, gone from the shelf', me.unlocked.has('torch') && me.inventory.has('torch') && shelf().length === 0 && at(W, hc) === EMPTY, { had, shelf: shelf(), chest: W.chestAt(hc.x, hc.y, hc.z) });
check('chest:taken tells the story which chest gave what', taken.length === 1 && taken[0].key === 'torch' && taken[0].by === 'local' && taken[0].x === hc.x && taken[0].y === hc.y && taken[0].z === hc.z, taken);
await window.__input('move', 6, 6);
await sleep(200);
await shot('story-02-torch-taken');
game.closeOverlay();
await until(() => game.mode === 'play', 3000);
if (game.mode !== 'play') game.debugPlay();
check('E or Esc would close it the same way: back in play', !scr.isOpen && game.mode === 'play', { mode: game.mode });

// ---------------------------------------------------------------- save, and boot the game again on that save
check('the save is written', game.save.write(game) === true);
let raw = null;
try { raw = JSON.parse(localStorage.getItem(game.config.save.key)); } catch (e) { raw = null; }
const key = hc.x + ',' + hc.y + ',' + hc.z;
check('the save holds every chest, the torch gone from the house\'s', !!raw && Array.isArray(raw.chests) && raw.chests.length === 2 && JSON.stringify((raw.chests.find(e => e[0] === key) || [])[1]) === EMPTY, raw && raw.chests);
const frame = document.createElement('iframe');
frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:40;opacity:0;pointer-events:none';
frame.src = '/?debug';
document.body.appendChild(frame);
const g2 = await until(() => { const g = frame.contentWindow && frame.contentWindow.__game; return g && g.mode === 'title' && g; }, 45000, 100);
check('the game boots again on the save', !!g2 && g2.seed === game.seed, g2 ? { seed: g2.seed } : 'no second game');
if (g2) {
  check('the torch is still taken: generation put it back, the save took it out again', g2.world.get(hc.x, hc.y, hc.z) === CHEST && at(g2.world, hc) === EMPTY, g2.world.chestAt(hc.x, hc.y, hc.z));
  check('the mine\'s diamond is still there, once', at(g2.world, mc) === DIAMOND, g2.world.chestAt(mc.x, mc.y, mc.z));
  check('and the player still remembers and carries the torch', g2.localPlayer.unlocked.has('torch') && g2.localPlayer.inventory.has('torch'));
}
frame.remove();
return done();
