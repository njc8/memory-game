// The whole of story mode v2, from the office to the ending, for
//   node tests/smoke.mjs --lane C --port 8303 --eval tests/e2e-story2.eval.js --out <dir>
// The story is moved along by its debug hooks (story.debug: the office stretch ends now, Play is pressed
// on the real button), and played for real where that is cheap: punching a tree, crafting the pickaxe into
// the hand, breaking the kid's chest. Every camera move, wipe, layer flip, desktop scene and the ending run
// as in the game. The story's own clock runs 1.5 times faster (its waits, not the animations), so the run
// fits in puppeteer's three minutes. Every check is PASS or FAIL with what it saw; screenshots of each
// interruption, each chapter, each way back and the ending: story2-<chapter><n>-<what>.png.
const log = [];
const check = (name, ok, extra) => log.push((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' ' + JSON.stringify(extra) : ''));
const T0 = performance.now(), BUDGET = 165000;
const left = () => BUDGET - (performance.now() - T0);
const until = async (fn, ms = 10000, every = 50) => {
  const t0 = performance.now();
  for (;;) {
    let v = null;
    try { v = fn(); } catch (e) { v = null; }
    if (v) return v;
    if (performance.now() - t0 > Math.min(ms, Math.max(0, left()))) return null;
    await sleep(every);
  }
};
const S = game.story, D = game.desktop, C = game.cinema, O = game.office, W = game.world, p = game.localPlayer;
const cam = game.renderer.camera;
const st = () => (S && S.state) || {};
const r2 = v => +v.toFixed(2);
const camAt = () => [cam.position.x, cam.position.y, cam.position.z].map(r2);
const seat = O && O.seat, mon = O && O.monitor;
const distTo = q => (q ? Math.hypot(cam.position.x - q.x, cam.position.y - q.y, cam.position.z - q.z) : Infinity);
const atSeat = () => distTo(seat) < 0.06;
const wrap = a => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;
const replay = () => { if (game.mode !== 'play') game.debugPlay(); };
const events = [];
for (const name of ['story:step', 'story:layer', 'story:thought', 'story:done', 'desktop:window', 'desktop:opening', 'desktop:play', 'story:music', 'layer']) game.bus.on(name, e => events.push({ name, e, at: performance.now() }));
const seen = (name, since, pred = () => true) => events.find(v => v.name === name && v.at >= since && pred(v.e));
// what the wipe was doing at the instant of each layer flip (the story flips and reveals in the same tick)
const flips = [];
game.bus.on('layer', e => flips.push({ layer: e.layer, at: performance.now(), wipe: C && C.wipeState, cam: camAt() }));
// how long each story step took, for the log
const steps = [];
game.bus.on('story:step', e => steps.push({ ch: e.chapter, step: e.step, at: performance.now() }));

const ready = !!S && !S.isStub && !!S.debug && !!C && !C.isStub && !!D && !D.isStub && !!O && !O.isStub;
check('the real story, office, desktop and camera are loaded (lanes S, O, D, C)', ready,
  { story: !!S && !S.isStub, office: !!O && !O.isStub, desktop: !!D && !D.isStub, cinema: !!C && !C.isStub });
if (!S || !S.debug) return log;
S.debug.hurry(1.5);
// sound runs (muted: smoke.mjs launches Chrome with --mute-audio) so the office and island levels can be read
const A = game.audio;
try { A.unlock(); } catch (e) { /* no audio: the sound checks report it */ }
const heard = () => { const s = A && A.state; return s ? { island: +(+s.island).toFixed(2), office: +(+s.office).toFixed(2) } : null; };

