// The chest screen, proved in a real page:
//   node tests/smoke.mjs --lane K4 --port 8415 --query 'mode=host&relay=loopback' --eval tests/chests-proof.eval.js --out <dir>
// This page hosts (the flat island, everything remembered). It puts a chest down, opens its screen, leaves
// copies with real mouse clicks, takes one back, takes the one thing out of a chest the world filled, shows
// the crayon ring on a shelf, in the satchel and on the Remembered tab, breaks the chest while it is open,
// and last lets a second page join (an iframe, through the loopback relay) whose chest screen follows what
// the host does. Every check is PASS or FAIL with what it saw; the screenshots are the proof of the looks.
const log = [];
const check = (name, ok, extra) => { log.push((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' ' + JSON.stringify(extra) : '')); return ok; };
const until = async (fn, ms = 8000, every = 25) => {
  const t0 = performance.now();
  for (;;) {
    let v = null;
    try { v = fn(); } catch (e) { v = null; }
    if (v) return v;
    if (performance.now() - t0 > ms) return null;
    await sleep(every);
  }
};
const scr = game.inventoryScreen, me = game.localPlayer, A = () => game.authority, W = game.world;
const $ = (s, root = scr.root) => root.querySelector(s), $$ = (s, root = scr.root) => [...root.querySelectorAll(s)];
// A real click (trusted mouse events from the harness), then the mouse out of the way.
const park = async () => { await window.__input('move', 6, 6); await sleep(40); };
async function click(el) {
  const r = el.getBoundingClientRect();
  await window.__input('move', r.left + r.width / 2, r.top + r.height / 2, 3);
  await window.__input('down'); await window.__input('up');
  await sleep(90);
}
const shelf = () => $$('.inv-slot--shelf').map(b => b.dataset.key || null);
const onShelf = key => $('.inv-slot--shelf[data-key="' + key + '"]');
const slotEl = i => $('.inv-slot[data-slot="' + i + '"]');
const words = () => [$('.inv-say--shelf strong').textContent, $('.inv-say--mine strong').textContent];
const events = [];
for (const t of ['chest:changed', 'chest:taken']) game.bus.on(t, e => events.push([t, e]));
// main.js's game.openChest once lane C has landed it; until then the same thing by hand.
const openChest = c => (typeof game.openChest === 'function' ? game.openChest(c.x, c.y, c.z) : game.openOverlay('inventory') && scr.openChest(c.x, c.y, c.z));
const closeAll = async () => { if (scr.isOpen) game.closeOverlay(); await until(() => game.mode === 'play', 3000); if (game.mode !== 'play') game.debugPlay(); };

check('the real screen is in place, with a chest view and a highlight', !scr.isStub && typeof scr.openChest === 'function' && typeof scr.highlight === 'function' && scr.isChestOpen === false && scr.chestAt === null);
await until(() => game.net && game.net.status === 'open', 8000);

// ================================================================ a chest of our own, two steps ahead
const px = Math.floor(me.body.pos.x), pz = Math.floor(me.body.pos.z);
const c = { x: px, y: W.topY(px, pz - 2) + 1, z: pz - 2 };
me.yaw = 0; me.pitch = -0.42;
check('a chest goes down', A().placeBlock('local', c.x, c.y, c.z, 'chest') === true && W.chestAt(c.x, c.y, c.z) === null);
check('no chest there: openChest says no and shows nothing', scr.openChest(c.x + 3, c.y, c.z) === false && scr.isOpen === false);

let t0 = performance.now();
openChest(c);
const openMs = +(performance.now() - t0).toFixed(1);
await sleep(350);
check('the chest screen is open on that chest', scr.isOpen && scr.isChestOpen && JSON.stringify(scr.chestAt) === JSON.stringify(c), { chestAt: scr.chestAt, mode: game.mode, openMs });
check('27 places on the shelf, the satchel\'s own 27 under it, the hotbar below', $$('.inv-slot--shelf').length === 27 && $$('.inv-chest-col--mine .inv-slot').length === 27 && $$('.inv-grid--hotbar .inv-slot').length === 9);
check('the tabs give way to the chest\'s name', $('.inv-tabs').hidden && !$('.inv-title').hidden && $('.inv-card').getAttribute('aria-label') === 'Chest');
check('an empty shelf says so', shelf().every(k => k === null) && words().join('|') === 'The shelf is empty.|Nothing to leave yet.', words());
await park();
await shot('chest-01-empty');

