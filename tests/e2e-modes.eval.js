// Boot of every launch mode, for
//   node tests/smoke.mjs --lane M2 --port 8206 --eval tests/e2e-modes.eval.js --out <dir>
// The smoke page itself is story mode (?debug). The shared world's host (server/world.js) runs on this page and
// two multiplayer pages boot in iframes and play in it over the loopback relay (BroadcastChannel), so one
// headless Chrome covers story and multiplayer. (Parkour has its own: tests/parkour.eval.js.)
// Every check is PASS or FAIL with what it saw; a lane that has not landed yet shows up as a FAIL naming it.
const log = [];
const check = (name, ok, extra) => log.push((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' ' + JSON.stringify(extra) : ''));
const until = async (fn, ms = 10000, every = 100) => {
  const t0 = performance.now();
  for (;;) {
    let v = null;
    try { v = fn(); } catch (e) { v = null; }
    if (v) return v;
    if (performance.now() - t0 > ms) return null;
    await sleep(every);
  }
};
const replay = g => { if (g.mode !== 'play') g.debugPlay(); };
const keyOf = (g, id) => (g.items.itemOfBlock ? g.items.itemOfBlock(id) : String(id));
const solidAt = (g, x, y, z) => { const id = g.world.get(x, y, z); return id !== 0 && !/water|tall_grass|flower|torch|lantern|sign/.test(keyOf(g, id) || ''); };
const freeAt = (g, x, y, z) => { const id = g.world.get(x, y, z); return id === 0 || /tall_grass|flower/.test(keyOf(g, id) || ''); };
function aim(g, tx, ty, tz) {
  const p = g.localPlayer, ex = p.body.pos.x, ey = p.body.pos.y + g.config.player.eye, ez = p.body.pos.z;
  const dx = tx - ex, dy = ty - ey, dz = tz - ez;
  p.yaw = Math.atan2(-dx, -dz); p.pitch = Math.atan2(dy, Math.hypot(dx, dz));
}
// Stand the player on open ground about `r` blocks from (x, y, z).
function standBeside(g, x, y, z, r = 2) {
  const p = g.localPlayer, fx = Math.floor(x), fz = Math.floor(z);
  for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, -r], [r, -r], [-r, r]]) {
    for (const dy of [0, 1, -1]) {
      const cx = fx + dx, cz = fz + dz, cy = Math.floor(y) + dy;
      if (solidAt(g, cx, cy - 1, cz) && freeAt(g, cx, cy, cz) && freeAt(g, cx, cy + 1, cz)) {
        p.body.pos.x = cx + 0.5; p.body.pos.y = cy; p.body.pos.z = cz + 0.5; p.body.vel.x = p.body.vel.y = p.body.vel.z = 0;
        return true;
      }
    }
  }
  return false;
}
// Cells at the player's feet level, 2 to 3 blocks away, where `ok` holds for the cell, the one above it and
// the two between, so nothing stands in the line to it.
function cellsBeside(g, ok) {
  const p = g.localPlayer, fx = Math.floor(p.body.pos.x), fy = Math.floor(p.body.pos.y), fz = Math.floor(p.body.pos.z), out = [];
  for (const [dx, dz] of [[0, -2], [2, 0], [-2, 0], [0, 2], [0, -3], [3, 0], [-3, 0], [0, 3]]) {
    const x = fx + dx, z = fz + dz, mx = fx + Math.sign(dx), mz = fz + Math.sign(dz);
    if (ok(x, fy, z) && ok(x, fy + 1, z) && ok(mx, fy, mz) && ok(mx, fy + 1, mz)) out.push({ x, y: fy, z });
  }
  return out;
}
const key = (win, type, code) => win.document.dispatchEvent(new win.KeyboardEvent(type, { code, key: code === 'Space' ? ' ' : code, bubbles: true }));
const mouse = (win, target, type, button) => target.dispatchEvent(new win.MouseEvent(type, { button, bubbles: true, cancelable: true, clientX: 300, clientY: 200 }));

