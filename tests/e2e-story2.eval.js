// The whole of story mode v3 (docs/STORY.md), from the two lines on black to the meadow, for
//   node tests/smoke.mjs --lane C4 --port 8404 --eval tests/e2e-story2.eval.js --out <dir>
// It takes several minutes: the arrivals, the dives and the ending run as in the game.
//
// Played for real wherever a real input is cheap (smoke.mjs __input: real keys, real mouse presses): standing
// up, walking the office floor, using the cooler and the printer, sitting down, Play, a held left click on the
// trunk and the rubble, E and the clicks in the satchel, the click that fills a sketched cell, the clicks that
// open the two chests and take what is in them, the torch put down, one monster beaten with two clicks, the
// card you wake up from. A smoke page has no pointer lock, so the mouse is drag-look: a still press is a held
// button and a tap is a click, as src/player/input.js falls back to.
// What goes through a debug hook or a direct call, and why, is listed at the end of the result ("hooks").
// The story's own clock runs faster (debug.hurry 1.5) only through its plain waits: the stretch before the
// break and the errand, and a thought's hold. Arrivals, dives and the ending run at 1.
// Every check is PASS or FAIL with what it saw. Screenshots: story3-<part>-<what>.png.
const log = [], hooks = [];
const check = (name, ok, extra) => log.push((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' ' + JSON.stringify(extra) : ''));
const hook = (what, why) => { if (!hooks.some(h => h.startsWith(what + ':'))) hooks.push(what + ': ' + why); };
const T0 = performance.now(), BUDGET = 545000;       // smoke.mjs allows the eval 600 s
const left = () => BUDGET - (performance.now() - T0);
let guard = null;                                     // run on every poll while set (the fight keeps you alive with it)
const until = async (fn, ms = 10000, every = 50) => {
  const t0 = performance.now();
  for (;;) {
    let v = null;
    try { if (guard) guard(); v = fn(); } catch (e) { v = null; }
    if (v) return v;
    if (performance.now() - t0 > Math.min(ms, Math.max(0, left()))) return null;
    await sleep(every);
  }
};
const frame = () => new Promise(r => requestAnimationFrame(() => r()));
const S = game.story, D = game.desktop, C = game.cinema, O = game.office, W = game.world, p = game.localPlayer;
const w = game.walker, E = game.entities, A = game.audio, I = game.items, cam = game.renderer.camera;
const H = O && O.haunt, cv = document.getElementById('game');
const st = () => (S && S.state) || {};
const r2 = v => +Number(v).toFixed(2);
const at3 = q => (q ? [r2(q.x), r2(q.y), r2(q.z)] : null);
const wrap = a => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;
const seat = O && O.seat, mon = O && O.monitor;
const distTo = q => (q ? Math.hypot(cam.position.x - q.x, cam.position.y - q.y, cam.position.z - q.z) : Infinity);
const atSeat = () => distTo(seat) < 0.06;
const held = () => (p.inventory && typeof p.inventory.held === 'function' ? p.inventory.held() : p.inventory.slots[p.inventory.selected]) || null;
const has = k => p.unlocked.has(k);

// ---------------------------------------------------------------- what was heard, and what went wrong
const events = [];
const HEAR = ['story:step', 'story:layer', 'story:thought', 'story:done', 'story:music', 'story:chapter', 'desktop:window', 'desktop:opening', 'desktop:play',
  'desktop:break', 'desktop:screen', 'desktop:task', 'layer', 'office:posture', 'office:use', 'office:lights', 'office:clack', 'office:page', 'office:printer',
  'office:sheep', 'entity:died', 'entity:hurt', 'entity:spawned', 'block:placed', 'block:broken', 'chest:taken', 'player:died', 'player:respawned', 'mode'];
for (const name of HEAR) game.bus.on(name, e => events.push({ name, e, at: performance.now() }));
const heard = (name, since = 0, pred = () => true) => events.filter(v => v.name === name && v.at >= since && pred(v.e || {}));
const seen = (name, since, pred) => heard(name, since, pred)[0];
const flips = [];
game.bus.on('layer', e => flips.push({ layer: e.layer, at: performance.now(), wipe: C && C.wipeState, posture: w && w.posture, locked: game.input.locked }));
const stepsLog = [];
game.bus.on('story:step', e => stepsLog.push({ ch: e.chapter, step: e.step, at: performance.now() }));
// anything the page complains of from here on (smoke.mjs also prints them, and fails the run on an error)
const said = [];
for (const level of ['error', 'warn']) {
  const real = console[level];
  console[level] = (...a) => { try { said.push(level + ': ' + a.map(v => (v && v.message) || String(v)).join(' ').slice(0, 200)); } catch (e) { /* keep going */ } real.apply(console, a); };
}

// ---------------------------------------------------------------- real input
const key = async (code, ms = 60) => { await __input('keydown', code); await sleep(ms); await __input('keyup', code); };
// A point of the page where the canvas itself is under the pointer.
const canvasPoint = () => { for (const [x, y] of [[640, 400], [900, 520], [900, 220], [330, 220], [330, 600], [1100, 400], [160, 420]]) if (document.elementFromPoint(x, y) === cv) return [x, y]; return null; };
// A real tap on the canvas: with drag-look that is one left click, on whatever is under the crosshair.
async function tap() {
  const pt = canvasPoint();
  if (!pt) return false;
  await __input('move', pt[0], pt[1]); await __input('down'); await sleep(50); await __input('up'); await sleep(90);
  return true;
}
// A real press on the canvas, held still (a held left button) until done() or `ms`.
async function holdLeft(done, ms) {
  const pt = canvasPoint();
  if (!pt) return { ok: false, why: 'the canvas is not under the pointer' };
  await __input('move', pt[0], pt[1]); await __input('down');
  const t0 = performance.now();
  let ok = false;
  while (performance.now() - t0 < ms) { if (done()) { ok = true; break; } await sleep(40); }
  await __input('up'); await sleep(90);
  return { ok, ms: Math.round(performance.now() - t0) };
}
const shown = el => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 2 && r.height > 2 && getComputedStyle(el).visibility !== 'hidden'; };
async function clickEl(el) {
  const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  await __input('move', x, y); await __input('down'); await sleep(45); await __input('up'); await sleep(90);
  return [Math.round(x), Math.round(y)];
}
const card = name => document.querySelector('.lh-menu:not([hidden]) .lh-card--' + name);
// Play has to be going on: a "click to continue" card is clicked, anything else is put right and noted.
async function ensurePlay(where) {
  await sleep(120);
  if (game.mode === 'play') return true;
  if (card('resume')) { await clickEl(card('resume')); await until(() => game.mode === 'play', 2000); }
  if (game.mode !== 'play') { game.debugPlay(); hook('debugPlay() ' + where, 'the game was in mode ' + game.mode + ' there, not play'); }
  return game.mode === 'play';
}

const ready = !!S && !S.isStub && !!S.debug && !!C && !C.isStub && !!D && !D.isStub && !!O && !O.isStub && !!w && !w.isStub && !!H && !H.isStub && !!game.officeUi && !game.officeUi.isStub;
check('every story module is the real one (the story, the room, the haunt, the computer, the camera, the walker, the office words)', ready,
  { story: !!S && !S.isStub, office: !!O && !O.isStub, haunt: !!H && !H.isStub, desktop: !!D && !D.isStub, cinema: !!C && !C.isStub, walker: !!w && !w.isStub, officeUi: !!game.officeUi && !game.officeUi.isStub });
if (!ready) return log;
S.debug.hurry(1);
try { A.unlock(); } catch (e) { /* no audio: nothing here listens for it */ }
const { OPENING } = await import('/src/story/office-words.js');
const { FIGHT } = await import('/src/story/fight.js');
const KINDS = FIGHT.kinds;