// ================================================================ leaving copies with real clicks
const mine = ['torch', 'oak_planks', 'stone', 'diamond', 'wood_pickaxe', 'wool_red', 'bookshelf', 'glass'];
mine.forEach((k, i) => A().setSlot('local', i < 5 ? i : 9 + (i - 5), k));       // five on the hotbar, three in the satchel
await sleep(60);
check('with things to leave, the words say what a click does', words()[1] === 'Click to leave a copy.', words());
await click(slotEl(0));                       // the torch, from the hotbar
await click(slotEl(1));
await click(slotEl(3));                       // the diamond
await click(slotEl(9));                       // red wool, from the satchel
await click(slotEl(11));                      // glass
slotEl(10).focus();                           // the bookshelf, by keyboard
await window.__input('keydown', 'Enter'); await window.__input('keyup', 'Enter');
await sleep(90);
check('six clicks left six copies on the shelf, in order', JSON.stringify(shelf().filter(Boolean)) === JSON.stringify(['torch', 'oak_planks', 'diamond', 'wool_red', 'glass', 'bookshelf']), shelf().filter(Boolean));
check('the world holds what the screen shows', JSON.stringify(W.chestAt(c.x, c.y, c.z)) === JSON.stringify({ items: ['torch', 'oak_planks', 'diamond', 'wool_red', 'glass', 'bookshelf'], once: false }));
check('you keep yours', mine.every(k => me.inventory.has(k)));
check('now the shelf says: Click to take.', words()[0] === 'Click to take.', words());
await click(slotEl(0));                       // the torch again: already there
check('a second copy is refused, in words', shelf().filter(k => k === 'torch').length === 1 && !$('.inv-tip').hidden && /Already on the shelf/.test($('.inv-tip').textContent), $('.inv-tip').textContent);
await shot('chest-02-refused-with-tip');
await park();
await shot('chest-03-with-things');

// ================================================================ taking
A().setSlot('local', 3, null);                // let the diamond go, so taking it back shows
await sleep(60);
events.length = 0;
const diamond = onShelf('diamond');
const r = diamond.getBoundingClientRect();
await window.__input('move', r.left + r.width / 2, r.top + r.height / 2, 3);
await sleep(120);
check('hovering a thing on the shelf says what a click does', !$('.inv-tip').hidden && /Click to take\./.test($('.inv-tip').textContent), $('.inv-tip').textContent);
await shot('chest-04-hover-take');
await window.__input('down'); await window.__input('up');
await sleep(120);
check('a click on the shelf took the diamond into the satchel', me.inventory.has('diamond') && me.inventory.indexOf('diamond') === 3, { at: me.inventory.indexOf('diamond') });
check('an ordinary chest keeps its copy', !!onShelf('diamond') && shelf().filter(Boolean).length === 6);
check('chest:taken says who took what', events.some(([t, e]) => t === 'chest:taken' && e.key === 'diamond' && e.by === 'local' && e.x === c.x && e.y === c.y && e.z === c.z) && !events.some(([t]) => t === 'chest:changed'), events);
await park();
await shot('chest-05-after-taking');

// ================================================================ the crayon ring
scr.highlight('torch');
await until(() => $('.inv-ring:not(.inv-ring--plain)'), 3000);
await sleep(120);
let rings = $$('.inv-ring');
check('highlight circles the torch on the shelf and in the hotbar, in lane J\'s crayon (three drawings each)', rings.length === 2 && rings.every(x => x.querySelectorAll('g').length === 3 && !x.classList.contains('inv-ring--plain')) && rings.some(x => x.parentElement.dataset.shelf != null) && rings.some(x => x.parentElement.dataset.slot === '0'), { rings: rings.length, drawings: rings.map(x => x.querySelectorAll('g').length), plain: rings.filter(x => x.classList.contains('inv-ring--plain')).length });
const ringBox = rings[0] ? rings[0].getBoundingClientRect() : null, tileBox = rings[0] ? rings[0].parentElement.getBoundingClientRect() : null;
check('a ring reaches 8 px past its tile and is never clicked', !!ringBox && Math.abs(ringBox.width - tileBox.width - 16) < 1.01 && getComputedStyle(rings[0]).pointerEvents === 'none', ringBox && { ring: ringBox.width, tile: tileBox.width });
await shot('chest-06-ring');
scr.highlight('glass');
await sleep(80);
rings = $$('.inv-ring');
check('a new highlight moves the ring', rings.length === 2 && rings.every(x => (x.parentElement.dataset.key || me.inventory.get(+x.parentElement.dataset.slot)) === 'glass'), rings.map(x => x.parentElement.dataset.key || x.parentElement.dataset.slot));
scr.highlight(null);
await sleep(40);
check('highlight(null) clears it', $$('.inv-ring').length === 0);

