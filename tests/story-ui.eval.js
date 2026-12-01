// Smoke eval for lane J, story v3 (body of an async function: game, sleep, shot): the step line, the crayon
// ring and its edge arrow, and the four tallies, by day and at night. The director is held still and the
// fields it will fill (state.stepLine, state.ring, state.tallies, state.satchelRing) are set by hand, on a small
// scene built for the purpose: a tree, a wall with one block missing, a chest. Every picture comes with a
// check of what the page really drew. Also: the phase 3 words still work (goal, strike, nudge, thought,
// Things to do), the reduced-motion path, and the per-frame cost with everything showing.
//   node tests/smoke.mjs --lane J4 --port 8417 --out /private/tmp/claude-501/gallery-J4/shots --eval tests/story-ui.eval.js
// (The whole story played from the office to the ending is tests/e2e-story2.eval.js.)
const S = game.story, st = S && S.state, UI = game.storyUi;
const out = { checks: {}, fails: [], cost: {}, notes: {} };
if (!S || S.isStub || !st || !S.debug) return { error: 'no story engine' };
if (!UI || UI.isStub) return { error: 'the story UI fell back to its stub' };
const { BLOCK, BLOCKS } = await import('/src/world/blocks.js');
const { currentStep, stepLine } = await import('/src/story/steps.js');
const { createTally, FIGHT } = await import('/src/story/fight.js');

const $ = sel => document.querySelector(sel), $$ = sel => [...document.querySelectorAll(sel)];
const shown = el => {
  if (!el || el.hidden) return false;
  const cs = getComputedStyle(el);
  return cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0.05;
};
const check = (name, ok, extra) => { out.checks[name] = extra === undefined ? !!ok : { ok: !!ok, ...extra }; if (!ok) out.fails.push(name); };
const keep = () => { if (game.mode !== 'play') game.debugPlay(); };
const frames = n => new Promise(res => { const f = () => (--n <= 0 ? res() : requestAnimationFrame(f)); requestAnimationFrame(f); });
const me = game.localPlayer;

// ---------------------------------------------------------------- into the island, the director held still
S.debug.goto(6);
for (let i = 0; i < 40 && !(st.layer === 'game' && game.layer === 'game'); i++) await sleep(100);
await sleep(1500);
keep();
const bookBefore = shown($('.st-book'));
S.update = () => {};                                   // from here on the story's fields are set by hand
const clear = () => Object.assign(st, { goal: '', goalDone: false, nudge: '', thought: '', stepLine: null, ring: null, tallies: null, satchelRing: null });
const set = o => Object.assign(st, o);
clear();
set({ chapter: 1, layer: 'game' });
game.time.speed = 0;