// ================================================================ story (this page)
{
  const g = game, W = g.world;
  check('story: launch mode with survival rules', g.launch && g.launch.mode === 'story' && g.config.creative === null && g.config.mobs.hostileCap > 0,
    { mode: g.launch && g.launch.mode, creative: g.config.creative, hostileCap: g.config.mobs.hostileCap });
  check('story: no net in story mode', g.net === null);
  check('story: the story director is the real one (lane S)', !!g.story && !g.story.isStub);
  check('story: the story pages are the real ones (lane S)', !!g.storyUi && !g.storyUi.isStub);
  check('story: the office, its computer and the camera are the real ones (lanes O, D, C)', !!g.office && !g.office.isStub && !!g.desktop && !g.desktop.isStub && !!g.cinema && !g.cinema.isStub,
    { office: !!g.office && !g.office.isStub, desktop: !!g.desktop && !g.desktop.isStub, cinema: !!g.cinema && !g.cinema.isStub });
  const real = m => !!m && !m.isStub;
  check('story: the walker and the office\'s words are the real ones, and the room has a haunt with every method (lanes C, S, H)',
    real(g.walker) && real(g.officeUi) && !!g.office.haunt && ['bleed', 'pathTo', 'live', 'leaves', 'pages', 'grass', 'sheep', 'fireflies', 'wallGlow', 'sunlight', 'rush', 'setStage', 'update'].every(k => typeof g.office.haunt[k] === 'function'),
    { walker: real(g.walker), officeUi: real(g.officeUi), haunt: g.office.haunt ? (g.office.haunt.isStub ? 'the no-op one (lane H has not landed src/office/haunt.js)' : 'real') : null });
  const pl = g.places || {};
  check('story: generate() built the kid\'s mine and the meadow desk (lane W)', !!(pl.mine && pl.mine.chest && pl.meadowDesk), { keys: Object.keys(pl) });
  check('story: the untouched surface is kept for digging down', !!g.surface && g.surface.length === W.sx * W.sz);

  // the office: seated at the desk with the real cursor; the island stands still behind the screen
  const st = g.story && g.story.state, cam = g.renderer.camera, seat = g.office && g.office.seat;
  const t0 = g.time.t, ents0 = g.entities.list.map(e => e.body ? e.body.pos.x + ',' + e.body.pos.z : '').join(';');
  await sleep(1200);
  // a fresh story opens on black with its two lines, and holds you in the chair for them
  check('story: boots into the office on its opening, held in the chair', g.layer === 'office' && !!st && st.layer === 'office' && st.chapter === 0 && st.step === 'opening' && g.walker.posture === 'seated' && g.walker.locked === true,
    { layer: g.layer, story: st && { chapter: st.chapter, step: st.step, layer: st.layer }, posture: g.walker && g.walker.posture, locked: g.walker && g.walker.locked });
  await __input('keydown', 'KeyW'); await sleep(60); await __input('keyup', 'KeyW'); await sleep(100);
  check('story: W does not get you up while the story holds the chair', g.walker.posture === 'seated' && !g.input.enabled, { posture: g.walker.posture });
  g.story.debug.skip();
  await until(() => st.step === 'office' && !g.walker.locked && !g.cinema.active, 6000);
  check('story: then the first office stretch, chapter 1, free to get up', st.chapter === 1 && st.step === 'office' && !g.walker.locked, { chapter: st.chapter, step: st.step, locked: g.walker.locked });
  check('story: the camera sits in the office chair', !!seat && Math.hypot(cam.position.x - seat.x, cam.position.y - seat.y, cam.position.z - seat.z) < 0.05 && g.cinema.drivesCamera,
    { cam: [cam.position.x, cam.position.y, cam.position.z].map(v => +v.toFixed(2)), seat });
  check('story: seated in the office the game controls are off and nothing is pointer locked', g.mode === 'play' && g.walker.posture === 'seated' && g.input.enabled === false && !g.input.locked && g.renderer.handScene.visible === false,
    { mode: g.mode, posture: g.walker.posture, input: g.input.enabled, locked: g.input.locked, hand: g.renderer.handScene.visible });
  check('story: the island\'s time and creatures stand still in the office', g.time.t === t0 && ents0 === g.entities.list.map(e => e.body ? e.body.pos.x + ',' + e.body.pos.z : '').join(';'), { t0, t: g.time.t });
  await shot('modes-01-story-office');

  // a drag on the room (not the computer) looks around, and only so far: about 110 degrees of the desk
  {
    const cv = document.getElementById('game'), y0 = cam.rotation.y;
    const wrap = a => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;   // the desk may face +-pi on this island
    const ptr = (type, x, y) => cv.dispatchEvent(new PointerEvent(type, { pointerId: 7, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: y, bubbles: true, cancelable: true, pointerType: 'mouse', isPrimary: true }));
    ptr('pointerdown', 1200, 700);
    for (let i = 1; i <= 8; i++) { ptr('pointermove', 1200 - i * 30, 700); await sleep(20); }
    await sleep(80);
    const turned = wrap(cam.rotation.y - y0), grab = cv.style.cursor;
    for (let i = 1; i <= 40; i++) { ptr('pointermove', 960 - i * 40, 700); await sleep(10); }
    ptr('pointerup', -640, 700); await sleep(80);
    const most = Math.abs(wrap(cam.rotation.y - (seat ? seat.yaw : y0)));
    check('story: dragging the room looks around (the real pointer), within about 55 degrees either way', turned > 0.2 && grab === 'grabbing' && most < 0.97 && most > 0.9,
      { turned: +turned.toFixed(2), limit: +most.toFixed(2), cursor: grab });
    await g.cinema.look(seat ? seat.yaw : y0, seat ? seat.pitch : 0, 0.3);
  }
  key(window, 'keydown', 'Escape'); key(window, 'keyup', 'Escape');
  check('story: Esc in the chair pauses', g.mode === 'paused', { mode: g.mode });
  g.resume(); await sleep(200);
  check('story: returning to the chair needs no pointer lock', g.mode === 'play' && g.layer === 'office' && !g.input.locked && g.input.enabled === false, { mode: g.mode, locked: g.input.locked, input: g.input.enabled });

  // on your feet: a real W gets you up, the input is on and the pointer is the view's (drag-look in a smoke
  // page, which has no pointer lock to take); the island still stands still behind the screen
  {
    const w = g.walker, O = g.office, cin = g.cinema, t1 = g.time.t;
    await __input('keydown', 'KeyW');
    const atOnce = { posture: w.posture, input: g.input.enabled };
    await __input('keyup', 'KeyW');
    await until(() => cin.afoot, 3000); await sleep(120);
    const eyeY = O.bounds ? O.bounds.floorY + 1.62 : NaN;
    check('story: W in the chair stands you up: posture standing, the input on, the pointer taken, the walker has the camera',
      atOnce.posture === 'standing' && atOnce.input === true && w.posture === 'standing' && g.mode === 'play' && g.input.enabled && g.input.locked && cin.afoot && !cin.drivesCamera
      && Math.abs(cam.position.y - eyeY) < 0.03 && !!O.stand && Math.hypot(cam.position.x - O.stand.x, cam.position.z - O.stand.z) < 0.4,
      { atOnce, posture: w.posture, mode: g.mode, input: g.input.enabled, locked: g.input.locked, drag: g.input.drag, afoot: cin.afoot, cam: [cam.position.x, cam.position.y, cam.position.z].map(v => +v.toFixed(2)), stand: O.stand });
    check('story: on your feet the hand stays away and the island still stands still', g.renderer.handScene.visible === false && g.time.t === t1 && g.interaction.target === null, { hand: g.renderer.handScene.visible, t: g.time.t, t1 });
    await shot('modes-01b-story-office-standing');
    await __input('keydown', 'Escape'); await sleep(60); await __input('keyup', 'Escape'); await sleep(120);
    const paused = { mode: g.mode, locked: g.input.locked, posture: w.posture };
    g.resume(); await sleep(250);
    check('story: Esc on your feet pauses like the island, and resuming takes the pointer again', paused.mode === 'paused' && !paused.locked && paused.posture === 'standing' && g.mode === 'play' && g.input.locked && g.input.enabled && w.posture === 'standing',
      { paused, after: { mode: g.mode, locked: g.input.locked, input: g.input.enabled, posture: w.posture } });
    // the dive only starts from the chair: you are sat down first, and the pointer is kept through it for the game
    const dive = cin.dollyIntoMonitor(1.2);
    let kept = true, carried = true, dived = false;
    await until(() => { if (cin.diving) { dived = true; if (!g.input.locked) kept = false; if (w.posture !== 'standing') carried = false; } return cin.covered; }, 5000);
    await dive;
    check('story: a dive while you stand sits you down first and keeps the pointer through it', dived && kept && carried && cin.covered, { dived, kept, carried, covered: cin.covered });
    // nobody flipped the layer here: the paint clears by itself, and then you are simply in your chair
    await until(() => !cin.active && w.posture === 'seated', 8000); await sleep(120);
    check('story: seated again, the pointer is let go and the input is off', w.posture === 'seated' && g.mode === 'play' && !g.input.locked && g.input.enabled === false && cin.drivesCamera
      && !!seat && Math.hypot(cam.position.x - seat.x, cam.position.y - seat.y, cam.position.z - seat.z) < 0.05,
      { posture: w.posture, mode: g.mode, locked: g.input.locked, input: g.input.enabled, cam: [cam.position.x, cam.position.y, cam.position.z].map(v => +v.toFixed(2)) });
  }

  // free play after the ending: the island, standing beside the desk in the meadow
  if (g.story && g.story.debug && g.story.debug.goto) g.story.debug.goto(6);
  const stood = await until(() => g.layer === 'game' && g.cinema && !g.cinema.active, 12000);
  replay(g); await sleep(300);
  check('story: free play after the ending stands you up in the game layer', !!stood && g.mode === 'play' && g.input.enabled && g.renderer.handScene.visible && !g.cinema.drivesCamera && !!st && st.done,
    { layer: g.layer, mode: g.mode, cinema: g.cinema && { active: g.cinema.active, drives: g.cinema.drivesCamera }, done: st && st.done });

  // the name editor opens as its own mode and Esc closes it like a sign
  replay(g); await sleep(100);
  const opened = g.openOverlay('name');
  check('story: openOverlay("name") enters the name mode', opened && g.mode === 'name', { mode: g.mode });
  key(window, 'keydown', 'Escape'); key(window, 'keyup', 'Escape');
  check('story: Esc closes the name mode', g.mode === 'resuming', { mode: g.mode });
  await sleep(900); replay(g); await sleep(100);

  // right click on a sheep goes to entities.interact (lane V2 names it)
  const ents = g.entities;
  const at = e => (e.body ? e.body.pos : e);             // entities keep their position on their body
  const sheep = await until(() => ents.list.find(e => e.type === 'sheep' && !e.dying && Math.hypot(at(e).x - g.localPlayer.body.pos.x, at(e).z - g.localPlayer.body.pos.z) < 60), 6000)
    || ents.spawn && (() => { const b = g.localPlayer.body.pos; for (const [dx, dz] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) { const x = Math.floor(b.x) + dx, z = Math.floor(b.z) + dz, y = W.topY(x, z) + 1; if (freeAt(g, x, y, z)) return ents.spawn('sheep', x + 0.5, y, z + 0.5); } return null; })();
  if (!sheep) check('story: a sheep to right click', false, { types: [...new Set(ents.list.map(e => e.type))] });
  else if (typeof ents.interact !== 'function') check('story: right click on a sheep calls entities.interact', false, 'entities.interact is missing (lane V2)');
  else {
    const calls = [], real = ents.interact;
    ents.interact = (...a) => { calls.push(a); return real.apply(ents, a); };
    const ex = () => at(sheep).x, ez = () => at(sheep).z, ey = () => at(sheep).y;
    // The sheep keeps grazing, so the player keeps standing beside it until the crosshair is on it. Sheep
    // graze in herds: another one can step into the line, and right clicking that one is just as good.
    let clicked = null, stood = 0, far = 0;
    const me = g.localPlayer.body.pos;
    for (let i = 0; i < 80 && !clicked; i++) {
      if (i % 10 === 0 || Math.hypot(ex() - me.x, ez() - me.z) > 2.8) {
        if (standBeside(g, ex(), ey(), ez(), 2)) stood++; else far++;
      }
      aim(g, ex(), ey() + 0.6, ez());
      await sleep(50);
      const t = g.interaction.target;
      if (t && t.kind === 'entity' && t.entity.type === 'sheep' && !t.entity.dying) {
        mouse(window, document.getElementById('game'), 'mousedown', 2);
        await sleep(80);
        mouse(window, document, 'mouseup', 2);
        clicked = t.entity;
      }
    }
    await sleep(300);
    ents.interact = real;
    check('story: right click on a sheep calls entities.interact once with the player', !!clicked && calls.length === 1 && calls[0][0] === clicked.id && calls[0][1] === g.localPlayer.id,
      { aimed: !!clicked, other: !!clicked && clicked !== sheep, calls: calls.length, mode: g.mode, stood, noGround: far });
    check('story: the sheep asks for a name (mode name)', g.mode === 'name', { mode: g.mode });
    await shot('modes-02-name-a-sheep');
    if (g.mode === 'name') { key(window, 'keydown', 'Escape'); key(window, 'keyup', 'Escape'); await sleep(900); }
    replay(g);
  }

  const wrote = g.save.write(g), loaded = g.save.load();
  check('story: the save carries the story (lane M1 save.js)', wrote && !!loaded && !!loaded.story && loaded.story.done === true && loaded.story.chapter === (st && st.chapter),
    { story: loaded && loaded.story ? { chapter: loaded.story.chapter, done: loaded.story.done } : null });
}

