// Chapter 3 without the old house (docs/PHASE5.md "Lane house"), in a real page:
//   node tests/smoke.mjs --lane house5 --port 8145 --out /private/tmp/claude-501/gallery-house5/<run> --eval tests/house.eval.js
// First the yard at the start of chapter 1: open grass, the kid's old chest, no house and no ruin anywhere.
// Then chapter 3 from story.debug.goto(3) to its end, played with real input (smoke.mjs __input: real keys and
// real mouse presses; a smoke page has no pointer lock, so a tap on the canvas is one left click): E and a
// click on the circled planks, a little house built block by block (four walls two high round a 3 x 3 floor
// with a doorway, and a roof), the old chest opened with a click and the torch taken with a click on its
// card, a torch put down outside first ("Close it in ..."), then one inside, and the chapter's end.
// The view is aimed by setting the player's yaw and pitch, and the player is put where each thing is done
// (walking the island is the controller's own test); every block is placed by a real click on the face it
// goes against, the way a player does. Every check is PASS or FAIL with what it saw.
// Screenshots: house5-<n>-<what>.png.
const log = [], hooks = [];
const check = (name, ok, extra) => log.push((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' ' + JSON.stringify(extra) : ''));
const hook = (what, why) => { if (!hooks.some(h => h.startsWith(what + ':'))) hooks.push(what + ': ' + why); };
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
const S = game.story, D = game.desktop, C = game.cinema, W = game.world, p = game.localPlayer, I = game.items;
const st = () => (S && S.state) || {};
const cv = document.getElementById('game');
const info = W.genInfo, Y = info.cabin, OLD = game.places && game.places.oldChest, YARD = game.places && game.places.yard;
const r2 = v => +Number(v).toFixed(2);
const held = () => (p.inventory && typeof p.inventory.held === 'function' ? p.inventory.held() : null);
const { BLOCKS } = await import('/src/world/blocks.js');
const keyOf = id => (BLOCKS[id] ? BLOCKS[id].key : String(id));
const solid = (x, y, z) => { const b = BLOCKS[W.get(x, y, z)]; return !!b && !!b.solid; };
const EYE = game.config.player.eye;
hook('the player is put where each thing is done, and the view is aimed by setting yaw and pitch', 'walking the island and steering a drag by pixels are the controller\'s and the input\'s own tests; every block, the chest and the torch are real clicks');

// ---------------------------------------------------------------- real input
const key = async (code, ms = 60) => { await __input('keydown', code); await sleep(ms); await __input('keyup', code); };
const canvasPoint = () => { for (const [x, y] of [[640, 400], [900, 520], [900, 220], [330, 220], [330, 600], [1100, 400], [160, 420]]) if (document.elementFromPoint(x, y) === cv) return [x, y]; return null; };
// the next rendered frame (a press shorter than a frame can fall between two on a busy machine)
const frame = () => new Promise(r => requestAnimationFrame(() => r()));
async function tap() {
  const pt = canvasPoint();
  if (!pt) return false;
  await __input('move', pt[0], pt[1]); await __input('down'); await frame(); await sleep(30); await __input('up'); await frame(); await sleep(40);
  return true;
}
const shown = el => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 2 && r.height > 2 && getComputedStyle(el).visibility !== 'hidden'; };
async function clickEl(el) {
  const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  await __input('move', x, y); await __input('down'); await sleep(45); await __input('up'); await sleep(90);
  return [Math.round(x), Math.round(y)];
}
const card = name => document.querySelector('.lh-menu:not([hidden]) .lh-card--' + name);
async function ensurePlay(where) {
  await sleep(120);
  if (game.mode === 'play') return true;
  if (card('resume')) { await clickEl(card('resume')); await until(() => game.mode === 'play', 2000); }
  if (game.mode !== 'play') { game.debugPlay(); hook('debugPlay() ' + where, 'the game was in mode ' + game.mode + ' there, not play'); }
  return game.mode === 'play';
}
// (a tile in the lists carries its key; a hotbar slot does not, and only one thing is ever circled)
const ringed = want => { const all = [...document.querySelectorAll('.has-ring')].filter(shown); return all.find(el => el.dataset.key === want) || all.find(el => !el.dataset.key) || null; };
async function clickRinged(want) {
  const el = await until(() => ringed(want), 3000);
  if (!el) return { ok: false, why: 'nothing on the card is circled for ' + want };
  await clickEl(el);
  return { ok: true, shelf: el.dataset.shelf != null };
}
// the step line as the story decided it, and as the page shows it
const lineId = () => (st().stepLine ? st().stepLine.id : null);
const lineText = () => [...document.querySelectorAll('.st-steps:not([hidden]) .st-step:not([hidden]) .st-step-words')].map(el => el.textContent.replace(/\s+/g, ' ').trim()).join(' | ');
const lineIs = async (id, ms = 4000) => !!(await until(() => lineId() === id, ms));
const textIs = async (text, ms = 3000) => !!(await until(() => lineText() === text, ms));
const linesSeen = [];
let lastLine = '';
const watchLine = () => { const t = st().stepLine ? st().stepLine.text : ''; if (t && t !== lastLine) { lastLine = t; linesSeen.push(t); } };
const lineTimer = setInterval(watchLine, 30);
const thoughts = [];
game.bus.on('story:thought', e => thoughts.push(e && e.text));

