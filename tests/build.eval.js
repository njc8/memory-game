// Chapter 3 built on its pencil plan (phase 5, lane build), in a real page:
//   node tests/smoke.mjs --lane build5 --port 8153 --out /private/tmp/claude-501/gallery-build5/<run> --eval tests/build.eval.js
// Chapter 3 from its start, as a player who comes to it from chapter 1's tree, with real input (smoke.mjs
// __input: real keys and real mouse presses; a smoke page has no pointer lock, so a tap on the canvas is one
// left click): the walk to the house's plan along the painted path (W held, the view turned along the path),
// a block put down off the plan (refused: nothing placed, no swing, the line breathes), every outline filled
// with a real click, the old chest opened with a click and the torch taken with a click on its card, the
// torch refused out on the grass, then put down in the room, and the chapter's end.
// The view is aimed by setting the player's yaw and pitch; to fill the outlines the player is put on each side
// of the house in turn (walking round it is the controller's own test). Every check is PASS or FAIL with what
// it saw. Screenshots: build5-<n>-<what>.png.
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
const S = game.story, D = game.desktop, C = game.cinema, W = game.world, p = game.localPlayer;
const st = () => (S && S.state) || {};
const cv = document.getElementById('game');
const PL = game.places && game.places.housePlan, OLD = game.places && game.places.oldChest, YARD = game.places && game.places.yard;
const r2 = v => +Number(v).toFixed(2);
const held = () => (p.inventory && typeof p.inventory.held === 'function' ? p.inventory.held() : null);
const { BLOCKS } = await import('/src/world/blocks.js');
const { nearestTree, standable } = await import('/src/story/route.js');
const { raycastVoxels } = await import('/src/world/raycast.js');
const keyOf = id => (BLOCKS[id] ? BLOCKS[id].key : String(id));
const EYE = game.config.player.eye;
hook('the player is put on each side of the house to fill it, and the view is aimed by setting yaw and pitch', 'walking round a house and steering a drag by pixels are the controller\'s and the input\'s own tests; the walk to the house, every outline, the chest, the torch and the refusals are real keys and clicks');

// ---------------------------------------------------------------- real input
const key = async (code, ms = 60) => { await __input('keydown', code); await sleep(ms); await __input('keyup', code); };
const canvasPoint = () => { for (const [x, y] of [[640, 400], [900, 520], [900, 220], [330, 220], [330, 600], [1100, 400], [160, 420]]) if (document.elementFromPoint(x, y) === cv) return [x, y]; return null; };
const frame = () => new Promise(r => requestAnimationFrame(() => r()));
let clicks = 0;
async function tap() {
  const pt = canvasPoint();
  if (!pt) return false;
  clicks++;
  await __input('move', pt[0], pt[1]); await __input('down'); await frame(); await sleep(30); await __input('up'); await frame(); await sleep(40);
  return true;
}
const shown = el => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 2 && r.height > 2 && getComputedStyle(el).visibility !== 'hidden'; };
async function clickEl(el) {
  const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  clicks++;
  await __input('move', x, y); await __input('down'); await sleep(45); await __input('up'); await sleep(90);
  return [Math.round(x), Math.round(y)];
}
const card = name => document.querySelector('.lh-menu:not([hidden]) .lh-card--' + name);
async function ensurePlay(where) {
  await sleep(120);
  if (game.mode === 'play') return true;
  if (card('resume')) { await clickEl(card('resume')); clicks--; await until(() => game.mode === 'play', 2000); }
  if (game.mode !== 'play') { game.debugPlay(); hook('debugPlay() ' + where, 'the game was in mode ' + game.mode + ' there, not play'); }
  return game.mode === 'play';
}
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
let lastLine = '', pulses = 0, wasPulse = false;
const watchLine = () => {
  const l = st().stepLine, t = l ? l.text : '';
  if (t && t !== lastLine) { lastLine = t; linesSeen.push(t); }
  const pu = !!(l && l.pulse);
  if (pu && !wasPulse) pulses++;
  wasPulse = pu;
};
const lineTimer = setInterval(watchLine, 30);
const thoughts = [];
game.bus.on('story:thought', e => thoughts.push(e && e.text));
// the hand's swings, counted
let swings = 0;
if (game.hand && typeof game.hand.swing === 'function') { const sw = game.hand.swing.bind(game.hand); game.hand.swing = (...a) => { swings++; return sw(...a); }; }