// ================================================================ the shared world (two iframes)
// The shared world's host is server/world.js, which relay/server.js runs on the server; here it runs on this
// page over the loopback (BroadcastChannel), and two pages in iframes are its players. The first page asks
// for the world before it exists, so it shows the waking card and then gets in by itself.
function frame(query, left) {
  const f = document.createElement('iframe');
  f.src = '/?debug&' + query;
  f.style.cssText = 'position:fixed;top:24px;left:' + left + 'px;width:600px;height:375px;border:2px solid #4f3f35;z-index:1000;background:#fff';
  document.body.appendChild(f);
  return f;
}
const gameIn = f => (f.contentWindow && f.contentWindow.__game) || null;
const atTitle = f => { const g = gameIn(f); return g && g.mode === 'title' ? g : null; };
const loadingText = f => { const el = f.contentDocument && f.contentDocument.getElementById('loading-text'); return el ? el.textContent : null; };
const frames = [];

const samF = frame('mode=multiplayer&name=Sam&relay=loopback', 20); frames.push(samF);
const waking = await until(() => { const g = gameIn(samF); return g && g.menus && g.menus.current === 'waking' && g; }, 30000);
check('multiplayer: with no world to reach, the page says the shared world is waking', !!waking,
  { mode: gameIn(samF) && gameIn(samF).mode, card: gameIn(samF) && gameIn(samF).menus && gameIn(samF).menus.current, loading: loadingText(samF) });