// ---------------------------------------------------------------- a small scene on flat ground
const W = game.world, AIR = 0, PAD = 7;
// the solid ground of a column (grass tufts and flowers do not count)
const groundY = (x, z) => { let y = W.topY(x, z); while (y > 0 && !BLOCKS[W.get(x, y, z)].solid) y--; return y; };
// How far a pad round x, z is from flat, dry and open: the columns that would need more than tidying.
function rough(x, z) {
  if (x < PAD + 2 || z < PAD + 2 || x > W.sx - PAD - 3 || z > W.sz - PAD - 3) return Infinity;
  const t = groundY(x, z);
  if (t <= W.sea + 1 || W.get(x, t, z) !== BLOCK.grass.id) return Infinity;
  let n = 0;
  for (let dz = -PAD; dz <= PAD; dz++) for (let dx = -PAD; dx <= PAD; dx++) {
    const g = groundY(x + dx, z + dz);
    if (Math.abs(g - t) > 1) n += Math.abs(g - t);
  }
  return n;
}
// the least rough place 10 to 40 blocks from the desk (the desk and its chair stay as they are)
let spot = null, best = Infinity;
const px0 = Math.floor(me.body.pos.x), pz0 = Math.floor(me.body.pos.z);
for (let dz = -40; dz <= 40; dz += 2) for (let dx = -40; dx <= 40; dx += 2) {
  const d = Math.max(Math.abs(dx), Math.abs(dz));
  if (d < 10) continue;
  const n = rough(px0 + dx, pz0 + dz) + d * 0.05;
  if (n < best) { best = n; spot = { x: px0 + dx, z: pz0 + dz, y: groundY(px0 + dx, pz0 + dz) + 1 }; }
}
if (!spot) return { error: 'no dry ground within 40 blocks of the meadow for the scene' };
out.notes.spot = { ...spot, rough: +best.toFixed(1) };
const put = (x, y, z, key) => { const id = BLOCK[key] ? BLOCK[key].id : AIR; if (W.get(x, y, z) !== id) W.set(x, y, z, id, { by: me.id }); };
const G = spot.y;                                      // feet stand at G; the ground is G - 1
// level the pad: grass at G - 1 (on soil where the ground was lower), nothing above it
for (let dz = -PAD; dz <= PAD; dz++) for (let dx = -PAD; dx <= PAD; dx++) {
  const x = spot.x + dx, z = spot.z + dz;
  for (let y = G + 9; y >= G; y--) put(x, y, z, 'air');
  for (let y = G - 2; y > 0 && !BLOCKS[W.get(x, y, z)].solid; y--) put(x, y, z, 'dirt');
  put(x, G - 1, z, 'grass');
}
// the tree: a trunk four high with a crown, ahead and to the left
const TREE = { x: spot.x - 3, y: G + 1, z: spot.z - 6 };
for (let y = G; y <= G + 3; y++) put(TREE.x, y, TREE.z, 'oak_log');
for (let y = G + 3; y <= G + 5; y++) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
  if (y === G + 3 && !dx && !dz) continue;
  if (y === G + 5 && dx && dz) continue;
  put(TREE.x + dx, y, TREE.z + dz, 'oak_leaves');
}
// the wall: planks three wide and three high, one block missing (an air cell to ring)
const CELL = { x: spot.x + 2, y: G + 1, z: spot.z - 5 };
for (let y = G; y <= G + 2; y++) for (let x = CELL.x - 1; x <= CELL.x + 1; x++) {
  if (x === CELL.x && y === CELL.y) continue;
  put(x, y, CELL.z, 'oak_planks');
}
// the chest, nearer, to the right
const CHEST = { x: spot.x + 5, y: G, z: spot.z - 3 };
put(CHEST.x, CHEST.y, CHEST.z, 'chest');

const stand = () => { Object.assign(me.body.pos, { x: spot.x + 0.5, y: G, z: spot.z + 0.5 }); me.body.vel.x = me.body.vel.y = me.body.vel.z = 0; };
// Turn to face a cell's centre (forward is (-sin yaw, 0, -cos yaw)), `turn` radians further to the left.
function face(c, turn = 0, pitch = null) {
  stand();
  const b = me.body.pos, dx = c.x + 0.5 - b.x, dz = c.z + 0.5 - b.z, dy = c.y + 0.5 - (b.y + 1.62);
  me.yaw = Math.atan2(-dx, -dz) + turn;
  me.pitch = pitch === null ? Math.atan2(dy, Math.hypot(dx, dz)) : pitch;
}
stand();
face(TREE);
await sleep(1500);                                     // the new blocks are meshed and lit

