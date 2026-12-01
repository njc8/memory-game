// Boot of every launch mode, for
//   node tests/smoke.mjs --lane M2 --port 8206 --eval tests/e2e-modes.eval.js --out <dir>
// The smoke page itself is story mode (?debug). A host and a client boot in two iframes on the same page and
// talk over the loopback relay (BroadcastChannel), so one headless Chrome covers all three modes.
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

// ================================================================ host and join (two iframes)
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

const hostF = frame('mode=host&relay=loopback', 20); frames.push(hostF);
const host = await until(() => atTitle(hostF), 30000);
check('host: boots to the title card', !!host, host ? undefined : { loading: loadingText(hostF) });
let room = null;
if (host) {
  const C = host.config.creative;
  check('host: launch mode with creative rules', host.launch.mode === 'host' && !!C && C.pvp && host.config.mobs.hostileCap === 0 && host.seed === C.seed,
    { mode: host.launch.mode, seed: host.seed, hostileCap: host.config.mobs.hostileCap });
  check('host: no story in multiplayer', host.story === null && host.storyUi === null);
  const s = host.world.spawn, cx = Math.floor(s.x), cz = Math.floor(s.z);
  const tops = [];
  for (let dz = -4; dz <= 4; dz += 2) for (let dx = -4; dx <= 4; dx += 2) tops.push(host.world.topY(cx + dx, cz + dz));
  check('host: the flat world (grass at y 30 around the spawn; lane V1)', tops.every(t => t === 30), { tops: [...new Set(tops)] });
  check('host: every item remembered at join', host.localPlayer.unlocked.size === host.items.ITEMS.length,
    { unlocked: host.localPlayer.unlocked.size, items: host.items.ITEMS.length });
  check('host: game.makePlayer builds a Player with everything remembered', (() => { const q = host.makePlayer('probe', 'Probe'); return q.name === 'Probe' && q.unlocked.size === host.items.ITEMS.length && q.inventory && q.body; })());
  check('host: the net is the real one, as host (lane M1)', !!host.net && !host.net.isStub && host.net.role === 'host', host.net && { role: host.net.role, status: host.net.status, stub: !!host.net.isStub });
  room = await until(() => host.net && host.net.room, 10000);
  check('host: has a room code', !!room, { room });
}

let client = null;
if (room) {
  const joinF = frame('mode=join&room=' + encodeURIComponent(room) + '&name=Sam&relay=loopback', 660); frames.push(joinF);
  client = await until(() => atTitle(joinF), 40000);
  check('join: boots to the title card after net.ready', !!client, client ? undefined : { loading: loadingText(joinF) });
  if (client) {
    check('join: launch mode, client net, creative rules', client.launch.mode === 'join' && client.net && client.net.role === 'client' && !!client.config.creative,
      { role: client.net && client.net.role, status: client.net && client.net.status });
    check('join: the same world seed as the host', client.seed === host.seed, { client: client.seed, host: host.seed });
    check('join: named from the URL, everything remembered', client.localPlayer.name === 'Sam' && client.localPlayer.unlocked.size === client.items.ITEMS.length,
      { name: client.localPlayer.name, unlocked: client.localPlayer.unlocked.size });
    check('join: never saves, never spawns creatures of its own', client.save.write(client) === false && client.config.mobs.passiveCap === 0 && client.config.mobs.hostileCap === 0);
    const joined = await until(() => [...host.players.values()].some(q => q.name === 'Sam'), 5000);
    check('host: holds the joined player', !!joined, { players: [...host.players.values()].map(q => q.name) });

    // a block placed on the host shows up on the client, and the client breaks it through the host
    const hp = host.localPlayer, planks = host.items.blockOf('oak_planks');
    const spot = cellsBeside(host, (x, y, z) => host.world.get(x, y, z) === 0)[0] || { x: 0, y: 0, z: 0 };
    const { x: bx, y: by, z: bz } = spot;
    const placed = host.authority.placeBlock(hp.id, bx, by, bz, 'oak_planks');
    const seen = await until(() => client.world.get(bx, by, bz) === planks, 4000);
    check('net: a block placed on the host reaches the client', placed && !!seen, { placed, client: client.world.get(bx, by, bz) });
    await sleep(600);
    const asked = client.authority.breakBlock(client.localPlayer.id, bx, by, bz);
    const gone = await until(() => host.world.get(bx, by, bz) === 0 && client.world.get(bx, by, bz) === 0, 4000);
    check('net: the client breaks it through the host', !!gone, { asked, host: host.world.get(bx, by, bz), client: client.world.get(bx, by, bz) });
    await sleep(300);
    let diff = 0;
    for (let i = 0; i < host.world.data.length; i++) if (host.world.data[i] !== client.world.data[i]) diff++;
    check('net: host and client hold the same world', diff === 0, { differentCells: diff });

    client.debugPlay(); await sleep(600);
    await shot('modes-03-host-and-join');
  }
}