if (waking) {
  const text = samF.contentDocument.querySelector('.lh-menu').textContent;
  check('multiplayer: the waking card is calm words and a way back, never an error', /Waking the shared world/.test(text) && /keeps trying/.test(text) && !/error|failed|could not/i.test(text), { text });
  await shot('modes-03-waking');
}

const { createWorld } = await import('/server/world.js');
const shared = createWorld({ relay: 'loopback', log: null });
await Promise.race([shared.ready, sleep(10000)]);
const W = shared.game;
check('world: the shared world runs here as on the server: no player of its own, room WORLD', W.localPlayer === null && W.net.role === 'host' && W.net.room === 'WORLD' && W.net.status === 'open' && W.config.server === true,
  { status: W.net.status, room: W.net.room });

const sam = await until(() => atTitle(samF), 40000);
check('multiplayer: the waiting page gets in by itself once the world is there', !!sam, sam ? undefined : { status: gameIn(samF) && gameIn(samF).net && gameIn(samF).net.status });
const kimF = frame('mode=join&room=ABCD&name=Kim&relay=loopback', 660); frames.push(kimF);
const kim = await until(() => atTitle(kimF), 40000);
check('multiplayer: an old ?mode=join link opens the shared world too', !!kim && kim.launch.mode === 'multiplayer', kim ? { mode: kim.launch.mode } : { loading: loadingText(kimF) });