// ---------------------------------------------------------------- standing, aiming
function put(x, y, z) { p.body.pos.x = x; p.body.pos.y = y; p.body.pos.z = z; p.body.vel.x = p.body.vel.y = p.body.vel.z = 0; }
function aim(tx, ty, tz) {
  const ex = p.body.pos.x, ey = p.body.pos.y + EYE, ez = p.body.pos.z;
  const dx = tx - ex, dy = ty - ey, dz = tz - ez;
  p.yaw = Math.atan2(-dx, -dz); p.pitch = Math.atan2(dy, Math.hypot(dx, dz));
}
const target = () => game.interaction.target;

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

// ---------------------------------------------------------------- the plan
const cells = PL ? PL.cells : [];
const xs = cells.map(c => c.x), zs = cells.map(c => c.z);
const X0 = Math.min(...xs), X1 = Math.max(...xs), Z0 = Math.min(...zs), Z1 = Math.max(...zs), G = PL ? PL.door.y - 1 : 0, ROOF = G + 3;
const left = () => cells.filter(c => W.get(c.x, c.y, c.z) === 0);
const filled = () => cells.length - left().length;
const doorOut = PL ? { x: PL.door.x + (PL.door.x === X1 ? 1 : PL.door.x === X0 ? -1 : 0), z: PL.door.z + (PL.door.z === Z1 ? 1 : PL.door.z === Z0 ? -1 : 0) } : null;
check('the island has a plan of a house: 38 empty outlines, a doorway and a room', !!PL && cells.length === 38 && left().length === 38 && X1 - X0 === 3 && Z1 - Z0 === 3,
  { plan: PL && { x0: X0, z0: Z0, g: G, door: PL.door, inside: PL.inside }, gen: W.genInfo && W.genInfo.housePlan, genMs: W.genInfo && W.genInfo.phases });

// ================================================================ chapter 3 from where chapter 2 left you
// chapter 1 first, for a place in the island: by chapter 1's tree, where a player who has just punched it and
// made a pickaxe would be when chapter 3 begins
await intoPlay(1);
const tree = nearestTree(W, { x: YARD.x, y: YARD.y, z: YARD.z }, { radius: 40 });
// a few steps from the trunk, with the house in sight (no leaves or hill between)
const solidId = id => !!(BLOCKS[id] && BLOCKS[id].solid);
const inSight = (x, y, z, tx, ty, tz) => {
  const o = { x, y: y + EYE, z }, d = { x: tx - x, y: ty - o.y, z: tz - z }, l = Math.hypot(d.x, d.y, d.z);
  const hit = raycastVoxels(W, o, { x: d.x / l, y: d.y / l, z: d.z / l }, l - 1, solidId);
  return !hit;
};
let start = null;
for (let r = 3; r <= 6 && !start; r++) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
  const x = tree.x + dx * r, z = tree.z + dz * r, y = W.topY(x, z) + 1;
  if (!start && standable(W, x, y, z) && inSight(x + 0.5, y, z + 0.5, PL.centre.x, PL.centre.y + 1, PL.centre.z)) start = { x: x + 0.5, y, z: z + 0.5 };
}
if (!start) { const y = W.topY(tree.x + 3, tree.z) + 1; start = { x: tree.x + 3.5, y, z: tree.z + 0.5 }; }
put(start.x, start.y, start.z);
await sleep(400);
hook('the player is put by chapter 1\'s tree before chapter 3', 'chapters 1 and 2 are other evals\'; this is where they leave you');
const ok3 = await intoPlay(3);
const t3 = performance.now(), clicks0 = clicks;
linesSeen.length = 0; lastLine = ''; pulses = 0; watchLine();
const at0 = { x: r2(p.body.pos.x), z: r2(p.body.pos.z) }, fromHouse = r2(Math.hypot(p.body.pos.x - PL.centre.x, p.body.pos.z - PL.centre.z));
const f0 = { x: -Math.sin(p.yaw), z: -Math.cos(p.yaw) }, to0 = { x: PL.centre.x - p.body.pos.x, z: PL.centre.z - p.body.pos.z };
const facing0 = r2((f0.x * to0.x + f0.z * to0.z) / Math.hypot(to0.x, to0.z));
const sk = game.sketch;
const drawn = await until(() => { const s = game.renderer && game.renderer.stats && game.renderer.stats.sketch; return s && s.cells === 38 ? s : null; }, 4000);
check('ch3 begins where chapter 2 left you, by the tree, turned toward the house; every outline is sketched in and only the plan takes blocks',
  ok3 && Math.hypot(p.body.pos.x - start.x, p.body.pos.z - start.z) < 0.6 && facing0 > 0.98 && !!sk && sk.only === true && sk.cells().length === 38 && !!drawn,
  { at: at0, fromHouse, facing: facing0, sketch: sk && { only: sk.only, cells: sk.cells().length }, drawn: drawn && drawn.cells });