// ---------------------------------------------------------------- the office floor: walking with W held
const B = O.bounds, HW = game.config.player.halfWidth;
const RES = 0.25, GROW = HW + 0.1;
const nx = Math.ceil((B.x1 - B.x0) / RES), nz = Math.ceil((B.z1 - B.z0) / RES);
const floorBoxes = ((O.ground && O.ground.boxes) || []).filter(q => q.y0 < B.floorY + 1.8 && q.y1 > B.floorY + 0.01);
const pointOf = (ix, iz) => ({ x: B.x0 + (ix + 0.5) * RES, z: B.z0 + (iz + 0.5) * RES });
const open = new Uint8Array(nx * nz);
for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
  const { x, z } = pointOf(ix, iz);
  let ok = x >= B.x0 + GROW && x <= B.x1 - GROW && z >= B.z0 + GROW && z <= B.z1 - GROW;
  for (const q of floorBoxes) if (ok && x > q.x0 - GROW && x < q.x1 + GROW && z > q.z0 - GROW && z < q.z1 + GROW) ok = false;
  open[iz * nx + ix] = ok ? 1 : 0;
}
function nearestOpen(x, z) {
  let best = -1, bd = Infinity;
  for (let i = 0; i < open.length; i++) {
    if (!open[i]) continue;
    const q = pointOf(i % nx, Math.floor(i / nx)), d = Math.hypot(q.x - x, q.z - z);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}
// A way round the furniture: breadth first over a quarter-metre grid, the boxes grown by half a body.
function routeTo(x, z) {
  const from = nearestOpen(w.pos.x, w.pos.z), to = nearestOpen(x, z);
  if (from < 0 || to < 0) return null;
  const prev = new Int32Array(open.length).fill(-1), queue = [from];
  prev[from] = from;
  for (let h = 0; h < queue.length && prev[to] < 0; h++) {
    const i = queue[h], ix = i % nx, iz = Math.floor(i / nx);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const jx = ix + dx, jz = iz + dz;
      if (jx < 0 || jz < 0 || jx >= nx || jz >= nz) continue;
      const j = jz * nx + jx;
      if (!open[j] || prev[j] >= 0) continue;
      if (dx && dz && (!open[iz * nx + jx] || !open[jz * nx + ix])) continue;
      prev[j] = i; queue.push(j);
    }
  }
  if (prev[to] < 0) return null;
  const path = [];
  for (let i = to; i !== from; i = prev[i]) path.push(pointOf(i % nx, Math.floor(i / nx)));
  return path.reverse();
}
// Walk there on your feet: a real W held down, the view steered at each point of the way.
async function walkTo(x, z, { stop = 0.3, ms = 30000, each = null } = {}) {
  const path = routeTo(x, z);
  if (!path) return { ok: false, why: 'no way there' };
  const t0 = performance.now();
  let walked = 0, last = { x: w.pos.x, z: w.pos.z }, why = '';
  await __input('keydown', 'KeyW');
  outer: for (const q of path) {
    for (;;) {
      if (w.posture !== 'standing') { why = 'no longer standing'; break outer; }
      const dx = q.x - w.pos.x, dz = q.z - w.pos.z;
      if (Math.hypot(x - w.pos.x, z - w.pos.z) < stop) break outer;
      if (Math.hypot(dx, dz) < 0.18) break;
      if (!C.active) { w.yaw = Math.atan2(-dx, -dz); w.pitch = 0; }
      await frame();
      if (each) each();
      walked += Math.hypot(w.pos.x - last.x, w.pos.z - last.z); last = { x: w.pos.x, z: w.pos.z };
      if (performance.now() - t0 > ms) { why = 'took too long'; break outer; }
    }
  }
  await __input('keyup', 'KeyW');
  await sleep(200);
  return { ok: !why, why, walked: r2(walked), seconds: r2((performance.now() - t0) / 1000), to: r2(Math.hypot(x - w.pos.x, z - w.pos.z)) };
}
const thingOf = kind => (O.things || []).find(t => t.kind === kind) || null;
const middle = t => ({ x: (t.x0 + t.x1) / 2, y: (t.y0 + t.y1) / 2, z: (t.z0 + t.z1) / 2 });
// Turn to a thing with a scripted look (it turns the standing view), then say what is under the crosshair.
async function face(t) { await C.lookAt(middle(t), 0.35); await sleep(90); return w.target; }
// Up out of the chair with a real W.
async function standUp() {
  await until(() => !C.active && !w.locked && game.mode === 'play', 6000);
  await __input('keydown', 'KeyW');
  const atOnce = w.posture;
  await __input('keyup', 'KeyW');
  await until(() => C.afoot, 3000);
  await sleep(100);
  return atOnce === 'standing' && C.afoot;
}
// Back to your desk, your chair under the crosshair, and a real click on it.
async function sitDownByChair(each) {
  const walk = await walkTo(O.stand.x, O.stand.z, { stop: 0.25, each });
  const chair = thingOf('chair');
  const tgt = chair ? await face(chair) : null;
  if (tgt && tgt.kind === 'chair') await tap();
  const down = await until(() => w.posture === 'seated' && !C.active, 4000);
  return { walk, target: tgt && tgt.kind, seated: !!down };
}
// Is lane D's page drawn over the monitor right now?
const pageDrawn = () => { const el = D.debug && D.debug.screen; return !!D.rect && !!el && getComputedStyle(el).visibility !== 'hidden'; };
const playBtn = () => (D.debug && D.debug.screen ? D.debug.screen.querySelector('.dk-play') : null);
// A real click on Play, from the chair. Falls back to the button's own click.
async function pressPlay(tag) {
  const btn = playBtn(), t0 = performance.now();
  let real = false, at = null;
  if (btn && shown(btn) && w.posture === 'seated') {
    const r = btn.getBoundingClientRect(), el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (el && el.closest && el.closest('.dk-play')) { at = await clickEl(btn); real = !!seen('desktop:play', t0); }
  }
  if (!seen('desktop:play', t0)) {
    if (D.debug && D.debug.pressPlay) D.debug.pressPlay(); else S.debug.play();
    hook('desktop.debug.pressPlay() ' + tag, 'a real click on Play did not land there (the button was not under the pointer)');
  }
  return { real, at };
}

// ---------------------------------------------------------------- the island: where you stand and what you aim at
const keyOf = id => (I.itemOfBlock ? I.itemOfBlock(id) : String(id));
const free = (x, y, z) => { const b = W.get(x, y, z); return b === 0 || /tall_grass|flower/.test(keyOf(b) || ''); };
const solid = (x, y, z) => { const b = W.get(x, y, z); return b !== 0 && !/water|tall_grass|flower|torch|lantern|sign/.test(keyOf(b) || ''); };
const standable = (x, y, z) => solid(x, y - 1, z) && free(x, y, z) && free(x, y + 1, z);
const EYE = game.config.player.eye;
function put(x, y, z) { p.body.pos.x = x + 0.5; p.body.pos.y = y; p.body.pos.z = z + 0.5; p.body.vel.x = p.body.vel.y = p.body.vel.z = 0; }
function aim(tx, ty, tz) {
  const ex = p.body.pos.x, ey = p.body.pos.y + EYE, ez = p.body.pos.z;
  const dx = tx - ex, dy = ty - ey, dz = tz - ez;
  p.yaw = Math.atan2(-dx, -dz); p.pitch = Math.atan2(dy, Math.hypot(dx, dz));
}
hook('story.debug.skip() on a thought\'s hold (chapters 1, 2, 3)', 'the four seconds a thought stays up are a plain wait; chapter 1\'s is photographed first and chapter 4\'s is let run');
hook('the island player is put where each thing is, and the view is aimed by setting yaw and pitch', 'walking the island and steering a drag by pixels are the controller\'s and the input\'s own tests; this run is about the story');
const same = (a, b) => !!a && !!b && a.x === b.x && a.y === b.y && a.z === b.z;
const onTarget = (t, kind) => { const tg = game.interaction.target; return !!tg && tg.kind === kind && tg.x === t.x && tg.y === t.y && tg.z === t.z; };
// Places to stand round a cell, nearest first.
function spotsRound(t, rs = [1, 2, 3], dys = [0, -1, 1, -2, 2, -3]) {
  const out = [];
  for (const r of rs) for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
    if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
    for (const dy of dys) { const x = t.x + dx, y = t.y + dy, z = t.z + dz; if (standable(x, y, z)) out.push({ x, y, z, d: Math.hypot(dx, dy + EYE - 0.5, dz) }); }
  }
  return out.sort((a, b) => a.d - b.d);
}
// Nothing but air (and the cell itself) between an eye over spot s and the middle of cell t.
function clearLine(s, t) {
  const ex = s.x + 0.5, ey = s.y + EYE, ez = s.z + 0.5, dx = t.x + 0.5 - ex, dy = t.y + 0.5 - ey, dz = t.z + 0.5 - ez;
  const len = Math.hypot(dx, dy, dz);
  if (len > game.config.player.reach - 0.3) return false;
  for (let d = 0.1; d < len; d += 0.1) {
    const x = Math.floor(ex + dx * d / len), y = Math.floor(ey + dy * d / len), z = Math.floor(ez + dz * d / len);
    if (x === t.x && y === t.y && z === t.z) return true;
    if (W.get(x, y, z) !== 0) return false;
  }
  return true;
}
// Stand where the crosshair really lands on t (a block, or a sketched cell): the island is another one every run.
async function standToHit(t, kind = 'block', first = []) {
  let tries = 0;
  for (const s of [...first.filter(q => standable(q.x, q.y, q.z)), ...spotsRound(t)]) {
    if (same(s, t) || !clearLine(s, t) || tries++ > 30) continue;
    put(s.x, s.y, s.z);
    aim(t.x + 0.5, t.y + 0.5, t.z + 0.5);
    await sleep(90);
    if (onTarget(t, kind)) return true;
  }
  return false;
}
// The step line as the story decided it, and as the page shows it.
const lineId = () => (st().stepLine ? (st().stepLine.id + (st().stepLine.instead ? '>' + st().stepLine.instead : '')) : null);
const lineText = () => [...document.querySelectorAll('.st-steps:not([hidden]) .st-step:not([hidden]) .st-step-words')].map(el => el.textContent.replace(/\s+/g, ' ').trim()).join(' | ');
const lineIs = async (id, ms = 4000) => !!(await until(() => lineId() === id, ms));
const lineSeen = { id: lineId, n: () => st().stepLine && st().stepLine.n, of: () => st().stepLine && st().stepLine.of };
// The circled thing on the satchel's or a chest's card.
const ringed = keyWanted => [...document.querySelectorAll('.inv-card .has-ring')].find(el => shown(el) && (!keyWanted || el.dataset.key === keyWanted)) || null;
async function clickRinged(keyWanted, what) {
  const el = await until(() => ringed(keyWanted), 3000);
  if (!el) return { ok: false, why: 'nothing on the card is circled for ' + keyWanted };
  await clickEl(el);
  return { ok: true, what, shelf: el.dataset.shelf != null };
}