// ---------------------------------------------------------------- standing, aiming, placing
function put(x, y, z) { p.body.pos.x = x; p.body.pos.y = y; p.body.pos.z = z; p.body.vel.x = p.body.vel.y = p.body.vel.z = 0; }
function aim(tx, ty, tz) {
  const ex = p.body.pos.x, ey = p.body.pos.y + EYE, ez = p.body.pos.z;
  const dx = tx - ex, dy = ty - ey, dz = tz - ez;
  p.yaw = Math.atan2(-dx, -dz); p.pitch = Math.atan2(dy, Math.hypot(dx, dz));
}
const N6 = [[0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]];
// A real click that puts the held block into cell c: aim at the face of a solid neighbour that faces c (the
// block under it first), check that the crosshair's target says the block would go in c, and tap.
const placed = [];
async function placeAt(c, want) {
  for (const [dx, dy, dz] of N6) {
    const s = { x: c.x + dx, y: c.y + dy, z: c.z + dz };
    if (!solid(s.x, s.y, s.z)) continue;
    // the middle of the shared face, a hair into the support
    aim(c.x + 0.5 + dx * 0.49, c.y + 0.5 + dy * 0.49, c.z + 0.5 + dz * 0.49);
    await frame();
    const onIt = () => { const t = game.interaction.target; return !!t && t.kind === 'block' && t.x === s.x && t.y === s.y && t.z === s.z && t.px === c.x && t.py === c.y && t.pz === c.z; };
    if (!(await until(onIt, 400, 20))) continue;
    await tap();
    if (await until(() => keyOf(W.get(c.x, c.y, c.z)) === want, 1200, 30)) { placed.push(c); return true; }
  }
  return false;
}

// ---------------------------------------------------------------- the story's frame cost while building
let costs = [];
const realUpdate = S.update.bind(S);
S.update = dt => { const t0 = performance.now(); realUpdate(dt); costs.push(performance.now() - t0); };
const costOf = () => { const a = costs.slice().sort((x, y) => x - y); costs = []; return a.length ? { frames: a.length, median: r2(a[a.length >> 1]), p95: r2(a[Math.floor(a.length * 0.95)]), max: r2(a[a.length - 1]) } : null; };

// ---------------------------------------------------------------- into a chapter's play
async function intoPlay(ch) {
  S.debug.goto(ch);
  await until(() => st().chapter === ch && st().step === 'office', 8000);
  await ensurePlay('in office ' + ch);
  S.debug.office();
  hook('story.debug.goto(n) and story.debug.office()', 'the office stretches are lane pace\'s; this run is about the island');
  const arrived = await until(() => S.debug.arrived, 40000, 50);
  if (D && D.debug && D.debug.pressPlay) D.debug.pressPlay(); else S.debug.play();
  hook('desktop.debug.pressPlay()', 'Play is lane D\'s and lane pace\'s to prove');
  const playing = await until(() => st().step === 'play' && game.layer === 'game' && !(C && C.active), 20000);
  await ensurePlay('after the dive into chapter ' + ch);
  await sleep(600);
  return !!arrived && !!playing;
}

// ================================================================ the yard at the start of chapter 1
const g0 = { genMs: info.ms, phases: info.phases, seed: game.seed, oldChest: OLD, yard: YARD, lawn: info.yard };
const HOUSEY = ['oak_planks', 'birch_planks', 'pine_planks', 'bricks', 'crafting_table', 'oak_log', 'torch'];
let houseBits = 0;
for (let y = Y.y; y <= Y.y + 10; y++) for (let z = Y.z - 8; z <= Y.z + 12; z++) for (let x = Y.x - 8; x <= Y.x + 10; x++) if (HOUSEY.includes(keyOf(W.get(x, y, z)))) houseBits++;
check('the island: an open yard, the kid\'s old chest on its grass and nothing of a house anywhere near (no planks, bricks, logs, table or torch)',
  !!OLD && keyOf(W.get(OLD.x, OLD.y, OLD.z)) === 'chest' && houseBits === 0 && !game.places.house && !game.places.cabin, { ...g0, houseBits });