if (sam && kim) {
  const C = sam.config.creative;
  check('multiplayer: launch mode, a client of the world, creative rules, no fighting', sam.launch.mode === 'multiplayer' && sam.net.role === 'client' && sam.net.room === 'WORLD' && !!C && C.pvp === false && sam.config.mobs.hostileCap === 0,
    { role: sam.net.role, room: sam.net.room, pvp: C && C.pvp });
  check('multiplayer: no story', sam.story === null && sam.storyUi === null);
  check('multiplayer: the same world seed as the server', sam.seed === W.seed && kim.seed === W.seed);
  const s = sam.world.spawn, cx = Math.floor(s.x), cz = Math.floor(s.z);
  const tops = [];
  for (let dz = -4; dz <= 4; dz += 2) for (let dx = -4; dx <= 4; dx += 2) tops.push(sam.world.topY(cx + dx, cz + dz));
  check('multiplayer: the flat world (grass at y 30 around the spawn; lane V1)', tops.every(t => t === 30), { tops: [...new Set(tops)] });
  check('multiplayer: named from the URL, everything remembered', sam.localPlayer.name === 'Sam' && kim.localPlayer.name === 'Kim' && sam.localPlayer.unlocked.size === sam.items.ITEMS.length,
    { sam: sam.localPlayer.name, kim: kim.localPlayer.name, unlocked: sam.localPlayer.unlocked.size });
  check('multiplayer: a page never saves, never spawns creatures of its own', sam.save.write(sam) === false && sam.config.mobs.passiveCap === 0);
  check('world: holds both players', await until(() => W.net.players.map(p => p.name).sort().join() === 'Kim,Sam', 5000), W.net.players.map(p => p.name));
  const card = samF.contentDocument.querySelector('.lh-menu');
  const told = await until(() => card && /One other person is here/.test(card.textContent), 3000);
  check('multiplayer: the first card names the world and you, and says who else is here', !!told && /The shared world/.test(card.textContent) && /You are Sam/.test(card.textContent),
    { text: card && card.textContent });
  await shot('modes-04-shared-card');

  // a block Sam places reaches the world and Kim; Kim breaks it again through the world
  sam.debugPlay(); kim.debugPlay(); await sleep(300);
  const bothOpen = () => sam.net.status === 'open' && kim.net.status === 'open';
  check('net: both pages are in the world', !!await until(bothOpen, 20000), { sam: sam.net.status + ' ' + sam.net.error, kim: kim.net.status + ' ' + kim.net.error });
  const planks = sam.items.blockOf('oak_planks');
  // the first open cell beside Sam that takes a block (Kim or an animal may stand in one)
  sam.authority.setSlot(sam.localPlayer.id, 0, 'oak_planks');
  const spot = cellsBeside(sam, (x, y, z) => sam.world.get(x, y, z) === 0).find(c => sam.authority.placeBlock(sam.localPlayer.id, c.x, c.y, c.z, 'oak_planks')) || null;
  const { x: bx, y: by, z: bz } = spot || { x: 0, y: 0, z: 0 };
  const placed = !!spot;
  const seen = await until(() => W.world.get(bx, by, bz) === planks && kim.world.get(bx, by, bz) === planks, 4000);
  check('net: a block placed by one player reaches the world and the other', placed && !!seen, { placed, world: W.world.get(bx, by, bz), kim: kim.world.get(bx, by, bz), sam: sam.net.status, dead: sam.localPlayer.dead });
  await sleep(600);                                              // Kim wakes on the ring, within reach
  const asked = kim.authority.breakBlock(kim.localPlayer.id, bx, by, bz);
  const gone = await until(() => W.world.get(bx, by, bz) === 0 && sam.world.get(bx, by, bz) === 0, 4000);
  check('net: the other player breaks it through the world', !!gone, { asked, world: W.world.get(bx, by, bz), sam: sam.world.get(bx, by, bz) });
  await sleep(300);
  let diff = 0;
  for (let i = 0; i < W.world.data.length; i++) if (W.world.data[i] !== sam.world.data[i] || W.world.data[i] !== kim.world.data[i]) diff++;
  check('net: the world and both pages hold the same blocks', diff === 0, { differentCells: diff });
  await sleep(400);
  await shot('modes-05-shared-world');
}