check('ch3: the goal, and the line "Click the pencil outlines to build your house (0 of 38)."',
  st().goal === 'Build a little house of your own before dark, and light it.' && (await lineIs('build')) && (await textIs('Click the pencil outlines to build your house (0 of 38).')),
  { goal: st().goal, line: lineId(), shown: lineText() });
const route0 = await until(() => S.debug.route && S.debug.route.ready && S.debug.route, 6000);
check('ch3: the painted path leads to the house\'s doorway', !!route0 && route0.targets.length === 1 && route0.targets[0].x === PL.door.x && route0.targets[0].z === PL.door.z && route0.length > 4,
  { route: route0 && { targets: route0.targets, length: route0.length } });
await sleep(1500);
await shot('build5-01-chapter3-start-the-outlines-ahead');

// ---------------------------------------------------------------- the walk, W held, turned along the path
let off = 0, steps = 0, jumps = 0, walked = false;
const tw = performance.now();
await __input('keydown', 'KeyW');
let lastPos = { x: p.body.pos.x, z: p.body.pos.z, t: performance.now() };
while (performance.now() - tw < 40000) {
  const b = p.body.pos, path = S.route;
  if (Math.hypot(b.x - (doorOut.x + 0.5), b.z - (doorOut.z + 0.5)) < 1.2) { walked = true; break; }
  let tx = doorOut.x + 0.5, tz = doorOut.z + 0.5;
  if (path && path.length) {
    let bi = 0, bd = Infinity;
    for (let i = 0; i < path.length; i++) { const d = Math.hypot(path[i].x + 0.5 - b.x, path[i].z + 0.5 - b.z); if (d < bd) { bd = d; bi = i; } }
    off = Math.max(off, bd);
    const n = path[Math.min(path.length - 1, bi + 2)];
    if (bi + 2 < path.length - 1 || Math.hypot(n.x + 0.5 - tx, n.z + 0.5 - tz) > 1.5) { tx = n.x + 0.5; tz = n.z + 0.5; }
  }
  p.yaw = Math.atan2(-(tx - b.x), -(tz - b.z)); p.pitch = -0.15;
  steps++;
  if (performance.now() - lastPos.t > 450) {
    if (Math.hypot(b.x - lastPos.x, b.z - lastPos.z) < 0.3) { await key('Space', 120); jumps++; }
    lastPos = { x: b.x, z: b.z, t: performance.now() };
  }
  await sleep(40);
}
await __input('keyup', 'KeyW');
await sleep(300);
const walkS = r2((performance.now() - tw) / 1000);
check('ch3: W held along the painted path brings you to the house\'s doorway', walked && off < 3.5,
  { seconds: walkS, furthestOffPath: r2(off), jumps, at: { x: r2(p.body.pos.x), z: r2(p.body.pos.z) }, doorOut });
// The house from the yard: from the yard point, or a step to the side of it when a sheep wanders between.
async function fromYard(name, ty = G + 1.8) {
  const keep = { x: p.body.pos.x, y: p.body.pos.y, z: p.body.pos.z };
  for (const [dx, dz] of [[0, 0], [-2, 0], [2, 0], [0, 2], [-2, 2], [2, 2]]) {
    const x = YARD.x + dx, z = YARD.z + dz;
    put(x, W.topY(Math.floor(x), Math.floor(z)) + 1, z);
    aim(PL.centre.x, ty, PL.centre.z);
    await sleep(300);
    const o = { x: p.body.pos.x, y: p.body.pos.y + EYE, z: p.body.pos.z }, d = { x: PL.centre.x - o.x, y: ty - o.y, z: PL.centre.z - o.z }, l = Math.hypot(d.x, d.y, d.z);
    const e = game.entities && game.entities.raycast ? game.entities.raycast(o, { x: d.x / l, y: d.y / l, z: d.z / l }, l) : null;
    if (!e) break;
  }
  await sleep(1100);
  const out = { text: lineText(), line: lineId(), n: st().stepLine && st().stepLine.n };
  await shot(name);
  put(keep.x, keep.y, keep.z);
  await sleep(150);
  return out;
}
await fromYard('build5-02-the-outlines-from-the-yard');