// creative breaking with a real held mouse button on the host: a stone block by hand
if (host) {
  const hw = hostF.contentWindow, hp = host.localPlayer, canvas = hostF.contentDocument.getElementById('game');
  host.debugPlay(); await sleep(150);
  // away from the spawn, where the other player stands, onto open ground
  const sp = host.world.spawn;
  for (const [dx, dz] of [[12, 0], [-12, 0], [0, 12], [0, -12]]) {
    const x = Math.floor(sp.x) + dx, z = Math.floor(sp.z) + dz, y = host.world.topY(x, z) + 1;
    if (solidAt(host, x, y - 1, z) && freeAt(host, x, y, z) && freeAt(host, x, y + 1, z)) {
      hp.body.pos.x = x + 0.5; hp.body.pos.y = y; hp.body.pos.z = z + 0.5; hp.body.vel.x = hp.body.vel.y = hp.body.vel.z = 0;
      break;
    }
  }
  await sleep(300);
  // a stone block in an open cell (air, water or plants) beside the player, with the crosshair on it
  const open = (x, y, z) => freeAt(host, x, y, z) || /water/.test(keyOf(host, host.world.get(x, y, z)) || '');
  const stone = host.items.blockOf('stone');
  let cell = null, placed = false;
  for (const c of cellsBeside(host, open)) {
    if (!host.authority.placeBlock(hp.id, c.x, c.y, c.z, 'stone')) continue;
    placed = true;
    aim(host, c.x + 0.5, c.y + 0.5, c.z + 0.5);
    const onIt = await until(() => { const t = host.interaction.target; return t && t.kind === 'block' && t.x === c.x && t.y === c.y && t.z === c.z; }, 800, 50);
    if (onIt) { cell = c; break; }
  }
  const { x: sx, y: sy, z: sz } = cell || { x: 0, y: 0, z: 0 };
  let ms = null;
  if (cell && host.world.get(sx, sy, sz) === stone) {
    const t0 = performance.now();
    mouse(hw, canvas, 'mousedown', 0);
    const broke = await until(() => host.world.get(sx, sy, sz) !== stone, 3000, 16);
    mouse(hw, hw.document, 'mouseup', 0);
    ms = broke ? Math.round(performance.now() - t0) : null;
  }
  check('host: holding left breaks stone by hand in a moment (creative)', ms !== null && ms < 700,
    { ms, cell, placed, target: host.interaction.target && host.interaction.target.kind, mode: host.mode });

  // flying with a real double tap of Space, then Shift down until it lands
  replay(host); await sleep(200);
  const y0 = hp.body.pos.y;
  key(hw, 'keydown', 'Space'); await sleep(90); key(hw, 'keyup', 'Space'); await sleep(90);
  key(hw, 'keydown', 'Space'); await sleep(700); key(hw, 'keyup', 'Space'); await sleep(300);
  const climbed = hp.body.pos.y - y0;
  check('host: a double tap of Space flies and Space climbs', host.controller.flying === true && hp.flying === true && climbed > 2,
    { flying: host.controller.flying, climbed: +climbed.toFixed(2) });
  await shot('modes-04-host-flying');
  key(hw, 'keydown', 'ShiftLeft');
  const landed = await until(() => host.controller.flying === false, 4000, 50);
  key(hw, 'keyup', 'ShiftLeft');
  check('host: Shift sinks and touching down ends the flight', !!landed && hp.body.onGround, { flying: host.controller.flying, y: +hp.body.pos.y.toFixed(2) });
}

// a room nobody hosts: the client says so on the loading screen and offers the way back
if (room) {
  const lostF = frame('mode=join&room=NOBODY&name=Kim&relay=loopback', 340); frames.push(lostF);
  const said = await until(() => !!(lostF.contentDocument && lostF.contentDocument.querySelector('#loading a')), 40000, 250);
  const back = lostF.contentDocument && lostF.contentDocument.querySelector('#loading a');
  check('join: an unknown room says so, with a way back to the title', !!said && !!back && !/mode=join/.test(back.href) && !/remembering|finding/.test(loadingText(lostF) || ''),
    { text: loadingText(lostF), back: back && back.href });
  await shot('modes-05-unknown-room');
}

for (const f of frames) f.remove();
return log;