const ok1 = await intoPlay(1);
const at1 = { x: r2(p.body.pos.x), z: r2(p.body.pos.z) };
check('chapter 1 begins in the yard, at the yard point', ok1 && Math.hypot(p.body.pos.x - YARD.x, p.body.pos.z - YARD.z) < 0.6, { at: at1, yard: YARD, goal: st().goal });
await sleep(1500);
await shot('house5-01-chapter1-yard-facing-the-tree');
// the same place, turned to look over the yard at the old chest
const view1 = { yaw: p.yaw, pitch: p.pitch };
aim(OLD.x + 0.5, OLD.y + 0.3, OLD.z + 0.5); p.pitch = Math.max(p.pitch, -0.2);
await sleep(2200);
await shot('house5-02-chapter1-yard-the-old-chest');
p.yaw = view1.yaw; p.pitch = view1.pitch;

// ================================================================ chapter 3: your own house
const ok3 = await intoPlay(3);
costOf();
linesSeen.length = 0; lastLine = ''; watchLine();
// the house goes on the lawn between the yard point and the chest: outer x X+1..X+5, z Z+3..Z+7, a doorway
// in the south wall (it faces the yard point), the room x X+2..X+4, z Z+4..Z+6
const G = Y.y, X0 = Y.x + 1, Z0 = Y.z + 3, X1 = X0 + 4, Z1 = Z0 + 4, DOOR = { x: X0 + 2, z: Z1 };
let level = true;
for (let z = Z0 - 1; z <= Z1 + 1; z++) for (let x = X0 - 1; x <= X1 + 1; x++) level = level && keyOf(W.get(x, G, z)) === 'grass' && W.get(x, G + 1, z) === 0 && W.get(x, G + 2, z) === 0;
check('ch3: the goal and the first line, with nothing in hand: "Press E, then click the planks.", the planks circled when the satchel opens',
  ok3 && st().goal === 'Build a little house of your own before dark, and light it.' && (await lineIs('hold')) && (await textIs('Press E, then click the planks.')) && st().satchelRing === 'oak_planks' && !held() && level,
  { goal: st().goal, line: lineId(), shown: lineText(), ring: st().satchelRing, held: held(), level, lawn: info.yard, house: [X0, Z0, X1, Z1] });
const route3 = await until(() => S.debug.route && S.debug.route.ready && S.debug.route, 5000);
const f3 = { x: -Math.sin(p.yaw), z: -Math.cos(p.yaw) }, to3 = { x: OLD.x + 0.5 - p.body.pos.x, z: OLD.z + 0.5 - p.body.pos.z };
check('ch3: you arrive turned toward the old chest, and the painted path leads to it', !!route3 && route3.targets.length === 1 && route3.targets[0].x === OLD.x && route3.targets[0].z === OLD.z && (f3.x * to3.x + f3.z * to3.z) / Math.hypot(to3.x, to3.z) > 0.98,
  { route: route3 && route3.targets, facing: r2((f3.x * to3.x + f3.z * to3.z) / Math.hypot(to3.x, to3.z)) });
await shot('house5-03-chapter3-press-E');
// E, then a click on the circled planks
await key('KeyE');
const opened = await until(() => game.inventoryScreen.isOpen && game.mode === 'inventory', 2000);
const pl = await clickRinged('oak_planks');
await sleep(250);
await shot('house5-04-satchel-planks-circled');
await key('KeyE');
await until(() => game.mode === 'play', 1500);
check('ch3: E opens the satchel, a click on the circled planks puts them in your hand, E closes it, and the line says to build',
  !!opened && pl.ok && held() === 'oak_planks' && game.mode === 'play' && (await lineIs('build')) && (await textIs('Hold left click to place blocks: four walls and a roof.')) && st().ring === null && st().satchelRing === null,
  { opened: !!opened, click: pl, held: held(), mode: game.mode, line: lineId(), shown: lineText(), ring: st().ring });