// ================================================================ closing, and the satchel after a chest
await closeAll();
check('close() closes it as it closes the satchel', !scr.isOpen && !scr.isChestOpen && scr.chestAt === null && game.mode === 'play', { mode: game.mode });
// the story's own hint, "Press E. Click the planks.": the planks are ready to craft, not remembered yet
A().setSlot('local', 1, null);
me.unlocked.delete('oak_planks');
scr.highlight('oak_planks');
game.openInventory('satchel');
await sleep(300);
check('the satchel is itself again: tabs back, its grid back beside Let it go', !$('.inv-tabs').hidden && $('.inv-title').hidden && $('#inv-panel-chest').hidden && $$('.inv-satchel-row .inv-slot').length === 27 && !scr.isChestOpen);
const ready = $('.inv-grid--ready [data-key="oak_planks"]');
check('the ring is on the planks under Ready to craft', !!ready && $$('.inv-ring').length === 1 && $$('.inv-ring')[0].parentElement === ready, $$('.inv-ring').map(x => x.parentElement.className));
await park();
await shot('chest-07-ring-ready-to-craft');
await click(ready);
check('a click crafts them, and the ring follows the planks into the hotbar', me.unlocked.has('oak_planks') && $$('.inv-ring').length === 1 && $$('.inv-ring')[0].parentElement.dataset.slot === String(me.inventory.indexOf('oak_planks')), { at: me.inventory.indexOf('oak_planks') });
await park();
scr.open('remembered');
await sleep(250);
check('and on the planks\' tile on the Remembered tab', $$('.inv-ring').some(x => x.parentElement.classList.contains('inv-item') && x.parentElement.dataset.key === 'oak_planks' && x.parentElement.offsetWidth > 0), $$('.inv-ring').map(x => x.parentElement.className));
await shot('chest-08-ring-remembered');
scr.highlight(null);
await closeAll();

// ================================================================ a chest the world filled: there once
const k = { x: c.x + 2, y: c.y, z: c.z };
W.set(k.x, k.y, k.z, game.items.blockOf('chest'));
W.setChest(k.x, k.y, k.z, ['torch'], true);   // as world generation fills the kid's chest
me.unlocked.delete('torch');                  // as in the story: the torch is not remembered yet
A().setSlot('local', 0, null);
openChest(k);
scr.highlight('torch');
await sleep(350);
check('the kid\'s chest shows its one torch, circled', JSON.stringify(shelf().filter(Boolean)) === '["torch"]' && $$('.inv-ring').length === 1);
await park();
await shot('chest-09-kids-chest');
events.length = 0;
await click(onShelf('torch'));
await sleep(150);
check('taking it remembers it, packs it, and it is gone from the shelf', me.unlocked.has('torch') && me.inventory.has('torch') && shelf().every(x => x === null) && JSON.stringify(W.chestAt(k.x, k.y, k.z)) === '{"items":[],"once":true}');
check('the card says: You remember Torch.', $('.inv-news').classList.contains('is-on') && $('.inv-news').textContent === 'You remember Torch.', $('.inv-news').textContent);
check('chest:changed then chest:taken', events.map(e => e[0]).join() === 'chest:changed,chest:taken', events.map(e => e[0]));
check('the ring follows the torch into the hotbar', $$('.inv-ring').length === 1 && $$('.inv-ring')[0].parentElement.dataset.slot != null);
await park();
await shot('chest-10-kids-chest-taken');
scr.highlight(null);

// ================================================================ the block goes while the screen is open
check('breaking the chest closes its screen', A().breakBlock('local', k.x, k.y, k.z) === true && !scr.isOpen && W.chestAt(k.x, k.y, k.z) === null, { open: scr.isOpen, mode: game.mode });
await until(() => game.mode === 'play', 3000);
check('and the game goes on', game.mode !== 'inventory', { mode: game.mode });
if (game.mode !== 'play') game.debugPlay();

// ================================================================ at night (paper and ink swap)
const day = game.time.t;
game.time.t = 0.82;
await sleep(1600);
openChest(c);
scr.highlight('wool_red');
await sleep(400);
await park();
await shot('chest-11-night');
scr.highlight(null);
await closeAll();
game.time.t = day;
await sleep(600);