// ---------------------------------------------------------------- reading what was drawn
const stepText = () => { const el = $$('.st-step').find(e => !e.hidden); return el ? el.querySelector('.st-step-words').textContent : null; };
const stepKeys = () => { const el = $$('.st-step').find(e => !e.hidden); return el ? [...el.querySelectorAll('.st-keys > *')].map(k => (k.tagName.toLowerCase() === 'kbd' ? k.textContent : k.getAttribute('aria-label'))) : null; };
const svgShown = sel => { const el = $(sel); return !!el && el.style.display !== 'none' && $('.st-ring').style.display !== 'none'; };
function ringNow() {
  const loop = svgShown('.st-ring-loop'), arrow = svgShown('.st-ring-arrow');
  const read = (sel, re) => { const m = re.exec($(sel).getAttribute('transform') || ''); return m ? m.slice(1).map(Number) : null; };
  return {
    loop, arrow,
    at: loop ? read('.st-ring-loop', /translate\(([-\d.]+) ([-\d.]+)\) scale\(([-\d.]+) ([-\d.]+)\)/) : null,
    arrowAt: arrow ? read('.st-ring-arrow', /translate\(([-\d.]+) ([-\d.]+)\) rotate\(([-\d.]+)\)/) : null,
  };
}
// where the renderer itself says a point is on screen (the ring must agree with it)
const onScreen = (x, y, z) => { const p = game.renderer.project({ x, y, z }); return [Math.round(p.x), Math.round(p.y), p.visible]; };
const VW = window.innerWidth, VH = window.innerHeight;
const tallyNow = () => $$('.st-tally').map(t => ({
  type: t.dataset.type, on: t.querySelectorAll('.st-tally-stroke.is-on').length, strokes: t.querySelectorAll('.st-tally-stroke').length,
  full: t.classList.contains('is-full'), label: t.getAttribute('aria-label'),
}));
// Run the story UI in slow motion (its own clock only), so a 0.4 s change can be photographed part way.
const realUpdate = UI.update;
const slow = k => { UI.update = k === 1 ? realUpdate : dt => realUpdate(dt * k); };
const timeIt = async (obj, key, ms) => {
  const f = obj[key], samples = [];
  obj[key] = function (...a) { const s0 = performance.now(); const r = f.apply(this, a); samples.push(performance.now() - s0); return r; };
  await sleep(ms);
  obj[key] = f;
  samples.sort((a, b) => a - b);
  if (!samples.length) return null;
  return { median: +samples[samples.length >> 1].toFixed(3), p95: +samples[Math.floor(samples.length * 0.95)].toFixed(3), max: +samples[samples.length - 1].toFixed(3), n: samples.length };
};

const GOALS = ['', 'Punch a tree.', 'Make planks, then a wooden pickaxe.', 'Build a little house of your own before dark, and light it.', 'Make it through the night.', 'Go down into the cave and find something that shines.'];
const has = keys => k => keys.includes(k);
// a step exactly as the director will get it: from steps.js
const stepOf = (ch, facts, extra) => ({ ...currentStep(ch, { has: has([]), ...facts }), done: false, pulse: false, ...extra });
const ringOn = (c, kind = 'block') => ({ x: c.x, y: c.y, z: c.z, kind, r: 0 });
// chapter 3 with planks in hand: the build step. No step counts since phase 5, but the line still draws a
// count: the count checks below give the build step a made-up one.
const BUILDING = { held: 'oak_planks', holdsBlock: true };