// ---------------------------------------------------------------- the outlines, with real clicks
// The stand spots: two blocks out from the middle of each wall (the doorway's side first), then the room.
const spots = [];
const mid = { x: (X0 + X1 + 1) / 2, z: (Z0 + Z1 + 1) / 2 };
const sides = [[{ x: X0 + 1, z: Z1 + 2 }, { x: X0 + 2, z: Z1 + 2 }], [{ x: X1 + 2, z: Z0 + 1 }, { x: X1 + 2, z: Z0 + 2 }], [{ x: X0 + 1, z: Z0 - 2 }, { x: X0 + 2, z: Z0 - 2 }], [{ x: X0 - 2, z: Z0 + 1 }, { x: X0 - 2, z: Z0 + 2 }]];
// (the doorway's side first)
sides.sort((a, b) => Math.hypot(a[0].x - doorOut.x, a[0].z - doorOut.z) - Math.hypot(b[0].x - doorOut.x, b[0].z - doorOut.z));
for (const side of sides) { const s = side.find(c => standable(W, c.x, G + 1, c.z)); if (s) spots.push(s); }
spots.push({ x: mid.x, z: mid.z, inside: true });
const aims = c => [[0.5, 0.5, 0.5], [0.5, 0.95, 0.5], [0.5, 0.05, 0.5], [0.05, 0.5, 0.5], [0.95, 0.5, 0.5], [0.5, 0.5, 0.05], [0.5, 0.5, 0.95]].map(([a, b, d]) => [c.x + a, c.y + b, c.z + d]);
let fills = 0, ringLow = 0, ringSeen = 0, cornersWithPlanks = 0;
async function fillAt(c) {
  for (const [ax, ay, az] of aims(c)) {
    aim(ax, ay, az);
    await frame();
    const onIt = () => { const t = target(); return !!t && t.kind === 'sketch' && t.x === c.x && t.y === c.y && t.z === c.z; };
    if (!(await until(onIt, 250, 20))) continue;
    const r = st().ring, low = Math.min(...left().map(q => q.y));
    if (r) { ringSeen++; if (r.kind === 'cell' && r.y === low && left().some(q => q.x === r.x && q.y === r.y && q.z === r.z)) ringLow++; }
    const hand = held();
    await tap();
    if (await until(() => W.get(c.x, c.y, c.z) === c.id, 1200, 30)) {
      fills++;
      if (hand === 'oak_planks' && keyOf(c.id) === 'oak_log') cornersWithPlanks++;
      return true;
    }
  }
  return false;
}
let refusal = null, half = null;
async function refuse() {
  // the planks into your hand with a real key (the fills have brought them to the hotbar), then a click on
  // the grass a few blocks off the house: nothing is placed, the hand does not swing, the line breathes
  const slot = p.inventory.slots.indexOf('oak_planks');
  if (slot < 0 || slot > 8) return { ok: false, why: 'no planks on the hotbar', slots: p.inventory.slots.slice(0, 9) };
  await key('Digit' + (slot + 1));
  await until(() => held() === 'oak_planks', 1000);
  const keep = { x: p.body.pos.x, y: p.body.pos.y, z: p.body.pos.z };
  put(doorOut.x + 0.5, G + 1, doorOut.z + 0.5);
  await sleep(100);
  const g = { x: doorOut.x + (doorOut.x - PL.door.x) * 2, z: doorOut.z + (doorOut.z - PL.door.z) * 2 };
  aim(g.x + 0.5, G + 0.98, g.z + 0.5);
  await frame();
  const onGrass = await until(() => { const t = target(); return !!t && t.kind === 'block' && t.x === g.x && t.z === g.z && t.py === G + 1; }, 600, 20);
  const before = W.get(g.x, G + 1, g.z), sw = swings, pu = pulses;
  await tap();
  await sleep(250);
  const pulsed = !!(st().stepLine && st().stepLine.pulse) || pulses > pu;
  await shot('build5-04-refused-off-the-plan');
  put(keep.x, keep.y, keep.z);
  await sleep(100);
  return { ok: !!onGrass && held() === 'oak_planks' && W.get(g.x, G + 1, g.z) === before && before === 0 && swings === sw && pulsed, onGrass: !!onGrass, held: held(), placed: keyOf(W.get(g.x, G + 1, g.z)), swung: swings - sw, pulsed, line: lineText() };
}
const tb = performance.now();
for (let pass = 0; pass < 3 && left().length; pass++) {
  for (const s of spots) {
    if (!left().length) break;
    put(s.x + (s.inside ? 0 : 0.5), G + 1, s.z + (s.inside ? 0 : 0.5));
    await sleep(120);
    const todo = left().sort((a, b) => a.y - b.y);
    for (const c of todo) {
      if (W.get(c.x, c.y, c.z) !== 0) continue;
      await fillAt(c);
      if (!refusal && fills >= 4) refusal = await refuse();
      if (!half && fills === 19) {
        // half built, from the yard, with the step line and its count
        half = await fromYard('build5-03-half-built-19-of-38');
      }
    }
  }
}
const buildS = r2((performance.now() - tb) / 1000);
check('ch3: a block put down off the plan is refused: nothing placed, no swing, the line breathes its sentence', !!refusal && refusal.ok, refusal);
check('ch3: half way the line counts the outlines: "Click the pencil outlines to build your house (19 of 38)."', !!half && half.text === 'Click the pencil outlines to build your house (19 of 38).' && half.n === 19, half);
check('ch3: every outline filled with a real click, each with its own block (logs at the corners though planks were in hand)',
  left().length === 0 && fills === 38 && cells.every(c => W.get(c.x, c.y, c.z) === c.id) && cornersWithPlanks > 0,
  { fills, left: left().map(c => [c.x, c.y, c.z]), cornersWithPlanks, seconds: buildS, spots: spots.length });