// ================================================================ a second page joins: its chest screen follows the host
for (const id of ['game', 'ui']) { const el = document.getElementById(id); el.style.right = '50%'; el.style.width = '50%'; }
game.renderer.resize();
const frame = document.createElement('iframe');
frame.style.cssText = 'position:fixed;top:0;right:0;width:calc(50% - 4px);height:100%;border:0;z-index:10';
frame.src = '/?debug&mode=join&room=' + encodeURIComponent(game.net.room) + '&name=Sam&relay=loopback';
document.body.appendChild(frame);
const cg = await until(() => { const g = frame.contentWindow && frame.contentWindow.__game; return g && g.mode === 'title' && g.net && g.net.status === 'open' && g; }, 30000, 50);
check('a client joins this room', !!cg, cg ? { id: cg.net.id } : 'no client');
if (cg) {
  cg.debugPlay();
  await sleep(300);
  const cs = cg.inventoryScreen, f$$ = s => [...cs.root.querySelectorAll(s)], cshelf = () => f$$('.inv-slot--shelf').map(b => b.dataset.key || null).filter(Boolean);
  check('the welcome carried the chest', JSON.stringify(cg.world.chestAt(c.x, c.y, c.z)) === JSON.stringify(W.chestAt(c.x, c.y, c.z)), cg.world.chestAt(c.x, c.y, c.z));
  // Sam walks up to the chest (the host must see Sam within reach) and opens it; so does the host
  const sp = cg.localPlayer.body.pos;
  await until(() => game.players.has(cg.net.id), 3000);
  const want = { x: c.x + 1.5, z: c.z + 2.5 };
  for (let i = 0; i < 60 && Math.hypot(want.x - sp.x, want.z - sp.z) > 0.05; i++) {
    const dx = want.x - sp.x, dz = want.z - sp.z, d = Math.hypot(dx, dz), step = Math.min(d, 0.4);
    sp.x += dx / d * step; sp.z += dz / d * step;
    await sleep(50);
  }
  cg.localPlayer.yaw = 0.3; cg.localPlayer.pitch = -0.4;
  await until(() => Math.hypot(game.players.get(cg.net.id).body.pos.x - sp.x, game.players.get(cg.net.id).body.pos.z - sp.z) < 0.1, 3000);
  const copen = () => (typeof cg.openChest === 'function' ? cg.openChest(c.x, c.y, c.z) : cg.openOverlay('inventory') && cs.openChest(c.x, c.y, c.z));
  copen(); openChest(c);
  await sleep(400);
  const before = cshelf();
  check('both pages show the same shelf', cs.isChestOpen && JSON.stringify(before) === JSON.stringify(shelf().filter(Boolean)), before);

  // the host leaves a copy: the client's open screen shows it without being touched
  A().setSlot('local', 5, 'gold_block');
  await sleep(60);
  await click(slotEl(5));
  check('the host left gold on the shelf', shelf().includes('gold_block'));
  check('the client\'s open chest screen shows it', !!(await until(() => cshelf().includes('gold_block'), 3000)), cshelf());

  // the client takes it with a click on its own page: the host decides, the client's satchel gets it
  const gold = cs.root.querySelector('.inv-slot--shelf[data-key="gold_block"]');
  gold.click();
  check('the client took it through the host', !!(await until(() => cg.localPlayer.inventory.has('gold_block'), 3000)) && game.players.get(cg.net.id).inventory.has('gold_block'));
  // the client leaves something of its own: the host's open screen shows it
  cg.authority.setSlot('local', 4, 'bricks');
  await until(() => game.players.get(cg.net.id).inventory.has('bricks'), 3000);
  cs.root.querySelector('.inv-slot[data-slot="4"]').click();
  check('the client left bricks: the host\'s open chest screen shows them', !!(await until(() => shelf().includes('bricks'), 3000)), shelf().filter(Boolean));
  await park();
  // this page is still 1280 wide to its own styles: fit its card into the left half for the picture
  scr.root.style.right = '50%'; $('.inv-card').style.zoom = '0.7';
  await sleep(300);
  await shot('chest-12-host-and-client');
  scr.root.style.right = ''; $('.inv-card').style.zoom = '';

  // the host breaks the chest: the client's screen closes by itself
  await closeAll();
  check('the host breaks the chest', A().breakBlock('local', c.x, c.y, c.z) === true);
  check('the client\'s chest screen closed', !!(await until(() => !cs.isOpen, 3000)) && cg.world.chestAt(c.x, c.y, c.z) === null, { open: cs.isOpen });
}

// ================================================================ how long things take
if (game.mode !== 'play') game.debugPlay();
const c2 = { x: c.x - 2, y: c.y, z: c.z };
A().placeBlock('local', c2.x, c2.y, c2.z, 'chest');
W.setChest(c2.x, c2.y, c2.z, game.items.ITEMS.slice(0, 27).map(i => i.key));
const times = [];
for (let i = 0; i < 12; i++) { t0 = performance.now(); scr.openChest(c2.x, c2.y, c2.z); times.push(performance.now() - t0); scr.close(); }
times.sort((a, b) => a - b);
scr.openChest(c2.x, c2.y, c2.z);
scr.highlight('stone');
await sleep(200);
const redraw = [];
for (let i = 0; i < 20; i++) { t0 = performance.now(); game.bus.emit('chest:changed', c2); redraw.push(performance.now() - t0); }
redraw.sort((a, b) => a - b);
scr.highlight(null);
scr.close();

const failed = log.filter(l => l.startsWith('FAIL'));
return { passed: log.length - failed.length, failed: failed.length, firstOpenMs: openMs, openChestMedianMs: +times[6].toFixed(2), shelfRedrawMedianMs: +redraw[10].toFixed(2), log };