// ================================================================ the pictures, by day and at night
async function pass(tag, t, checks) {
  game.time.t = t;
  clear(); keep();
  await sleep(1400);                                   // the palette follows the time of day

  // ---- a step with keycaps: E, the mouse's left button, scroll
  set({ chapter: 2, goal: GOALS[2], stepLine: stepOf(2, {}) });
  face(TREE, 0, -0.05);
  await sleep(900);
  if (checks) check('step: Press E. with an E keycap', stepText() === 'Press E.' && String(stepKeys()) === 'E', { text: stepText(), keys: stepKeys(), goal: $('.st-goal-text').textContent });
  await shot('j-' + tag + '-01-step-key-E');

  set({ chapter: 1, goal: GOALS[1], stepLine: stepOf(1, { nearTree: true }), ring: ringOn(TREE) });
  face(TREE);
  await sleep(900);
  let r = ringNow();
  if (checks) {
    const p = onScreen(TREE.x + 0.5, TREE.y + 0.5, TREE.z + 0.5);
    check('ring on the trunk: a ring, no arrow, where the renderer says the block is', r.loop && !r.arrow && Math.hypot(r.at[0] - p[0], r.at[1] - p[1]) < Math.max(8, r.at[2] * 0.3),
      { ring: r.at, block: p, text: stepText(), keys: stepKeys() });
  }
  await shot('j-' + tag + '-02-ring-trunk-left-click');

  // a block in hand: the extra step, the ring stays on the trunk
  set({ stepLine: stepOf(1, { nearTree: true, held: 'oak_planks', holdsBlock: true }) });
  await sleep(1100);
  if (checks) check('step: scroll to something that is not a block', stepText() === 'Scroll to something that is not a block.' && String(stepKeys()) === 'scroll', { text: stepText(), keys: stepKeys() });
  await shot('j-' + tag + '-03-step-scroll');

  // ---- a counting step, the ring on an air cell
  set({ chapter: 3, goal: GOALS[3], stepLine: { ...stepOf(3, BUILDING), n: 3, of: 9 }, ring: ringOn(CELL, 'cell') });
  face(CELL);
  await sleep(1100);
  r = ringNow();
  if (checks) {
    const p = onScreen(CELL.x + 0.5, CELL.y + 0.5, CELL.z + 0.5);
    check('counting step: (3 of 9) woven into the sentence', stepText() === 'Hold left click to place blocks: four walls and a roof (3 of 9).' && stepText() === stepLine(st.stepLine), { text: stepText() });
    check('ring on an air cell', r.loop && !r.arrow && Math.hypot(r.at[0] - p[0], r.at[1] - p[1]) < Math.max(8, r.at[2] * 0.3), { ring: r.at, cell: p });
  }
  await shot('j-' + tag + '-04-count-ring-cell');
  if (checks) {
    // the count climbs: same sentence, no slide, only the number changes
    const before = $$('.st-step').find(e => !e.hidden);
    set({ stepLine: { ...stepOf(3, BUILDING), n: 4, of: 9 } });
    await frames(3);
    check('a count going up changes the number, not the line', stepText() === 'Hold left click to place blocks: four walls and a roof (4 of 9).' && $$('.st-step').find(e => !e.hidden) === before && $$('.st-step').filter(e => !e.hidden).length === 1, { text: stepText() });
  }

  // ---- the tick and the slide between two steps (the story UI's clock slowed ten times)
  set({ stepLine: stepOf(3, { built: true }), ring: ringOn(CHEST) });   // "The old chest in the yard has a torch: click it."
  face(CHEST);
  await sleep(900);
  slow(0.1);
  set({ stepLine: stepOf(3, { built: true, chestOpen: true }), ring: null });             // "Take the torch."
  await sleep(1250);
  const both = $$('.st-step').filter(e => !e.hidden);
  await shot('j-' + tag + '-05-tick');
  await sleep(1500);
  const mid = $$('.st-step').filter(e => !e.hidden).map(e => ({ text: e.querySelector('.st-step-words').textContent, opacity: +(e.style.opacity || 1), y: e.style.transform }));
  await shot('j-' + tag + '-06-slide');
  slow(1);
  await sleep(700);
  if (checks) {
    check('between two steps: both lines are there, the old one ticked and leaving, the new one coming in', both.length === 2 && mid.length === 2
      && mid.some(m => m.text === 'The old chest in the yard has a torch: click it.' && m.opacity < 1 && /translateY\(-/.test(m.y))
      && mid.some(m => m.text === 'Take the torch.' && m.opacity > 0 && m.opacity < 1 && /translateY\(\d/.test(m.y)), { mid });
    const after = $$('.st-step').filter(e => !e.hidden);
    check('after the slide: one line, at rest', after.length === 1 && stepText() === 'Take the torch.' && !after[0].style.transform && !after[0].style.opacity, { text: stepText() });
  }

  // ---- the ring on a chest
  set({ stepLine: stepOf(3, { built: true }), ring: ringOn(CHEST) });
  face(CHEST);
  await sleep(1100);
  r = ringNow();
  if (checks) {
    const p = onScreen(CHEST.x + 0.5, CHEST.y + 0.5, CHEST.z + 0.5);
    check('ring on the chest', r.loop && !r.arrow && Math.hypot(r.at[0] - p[0], r.at[1] - p[1]) < Math.max(8, r.at[2] * 0.3), { ring: r.at, chest: p, text: stepText() });
  }
  await shot('j-' + tag + '-07-ring-chest');

  // ---- the edge arrow: the tree to the left, to the right, behind
  set({ chapter: 1, goal: GOALS[1], stepLine: stepOf(1, {}), ring: ringOn(TREE) });
  const arrows = {};
  for (const [name, turn] of [['left', -1.25], ['right', 1.25], ['behind', Math.PI - 0.5]]) {
    face(TREE, turn, 0);
    await sleep(1000);
    arrows[name] = ringNow();
    await shot('j-' + tag + '-08-arrow-' + name);
  }
  if (checks) {
    const a = arrows, deg = v => ((v % 360) + 360) % 360;
    check('arrow, tree to the left: at the left, pointing left, no ring', a.left.arrow && !a.left.loop && a.left.arrowAt[0] < VW * 0.35 && Math.abs(deg(a.left.arrowAt[2]) - 180) < 30, { arrow: a.left.arrowAt });
    check('arrow, tree to the right: at the right, pointing right, no ring', a.right.arrow && !a.right.loop && a.right.arrowAt[0] > VW * 0.65 && (deg(a.right.arrowAt[2]) < 30 || deg(a.right.arrowAt[2]) > 330), { arrow: a.right.arrowAt });
    check('arrow, tree behind: at a side of the view, pointing the shorter way round, no ring', a.behind.arrow && !a.behind.loop && a.behind.arrowAt[0] > VW * 0.65 && (deg(a.behind.arrowAt[2]) < 35 || deg(a.behind.arrowAt[2]) > 325), { arrow: a.behind.arrowAt });
    // straight up and straight down keep clear of the goal and the hotbar
    face(TREE, 0, -1.2); await sleep(500);
    const up = ringNow();
    face(TREE, 0, 1.2); await sleep(500);
    const down = ringNow();
    check('arrow above and below: between the toasts and the goal, above the hotbar', up.arrow && !up.loop && up.arrowAt[1] < 170 && up.arrowAt[1] > 70 && down.arrow && down.arrowAt[1] < VH - 130 && down.arrowAt[1] > VH * 0.6, { up: up.arrowAt, down: down.arrowAt });
    // straight behind, the view swaying a little either way: the arrow keeps its side
    const sides = new Set();
    for (let i = 0; i < 12; i++) { face(TREE, Math.PI + (i % 2 ? 0.04 : -0.04), 0); await frames(2); const a = ringNow(); sides.add(a.arrow ? (a.arrowAt[0] > VW / 2 ? 'right' : 'left') : 'none'); }
    check('arrow, tree straight behind: it does not flip from side to side', sides.size === 1 && !sides.has('none'), { sides: [...sides] });
  }

  // ---- the four tallies: nothing yet, part way, full
  const tally = createTally();
  set({ chapter: 4, goal: GOALS[4], stepLine: stepOf(4, { swordHeld: true, tallies: tally.list() }), ring: null, tallies: tally.list() });
  face(TREE, 0.5, -0.05);
  await sleep(1000);
  const t0 = tallyNow();
  await shot('j-' + tag + '-09-tallies-0');
  for (let i = 0; i < 10; i++) tally.count('zombie', me.id, me.id);
  for (let i = 0; i < 4; i++) tally.count('skeleton', me.id, me.id);
  for (let i = 0; i < 7; i++) tally.count('spider', me.id, me.id);
  tally.count('blot', null, me.id);                    // a blot that burst by itself: no stroke
  set({ tallies: tally.list() });
  await sleep(1300);
  const t1 = tallyNow();
  await shot('j-' + tag + '-10-tallies-part');
  for (const k of FIGHT.kinds) for (let i = 0; i < 10; i++) tally.count(k, me.id, me.id);
  set({ tallies: tally.list() });
  await sleep(1300);
  const t2 = tallyNow();
  await shot('j-' + tag + '-11-tallies-full');
  if (checks) {
    check('tallies at 0: four creatures, ten faint strokes each, none on', t0.length === 4 && String(t0.map(x => x.type)) === String(FIGHT.kinds) && t0.every(x => x.on === 0 && x.strokes === 10 && !x.full), { t0 });
    check('tallies part way: 10, 4, 7, 0 and only the full one ticked', String(t1.map(x => x.on)) === '10,4,7,0' && String(t1.map(x => x.full)) === 'true,false,false,false', { t1 });
    check('tallies full: all four ticked', t2.every(x => x.on === 10 && x.full) && tally.done, { t2 });
  }
  set({ tallies: null });
}
await pass('day', 0.30, true);
await pass('night', 0.82, false);

// ================================================================ the rest, by day
game.time.t = 0.30;
clear(); keep();
await sleep(1200);

// ---- a step that has dragged on: the line breathes and the ring grows
set({ chapter: 1, goal: GOALS[1], stepLine: stepOf(1, { nearTree: true }), ring: ringOn(TREE) });
face(TREE);
await sleep(900);
const calm = ringNow();
set({ stepLine: stepOf(1, { nearTree: true }, { pulse: true }) });
await sleep(700);
const loud = ringNow();
check('pulse: the step line breathes and the ring grows', !!$('.st-step-tag.is-pulse') && $('.st-ring').classList.contains('is-loud') && loud.loop && loud.at[2] > calm.at[2] * 1.08, { calm: calm.at, loud: loud.at });
await shot('j-day-12-pulse');
set({ stepLine: stepOf(1, { nearTree: true }) });

// ---- the last step of a chapter, done: ticked and kept
set({ stepLine: stepOf(1, { nearTree: true }, { done: true }) });
await sleep(600);
await shot('j-day-13-step-done');
check('a done step keeps its tick and stays', $$('.st-step').filter(e => !e.hidden).length === 1 && stepText() === 'Hold left click on its trunk.');

// ---- hidden while a thought, the satchel or the pause card is showing; never both
set({ stepLine: stepOf(1, { nearTree: true }), thought: '...huh.' });
await frames(3);
const duringThought = ringNow();
set({ thought: '' });
await frames(3);
const calls = [];
const screen = game.inventoryScreen, hadHighlight = typeof screen.highlight === 'function', realHighlight = screen.highlight;
screen.highlight = key => { calls.push(key); if (hadHighlight) return realHighlight.call(screen, key); };
set({ chapter: 2, goal: GOALS[2], stepLine: stepOf(2, { satchelOpen: true }), ring: ringOn(TREE), satchelRing: 'oak_planks' });
game.openInventory('satchel');
await sleep(700);
const inSatchel = { ring: ringNow(), text: stepText(), keys: stepKeys(), over: $('.st-goalbox').classList.contains('is-over'), goal: shown($('.st-goal')) };
const tagBox = $$('.st-step').find(e => !e.hidden).getBoundingClientRect(), cardBox = $('.inv-card').getBoundingClientRect();
await shot('j-day-14-step-over-satchel');
set({ stepLine: stepOf(2, { satchelOpen: true, has: has(['oak_planks']) }), satchelRing: 'wood_pickaxe' });
await sleep(900);
await shot('j-day-15-step-over-satchel-next');
const inSatchel2 = stepText();
set({ satchelRing: null });
await frames(3);
game.closeOverlay();
await frames(3);
keep();
if (hadHighlight) screen.highlight = realHighlight; else delete screen.highlight;
check('hidden during a thought', !duringThought.loop && !duringThought.arrow);
check('satchel open: no ring, no goal, the step line above the card', !inSatchel.ring.loop && !inSatchel.ring.arrow && !inSatchel.goal && inSatchel.over
  && inSatchel.text === 'Click the planks.' && tagBox.bottom <= cardBox.top + 1 && tagBox.top >= 0, { text: inSatchel.text, tag: [Math.round(tagBox.top), Math.round(tagBox.bottom)], cardTop: Math.round(cardBox.top) });
check('satchel open: the next step slides in above the card', inSatchel2 === 'Click the wooden pickaxe.', { text: inSatchel2 });
check('satchelRing is passed to inventoryScreen.highlight when it changes, once each', String(calls) === 'oak_planks,wood_pickaxe,', { calls, hadHighlight });
set({ chapter: 1, goal: GOALS[1], stepLine: stepOf(1, { nearTree: true }), ring: ringOn(TREE) });
face(TREE);
await sleep(600);
const back = ringNow();
game.bus.emit('input:lock', { locked: false });        // as when Esc lets the pointer go: the pause card
await sleep(500);
const paused = { mode: game.mode, ring: ringNow(), step: $$('.st-step').some(e => shown(e)) };
keep();
await sleep(400);
const resumed = { ring: ringNow(), text: stepText(), mode: game.mode };
check('back in play the ring is back; on the pause card the ring and the step line are gone', back.loop && paused.mode === 'paused' && !paused.ring.loop && !paused.ring.arrow && !paused.step && resumed.ring.loop && resumed.text === 'Hold left click on its trunk.',
  { back: [back.loop, back.arrow], paused: [paused.mode, paused.ring.loop, paused.ring.arrow, paused.step], resumed: [resumed.mode, resumed.ring.loop, resumed.ring.arrow, resumed.text] });

// ---- a point ring: r metres round a place (where the torch goes)
set({ chapter: 3, goal: GOALS[3], stepLine: stepOf(3, { built: true, torchTaken: true }), ring: { x: spot.x + 0.5, y: G + 0.6, z: spot.z - 3.5, kind: 'point', r: 1.1 } });
face({ x: spot.x, y: G - 0.5, z: spot.z - 4 });
await sleep(900);
const point = ringNow();
check('a point ring: a circle r metres wide at that depth', point.loop && Math.abs(point.at[2] - point.at[3]) < 0.5 && point.at[2] > 60, { ring: point.at });
await shot('j-day-16-ring-point');

// ---- phase 3's words still work: the strike, the nudge, the thought, Things to do
set({ chapter: 1, goal: GOALS[1], stepLine: stepOf(1, { nearTree: true }), ring: ringOn(TREE), nudge: 'Hold left click on a tree trunk.' });
face(TREE);
await sleep(1500);
const nudgeShown = shown($('.st-nudge')) && $('.st-nudge').textContent === 'Hold left click on a tree trunk.';
set({ goalDone: true, nudge: '', stepLine: null, ring: null });
await sleep(900);
const struck = $('.st-goal').classList.contains('is-done') && $('.st-goal-strike').width > 20;
set({ thought: '...huh.' });
await sleep(1500);
const thoughtShown = shown($('.st-thought')) && $('.st-thought').textContent === '...huh.';
await shot('j-day-17-goal-struck-thought');
check('phase 3: the nudge, the goal\'s strike and the thought', nudgeShown && struck && thoughtShown && !$$('.st-step').some(e => shown(e)), { nudgeShown, struck, thoughtShown });
clear();
set({ chapter: 6 });
await sleep(900);
check('phase 3: Things to do after the ending', bookBefore && shown($('.st-book')) && !shown($('.st-goal')) && !$$('.st-step').some(e => shown(e)), { bookBefore });
// state.step is the director's phase word and stays one: the line is read from state.stepLine only
const phaseWord = st.step;
set({ chapter: 1, goal: GOALS[1], step: 'play', stepLine: null });
await sleep(1200);
const wordOnly = shown($('.st-goal')) && !$$('.st-step').some(e => shown(e));
st.step = stepOf(1, { nearTree: true });                 // a step line put in the wrong field draws nothing
await sleep(600);
const wrongField = !$$('.st-step').some(e => shown(e));
st.step = 'play';
set({ stepLine: stepOf(1, { nearTree: true }) });
await sleep(900);
check('state.step is only ever the phase word: the line comes from state.stepLine', wordOnly && wrongField && stepText() === 'Hold left click on its trunk.', { wordOnly, wrongField, text: stepText() });
st.step = phaseWord;
set({ stepLine: null });

// ================================================================ cost, with the ring and the tallies showing
const full = createTally();
for (let i = 0; i < 6; i++) { full.count('zombie', me.id, me.id); full.count('spider', me.id, me.id); }
set({ chapter: 4, goal: GOALS[4], stepLine: stepOf(4, { swordHeld: true }), ring: ringOn(TREE), tallies: full.list(), nudge: '' });
face(TREE);
await sleep(800);
out.cost.ringAndTallies = await timeIt(UI, 'update', 3000);
face(TREE, 1.25, 0);
await sleep(400);
out.cost.arrowAndTallies = await timeIt(UI, 'update', 2000);
// the view turning all the time: a new transform every frame
let spin = true;
(function turn() { if (!spin) return; me.yaw += 0.004; requestAnimationFrame(turn); })();
face(TREE, -0.3);
out.cost.turning = await timeIt(UI, 'update', 2500);
spin = false;
check('cost: storyUi.update p95 at most 0.2 ms with the ring and the tallies showing', out.cost.ringAndTallies.p95 <= 0.2 && out.cost.arrowAndTallies.p95 <= 0.2 && out.cost.turning.p95 <= 0.2, out.cost);

// ================================================================ prefers-reduced-motion: no slide
// A second story UI, made while the page says it prefers reduced motion, driven by hand.
{
  const before = new Set(document.getElementById('ui').children);
  const realMatch = window.matchMedia;
  window.matchMedia = q => (/reduced-motion/.test(q) ? { matches: true, media: q, addEventListener() {}, removeEventListener() {} } : realMatch.call(window, q));
  const { createStoryUi } = await import('/src/ui/story-ui.js');
  const quiet = createStoryUi(game);
  window.matchMedia = realMatch;
  const mine = [...document.getElementById('ui').children].filter(el => !before.has(el));
  const box = mine.find(el => el.classList.contains('st-goalbox')), live = () => [...box.querySelectorAll('.st-step')].filter(e => !e.hidden);
  UI.update = () => {};
  clear();
  set({ chapter: 3, goal: GOALS[3], stepLine: stepOf(3, { built: true }) });
  face(CHEST);
  quiet.update(0.016); quiet.update(0.016);
  set({ stepLine: stepOf(3, { built: true, chestOpen: true }) });
  const moved = [];
  for (let i = 0; i < 30; i++) { quiet.update(0.016); for (const e of live()) if (e.style.transform) moved.push(e.style.transform); }
  const end = live();
  check('reduced motion: the tick shows, the lines swap, nothing slides', moved.length === 0 && end.length === 1 && end[0].querySelector('.st-step-words').textContent === 'Take the torch.' && !end[0].style.opacity, { moved: moved.length, lines: end.length });
  for (const el of mine) el.remove();
  UI.update = realUpdate;
}

clear();
out.notes.view = [VW, VH];
out.notes.highlight = hadHighlight ? 'game.inventoryScreen.highlight exists' : 'game.inventoryScreen.highlight is not there yet (lane K): the call was made on a stand-in';
return out;