check('ch3: while you build the ring sits on the nearest outline of the lowest unfinished layer', ringSeen > 30 && ringLow >= ringSeen - 2, { ringSeen, ringLow });

// ---------------------------------------------------------------- the old chest and the torch
const chestLine = (await lineIs('chest')) && (await textIs('The old chest in the yard has a torch: click it.'));
const route1 = await until(() => { const r = S.debug.route; return r && r.ready && r.targets[0].x === OLD.x && r.targets[0].z === OLD.z ? r : null; }, 6000);
check('ch3: the house stands: the line goes to the old chest, circled, and the painted path leads there',
  chestLine && !!st().ring && st().ring.x === OLD.x && st().ring.z === OLD.z && !!route1 && !!game.sketch && game.sketch.cells().length === 0,
  { line: lineId(), shown: lineText(), ring: st().ring, route: route1 && route1.targets });
put(OLD.x + 0.5, G + 1, OLD.z + 2.5);
aim(OLD.x + 0.5, OLD.y + 0.6, OLD.z + 0.5);
await sleep(200);
const onChest = (() => { const t = target(); return !!t && t.kind === 'block' && t.x === OLD.x && t.y === OLD.y && t.z === OLD.z; })();
await tap();
const chestUp = await until(() => game.inventoryScreen.isChestOpen, 2500);
check('ch3: a real click on the old chest opens it; "Take the torch.", the torch circled on its shelf',
  onChest && !!chestUp && (await lineIs('take')) && (await textIs('Take the torch.')) && st().satchelRing === 'torch' && !!(await until(() => ringed('torch'), 3000)),
  { onChest, opened: !!chestUp, line: lineId(), shown: lineText(), ring: st().satchelRing });