// the walls, from the middle of the room: corners first on each layer, then the rest; the doorway left open
const room = { x: X0 + 2.5, y: G + 1, z: Z0 + 2.5 };
put(room.x, room.y, room.z);
await sleep(200);
const wallCells = [];
for (let y = G + 1; y <= G + 2; y++) {
  const ring = [];
  for (let z = Z0; z <= Z1; z++) for (let x = X0; x <= X1; x++) {
    if (x !== X0 && x !== X1 && z !== Z0 && z !== Z1) continue;
    if (x === DOOR.x && z === DOOR.z) continue;
    ring.push({ x, y, z, corner: (x === X0 || x === X1) && (z === Z0 || z === Z1) });
  }
  wallCells.push(...ring.filter(c => c.corner), ...ring.filter(c => !c.corner));
}
let wallsOk = 0, failedAt = null, buildLineAt = null, halfShot = false;
for (const c of wallCells) {
  if (await placeAt(c, 'oak_planks')) wallsOk++; else if (!failedAt) failedAt = c;
  await sleep(60);                                    // (the story looks again on its next frame)
  if (!buildLineAt && lineId() !== 'build') buildLineAt = wallsOk;
  if (wallsOk === 10 && !halfShot) {
    halfShot = true;
    // the build half done, seen from the doorway side, with the step line
    const keep = { x: p.body.pos.x, z: p.body.pos.z };
    put(DOOR.x + 0.5, G + 1, Z1 + 3.5); aim(X0 + 2.5, G + 1.4, Z0 + 2.5);
    await sleep(1200);
    check('ch3: ten blocks in, still "Hold left click to place blocks: four walls and a roof." and nothing circled', lineId() === 'build' && lineText() === 'Hold left click to place blocks: four walls and a roof.' && st().ring === null, { line: lineId(), shown: lineText() });
    await shot('house5-05-the-build-half-done');
    put(keep.x, G + 1, keep.z);
    await sleep(150);
  }
}
const wallCost = costOf();
check('ch3: four walls two high round a 3 x 3 floor, every block a real click: the line moves on to the old chest at the fifteenth block, and it is circled',
  wallsOk === wallCells.length && buildLineAt === 15 && lineId() === 'chest' && lineText() === 'The old chest in the yard has a torch: click it.' && !!st().ring && st().ring.x === OLD.x && st().ring.z === OLD.z,
  { placed: wallsOk, of: wallCells.length, failedAt, movedOnAt: buildLineAt, line: lineId(), shown: lineText(), ring: st().ring, cost: wallCost });

// the roof: up on the north wall's middle, its far side first (each new block against the one beyond it),
// in each row the blocks over the side walls first (on the wall tops, before anything between stands in the
// way), then the cell you stood on, from up on the roof
const roofCells = [];
for (let z = Z1; z >= Z0; z--) {
  const row = [];
  for (let x = X0; x <= X1; x++) if (!(x === X0 + 2 && z === Z0)) row.push({ x, y: G + 3, z });
  roofCells.push(...row.filter(c => c.x === X0 || c.x === X1), ...row.filter(c => c.x !== X0 && c.x !== X1));
}
put(X0 + 2.5, G + 3, Z0 + 0.5);
await sleep(250);
let roofOk = 0, roofFail = null;
for (const c of roofCells) { if (await placeAt(c, 'oak_planks')) roofOk++; else if (!roofFail) roofFail = c; }
put(X0 + 2.5, G + 4, Z0 + 1.5);
await sleep(250);
const last = { x: X0 + 2, y: G + 3, z: Z0 };
if (await placeAt(last, 'oak_planks')) roofOk++; else if (!roofFail) roofFail = last;
check('ch3: a roof of planks over all of it, every block a real click', roofOk === roofCells.length + 1, { placed: roofOk, of: roofCells.length + 1, failedAt: roofFail, cost: costOf() });
put(DOOR.x + 0.5, G + 1, Z1 + 4.5);
aim(X0 + 2.5, G + 2, Z0 + 2.5);
await sleep(1500);
await shot('house5-06-walls-and-roof');

// the old chest: a real click opens it, a real click on its card takes the torch
put(OLD.x + 0.5, G + 1, OLD.z + 2.5);
aim(OLD.x + 0.5, OLD.y + 0.6, OLD.z + 0.5);
await sleep(150);
const onChest = (() => { const t = game.interaction.target; return !!t && t.kind === 'block' && t.x === OLD.x && t.y === OLD.y && t.z === OLD.z; })();
await sleep(900);
await shot('house5-07-the-old-chest-circled');
await tap();
const chestUp = await until(() => game.inventoryScreen.isChestOpen, 2500);
check('ch3: a real click on the old chest opens it on the satchel\'s card; "Take the torch.", the torch circled on its shelf',
  onChest && !!chestUp && (await lineIs('take')) && (await textIs('Take the torch.')) && st().satchelRing === 'torch' && !!(await until(() => ringed('torch'), 3000)),
  { onChest, opened: !!chestUp, line: lineId(), shown: lineText(), ring: st().satchelRing });