// The way out of a chapter: its thought, back to work, the next office stretch (seated). Returns what it saw.
async function leaveChapter(ch, wantThought, skip = true) {
  const t0 = performance.now();
  const thought = wantThought ? await until(() => st().thought, 9000) : '';
  if (ch === 1 && thought) await shot('story3-' + ch + '4-thought');
  // a thought's hold is a plain wait: let it go (the way back to work itself runs at the story's own pace)
  if (skip) for (let i = 0; i < 40 && st().step === 'thought'; i++) { if (st().thought || !wantThought) S.debug.skip(); await sleep(120); }
  const leaving = await until(() => st().step === 'leave' || (st().chapter === ch + 1 && st().step === 'office'), 15000);
  const monstersAtLeave = E.list.filter(e => KINDS.includes(e.type) && !e.dying && !e.gone && e.state !== 'dissolve').length;
  let atScreen = false;
  const back = await until(() => { if (game.layer === 'office' && mon && distTo(mon) < 0.7) atScreen = true; return game.layer === 'office'; }, 15000, 16);
  const seated = await until(() => { if (mon && distTo(mon) < 0.7) atScreen = true; return st().chapter === ch + 1 && st().step === 'office' && atSeat() && !C.active; }, 12000, 16);
  return { thought, leaving: !!leaving, back: !!back, atScreen, seated: !!seated, closed: !!seen('desktop:window', t0, e => e.open === false), monstersAtLeave };
}
// The dive after Play: into the monitor, the flip under paint, play begins.
async function dive(ch, tPlay) {
  let closest = Infinity;
  const inGame = await until(() => { if (game.layer === 'office' && mon) closest = Math.min(closest, distTo(mon)); return game.layer === 'game'; }, 15000, 16);
  const flip = flips.find(f => f.layer === 'game' && f.at >= tPlay);
  const covered = !!(flip && flip.wipe && flip.wipe.kind === 'paint' && flip.wipe.phase === 'hold');
  const playing = await until(() => st().step === 'play' && !C.active, 12000);
  const noCard = !card('resume');
  await ensurePlay('after the dive into chapter ' + ch);
  await sleep(250);
  return { inGame: !!inGame, closest: r2(closest), covered, playing: !!playing, noCard, mode: game.mode, input: game.input.enabled, locked: game.input.locked };
}
// An arrival watched from wherever you are: what the room, the haunt and the screen did meanwhile.
function watcher() {
  const m = { glow: 0, drips: 0, dawn: 0, flower: 0, pages: 0, tufts: 0, fireflies: 0, wallGlow: 0, sunlight: 0, holding: 0, rowsMin: Infinity,
    blackout: false, dark: new Set(), modes: new Set(), monitors: new Set(), sheep: new Set(), jobs: new Set(), live: false, drawnStanding: 0, quad: false, samples: 0 };
  const look = () => {
    const o = O.state || {}, h = H.state || {};
    m.samples++;
    for (const k of ['glow', 'drips', 'dawn', 'flower']) if (Number(o[k]) > m[k]) m[k] = Number(o[k]);
    for (const k of ['pages', 'tufts', 'fireflies', 'wallGlow', 'sunlight', 'holding']) if (Number(h[k]) > m[k]) m[k] = Number(h[k]);
    if (Number.isFinite(o.rows)) m.rowsMin = Math.min(m.rowsMin, o.rows);
    if (o.blackout) m.blackout = true;
    m.dark.add(D.dark); m.modes.add(D.screenMode);
    for (const s of o.monitors || []) m.monitors.add(s);
    m.sheep.add(h.sheep);
    for (const j of h.jobs || []) m.jobs.add(j);
    if (h.live) m.live = true;
    if (h.screen && h.screen.shown && h.screen.mode === 'island') m.quad = true;
    if (w.posture === 'standing' && pageDrawn()) m.drawnStanding++;
  };
  const tell = () => ({ ...m, dark: [...m.dark], modes: [...m.modes], monitors: [...m.monitors], sheep: [...m.sheep], jobs: [...m.jobs], glow: r2(m.glow), drips: r2(m.drips), dawn: r2(m.dawn), flower: r2(m.flower) });
  return { m, look, tell };
}

// ================================================================ the opening
{
  // The eval starts a few seconds into the opening. If the first line has already gone, a save from inside
  // the opening is restored instead (story.fromJSON chapter 0), which plays it again from its first frame.
  const lineEl = document.querySelector('.os-line'), veil = document.querySelector('.os-veil');
  // (the first line is still to come, or it is on screen now: its words stay in the element after it has faded)
  const first = st().step === 'opening' && !!lineEl && game.officeUi.opening === true
    && (lineEl.textContent === '' || (lineEl.textContent === OPENING[0] && lineEl.classList.contains('is-on')));
  if (!first) {
    const again = S.fromJSON({ v: 3, chapter: 0, done: false, items: {}, track: {} });
    hook('story.fromJSON({v: 3, chapter: 0})', 'the first opening line had gone by the time the eval began (step ' + st().step + '), so the opening was played again as a save from inside it is');
    check('opening: a save from inside the opening plays it again', again === true && (await until(() => st().step === 'opening', 3000)) !== null, { step: st().step });
  }
  await until(() => st().step === 'opening' && w.locked, 3000);
  const held0 = { step: st().step, chapter: st().chapter, locked: w.locked, layer: game.layer };
  const lines = [], t0 = performance.now();
  let darkFloor = false, veilUp = false, rowsDuring = null;
  const office1 = await until(() => {
    const txt = lineEl ? lineEl.textContent : '';
    if (txt && lineEl.classList.contains('is-on') && lines[lines.length - 1] !== txt) lines.push(txt);
    if (veil && !veil.hidden) veilUp = true;
    const o = O.state || {};
    if (lines.length === 1 && rowsDuring === null) rowsDuring = { rows: o.rows, blackout: o.blackout };
    // the black has lifted (or is lifting) onto a floor whose lights are still out
    if (lines.length === OPENING.length && veil && (veil.hidden || veil.classList.contains('is-lifting')) && (o.blackout || o.rows === 0)) darkFloor = true;
    return st().chapter === 1 && st().step === 'office';
  }, 30000, 30);
  check('opening: chapter 0, step opening, the chair held, in the office', held0.step === 'opening' && held0.chapter === 0 && held0.locked === true && held0.layer === 'office', held0);
  check('opening: black, then the two lines one after the other, exactly as written', veilUp && lines.length === OPENING.length && lines.every((l, i) => l === OPENING[i]), { lines, veil: veilUp });
  check('opening: the room is dark under the words, and the black lifts onto a dark floor', !!rowsDuring && (rowsDuring.blackout === true || rowsDuring.rows === 0) && darkFloor, { underTheWords: rowsDuring, darkFloor });
  const o = O.state || {};
  check('opening: then the strip lights come on, every row, and stretch 1 begins with the computer awake', !!office1 && o.rows === o.rowsOf && o.rowsOf > 0 && !o.blackout && D.isOpen && !w.locked,
    { seconds: r2((performance.now() - t0) / 1000), rows: o.rows, of: o.rowsOf, blackout: o.blackout, desktop: D.isOpen, locked: w.locked, lit: heard('office:lights', t0).length });
}

// ================================================================ office 1: the break, the cooler, the first colour
{
  await until(() => atSeat() && !C.active && D.task, 5000);
  const task = D.task;
  check('office 1: seated at the inbox, the mouse the computer\'s, the page on the monitor', atSeat() && w.posture === 'seated' && !game.input.enabled && !game.input.locked && D.isOpen && pageDrawn() && !!task && game.renderer.handScene.visible === false,
    { cam: at3(cam.position), posture: w.posture, input: game.input.enabled, task, page: D.rect && Object.values(D.rect).map(Math.round) });
  await shot('story3-10-office');
  // the stretch is a plain wait until the break: the story's clock may run faster through it
  S.debug.hurry(1.5);
  const tBreak = performance.now();
  const broke = await until(() => D.breakOpen, 22000);
  S.debug.hurry(1);
  const note = document.querySelector('.dk-break:not([hidden])');
  check('office 1: the mandatory movement break comes up, and says to walk to the water cooler', !!broke && !!note && /water cooler/i.test(note.textContent) && !!seen('desktop:break', tBreak, e => e.open),
    { after: r2((performance.now() - tBreak) / 1000), text: note && note.textContent.replace(/\s+/g, ' ').trim().slice(0, 90) });
  await shot('story3-11-the-break');

  // up, with the real key, and across the floor to the cooler
  const up = await standUp();
  await sleep(350);
  check('office 1: W stands you up, the pointer is the view\'s, and the computer\'s page is no longer drawn', up && w.posture === 'standing' && game.input.enabled && game.input.locked && D.away === true && D.rect === null && !pageDrawn(),
    { up, posture: w.posture, input: game.input.enabled, locked: game.input.locked, away: D.away, rect: D.rect });
  const cooler = thingOf('cooler'), spot = (O.spots && O.spots.cooler) || (cooler && middle(cooler));
  const watch = watcher(), tWalk = performance.now();
  const walk = await walkTo(spot.x, spot.z, { stop: 1.3, each: watch.look });
  const tgt = cooler ? await face(cooler) : null;
  const tUse = performance.now();
  if (tgt && tgt.kind === 'cooler') await tap();
  const use = seen('office:use', tUse, e => e.kind === 'cooler');
  const sayEl = document.querySelector('.os-say:not([hidden])');
  check('office 1: walked to the cooler and used it with a click ("Lukewarm.")', walk.ok && !!tgt && tgt.kind === 'cooler' && !!use && !!sayEl && /lukewarm/i.test(sayEl.textContent),
    { walk, target: tgt && tgt.id, used: !!use, said: sayEl && sayEl.textContent });
  // arrival 1 begins there: the hush, the lights dying row by row, a dot on every screen, yours blooming
  const tArr = performance.now();
  const started = await until(() => st().step === 'window', 6000);
  await shot('story3-12-at-the-cooler');
  let shotDark = false, shotDot = false, pathAt = null;
  const arrived = await until(() => {
    watch.look();
    const m = watch.m;
    if (!shotDark && m.rowsMin === 0) { shotDark = true; shot('story3-13-lights-out'); }
    if (!shotDot && m.modes.has('dot')) { shotDot = true; shot('story3-14-the-dot'); }
    if (pathAt === null && m.jobs.has('path')) pathAt = performance.now();
    // the window is open and the painted way back has set out from the chair
    return S.debug.arrived && pathAt !== null && performance.now() - pathAt > 1500;
  }, 40000, 30);
  // from here it is only the walk back: the story's clock is slowed so Play's 15 s pull never races it
  S.debug.hurry(0.5);
  hook('story.debug.hurry(0.5) on the walk back to the chair in office 1', 'the window pulls you in 15 s after it opens, and on a loaded Mac the walk back and the click on Play must not race that');
  const m1 = watch.tell();
  check('arrival 1: it begins at the cooler, on your feet', !!started && w.posture === 'standing', { step: st().step, after: r2((performance.now() - tArr) / 1000) });
  check('arrival 1: the lights die row by row (a clack for each) until none is lit', m1.rowsMin === 0 && heard('office:clack', tArr).length >= (O.state.rowsOf || 1) && heard('office:lights', tArr).some(v => v.e.lit === 0),
    { rowsMin: m1.rowsMin, clacks: heard('office:clack', tArr).length, of: O.state.rowsOf });
  check('arrival 1: every monitor shows the dot, the others go dark, and yours becomes the island, live', m1.modes.includes('dot') && m1.modes.includes('island') && m1.monitors.includes('dot') && m1.monitors.includes('off') && m1.live && D.screenMode === 'island',
    { screen: m1.modes, others: m1.monitors, live: m1.live, now: D.screenMode });
  check('arrival 1: the colour runs on and a painted path sets out from the chair to your feet', m1.jobs.includes('bleed') && m1.jobs.includes('path') && m1.holding > 0, { jobs: m1.jobs, holding: m1.holding });
  check('arrival 1: while you stand, the computer\'s page is never drawn (the room stands in front of the screen)', m1.drawnStanding === 0 && m1.samples > 50 && D.rect === null && m1.quad,
    { drawnWhileStanding: m1.drawnStanding, samples: m1.samples, islandOnTheMonitor: m1.quad });
  check('arrival 1: the window is open and the story waits for Play', !!arrived && S.debug.arrived === true && D.gameWindow === 'windowed' && !!seen('desktop:opening', tArr) && !!seen('story:music', tArr, e => e.name === 'first-colour' && !e.full),
    { arrived: S.debug.arrived, window: D.gameWindow, seconds: r2((performance.now() - tArr) / 1000) });
  await shot('story3-15-the-painted-path');

  // back along the path, into the chair, and Play
  const back = await sitDownByChair();
  await sleep(250);
  const btn = playBtn();
  check('office 1: back in the chair the page is drawn again and Play can be clicked', back.seated && back.target === 'chair' && w.posture === 'seated' && pageDrawn() && !!btn && shown(btn) && st().step === 'window',
    { back, posture: w.posture, page: !!D.rect, play: !!btn && shown(btn), step: st().step });
  await shot('story3-16-play');
  S.debug.hurry(1);
  const tPlay = performance.now();
  const pressed = await pressPlay('in office 1');
  check('office 1: a real click on Play is heard (desktop:play)', pressed.real && !!seen('desktop:play', tPlay), pressed);
  const d = await dive(1, tPlay);
  check('ch1: Play dives into the monitor, paint covers the flip, and play begins with no card to click', d.inGame && d.closest < 0.6 && d.covered && d.playing && d.noCard && d.mode === 'play' && d.input, d);
}