const took = await clickRinged('torch');
await sleep(300);
const shelf = W.chestAt(OLD.x, OLD.y, OLD.z);
await key('Escape');
await until(() => game.mode === 'play', 1500);
check('ch3: a click takes the torch into your hand; Esc; "Put the torch inside your house.", circled in the middle of the room, the path back to the doorway',
  took.ok && held() === 'torch' && !(shelf && shelf.items.includes('torch')) && (await lineIs('place')) && (await textIs('Put the torch inside your house.'))
  && !!st().ring && st().ring.kind === 'point' && Math.abs(st().ring.x - PL.centre.x) < 0.01 && Math.abs(st().ring.z - PL.centre.z) < 0.01
  && !!(await until(() => { const r = S.debug.route; return r && r.targets[0].x === PL.door.x && r.targets[0].z === PL.door.z; }, 6000)),
  { click: took, held: held(), shelf: shelf && shelf.items, line: lineId(), shown: lineText(), ring: st().ring, route: S.debug.route && S.debug.route.targets });

// the torch out on the grass first: refused
const lawn = { x: doorOut.x + (doorOut.x - PL.door.x) * 2, z: doorOut.z + (doorOut.z - PL.door.z) * 2 };
put(doorOut.x + 0.5, G + 1, doorOut.z + 0.5);
aim(lawn.x + 0.5, G + 0.98, lawn.z + 0.5);
await frame();
const onLawn = await until(() => { const t = target(); return !!t && t.kind === 'block' && t.x === lawn.x && t.z === lawn.z; }, 600, 20);
const sw1 = swings, pu1 = pulses;
await tap();
await sleep(250);
check('ch3: the torch put down out on the grass is refused too: not placed, no swing, the line breathes',
  !!onLawn && W.get(lawn.x, G + 1, lawn.z) === 0 && held() === 'torch' && swings === sw1 && (pulses > pu1 || !!(st().stepLine && st().stepLine.pulse)) && st().step === 'play',
  { onLawn: !!onLawn, there: keyOf(W.get(lawn.x, G + 1, lawn.z)), held: held(), swung: swings - sw1, pulses: pulses - pu1 });
// then in the room: from the doorway, on the floor of its far corner
const inTorch = { x: PL.inside.x0 + (PL.door.x === X0 ? 1 : 0), y: G + 1, z: PL.inside.z0 + (PL.door.z === Z0 ? 1 : 0) };
put(PL.door.x + 0.5, G + 1, PL.door.z + 0.5);
aim(inTorch.x + 0.5, G + 0.98, inTorch.z + 0.5);
await frame();
const onFloor = await until(() => { const t = target(); return !!t && t.kind === 'block' && t.px === inTorch.x && t.py === inTorch.y && t.pz === inTorch.z; }, 600, 20);
const tIn = performance.now();
await tap();
const ended = await until(() => st().step !== 'play', 3000);
const chapterS = r2((performance.now() - t3) / 1000);
check('ch3: the torch put down in the room with a real click: the chapter ends, and the torch is your home',
  !!onFloor && keyOf(W.get(inTorch.x, inTorch.y, inTorch.z)) === 'torch' && !!ended && st().goalDone === true && !!S.debug.home && S.debug.home.x === inTorch.x && S.debug.home.z === inTorch.z && game.sketch === null,
  { onFloor: !!onFloor, there: keyOf(W.get(inTorch.x, inTorch.y, inTorch.z)), step: st().step, home: S.debug.home, after: r2((performance.now() - tIn) / 1000), sketch: game.sketch });
const want = ['Click the pencil outlines to build your house.', 'The old chest in the yard has a torch: click it.', 'Take the torch.', 'Put the torch inside your house.'];
check('ch3: the step line went through every step in order', JSON.stringify(linesSeen) === JSON.stringify(want), { seen: linesSeen });
// the lit house: from the yard as the thought comes up, then from inside
await until(() => st().thought, 4000);
await fromYard('build5-05-the-lit-house-mine', G + 1.7);
put(PL.door.x + 0.5, G + 1, PL.door.z + 0.5);
aim(inTorch.x + 0.5, G + 1.3, inTorch.z + 0.5);
await sleep(700);
if (game.layer === 'game') await shot('build5-06-lit-inside');
await until(() => thoughts.length, 4000);
check('ch3: the thought "Mine."', thoughts[0] === 'Mine.', { thoughts });
clearInterval(lineTimer);
return { log, hooks, clicks: clicks - clicks0, fills, seconds: { walk: walkS, build: buildS, chapter: chapterS }, fails: log.filter(l => l.startsWith('FAIL')).length };