await shot('house5-08-take-the-torch');
const took = await clickRinged('torch');
await sleep(300);
const shelf = W.chestAt(OLD.x, OLD.y, OLD.z);
check('ch3: a click takes the torch: in your hand, gone from the chest for good', took.ok && took.shelf && held() === 'torch' && !(shelf && shelf.items.includes('torch')), { click: took, held: held(), shelf: shelf && shelf.items });
await key('Escape');
await until(() => game.mode === 'play', 1500);
check('ch3: Esc closes the chest into play; "Put the torch inside your house.", circled in the middle of your house',
  game.mode === 'play' && (await lineIs('place')) && lineText() === 'Put the torch inside your house.' && !!st().ring && st().ring.kind === 'point' && Math.abs(st().ring.x - (X0 + 2.5)) < 0.4 && Math.abs(st().ring.z - (Z0 + 2.5)) < 0.4,
  { mode: game.mode, line: lineId(), shown: lineText(), ring: st().ring });

// first a torch out on the lawn, south-west of the house: it is not closed in
const lawnTorch = { x: X0 - 2, y: G + 1, z: Z1 + 2 };
put(lawnTorch.x + 0.5, G + 1, lawnTorch.z + 2.5);
const outside = await placeAt(lawnTorch, 'torch');
const alt = await textIs('Close it in: walls all round the torch, and a roof over it.');
check('ch3: a torch put down out on the lawn (a real click) turns the line into "Close it in: walls all round the torch, and a roof over it."',
  outside && alt && lineId() === 'place' && st().step === 'play', { placed: outside, line: lineId(), shown: lineText(), facts: S.debug.facts && { torchPlaced: S.debug.facts.torchPlaced, lit: S.debug.facts.lit } });
aim(X0 + 2.5, G + 1.6, Z0 + 2.5);
await sleep(1200);
await shot('house5-09-close-it-in');

// then in at the doorway, and one on the floor in the room's far corner
put(DOOR.x + 0.5, G + 1, Z1 + 0.5);
await sleep(150);
put(room.x, room.y, room.z + 0.6);
const inTorch = { x: X0 + 1, y: G + 1, z: Z0 + 1 };
const tIn = performance.now();
const inside = await placeAt(inTorch, 'torch');
const ended = await until(() => st().step !== 'play', 3000);
check('ch3: a torch put down inside your house with a real click: lit, the chapter ends, and the light is your home',
  inside && !!ended && st().goalDone === true && !!S.debug.home && S.debug.home.x === inTorch.x && S.debug.home.y === inTorch.y && S.debug.home.z === inTorch.z,
  { placed: inside, step: st().step, goalDone: st().goalDone, home: S.debug.home, after: r2((performance.now() - tIn) / 1000) });
const want = ['Press E, then click the planks.', 'Hold left click to place blocks: four walls and a roof.', 'The old chest in the yard has a torch: click it.', 'Take the torch.', 'Put the torch inside your house.', 'Close it in: walls all round the torch, and a roof over it.'];
check('ch3: the step line went through every step in order', JSON.stringify(linesSeen) === JSON.stringify(want), { seen: linesSeen });
// the lit house: from out on the lawn as the thought comes up, then from inside (the story goes back to work
// a few seconds later)
const far = { x: DOOR.x + 4, z: Z1 + 6 };
put(far.x + 0.5, W.topY(far.x, far.z) + 1, far.z + 0.5);
aim(DOOR.x + 0.5, G + 1.8, Z0 + 2.5);
await until(() => st().thought, 4000);
await sleep(500);
await shot('house5-10-the-lit-house-mine');
put(room.x, room.y, room.z + 0.6);
aim(X0 + 1.5, G + 1.2, Z0 + 1.5);
await sleep(700);
if (game.layer === 'game') await shot('house5-11-lit-inside');
await until(() => thoughts.length, 4000);
check('ch3: the thought "Mine."', thoughts[0] === 'Mine.', { thoughts });
clearInterval(lineTimer);
S.update = realUpdate;
return { log, hooks, gen: g0, fails: log.filter(l => l.startsWith('FAIL')).length };