// ================================================================ chapter 1: punch a tree
if (left() > 0) {
  const ch = 1;
  await until(() => st().stepLine && st().ring && S.debug.route, 3000);
  const r = S.debug.route, tree = r && r.targets && r.targets[0];
  const isLog = (x, y, z) => /_log$/.test(keyOf(W.get(x, y, z)) || '');
  // (an island whose yard is already beside a tree starts on the second step)
  const byTree = !!(S.debug.facts && S.debug.facts.nearTree);
  check('ch1: the goal, the step line "Walk to the tree." on screen, and the crayon ring on a trunk', st().goal === 'Punch a tree.' && (byTree ? lineId() === 'trunk' : lineId() === 'walk' && /Walk to the tree\./.test(lineText()))
    && !!st().ring && st().ring.kind === 'block' && isLog(st().ring.x, st().ring.y, st().ring.z) && !!tree && same(tree, st().ring),
    { goal: st().goal, line: lineId(), shown: lineText(), ring: st().ring, tree, alreadyByTheTree: byTree });
  check('ch1: the hand is empty and the satchel has nothing yet', held() === null && p.inventory.slots.every(k => k == null), { held: held() });
  await shot('story3-13-play');
  const t = st().ring || tree;
  const stood = t ? await standToHit(t) : false;
  const atTree = await lineIs('trunk');
  check('ch1: at the tree the line becomes "Hold left click on its trunk."', stood && atTree && /Hold left click on its trunk\./.test(lineText()), { stood, line: lineId(), shown: lineText() });
  if (stood) {
    const before = W.get(t.x, t.y, t.z), hand0 = held();
    const hold = await holdLeft(() => W.get(t.x, t.y, t.z) !== before, 9000);
    await sleep(200);
    const logKey = ['oak_log', 'birch_log', 'pine_log'].find(has);
    check('ch1: a held left click with an empty hand breaks the trunk', hold.ok && hand0 === null, { ...hold, handBefore: hand0 });
    check('ch1: the log is remembered and carried, and the hand is still empty', !!logKey && p.inventory.has(logKey) && held() === null, { log: logKey, slot: logKey && p.inventory.slots.indexOf(logKey), selected: p.inventory.selected, held: held() });
  } else check('ch1: a trunk to stand at', false, { tree: t });
  if (!(await until(() => st().step !== 'play', 4000))) { S.debug.goal(); hook('story.debug.goal() in chapter 1', 'the trunk did not break under the held click'); }
  const out = await leaveChapter(ch, true);
  check('ch1: the goal is met, the thought "...huh.", then "Back to work." and the view pulls back out to the desk', out.thought === '...huh.' && out.leaving && out.back && out.atScreen && out.seated && out.closed, out);
}

// ================================================================ office 2: the errand, and the printer watched from your feet
if (left() > 0) {
  S.debug.hurry(1.5);
  const tOff = performance.now();
  const errand = await until(() => D.task && D.task.name === 'print', 22000);
  S.debug.hurry(1);
  check('office 2: "Print the report." comes up on the computer', !!errand, { task: D.task, after: r2((performance.now() - tOff) / 1000) });
  const up = await standUp();
  const printer = thingOf('printer'), spot = (O.spots && O.spots.printer) || (printer && middle(printer));
  const watch = watcher(), tWalk = performance.now();
  const walk = await walkTo(spot.x, spot.z, { stop: 1.4, each: watch.look });
  const tgt = printer && st().step === 'office' ? await face(printer) : null;
  const tUse = performance.now();
  if (tgt && tgt.kind === 'printer') await tap();
  const started = await until(() => st().step === 'window', 8000);
  check('office 2: up again, across to the printer, and arrival 2 begins there with you on your feet', up && walk.ok && !!started && w.posture === 'standing' && (!!seen('office:use', tUse, e => e.kind === 'printer') || !tgt),
    { up, walk, used: !!seen('office:use', tUse, e => e.kind === 'printer'), step: st().step, posture: w.posture, sinceWalk: r2((performance.now() - tWalk) / 1000) });
  const tArr = tUse;
  let shotPages = false;
  const arrived = await until(() => { watch.look(); if (!shotPages && watch.m.pages >= 4) { shotPages = true; shot('story3-21-pages-down-the-aisle'); } return S.debug.arrived; }, 35000, 30);
  const m2 = watch.tell();
  check('arrival 2: the printer prints paintings that blow down the aisle, the blinds blaze, and the last page opens the window on your screen',
    !!arrived && m2.pages > 0 && heard('office:page', tArr).length >= 3 && heard('office:printer', tArr).some(v => v.e.on) && m2.glow > 0.5 && m2.live && D.screenMode === 'island' && D.gameWindow === 'windowed',
    { pages: m2.pages, heardPages: heard('office:page', tArr).length, glow: m2.glow, live: m2.live, screen: D.screenMode, window: D.gameWindow, seconds: r2((performance.now() - tArr) / 1000) });
  check('arrival 2, standing: the page is not drawn, and the island shows on the monitor in the room', w.posture === 'standing' && m2.drawnStanding === 0 && D.rect === null && m2.quad, { posture: w.posture, drawnWhileStanding: m2.drawnStanding, islandOnTheMonitor: m2.quad });
  await shot('story3-22-the-window-from-the-printer');
  // Play cannot be clicked from across the room. The window pulls you in by itself after 15 s; that wait is
  // skipped (as if it had run out): the story sits you down first, then dives, and the pointer is kept
  const tPlay = performance.now();
  S.debug.play();
  hook('story.debug.play() standing at the printer', 'Play cannot be clicked from across the room, and its 15 s pull is a plain wait');
  let keptLock = true;
  await until(() => { if (C.diving && !game.input.locked) keptLock = false; return game.layer === 'game'; }, 15000, 16);
  const d = await dive(2, tPlay);
  const flip = flips.find(f => f.layer === 'game' && f.at >= tPlay);
  const satAt = seen('office:posture', tPlay, e => e.posture === 'seated');
  const satFirst = !!satAt && !!flip && satAt.at <= flip.at;
  check('ch2: the story sits a standing player down, then dives; the pointer is kept and play begins with no card', satFirst && d.inGame && d.covered && d.playing && d.noCard && keptLock && d.mode === 'play' && d.locked,
    { satDown: satFirst, keptThePointer: keptLock, atFlip: flip && { locked: flip.locked }, ...d });
}