// ---------------------------------------------------------------- real play helpers (as tests/e2e.eval.js)
const keyOf = id => (game.items.itemOfBlock ? game.items.itemOfBlock(id) : String(id));
const free = (x, y, z) => { const b = W.get(x, y, z); return b === 0 || /tall_grass|flower/.test(keyOf(b) || ''); };
const solid = (x, y, z) => { const b = W.get(x, y, z); return b !== 0 && !/water|tall_grass|flower|torch|lantern|sign/.test(keyOf(b) || ''); };
function aim(tx, ty, tz) {
  const ex = p.body.pos.x, ey = p.body.pos.y + game.config.player.eye, ez = p.body.pos.z;
  const dx = tx - ex, dy = ty - ey, dz = tz - ez;
  p.yaw = Math.atan2(-dx, -dz); p.pitch = Math.atan2(dy, Math.hypot(dx, dz));
}
function nearest(pred, radius = 40) {
  const s = p.body.pos; let best = null;
  for (let y = 4; y < W.sy - 1; y++) for (let z = Math.max(0, Math.floor(s.z - radius)); z < Math.min(W.sz, s.z + radius); z++) for (let x = Math.max(0, Math.floor(s.x - radius)); x < Math.min(W.sx, s.x + radius); x++) {
    if (!pred(x, y, z)) continue;
    const d = Math.hypot(x - s.x, z - s.z, (y - s.y) * 0.5);
    if (!best || d < best.d) best = { x, y, z, d };
  }
  return best;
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
async function holdBreak(t, maxMs) {
  aim(t.x + 0.5, t.y + 0.5, t.z + 0.5);
  await sleep(150);
  const before = W.get(t.x, t.y, t.z), t0 = performance.now();
  game.input.buttons.left = true;
  while (W.get(t.x, t.y, t.z) === before && performance.now() - t0 < maxMs) { aim(t.x + 0.5, t.y + 0.5, t.z + 0.5); await sleep(50); }
  game.input.buttons.left = false;
  return { broke: W.get(t.x, t.y, t.z) !== before, ms: Math.round(performance.now() - t0) };
}

// Each chapter's goal: played where it is cheap, else the story's debug hook (the play is covered elsewhere).
async function reachGoal(ch) {
  const before = st().step;
  if (ch === 1) {
    // the tree the story turned you to and paints the way to (else the nearest log)
    const isLog = (x, y, z) => /_log$/.test(keyOf(W.get(x, y, z)) || '');
    const r = S.debug.route, goal = r && r.targets && r.targets[r.targets.length - 1];
    let t = null;
    if (goal) for (let y = goal.y; y < goal.y + 6 && !t; y++) if (isLog(goal.x, y, goal.z)) t = { x: goal.x, y, z: goal.z };
    if (!t) t = nearest((x, y, z) => isLog(x, y, z) && solid(x, y - 1, z));
    if (t && await standToHit(t)) { await sleep(200); const r = await holdBreak(t, 6000); check('ch1: punched a tree by holding left click', r.broke, r); }
    else check('ch1: a tree to punch', false, { near: t });
  } else if (ch === 2) {
    const logKey = ['oak_log', 'birch_log', 'pine_log'].find(k => p.unlocked.has(k)) || 'oak_log';
    const planks = logKey.replace('_log', '_planks');
    game.authority.craft(p.id, planks); await sleep(200);
    game.authority.craft(p.id, 'wood_pickaxe');
    game.authority.setSlot(p.id, 0, 'wood_pickaxe'); game.authority.selectSlot(p.id, 0);
    check('ch2: planks and a wooden pickaxe, in the hand', p.unlocked.has(planks) && p.unlocked.has('wood_pickaxe') && p.inventory.slots[p.inventory.selected] === 'wood_pickaxe');
  } else if (ch === 4) {
    // the night is about a minute long: jump to its last moments (still night) and let the morning come
    if (game.time.t > 0.5 && game.time.t < 0.945) game.time.t = 0.945;
  } else if (ch === 5) {
    const chest = game.places.mine && game.places.mine.chest;
    if (chest && await standToHit(chest)) { await sleep(300); const r = await holdBreak(chest, 6000); check('ch5: broke open the kid\'s chest in the old mine', r.broke, { ...r, diamond: p.unlocked.has('diamond') }); }
    else check('ch5: reached the kid\'s chest', false, { chest });
  }
  if (await until(() => st().step !== before, ch === 4 ? 12000 : 4000)) return 'played';
  S.debug.goal();
  return (await until(() => st().step !== before, 3000)) ? 'debug' : 'stuck';
}

// ---------------------------------------------------------------- five chapters
for (let ch = 1; ch <= 5 && left() > 0; ch++) {
  // the office stretch: seated at the desk, the real cursor, a useless task on the screen
  const office = await until(() => st().chapter === ch && st().step === 'office' && game.layer === 'office' && !C.active, 15000);
  replay();
  check(`ch${ch}: the office stretch, seated at the desk with the computer open`, !!office && atSeat() && !game.input.enabled && !game.input.locked && D.isOpen && game.renderer.handScene.visible === false,
    { step: st().step, layer: game.layer, cam: camAt(), seat: seat && [seat.x, seat.y, seat.z].map(r2), input: game.input.enabled, desktop: D.isOpen });
  if (ch === 1) {
    // the computer's page lies on the monitor as it is drawn (lane D fits it to lane O's screen corners)
    const pr = (mon && mon.corners ? mon.corners : []).map(c => game.renderer.project(cam.position.clone().set(c.x, c.y, c.z)));
    const box = pr.length ? { x0: Math.min(...pr.map(q => q.x)), x1: Math.max(...pr.map(q => q.x)), y0: Math.min(...pr.map(q => q.y)), y1: Math.max(...pr.map(q => q.y)) } : null;
    const page = D.debug && D.debug.screen && D.debug.screen.getBoundingClientRect();
    const off = box && page ? Math.max(Math.abs(page.left - box.x0), Math.abs(page.right - box.x1), Math.abs(page.top - box.y0), Math.abs(page.bottom - box.y1)) : null;
    check('ch1: the computer\'s page lies on the monitor', off !== null && off < 24,
      { off: off && Math.round(off), monitor: box && [box.x0, box.y0, box.x1, box.y1].map(Math.round), page: page && [page.left, page.top, page.right, page.bottom].map(Math.round) });
    await shot(`story2-${ch}0-office`);
    const h = heard(), m = A.music && A.music.state;
    check('ch1: at the desk only the office is heard: no island ambience, no day music', !!h && h.island === 0 && h.office === 1 && !!m && m.counts.day === 0 && m.counts.night === 0,
      { heard: h, counts: m && m.counts, ctx: A.stats && A.stats().state });
  }

  // the interruption: the window comes back
  const tWin = performance.now();
  let turned = 0, pageGone = 0, pageSamples = 0;
  S.debug.office();
  const window_ = await until(() => {
    if (seat) turned = Math.max(turned, Math.abs(wrap(cam.rotation.y - seat.yaw)));
    if (ch === 4 && D.debug && D.debug.screen) {
      // the computer's page stays on the monitor all through the lamp going out and the drips
      const el = D.debug.screen, r = el.getBoundingClientRect();
      pageSamples++;
      if (getComputedStyle(el).visibility === 'hidden' || r.width < 200 || r.height < 120) pageGone++;
    }
    return st().step === 'window' && seen('desktop:window', tWin, e => e.open) && !C.active;
  }, 20000, ch === 4 ? 16 : 50);
  if (ch === 4) check('ch4: the computer\'s page stays on the monitor all through the drips (never a blank screen)', pageSamples > 50 && pageGone === 0, { pageSamples, pageGone });
  check(`ch${ch}: the interruption opens the game window`, !!window_, { step: st().step, variant: window_ && window_.e && window_.e.variant });
  if (ch === 2) check('ch2: the head turns to the glowing blinds and back', turned > 2 && atSeat() && Math.abs(wrap(cam.rotation.y - seat.yaw)) < 0.05, { turned: r2(turned) });
  {
    // the window's music starts as it appears: its tune the first time, its first three notes after
    const opening = seen('desktop:opening', tWin), music = seen('story:music', tWin);
    const want = ch === 1 ? (e => e.name === 'first-colour' && !e.full) : (e => e.name === 'window');
    check(`ch${ch}: the window's music starts as it appears (${ch === 1 ? 'the Memory Game\'s tune' : 'its first three notes'})`,
      !!opening && !!music && want(music.e) && Math.abs(music.at - opening.at) < 120, { opening: !!opening, music: music && music.e, gapMs: opening && music && Math.round(music.at - opening.at) });
  }
  await shot(`story2-${ch}1-window`);

  // Play: the real button on the game window, then the dive into the monitor
  const tPlay = performance.now();
  if (D.debug && D.debug.pressPlay) D.debug.pressPlay(); else S.debug.play();
  let closest = Infinity;
  const inGame = await until(() => {
    if (game.layer === 'office' && mon) closest = Math.min(closest, distTo(mon));
    return game.layer === 'game';
  }, 12000, 16);
  if (C.wipeState && ch === 1) await shot(`story2-${ch}2-paint`);   // the paint revealing the island
  const flip = flips.find(f => f.layer === 'game' && f.at >= tPlay);
  const covered = !!(flip && flip.wipe && flip.wipe.kind === 'paint' && flip.wipe.phase === 'hold');
  check(`ch${ch}: Play dives into the monitor and the paint covers the flip to the game`, !!inGame && !!seen('desktop:play', tPlay) && closest < 0.5 && covered,
    { layer: game.layer, closest: r2(closest), atFlip: flip && flip.wipe });
  const playing = await until(() => st().step === 'play' && !C.active, 10000);
  replay(); await sleep(250);
  check(`ch${ch}: playing in the game layer with the goal on screen`, !!playing && game.mode === 'play' && game.input.enabled && game.renderer.handScene.visible && !C.drivesCamera && !!st().goal,
    { step: st().step, mode: game.mode, goal: st().goal, input: game.input.enabled });
  await shot(`story2-${ch}3-play`);
  if (ch === 1) {
    await sleep(1500);
    const h = heard();
    check('ch1: in the island, the island is heard and the office is not', !!h && h.island === 1 && h.office === 0, { heard: h });
  }

  // the goal, and the thought
  const how = await reachGoal(ch);
  check(`ch${ch}: the goal is met (${how})`, how !== 'stuck', { step: st().step });
  if (ch < 5) {
    const thought = await until(() => st().thought, 8000);
    check(`ch${ch}: the character's one thought`, !!thought, { thought });
    if (ch === 1) await shot(`story2-${ch}4-thought`);
    // after the first one, the thought's hold is not what is being tested: let it go
    else for (let i = 0; i < 30 && st().step === 'thought'; i++) { S.debug.skip(); await sleep(100); }
  }
  if (ch === 5) break;

  // back to work: the cursor closes the game over the live island, the flip lands at the screen, pull out
  const tLeave = performance.now();
  const leaving = await until(() => st().step === 'leave', 15000);
  let atScreen = false;
  const back = await until(() => { if (game.layer === 'office' && mon && distTo(mon) < 0.6) atScreen = true; return game.layer === 'office'; }, 15000, 16);
  if (back && ch === 1) await shot(`story2-${ch}5-back-to-work`);
  const seated = await until(() => { if (mon && distTo(mon) < 0.6) atScreen = true; return st().chapter === ch + 1 && atSeat() && !C.active; }, 10000, 16);
  check(`ch${ch}: "Back to work." closes the game and the view pulls back out to the desk`, !!leaving && !!back && atScreen && !!seated && !!seen('desktop:window', tLeave, e => e.open === false),
    { step: st().step, layer: game.layer, atScreen, seated: !!seated, cam: camAt() });
}

// ---------------------------------------------------------------- the ending
if (left() > 0) {
  const ending = await until(() => st().step === 'ending', 15000);
  check('ending: after the last chapter the window will not close', !!ending, { step: st().step });
  const bloom = await until(() => seen('desktop:window', T0, e => e.bloomed), 20000);
  check('ending: the close button slides away and blooms into a flower', !!bloom);
  await shot('story2-60-bloom');
  const peel = await until(() => game.layer === 'office' && !C.active, 15000);
  await sleep(2200);
  await shot('story2-61-walls-peel');
  check('ending: the office comes back, and its walls peel away', !!peel);
  const stood = await until(() => st().done && game.layer === 'game' && !C.active, 20000);
  replay(); await sleep(400);
  const d = game.places.meadowDesk;
  const near = d && Math.hypot(p.body.pos.x - d.x - 0.5, p.body.pos.z - d.z - 0.5);
  check('ending: you stand up in the meadow beside the desk, free (chapter 6)', !!stood && st().chapter === 6 && !C.drivesCamera && game.input.enabled && near < 3.5,
    { done: st().done, chapter: st().chapter, layer: game.layer, fromDesk: near && r2(near), mode: game.mode });
  const book = document.querySelector('[aria-label="Things to do"]');
  check('ending: the kid\'s notebook shows as "Things to do"', !!book && getComputedStyle(book).display !== 'none' && book.getBoundingClientRect().width > 0);
  const full = seen('story:music', T0, e => e.name === 'first-colour' && e.full);
  check('ending: the Memory Game\'s tune plays in full as the walls peel, and the island is heard again', !!full && heard().island === 1 && heard().office === 0, { heard: heard() });
  // the island around the desk is painted (the walls peeled back on colour), the desk is solid, and you wake beside it
  const mem = game.renderer.memory, yawD = d ? d.yaw : 0;
  const paint = mem && d ? [0, 6, 12, 18].map(k => +(mem.at(Math.floor(d.x - Math.sin(yawD) * k), Math.floor(d.z - Math.cos(yawD) * k)) || 0).toFixed(2)) : null;
  check('ending: the meadow round the desk and out toward the lake is painted for good', !!paint && paint.every(v => v >= 0.6), { paint });
  const box = (W.boxes || []).find(q => q.what === 'meadow desk'), sp = W.spawn;
  const inBox = box && sp.x + 0.3 > box.x0 && sp.x - 0.3 < box.x1 && sp.z + 0.3 > box.z0 && sp.z - 0.3 < box.z1;
  check('ending: the desk is solid, and you wake beside it, not in it', !!box && box.y1 - box.y0 > 1.45 && !inBox && Math.hypot(sp.x - d.x - 0.5, sp.z - d.z - 0.5) < 3,
    { box: box && [box.x0, box.y0, box.z0, box.x1, box.y1, box.z1].map(r2), spawn: [sp.x, sp.y, sp.z].map(r2) });
  await shot('story2-62-meadow');

  // the computer on the desk in the meadow: a click opens it, quietly counting up; Esc walks away
  if (d) {
    aim(d.x + 0.5, d.y + 0.9, d.z + 0.5);
    await sleep(200);
    const canvas = document.getElementById('game');
    canvas.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true, cancelable: true, clientX: 640, clientY: 400 }));
    await sleep(60);
    document.dispatchEvent(new MouseEvent('mouseup', { button: 0, bubbles: true, cancelable: true }));
    const opened = await until(() => game.mode === 'desktop' && D.isOpen, 3000);
    check('ending: a click on the meadow desk opens its computer', !!opened, { mode: game.mode, desk: game.interaction.desk });
    await shot('story2-63-free-desktop');
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keyup', { code: 'Escape', key: 'Escape', bubbles: true }));
    const closed = await until(() => game.mode !== 'desktop', 3000);
    check('ending: Esc closes it and you can walk away', !!closed, { mode: game.mode });
  }
}
if (left() <= 0) check('the story finished inside the time budget', false, { step: st().step, chapter: st().chapter });
log.push('took ' + Math.round((performance.now() - T0) / 1000) + ' s');
log.push('steps: ' + steps.map((s, i) => s.ch + ':' + s.step + ' ' + (((steps[i + 1] ? steps[i + 1].at : performance.now()) - s.at) / 1000).toFixed(1)).join(', '));
return log;