// creative breaking with a real held mouse button on a page in the shared world: a stone block by hand
if (sam) {
  const hw = samF.contentWindow, hp = sam.localPlayer, canvas = samF.contentDocument.getElementById('game');
  sam.debugPlay(); await sleep(300);
  await until(() => sam.net.status === 'open', 20000);
  // Where Sam stands (the server sends a page back if its player jumps further than anyone could walk). The
  // world's animals wander: clear the ones near Sam so none steps into the aim (the pages follow).
  const near = e => e.type !== 'player' && Math.hypot(e.body.pos.x - hp.body.pos.x, e.body.pos.z - hp.body.pos.z) < 12;
  for (const e of W.entities.list.slice()) if (near(e)) W.entities.remove(e.id);
  await until(() => !sam.entities.list.some(near), 2000);
  // a stone block in an open cell (air, water or plants) beside the player, with the crosshair on it
  const open = (x, y, z) => freeAt(sam, x, y, z) || /water/.test(keyOf(sam, sam.world.get(x, y, z)) || '');
  const stone = sam.items.blockOf('stone');
  sam.authority.setSlot(hp.id, 8, null);                          // an empty hand: a left press breaks (a block in hand would place)
  sam.authority.selectSlot(hp.id, 8);
  let cell = null, placed = false;
  for (const c of cellsBeside(sam, open)) {
    if (!sam.authority.placeBlock(hp.id, c.x, c.y, c.z, 'stone')) continue;
    placed = true;
    await until(() => W.world.get(c.x, c.y, c.z) === stone, 2000, 25);
    aim(sam, c.x + 0.5, c.y + 0.5, c.z + 0.5);
    const onIt = await until(() => { const t = sam.interaction.target; return t && t.kind === 'block' && t.x === c.x && t.y === c.y && t.z === c.z; }, 800, 50);
    if (onIt) { cell = c; break; }
  }
  const { x: sx, y: sy, z: sz } = cell || { x: 0, y: 0, z: 0 };
  let ms = null;
  if (cell && sam.world.get(sx, sy, sz) === stone) {
    const t0 = performance.now();
    mouse(hw, canvas, 'mousedown', 0);
    const broke = await until(() => sam.world.get(sx, sy, sz) !== stone, 3000, 16);
    mouse(hw, hw.document, 'mouseup', 0);
    ms = broke ? Math.round(performance.now() - t0) : null;
  }
  check('multiplayer: holding left breaks stone by hand in a moment (creative)', ms !== null && ms < 700,
    { ms, cell, placed, target: sam.interaction.target && sam.interaction.target.kind, mode: sam.mode, net: sam.net.status });
  check('world: and the world has it broken too', !!cell && !!await until(() => W.world.get(sx, sy, sz) !== stone, 3000));

  // flying with a real double tap of Space, then Shift down until it lands
  replay(sam); await sleep(200);
  const y0 = hp.body.pos.y;
  key(hw, 'keydown', 'Space'); await sleep(90); key(hw, 'keyup', 'Space'); await sleep(90);
  key(hw, 'keydown', 'Space'); await sleep(700); key(hw, 'keyup', 'Space'); await sleep(300);
  const climbed = hp.body.pos.y - y0;
  check('multiplayer: a double tap of Space flies and Space climbs', sam.controller.flying === true && hp.flying === true && climbed > 2,
    { flying: sam.controller.flying, climbed: +climbed.toFixed(2) });
  await shot('modes-06-flying');
  key(hw, 'keydown', 'ShiftLeft');
  const landed = await until(() => sam.controller.flying === false, 4000, 50);
  key(hw, 'keyup', 'ShiftLeft');
  check('multiplayer: Shift sinks and touching down ends the flight', !!landed && hp.body.onGround, { flying: sam.controller.flying, y: +hp.body.pos.y.toFixed(2) });
}

for (const f of frames) f.remove();
shared.close();
return log;