// ================================================================ chapter 2: planks, then the pickaxe, in the satchel
if (left() > 0) {
  const ch = 2, logKey = ['oak_log', 'birch_log', 'pine_log'].find(has) || 'oak_log', planks = logKey.replace('_log', '_planks');
  check('ch2: the goal, and the line "Press E."', /planks/i.test(st().goal || '') && (await lineIs('satchel')) && /Press E\./.test(lineText()), { goal: st().goal, line: lineId(), shown: lineText() });
  await key('KeyE');
  const opened = await until(() => game.mode === 'inventory' && game.inventoryScreen.isOpen, 2000);
  const l1 = await lineIs('planks');
  check('ch2: E opens the satchel; the line says "Click the planks." and the planks are circled on its card', !!opened && l1 && st().satchelRing === planks && !!(await until(() => ringed(planks), 3000)),
    { mode: game.mode, line: lineId(), ring: st().satchelRing, wanted: planks, circled: !!ringed(planks) });
  await shot('story3-23-satchel-planks-circled');
  const c1 = await clickRinged(planks, 'planks');
  await sleep(300);
  if (!has(planks)) { game.authority.craft(p.id, planks); hook('authority.craft(planks) in chapter 2', 'the click on the circled planks did not craft them'); }
  check('ch2: a click on them makes planks: they land in the hand, and all of woodworking comes back', c1.ok && has(planks) && held() === planks && has('wood_pickaxe') && has('wood_sword'), { click: c1, held: held(), pickaxe: has('wood_pickaxe') });
  const l2 = await lineIs('pickaxe');
  check('ch2: then "Click the wooden pickaxe.", with the pickaxe circled', l2 && st().satchelRing === 'wood_pickaxe' && !!(await until(() => ringed('wood_pickaxe'), 3000)), { line: lineId(), ring: st().satchelRing, circled: !!ringed('wood_pickaxe') });
  await shot('story3-24-satchel-pickaxe-circled');
  const c2 = await clickRinged('wood_pickaxe', 'pickaxe');
  await sleep(300);
  if (held() !== 'wood_pickaxe') { game.authority.setSlot(p.id, p.inventory.selected, 'wood_pickaxe'); hook('authority.setSlot(wood_pickaxe) in chapter 2', 'the click on the circled pickaxe did not put it in the hand'); }
  const ended = await until(() => st().step !== 'play', 4000);
  check('ch2: a click on it leaves the pickaxe in the hand, and the chapter ends', c2.ok && held() === 'wood_pickaxe' && !!ended, { click: c2, held: held(), step: st().step });
  // Esc closes the satchel straight into play: never a pause, never a card
  await __input('keydown', 'Escape');
  const atOnce = game.mode;
  await __input('keyup', 'Escape'); await sleep(300);
  check('ch2: Esc closes the satchel straight back into the game (no pause, no card)', atOnce === 'play' && game.mode === 'play' && !game.inventoryScreen.isOpen && !card('resume') && !card('pause'), { atOnce, mode: game.mode });
  const out = await leaveChapter(ch, true);
  check('ch2: the thought "I used to be good at this.", then back to work', out.thought === 'I used to be good at this.' && out.back && out.seated, out);
}

// ================================================================ an office stretch cut short, its arrival, Play
// (the stretch's own waits are covered by office 1 and 2: debug.office() ends it now)
async function officeAndArrival(ch) {
  const office = await until(() => st().chapter === ch && st().step === 'office' && game.layer === 'office' && atSeat() && !C.active, 15000);
  await ensurePlay('in office ' + ch);
  const rest = { stage: O.stage, haunt: H.stage, posture: w.posture };
  const watch = watcher(), tArr = performance.now();
  S.debug.office();
  hook('story.debug.office() for stretches 3, 4 and 5', 'a stretch is a wait of up to 20 s for the arrival\'s own task; offices 1 and 2 are waited out for real');
  const arrived = await until(() => { watch.look(); return S.debug.arrived; }, 35000, 30);
  const m = watch.tell();
  await shot('story3-' + ch + '1-window');
  const tPlay = performance.now();
  const pressed = await pressPlay('in office ' + ch);
  const d = await dive(ch, tPlay);
  return { office: !!office, rest, arrived: !!arrived, seconds: r2((tPlay - tArr) / 1000), m, pressed, d, tArr };
}
const diveOk = d => d.inGame && d.covered && d.playing && d.noCard && d.mode === 'play';

// ================================================================ chapter 3: the old house
if (left() > 0) {
  const ch = 3, a = await officeAndArrival(ch);
  check('office 3: the room rests as arrivals 1 and 2 left it, seated', a.office && a.rest.stage === 2 && a.rest.posture === 'seated', a.rest);
  check('arrival 3: the sheep walks out, grass comes up through the carpet, a flower grows in the cup, and the window opens',
    a.arrived && a.m.sheep.includes('walk') && a.m.tufts > 0 && a.m.flower > 0 && a.m.live && heard('office:sheep', a.tArr).length > 0, { seconds: a.seconds, sheep: a.m.sheep, tufts: a.m.tufts, flower: a.m.flower, heard: heard('office:sheep', a.tArr).length });
  check('ch3: a real click on Play, the dive, and play begins', a.pressed.real && diveOk(a.d), { play: a.pressed, ...a.d });

  const house = game.places.house, all = (house && house.sketch) || [];
  await until(() => game.sketch && st().stepLine, 3000);
  const cells = game.sketch ? game.sketch.cells() : [];
  const total = all.length;
  await sleep(Math.round((0.5 + cells.length * 0.06) * 1000) + 300);       // (they draw themselves in, one after another)
  const drawn = game.renderer.stats && game.renderer.stats.sketch ? game.renderer.stats.sketch.cells : null;
  check('ch3: every missing block of the old house is a sketched cell: empty, known to game.sketch, and drawn in pencil',
    !!game.sketch && total >= 8 && cells.length === total && cells.every(c => W.get(c.x, c.y, c.z) === 0 && game.sketch.has(c.x, c.y, c.z) && all.some(q => same(q, c))) && drawn === cells.length,
    { sketched: total, cells: cells.length, drawn });
  check('ch3: the goal, and the line "Click each sketched block to fill it in (0 of ' + total + ')."', /old house/i.test(st().goal || '') && lineId() === 'sketch' && lineSeen.n() === 0 && lineSeen.of() === total && new RegExp('\\(0 of ' + total + '\\)').test(lineText()),
    { goal: st().goal, line: lineId(), n: lineSeen.n(), of: lineSeen.of(), shown: lineText() });
  await shot('story3-30-the-old-house');
  // a real click fills one
  const eyeAt = () => ({ x: p.body.pos.x, y: p.body.pos.y + EYE, z: p.body.pos.z });
  const byDist = list => { const e = eyeAt(); return list.slice().sort((q, r) => Math.hypot(q.x - e.x, q.y - e.y, q.z - e.z) - Math.hypot(r.x - e.x, r.y - e.y, r.z - e.z)); };
  let clicked = null;
  for (const c of byDist(cells).slice(0, 5)) { if (await standToHit(c, 'sketch')) { clicked = c; break; } }
  if (clicked) {
    await shot('story3-31-a-sketched-cell-under-the-crosshair');
    const hand = held();
    await tap();
    await until(() => W.get(clicked.x, clicked.y, clicked.z) !== 0, 2000);
    const got = keyOf(W.get(clicked.x, clicked.y, clicked.z));
    await until(() => lineSeen.n() === 1, 2000);
    check('ch3: a real click on a sketched cell fills it (planks, the hand holding a tool) and the count goes up', /_planks$/.test(got || '') && lineSeen.n() === 1 && new RegExp('\\(1 of ' + total + '\\)').test(lineText()) && held() === hand,
      { cell: clicked, filledWith: got, n: lineSeen.n(), shown: lineText(), hand });
    await shot('story3-32-one-filled');
  } else check('ch3: a sketched cell that can be stood at and clicked', false, { tried: Math.min(5, cells.length) });
  // the rest through the same call a click makes
  hook('game.sketch.fill() for the other sketched cells', 'one cell is filled by a real click; the rest go through the call that click makes, standing within reach of each');
  let refused = 0;
  const sk = game.sketch;
  for (const c of sk ? sk.cells() : []) {
    let ok = sk.fill(c.x, c.y, c.z, p.id);
    for (const s of ok ? [] : spotsRound(c, [2, 3, 1])) { put(s.x, s.y, s.z); ok = sk.fill(c.x, c.y, c.z, p.id); if (ok) break; }
    if (!ok) refused++;
    await sleep(40);
  }
  await until(() => game.sketch === null && lineId() === 'chest', 3000);
  check('ch3: every cell filled: the sketch is gone and the line asks for the old chest, which is circled', refused === 0 && game.sketch === null && lineId() === 'chest' && /Open the old chest/.test(lineText()) && !!st().ring && same(st().ring, house.chest),
    { refused, sketch: game.sketch === null, line: lineId(), shown: lineText(), ring: st().ring, chest: house.chest, left: S.debug.facts && S.debug.facts.sketchLeft });
  // the kid's chest: a real click opens it, a real click takes the torch
  const atChest = await standToHit(house.chest);
  if (atChest) await tap();
  const openedChest = await until(() => game.inventoryScreen.isChestOpen, 2500);
  if (!openedChest) { game.openChest(house.chest.x, house.chest.y, house.chest.z); hook('game.openChest() in chapter 3', 'the real click on the house chest did not open it'); await sleep(300); }
  check('ch3: a real click opens the house chest on the satchel\'s card; "Take the torch.", the torch circled on its shelf', atChest && !!openedChest && game.mode === 'inventory' && (await lineIs('take')) && st().satchelRing === 'torch' && !!(await until(() => ringed('torch'), 3000)),
    { atChest, opened: !!openedChest, mode: game.mode, line: lineId(), ring: st().satchelRing, circled: !!ringed('torch') });
  await shot('story3-33-take-the-torch');
  const took = await clickRinged('torch', 'torch');
  await sleep(300);
  if (!has('torch')) { game.authority.chestTake(p.id, house.chest.x, house.chest.y, house.chest.z, 'torch'); hook('authority.chestTake(torch)', 'the click on the circled torch did not take it'); }
  const shelf = W.chestAt(house.chest.x, house.chest.y, house.chest.z);
  check('ch3: a click takes the torch: remembered, in the hand, and gone from the chest for good', took.ok && took.shelf && has('torch') && held() === 'torch' && !!seen('chest:taken', 0, e => e.key === 'torch') && !(shelf && shelf.items.includes('torch')) && S.debug.facts && S.debug.facts.torchTaken === true,
    { click: took, held: held(), shelf: shelf && shelf.items, facts: S.debug.facts && { torchTaken: S.debug.facts.torchTaken } });
  await key('Escape'); await sleep(250);
  check('ch3: Esc closes the chest into play; the line says "Put the torch inside the house."', game.mode === 'play' && !game.inventoryScreen.isOpen && (await lineIs('place')) && /Put the torch inside the house\./.test(lineText()) && !!st().ring && st().ring.kind === 'point',
    { mode: game.mode, line: lineId(), shown: lineText(), ring: st().ring });
  // inside, on the floor: a left click puts the torch down
  const inb = house.inside;
  let placedAt = null;
  const floors = [];
  for (let x = inb.x0; x <= inb.x1; x++) for (let z = inb.z0; z <= inb.z1; z++) if (solid(x, inb.y0 - 1, z) && free(x, inb.y0, z)) floors.push({ x, y: inb.y0, z });
  outer: for (const s of floors.filter(f => free(f.x, f.y + 1, f.z))) {
    for (const f of floors) {
      const d = Math.max(Math.abs(f.x - s.x), Math.abs(f.z - s.z));
      if (d < 1 || d > 2) continue;
      put(s.x, s.y, s.z);
      aim(f.x + 0.5, f.y, f.z + 0.5);
      await sleep(90);
      const tg = game.interaction.target;
      if (!(tg && tg.kind === 'block' && tg.x === f.x && tg.y === f.y - 1 && tg.z === f.z && tg.py === f.y)) continue;
      await tap();
      if (await until(() => keyOf(W.get(f.x, f.y, f.z)) === 'torch', 1500)) { placedAt = f; break outer; }
    }
  }
  if (!placedAt && floors.length) {
    const f = floors[0];
    put(floors[floors.length - 1].x, inb.y0, floors[floors.length - 1].z);
    if (game.authority.placeBlock(p.id, f.x, f.y, f.z, 'torch')) placedAt = f;
    hook('authority.placeBlock(torch) in chapter 3', 'no floor cell inside the house could be aimed at and clicked');
  }
  const ended = await until(() => st().step !== 'play', 4000);
  check('ch3: a left click with the torch in hand puts it down inside the house, and the chapter ends', !!placedAt && !!ended && !hooks.some(h => h.startsWith('authority.placeBlock(torch)')), { at: placedAt, step: st().step, floors: floors.length });
  await shot('story3-34-lit');
  if (!ended) { S.debug.goal(); hook('story.debug.goal() in chapter 3', 'the house did not count as mended and lit'); }
  const out = await leaveChapter(ch, true);
  check('ch3: the thought "Mine.", then back to work', out.thought === 'Mine.' && out.back && out.seated, out);
}

// ================================================================ chapter 4: the night
const monsters = () => E.list.filter(e => KINDS.includes(e.type) && !e.dying && !e.gone && e.state !== 'dissolve');
const tallies = () => (st().tallies ? Object.fromEntries(st().tallies.map(t => [t.type, t.n])) : null);
const strokes = () => (st().tallies ? st().tallies.reduce((n, t) => n + t.n, 0) : 0);
if (left() > 0) {
  const ch = 4, a = await officeAndArrival(ch);
  check('arrival 4: everything goes black, then fireflies, the glowing wall and the drips; the strip lights stay out',
    a.arrived && a.m.blackout && a.m.dark.includes('black') && a.m.fireflies > 0 && a.m.wallGlow > 0 && a.m.drips > 0.5 && O.state.rows === 0, { seconds: a.seconds, blackout: a.m.blackout, screen: a.m.dark, fireflies: a.m.fireflies, wall: a.m.wallGlow, drips: a.m.drips, rows: O.state.rows });
  check('ch4: Play, the dive, and play begins at dusk', a.pressed.real && diveOk(a.d) && game.time.t > 0.6 && game.time.t < 0.8, { play: a.pressed, t: r2(game.time.t), ...a.d });
  const tCh = performance.now();
  // the line asks for the sword until one has been in the hand
  const l0 = await lineIs('sword');
  check('ch4: with no sword in hand the line says "Press E, then click the wooden sword.", and nothing has come yet', l0 && /wooden sword/.test(lineText()) && !/_sword$/.test(held() || '') && st().satchelRing === 'wood_sword' && st().tallies === null,
    { line: lineId(), shown: lineText(), held: held(), ring: st().satchelRing, tallies: st().tallies });
  await shot('story3-40-dusk');
  await key('KeyE');
  await until(() => game.inventoryScreen.isOpen, 2000);
  const cs = await clickRinged('wood_sword', 'sword');
  await sleep(250);
  if (held() !== 'wood_sword') { game.authority.setSlot(p.id, p.inventory.selected, 'wood_sword'); hook('authority.setSlot(wood_sword) in chapter 4', 'the click on the circled sword did not put it in the hand'); }
  await __input('keydown', 'KeyE');
  const closedTo = game.mode;
  await __input('keyup', 'KeyE'); await sleep(200);
  const l1 = await lineIs('fight');
  check('ch4: the sword taken to hand from the satchel; E closes it into play; now "Hold the sword and left click the monsters."', cs.ok && held() === 'wood_sword' && closedTo === 'play' && l1 && st().satchelRing === null,
    { click: cs, held: held(), closedTo, line: lineId(), shown: lineText(), ring: st().satchelRing });
  const tFight = performance.now();
  // they come
  guard = () => { if (!p.dead && p.health < p.maxHealth) p.health = p.maxHealth; };
  hook('the player\'s health is topped up through the fight', 'fourteen monsters at once would end the run; the one death in it is made on purpose');
  const came = await until(() => monsters().length >= 6, 9000);
  const T0f = st().tallies;
  check('ch4: the horde comes when the sword is first in hand: the four kinds, and four empty tallies under the goal',
    !!came && !!T0f && T0f.length === 4 && T0f.every((t, i) => t.type === KINDS[i] && t.n === 0 && t.of === FIGHT.each) && document.querySelectorAll('.st-tallies:not([hidden]) .st-tally').length === 4 && new Set(monsters().map(e => e.type)).size >= 3,
    { after: r2((performance.now() - tFight) / 1000), out: monsters().length, kinds: [...new Set(monsters().map(e => e.type))], tallies: tallies() });
  await shot('story3-41-they-come');

  const dmg = I.damageOf('wood_sword');
  // one monster beaten for real: two clicks with the sword
  {
    const hurtBy = (id, since) => heard('entity:hurt', since, e => e.id === id && e.by === p.id).length;
    const t0 = performance.now(), before = strokes();
    let who = null, hits = 0, died = null;
    while (performance.now() - t0 < 14000 && !died) {
      guard();
      const pos = p.body.pos;
      const near = monsters().sort((q, r) => Math.hypot(q.body.pos.x - pos.x, q.body.pos.z - pos.z) - Math.hypot(r.body.pos.x - pos.x, r.body.pos.z - pos.z))[0];
      const e = who && monsters().includes(who) ? who : near;
      if (!e) { await sleep(80); continue; }
      aim(e.body.pos.x, e.body.pos.y + e.body.h * 0.55, e.body.pos.z);
      await sleep(60);
      const tg = game.interaction.target;
      if (tg && tg.kind === 'entity' && tg.entity === e) {
        who = e;
        const n0 = hurtBy(e.id, t0);
        aim(e.body.pos.x, e.body.pos.y + e.body.h * 0.55, e.body.pos.z);
        await tap();
        if (hurtBy(e.id, t0) > n0) hits = hurtBy(e.id, t0);
        const rec = seen('entity:died', t0, d => d.id === e.id);
        died = rec ? rec.e : null;
        if (!died) await sleep(420);                 // the swing's own pause between two hits
      } else if (who && !monsters().includes(who)) { const rec = seen('entity:died', t0, d => d.id === who.id); died = rec ? rec.e : { by: 'gone' }; }
    }
    check('ch4: a real left click with the sword hits the monster under the crosshair, and the second click beats it: one stroke', !!died && died.by === p.id && hits === 2 && strokes() === before + 1,
      { type: who && who.type, hits, died: died && { by: died.by, type: died.type }, strokes: strokes() - before, seconds: r2((performance.now() - t0) / 1000) });
  }
  hook('entities.damage(id, the sword\'s damage, {by: you}) for the rest of the fight', 'one monster is beaten with two real clicks; forty by clicking, each chased down, would be the creatures\' test and not the story\'s');
  const hit = e => E.damage(e.id, dmg, { by: p.id });
  // every kind goes down in two hits of the sword, and only your own kills count
  {
    const twice = {};
    for (const kind of KINDS) {
      const e = await until(() => monsters().find(q => q.type === kind && q.health === q.maxHealth), 6000);
      if (!e) { twice[kind] = 'none came'; continue; }
      const n0 = tallies()[kind];
      hit(e); const stillUp = monsters().includes(e) && e.health > 0;
      await sleep(60);
      hit(e); await sleep(60);
      twice[kind] = stillUp && !monsters().includes(e) && tallies()[kind] === n0 + 1 ? 'two' : { stillUpAfterOne: stillUp, downAfterTwo: !monsters().includes(e), counted: tallies()[kind] - n0 };
    }
    check('ch4: each kind goes down in exactly two hits of the wooden sword, and each is a stroke', KINDS.every(k => twice[k] === 'two'), twice);
    const n0 = strokes(), t0 = performance.now();
    const m1 = await until(() => monsters()[0], 4000), m2 = monsters()[1];
    if (m1) E.damage(m1.id, 999, { by: null });
    if (m2) E.damage(m2.id, 999, { by: 'somebody-else' });
    await sleep(200);
    check('ch4: a monster that falls to something else (nobody, or another player) is no stroke of yours', !!m1 && !!m2 && heard('entity:died', t0).length >= 2 && strokes() === n0, { died: heard('entity:died', t0).map(v => v.e.by), strokes: strokes() - n0 });
  }
  // the fight: one kind after another, so a full kind can be seen to stop coming
  let died = null, reload = null, hold = null, full = null, lastAt = 0, unexpected = 0;
  const HOLD = (S.chapters && S.chapters[4] && S.chapters[4].time && S.chapters[4].time.hold) || 0.8;
  const tLoop = performance.now();
  while (left() > 0 && performance.now() - tLoop < 110000 && st().step === 'play') {
    guard();
    if (p.dead) { unexpected++; if (card('death')) await clickEl(card('death').querySelector('.lh-go')); else game.wake(); await until(() => game.mode === 'play', 3000); continue; }
    const T = st().tallies;
    if (!T) break;
    const total = strokes(), need = T.reduce((n, t) => n + t.of, 0);
    if (total >= need) break;
    // in the middle: lose the thread once, on purpose. The tally stands.
    if (!died && total >= 14) {
      const before = JSON.stringify(tallies());
      guard = null;
      game.authority.damagePlayer(p.id, 999, { type: 'test' });
      const dead = await until(() => game.mode === 'dead' && card('death'), 3000);
      await shot('story3-42-lost-the-thread');
      const wake = card('death') && card('death').querySelector('.lh-go');
      if (wake) await clickEl(wake); else game.wake();
      const awake = await until(() => game.mode === 'play' && !p.dead, 4000);
      guard = () => { if (!p.dead && p.health < p.maxHealth) p.health = p.maxHealth; };
      died = { dead: !!dead, awake: !!awake, same: JSON.stringify(tallies()) === before, step: st().step, chapter: st().chapter, tallies: tallies() };
      continue;
    }
    // then a reload: the save is v 3 under its own key, and a page booted from it has the tally
    if (died && !reload && total >= 18) {
      const key3 = game.config.save.key, want = JSON.stringify(tallies());
      const wrote = game.save.write(game), raw = localStorage.getItem(key3);
      let saved = null; try { saved = JSON.parse(raw); } catch (e) { saved = null; }
      const f = document.createElement('iframe');
      f.src = '/?debug';
      f.style.cssText = 'position:fixed;left:8px;bottom:8px;width:400px;height:250px;border:0;opacity:0.01;pointer-events:none;z-index:1';
      document.body.appendChild(f);
      const g2 = await until(() => { const g = f.contentWindow && f.contentWindow.__game; return g && g.mode === 'title' ? g : null; }, 45000, 100);
      const again = g2 && g2.story ? g2.story.toJSON() : null;
      reload = {
        key: key3, wrote, v: saved && saved.story && saved.story.v, chapter: saved && saved.story && saved.story.chapter, savedTally: saved && saved.story && saved.story.track && saved.story.track.tally,
        older: ['memory-game-save-v3', 'memory-game-save-v2', 'memory-game-save-v1'].filter(k => localStorage.getItem(k) !== null),
        booted: !!g2, restoredChapter: g2 && g2.story && g2.story.state.chapter, restoredTally: again && again.track && again.track.tally, wanted: JSON.parse(want),
        chests: g2 ? (game.places.chests || []).map(c => { const s = g2.world.chestAt(c.x, c.y, c.z); return s ? s.items : null; }) : null,
      };
      f.remove();
      continue;
    }
    // the last stroke waits until the night has been seen to hold at its height
    if (need - total === 1 && !hold) {
      if (game.time.t >= HOLD - 0.003 && game.time.speed === 0) {
        const t1 = game.time.t; await sleep(1500);
        hold = { held: game.time.t === t1 && game.time.speed === 0, t: r2(game.time.t), speed: game.time.speed, line: lineId(), sinceDusk: r2((performance.now() - tCh) / 1000) };
        await shot('story3-43-the-night-holds');
      } else if (performance.now() - tCh > 60000) hold = { held: false, t: r2(game.time.t), speed: game.time.speed, why: 'the night had not reached its height a minute after dusk' };
      else await sleep(200);
      continue;
    }
    // a kind that is full stops coming: the first one to fill is watched from then on
    if (!full) { const f = T.find(t => t.n >= t.of); if (f) full = { type: f.type, at: performance.now(), leftover: 0 }; }
    if (full) for (const e of monsters().filter(q => q.type === full.type)) { hit(e); hit(e); full.leftover++; }
    // the next stroke: the kind nearest to full first
    const kind = T.filter(t => t.n < t.of).sort((q, r) => r.n - q.n)[0].type;
    const e = monsters().find(q => q.type === kind);
    if (e) { hit(e); await sleep(40); if (monsters().includes(e)) hit(e); lastAt = performance.now(); }
    await sleep(110);
  }
  check('ch4: lose the thread in the middle of the fight, wake up from the card, and the tally stands', !!died && died.dead && died.awake && died.same && died.step === 'play' && died.chapter === 4, died);
  check('ch4: the save is v 3 under memory-game-save-v4 (no older key written), and a page booted from it is at chapter 4 with the same tally',
    !!reload && reload.key === 'memory-game-save-v4' && reload.wrote && reload.v === 3 && reload.chapter === 4 && reload.older.length === 0 && reload.booted && reload.restoredChapter === 4
    && JSON.stringify(reload.restoredTally) === JSON.stringify(reload.wanted) && JSON.stringify(reload.savedTally) === JSON.stringify(reload.wanted), reload);
  if (reload) hook('a second page in an iframe stands in for the reload', 'reloading the page itself would end the eval; the iframe boots the same URL from the same save');
  check('ch4: the night holds at its height until the last stroke (the sky does not move while a tally is open)', !!hold && hold.held === true && hold.line === 'fight', hold);
  const after = full ? heard('entity:spawned', full.at + 800, e => e.type === full.type).length : -1;
  check('ch4: a kind whose tally is full stops coming (and beating its stragglers adds nothing)', !!full && after === 0 && tallies() && tallies()[full.type] === FIGHT.each && (performance.now() - full.at) > 4000,
    { kind: full && full.type, spawnedAfter: after, watchedFor: full && r2((performance.now() - full.at) / 1000), stragglers: full && full.leftover, tally: tallies() });
  const done = st().tallies && st().tallies.every(t => t.n === t.of);
  const tLast = lastAt || performance.now();
  await sleep(300);
  const sunUp = { speed: game.time.speed, t: r2(game.time.t), line: st().stepLine && { id: st().stepLine.id, done: st().stepLine.done }, facts: S.debug.facts && S.debug.facts.fightDone };
  await shot('story3-44-four-full-tallies');
  const ended = await until(() => st().step !== 'play', 30000);
  // (what comes in the last seconds of that night is the ordinary night's, and the sun takes it: counted, not judged)
  const lateComers = heard('entity:spawned', tLast + 800, e => KINDS.includes(e.type)).length;
  check('ch4: forty strokes: every tally full, the fight\'s line ticked, and the sun comes up at once', !!done && sunUp.speed > 1 && !!sunUp.line && sunUp.line.id === 'fight' && sunUp.line.done === true && unexpected === 0,
    { tallies: tallies(), ...sunUp, cameAfterTheLastStroke: lateComers, unexpectedDeaths: unexpected, fightSeconds: r2((tLast - tFight) / 1000) });
  check('ch4: dawn comes about twelve seconds after the last stroke, and the chapter ends alive', !!ended && !p.dead && (performance.now() - tLast) > 6000 && (performance.now() - tLast) < 26000,
    { secondsToDawn: r2((performance.now() - tLast) / 1000), phase: game.time.phase && game.time.phase(), t: r2(game.time.t) });
  guard = null;
  if (!ended) { S.debug.goal(); hook('story.debug.goal() in chapter 4', 'dawn did not end the chapter'); }
  const talliesShown = !!st().tallies;
  const out = await leaveChapter(ch, true, false);
  check('ch4: the tallies stay through the sunrise; the thought "I wasn\'t scared of this before."; no monster is left when you go back to work',
    talliesShown && out.thought === 'I wasn\'t scared of this before.' && out.back && out.seated && out.monstersAtLeave === 0, { ...out, talliesShown });
}

// ================================================================ chapter 5: the mine
if (left() > 0) {
  const ch = 5, a = await officeAndArrival(ch);
  check('arrival 5: sunlight across the floor, the sheep asleep, every monitor the island, and the window opens by itself',
    a.arrived && a.m.sunlight > 0.5 && a.m.dawn > 0.5 && (a.m.sheep.includes('sleep') || a.m.sheep.includes('bed')) && (O.state.monitors || []).every(s => s === 'island') && a.rest.stage === 4,
    { seconds: a.seconds, sunlight: a.m.sunlight, dawn: a.m.dawn, sheep: a.m.sheep, monitors: [...new Set(O.state.monitors || [])], restedAt: a.rest.stage });
  check('ch5: Play, the dive, and play begins in the morning', a.pressed.real && diveOk(a.d) && game.time.t < 0.3, { play: a.pressed, t: r2(game.time.t), ...a.d });
  const mine = game.places.mine, rub = ((mine && mine.rubble) || []).slice().sort((q, r) => q.y - r.y);
  const rubIds = rub.map(c => W.get(c.x, c.y, c.z));
  check('ch5: the goal, the line "Follow the colour to the cave.", and rubble standing in the mine\'s doorway', /cave/i.test(st().goal || '') && (await lineIs('cave')) && rub.length >= 2 && rub.every(c => solid(c.x, c.y, c.z)),
    { goal: st().goal, line: lineId(), shown: lineText(), rubble: rub.map(c => keyOf(W.get(c.x, c.y, c.z))) });
  // to the doorway, from the cave side, with a block in the hand
  const route = (mine && mine.route) || [];
  const ri = route.findIndex(c => rub.some(q => q.x === c.x && q.z === c.z));
  // (from two steps back the eye looks down onto the lower block; from one step it meets the upper one first)
  const caveSide = ri > 0 ? [route[ri - 2], route[ri - 3], route[ri - 1]].filter(Boolean) : [];
  const building = k => !!k && I.blockOf(k) != null && /_planks$|_log$|cobblestone$/.test(k);
  const blockSlot = p.inventory.slots.findIndex((k, i) => i < 9 && building(k));
  if (blockSlot >= 0) await key('Digit' + (blockSlot + 1));
  else { const k = ['oak_planks', 'birch_planks', 'pine_planks'].find(has); game.authority.setSlot(p.id, p.inventory.selected, k); hook('authority.setSlot(planks) in chapter 5', 'no block was in the hotbar to scroll to'); }
  const blockInHand = held();
  const atDoor = rub.length ? await standToHit(rub[0], 'block', caveSide) : false;
  const scroll = await lineIs('scroll>rubble', 5000);
  check('ch5: at the doorway with a block in hand, the line says "Scroll to something that is not a block."', atDoor && I.blockOf(blockInHand) != null && scroll && /Scroll to something that is not a block\./.test(lineText()),
    { atDoor, held: blockInHand, line: lineId(), shown: lineText(), stage: S.debug.facts && S.debug.facts.mineStage, rubbleLeft: S.debug.facts && S.debug.facts.rubbleLeft });
  await shot('story3-50-the-doorway');
  {
    const t0 = performance.now();
    await holdLeft(() => false, 900);
    const kept = rub.every((c, i) => W.get(c.x, c.y, c.z) === rubIds[i]);
    const put2 = heard('block:placed', t0, e => e.by === p.id);
    check('ch5: a held left click with a block in hand does not break the rubble (it would only place the block)', kept && !heard('block:broken', t0).some(v => rub.some(c => same(c, v.e))), { rubbleKept: kept, placedInstead: put2.length });
    // put back what that hold placed
    for (const v of put2) { if (!game.authority.breakBlock(p.id, v.e.x, v.e.y, v.e.z)) W.set(v.e.x, v.e.y, v.e.z, 0); }
    if (put2.length) hook('the blocks that hold placed are taken away again', 'they would stand between you and the rubble');
    await sleep(150);
  }
  // the pickaxe: scrolled to with its number key
  const pickSlot = p.inventory.slots.findIndex((k, i) => i < 9 && /_pickaxe$/.test(k || ''));
  if (pickSlot >= 0) await key('Digit' + (pickSlot + 1));
  else { game.authority.setSlot(p.id, p.inventory.selected, 'wood_pickaxe'); hook('authority.setSlot(wood_pickaxe) in chapter 5', 'the pickaxe was not in the hotbar to scroll to'); }
  const l1 = await lineIs('rubble');
  check('ch5: with the pickaxe in hand: "The way in is blocked: ..." and the ring on the lowest block of rubble', /_pickaxe$/.test(held() || '') && l1 && /The way in is blocked/.test(lineText()) && !!st().ring && same(st().ring, rub[0]),
    { held: held(), line: lineId(), shown: lineText(), ring: st().ring, lowest: rub[0] });
  const broke = [];
  for (const c of rub) {
    const ok = onTarget(c, 'block') || await standToHit(c, 'block', caveSide);
    if (!ok) { aim(c.x + 0.5, c.y + 0.5, c.z + 0.5); await sleep(120); }
    broke.push(await holdLeft(() => !solid(c.x, c.y, c.z), 8000));
    await sleep(250);
  }
  if (rub.some(c => solid(c.x, c.y, c.z))) { for (const c of rub) if (solid(c.x, c.y, c.z)) game.authority.breakBlock(p.id, c.x, c.y, c.z); hook('authority.breakBlock(rubble)', 'a held click with the pickaxe did not break it'); }
  const l2 = await lineIs('torches');
  check('ch5: a held left click with the pickaxe breaks the rubble, both blocks; the doorway is open and the line says "Follow the old torches down."',
    broke.length === rub.length && broke.every(b => b.ok) && rub.every(c => !solid(c.x, c.y, c.z)) && l2 && /old torches/.test(lineText()) && S.debug.facts.rubbleLeft === 0, { broke, line: lineId(), shown: lineText() });
  await shot('story3-51-the-way-in');
  // down to the kid's chest
  const atChest = mine && mine.chest ? await standToHit(mine.chest) : false;
  const l3 = await lineIs('chest');
  check('ch5: at the end of the tunnel the line asks for the old chest, circled', atChest && l3 && !!st().ring && same(st().ring, mine.chest), { atChest, line: lineId(), shown: lineText(), ring: st().ring });
  await shot('story3-52-the-kids-chest');
  if (atChest) await tap();
  const opened = await until(() => game.inventoryScreen.isChestOpen, 2500);
  if (!opened) { game.openChest(mine.chest.x, mine.chest.y, mine.chest.z); hook('game.openChest() in chapter 5', 'the real click on the mine\'s chest did not open it'); await sleep(300); }
  check('ch5: a real click opens it: "Take what is inside.", the diamond circled', !!opened && (await lineIs('take')) && st().satchelRing === 'diamond' && !!(await until(() => ringed('diamond'), 3000)), { opened: !!opened, line: lineId(), ring: st().satchelRing });
  await shot('story3-53-take-what-is-inside');
  const took = await clickRinged('diamond', 'diamond');
  await sleep(300);
  if (!has('diamond')) { game.authority.chestTake(p.id, mine.chest.x, mine.chest.y, mine.chest.z, 'diamond'); hook('authority.chestTake(diamond)', 'the click on the circled diamond did not take it'); }
  const ended = await until(() => st().step !== 'play', 4000);
  check('ch5: a click takes the diamond: remembered, in the hand, and the chapter ends', took.ok && has('diamond') && held() === 'diamond' && !!ended, { click: took, held: held(), step: st().step });
  // what a player who never closes the card would have: is it still up a moment later?
  await sleep(1200);
  const cardLeft = { mode: game.mode, chestStillOpen: !!game.inventoryScreen.isChestOpen, step: st().step };
  if (game.inventoryScreen.isOpen) { await key('Escape'); await sleep(250); }
  log.push('NOTE ch5: a moment after the diamond is taken, with nothing pressed: ' + JSON.stringify(cardLeft));
  check('ch5: Esc closes the chest into play', game.mode === 'play' && !game.inventoryScreen.isOpen, { mode: game.mode });
}

// ================================================================ the ending
if (left() > 0) {
  S.debug.hurry(1);
  const t0 = performance.now();
  const ending = await until(() => st().step === 'ending', 15000);
  check('ending: after the last chapter the window will not close', !!ending, { step: st().step });
  const bloom = await until(() => seen('desktop:window', t0, e => e.bloomed), 25000);
  check('ending: the close button slides away, twice, and blooms into a flower', !!bloom && !!document.querySelector('.dk-close.is-bloom'), { after: r2((performance.now() - t0) / 1000) });
  await shot('story3-60-bloom');
  let peelMax = 0, sawLive = false, sheepLeft = false;
  const peel = await until(() => { const o = O.state || {}, h = H.state || {}; peelMax = Math.max(peelMax, Number(o.peel) || 0); if (h.live) sawLive = true; if (h.sheep === 'leave' || h.sheep === 'gone') sheepLeft = true; return game.layer === 'office' && peelMax > 0.4; }, 20000, 30);
  await shot('story3-61-walls-peel');
  const stood = await until(() => { const o = O.state || {}, h = H.state || {}; peelMax = Math.max(peelMax, Number(o.peel) || 0); if (h.sheep === 'leave' || h.sheep === 'gone') sheepLeft = true; return st().done && game.layer === 'game' && !C.active; }, 30000, 30);
  check('ending: the office comes back and its walls peel away, the island live on every screen, and the sheep walks out', !!peel && peelMax >= 0.99 && sawLive && sheepLeft, { peel: r2(peelMax), live: sawLive, sheepLeft });
  await ensurePlay('after the ending');
  await sleep(400);
  const d = game.places.meadowDesk;
  const near = d && Math.hypot(p.body.pos.x - d.x - 0.5, p.body.pos.z - d.z - 0.5);
  check('ending: you stand up in the meadow beside the desk, free (chapter 6)', !!stood && st().chapter === 6 && st().done === true && !C.drivesCamera && game.input.enabled && near < 3.5 && w.posture === 'seated',
    { done: st().done, chapter: st().chapter, layer: game.layer, fromDesk: near && r2(near), mode: game.mode });
  const book = document.querySelector('[aria-label="Things to do"]');
  check('ending: the kid\'s notebook shows as "Things to do"', !!book && getComputedStyle(book).display !== 'none' && book.getBoundingClientRect().width > 0);
  check('ending: the Memory Game\'s tune plays in full as the walls peel', !!seen('story:music', t0, e => e.name === 'first-colour' && e.full) && !!seen('story:done', t0));
  const mem = game.renderer.memory, yawD = d ? d.yaw : 0;
  const paint = mem && d ? [0, 6, 12, 18].map(k => +(mem.at(Math.floor(d.x - Math.sin(yawD) * k), Math.floor(d.z - Math.cos(yawD) * k)) || 0).toFixed(2)) : null;
  check('ending: the meadow round the desk and out toward the lake is painted for good', !!paint && paint.every(v => v >= 0.6), { paint });
  const box = (W.boxes || []).find(q => q.what === 'meadow desk'), sp = W.spawn;
  check('ending: the desk is solid, and you wake beside it', !!box && box.y1 - box.y0 > 1.45 && Math.hypot(sp.x - d.x - 0.5, sp.z - d.z - 0.5) < 3, { box: box && [box.x0, box.y0, box.z0, box.x1, box.y1, box.z1].map(r2), spawn: at3(sp) });
  await shot('story3-62-meadow');
  const wrote = game.save.write(game);
  let saved = null; try { saved = JSON.parse(localStorage.getItem(game.config.save.key)); } catch (e) { saved = null; }
  check('ending: the save carries the finished story (v 3, chapter 6, done), the chests and what you remember', wrote && !!saved && !!saved.story && saved.story.v === 3 && saved.story.done === true && saved.story.chapter === 6 && !!saved.chests && saved.player.unlocked.includes('diamond'),
    { story: saved && saved.story && { v: saved.story.v, chapter: saved.story.chapter, done: saved.story.done }, chests: saved && saved.chests });
}

if (left() <= 0) check('the story finished inside the time budget', false, { step: st().step, chapter: st().chapter });
const noise = said.filter(s => !/three\.min\.js|\[\.WebGL/.test(s));
const bad = noise.filter(s => /^error/.test(s) || /\[(boot|loop|story|layer|cinema|walker|desktop|haunt|office|events)\]/.test(s));
check('throughout: no error, no [boot] line, no failed frame, no story or lane warning', bad.length === 0, bad.slice(0, 6));
if (noise.length > bad.length) log.push('NOTE other warnings logged: ' + JSON.stringify(noise.filter(s => !bad.includes(s)).slice(0, 4)));
log.push('took ' + Math.round((performance.now() - T0) / 1000) + ' s');
log.push('steps: ' + stepsLog.map((s, i) => s.ch + ':' + s.step + ' ' + (((stepsLog[i + 1] ? stepsLog[i + 1].at : performance.now()) - s.at) / 1000).toFixed(1)).join(', '));
log.push('hooks: ' + (hooks.length ? hooks.map((h, i) => '(' + (i + 1) + ') ' + h).join(' ') : 'none'));
return log;
