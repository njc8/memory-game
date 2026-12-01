// Smoke eval for lane R (body of an async function: game, sleep, shot). Proof of the office floor:
//   node tests/smoke.mjs --lane R4 --port 8401 --out /private/tmp/claude-501/gallery-R4/shots --eval tests/office-stages.eval.js
// It uses the office main.js made, holds the story, the cinema, the walker and the haunt off it, poses the
// camera by hand and walks through: the floor from your chair and from the cooler, the fixtures, the strip
// lights going out row by row and stuttering back on, every other screen showing the dot, going off and
// showing the island, a blackout, what the five stages still do (the blinds, the flower, the drips), the
// walls peeling away at several points with the other desks sinking, and your desk left in the meadow.
// Returns checks (every one must be true; `failed` lists the ones that are not), frame rates, what
// office.update costs, what building the office costs, and the island's seed (a new one every run).
const R = game.renderer, cam = R.camera, out = { seed: game.seed, checks: {}, shots: {}, events: [] };
const office = game.office;
const check = (name, ok) => { out.checks[name] = !!ok; };
check('the office is the real one', office && !office.isStub && typeof office.setStage === 'function');

// The story drives the office through game.office: give it a quiet stand-in, so nothing but this script
// switches a light. (Its opening has the room blacked out by now.)
const quiet = new Proxy({}, { get: () => () => Promise.resolve() });
game.office = Object.create(office, { props: { value: quiet }, setStage: { value: () => Promise.resolve() } });
office.props.blackout(false);
const pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fov: game.config.render.fov };
const place = () => { cam.position.set(pose.x, pose.y, pose.z); cam.rotation.set(pose.pitch, pose.yaw, 0); if (cam.fov !== pose.fov) { cam.fov = pose.fov; cam.updateProjectionMatrix(); } cam.updateMatrixWorld(); };
if (game.story) game.story.update = () => {};
if (game.cinema) game.cinema.update = place;
if (game.walker) game.walker.update = () => {};
game.controller.update = place; game.controller.placeCamera = place;
if (game.interaction) game.interaction.update = () => {};
if (game.desktop && game.desktop.close) { try { game.desktop.close(); } catch (e) { /* not open */ } }
const setLayer = l => { R.setLayer(l); try { if (game.layer !== l) game.layer = l; } catch (e) { /* main.js may not have it */ } };
setLayer('office');
game.time.speed = 0;
const ui = document.getElementById('ui');
const hideUi = on => { if (ui) ui.style.visibility = on ? 'hidden' : ''; for (const el of document.querySelectorAll('.desktop, .office-desktop, [data-desktop], .office-ui, .office-lines, .office-story')) el.style.visibility = on ? 'hidden' : ''; };
hideUi(true);

const fps = ms => new Promise(res => { let n = 0; const t0 = performance.now(); (function f() { n++; if (performance.now() - t0 < ms) requestAnimationFrame(f); else res(Math.round(n / (ms / 1000))); })(); });
let upd = [];
const realUpdate = office.update;
office.update = dt => { const t0 = performance.now(); realUpdate(dt); upd.push(performance.now() - t0); };
const stats = a => { const s = [...a].sort((x, y) => x - y); return s.length ? { frames: s.length, median: +s[Math.floor(s.length / 2)].toFixed(3), p95: +s[Math.floor(s.length * 0.95)].toFixed(3), max: +s[s.length - 1].toFixed(3) } : null; };
const lookAt = (from, to) => { const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z; return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) }; };
const go = (from, to, fov = game.config.render.fov) => { Object.assign(pose, from, to ? lookAt(from, to) : {}, { fov }); place(); };
// office coordinates (props.js: x east, y up from the floor at 1, z south; the front wall is z 2)
const W = p => office.placement.toWorld(p);
const eye = (x, z) => W({ x, y: 1 + 1.62, z });
const seat = office.seat;
const chair = () => go({ x: seat.x, y: seat.y, z: seat.z, yaw: seat.yaw, pitch: seat.pitch });
const fromCooler = () => go(eye(3.2, 14.8), W({ x: 13, y: 1.8, z: 5 }));
const fromBack = () => go(eye(12.5, 15.3), W({ x: 11.5, y: 1.75, z: 2 }));
const snap = async (name, wait = 350) => {
  upd = [];
  await sleep(wait);
  const f = await fps(600);
  await shot(name);
  out.shots[name] = { fps: f, calls: R.stats.calls, tris: R.stats.triangles, update: stats(upd) };
};
const t0 = performance.now();
for (const n of ['office:clack', 'office:lights']) game.bus.on(n, e => out.events.push([Math.round(performance.now() - t0), n.slice(7), e.row ?? '', e.lit ?? '', e.on ?? ''].join(' ').trim()));

// ---- the contract the other lanes read
const b = office.bounds, inB = q => q.x0 >= b.x0 - 1e-6 && q.x1 <= b.x1 + 1e-6 && q.z0 >= b.z0 - 1e-6 && q.z1 <= b.z1 + 1e-6 && q.y0 >= b.floorY - 1e-6 && q.y1 <= b.ceilY + 1e-6;
check('bounds are 20 by 14 by 3', [b.x1 - b.x0, b.z1 - b.z0].sort((p, q) => p - q).join() === '14,20' && b.ceilY - b.floorY === 3);
check('twelve desks, one of them yours', office.desks.length === 12 && office.desks.filter(d => d.mine).length === 1);
check('your desk is the meadow desk cell', (() => { const d = game.places && game.places.meadowDesk; return !d || (Math.abs(office.meadowDesk.x - (Math.floor(d.x) + 0.5)) < 0.6 && Math.abs(office.meadowDesk.z - (Math.floor(d.z) + 0.5)) < 0.6); })());
check('every thing is inside the bounds', office.things.every(inB) && new Set(office.things.map(t => t.id)).size === office.things.length);
check('every solid box is inside the bounds', office.ground.boxes.every(inB) && office.ground.boxes.length === 21);
check('the stand spot is clear', !office.ground.boxes.some(q => office.stand.x + 0.3 > q.x0 && office.stand.x - 0.3 < q.x1 && office.stand.z + 0.3 > q.z0 && office.stand.z - 0.3 < q.z1));
check('the ground is solid outside and air inside', office.ground.get(Math.floor(office.stand.x), b.floorY, Math.floor(office.stand.z)) === 0 && office.ground.get(Math.floor(office.stand.x), b.floorY - 1, Math.floor(office.stand.z)) !== 0 && office.ground.get(b.x0 - 1, b.floorY + 1, b.z0 + 2) !== 0);
check('the spots are there', ['cooler', 'printer', 'tray', 'shredder', 'cabinets', 'gap', 'plant', 'board', 'door', 'clock', 'farWall'].every(k => Number.isFinite(office.spots[k].x)) && Array.isArray(office.spots.aisle) && office.spots.aisle.length >= 4);

// ---- 0: the grey floor
office.setStage(0, { instant: true });
chair();
await sleep(1200);
await snap('r-0-chair', 300);
// the floor from your chair: turning to your left, your right, and right round
const seated = { x: seat.x, y: seat.y, z: seat.z };
go(seated, W({ x: 2.2, y: 1.7, z: 7.5 }));
await snap('r-0-chair-left');
go(seated, W({ x: 22, y: 1.9, z: 8.2 }));
await snap('r-0-chair-right');
go(seated, W({ x: 12.5, y: 1.9, z: 16 }));
await snap('r-0-chair-looking-back');
go(eye(11.24, 3.74), W({ x: 12, y: 2.2, z: 16 }));
await snap('r-0-stand-looking-back');
fromCooler();
await snap('r-0-from-cooler');
fromBack();
await snap('r-0-from-back');
go(eye(14.5, 12.25), W({ x: 14.5, y: 2.2, z: 10.6 }), 50);
await snap('r-0-another-desk');
go(eye(20.4, 6.6), W({ x: 22, y: 2.1, z: 9.3 }));
await snap('r-0-door-plant-board');
go(eye(16.4, 13.2), W({ x: 17.75, y: 1.6, z: 15.6 }));
await snap('r-0-printer');
go(eye(4.3, 13.4), W({ x: 2.4, y: 1.7, z: 15.6 }));
await snap('r-0-cooler');
go(eye(4.6, 5.6), W({ x: 2.3, y: 1.35, z: 4.4 }));
await snap('r-0-shredder');
go(eye(6.3, 5.4), W({ x: 3.3, y: 1.7, z: 10 }));
await snap('r-0-cabinets');
go(eye(2.5, 14.6), W({ x: 2.6, y: 1.5, z: 8 }));
await snap('r-0-gap-behind-cabinets');
go(eye(12.5, 4.4), W({ x: 12, y: 3.05, z: 2 }), 40);
await snap('r-0-clock');

// ---- arrival 1: the lights go out row by row toward your desk, the lamp last
fromCooler();
await sleep(300);
upd = [];
const evOut = out.events.length;
const going = office.props.lightsOut(4);
for (let k = 1; k <= 5; k++) { await sleep(4000 / 6 - 14); await shot('r-1-lights-out-' + k); }
await going;
out.lightsOut = stats(upd);
check('the rows went out far to near, then the lamp', out.events.slice(evOut).filter(e => e.includes('clack')).map(e => e.split(' ')[2]).join('') === '43210' && office.state.rows === 0 && office.state.lamp === false);
await snap('r-1-dark', 250);
chair();
await snap('r-1-dark-chair', 250);

// every monitor on the floor comes on at once, all showing one small dot of colour
office.props.monitors('dot');
fromBack();
await snap('r-1-dots', 450);
check('every other screen shows the dot', office.state.monitors.every(m => m === 'dot'));
go(eye(14.5, 12.25), W({ x: 14.5, y: 2.2, z: 10.6 }), 50);
await snap('r-1-dot-close', 200);
fromBack();
const offing = office.props.monitors('off', { seconds: 2.5, order: 'far' });
await sleep(1250);
await shot('r-1-dots-going-off');
await offing;
check('then they are all off', office.state.monitors.every(m => m === 'off'));
await snap('r-1-only-yours', 300);

// ---- the opening: the rows stutter back on from the back of the room
fromCooler();
upd = [];
const evOn = out.events.length;
const coming = office.props.lightsOn(2.5);
for (let k = 1; k <= 4; k++) { await sleep(2500 * 0.82 / 5 - 10); await shot('r-2-lights-on-' + k); }
await coming;
out.lightsOn = stats(upd);
check('the rows came on back to front, and the lamp', out.events.slice(evOn).filter(e => e.includes('clack')).map(e => e.split(' ')[2]).join('') === '43210' && office.state.rows === 5 && office.state.lamp === true);
office.props.monitors('inbox');
await snap('r-2-lit-again', 500);

// ---- a blackout, and a stage set under it
office.setStage(3, { instant: true });
await sleep(200);
office.props.blackout(true);
fromBack();
await snap('r-3-blackout', 250);
office.setStage(4);
office.props.blackout(false);
await sleep(400);
check('stage 4 came up at once under the blackout: rows off for good', office.state.stage === 4 && office.state.rows === 0 && office.state.lamp === false && office.state.drips === 1 && !office.state.blackout);
await snap('r-4-the-dark', 300);
chair();
await snap('r-4-the-dark-chair', 300);
go({ x: seat.x, y: seat.y, z: seat.z }, office.spots.keyboard, 40);
await snap('r-4-drips-and-flower', 300);
go(eye(12.0, 11.5), office.blinds);
await snap('r-4-blinds', 300);

// ---- the morning: every screen on the floor shows the island (lane H's live view when it is there)
let live = false;
try { if (office.haunt && office.haunt.live) { office.haunt.live(true); live = !!office.haunt.texture; } } catch (e) { live = false; }
out.liveIsland = live;
fromBack();
upd = [];
const dawn0 = performance.now();
const showing = office.props.monitors('island', { seconds: 3 });
while (performance.now() - dawn0 < 3000) { office.props.dawn((performance.now() - dawn0) / 3000); await sleep(40); }
office.props.dawn(1);
await showing;
out.monitorsUpdate = stats(upd);
check('every other screen shows the island', office.state.monitors.every(m => m === 'island'));
await snap('r-5-island-on-every-screen', 800);
go(eye(14.5, 12.25), W({ x: 14.5, y: 2.2, z: 10.6 }), 50);
await snap('r-5-island-close', 200);
try { if (office.haunt && office.haunt.live) office.haunt.live(false); } catch (e) { /* no haunt */ }

// ---- the ending: the walls peel away, the other desks sink with the floor (golden hour, full colour)
office.setStage(5, { instant: true });
out.hiddenAtStage5 = office.state.hidden;
check('stage 5 rests with the island on every screen', office.state.stage === 5 && office.state.monitors.every(m => m === 'island') && office.state.rows === 0);
game.time.t = 0.55; game.time.speed = 0;
if (R.setColorLevel) R.setColorLevel(1, { instant: true });
chair();
await sleep(2500);   // the story's pull-out back to the chair: the island builds behind the walls meanwhile
const ahead = { x: seat.x, y: seat.y + 0.05, z: seat.z, yaw: seat.yaw, pitch: 0.16 };
const behind = () => go(eye(12.4, 4.6), W({ x: 12.6, y: 2.0, z: 16 }), 84);
// the peel as the story plays it (a tween): what one animating frame costs, looking ahead and looking back
for (const [name, view] of [['ahead', () => { Object.assign(pose, ahead, { fov: 80 }); place(); }], ['back', behind]]) {
  view();
  upd = [];
  const p0 = performance.now();
  let n = 0;
  await new Promise(res => { (function f() { const k = (performance.now() - p0) / 5000; office.props.peel(Math.min(0.97, k * 0.97)); n++; if (k < 1) requestAnimationFrame(f); else res(); })(); });
  out['peel-' + name] = { frames: n, fps: Math.round(n / 5), update: stats(upd) };
  office.props.peel(0);
  await sleep(300);
}
for (const t of [0.12, 0.3, 0.45, 0.6, 0.72, 0.84, 0.94]) {
  office.props.peel(t);
  Object.assign(pose, ahead, { fov: 80 }); place();
  await snap('r-6-peel-' + Math.round(t * 100) + '-ahead', 600);
  behind();
  await snap('r-6-peel-' + Math.round(t * 100) + '-back', 300);
}
go(eye(18.5, 13.8), W({ x: 9, y: 1.6, z: 3 }), 84);
office.props.peel(0.66);
await snap('r-6-peel-66-from-corner', 500);
office.props.peel(1);
await sleep(200);
check('the desk is left in the meadow', office.placed === true && office.state.placed === true);

// ---- after: your desk standing in the meadow (the game layer)
setLayer('game');
const desk = office.meadowDesk;
go(eye(12.6, 6.4), { x: desk.x, y: desk.y + 0.7, z: desk.z });
await sleep(1500);
await snap('r-7-meadow-behind', 800);
go(W({ x: 14.4, y: 2.9, z: 0.4 }), { x: desk.x, y: desk.y + 0.6, z: desk.z });
await snap('r-7-meadow-side', 800);
go(eye(10.6, 12), W({ x: 12, y: 1.4, z: 6 }), 84);
await snap('r-7-meadow-where-the-floor-was', 800);
const from = eye(10.5, 5.4), aim = { x: desk.x - from.x, y: desk.y + 1.0 - from.y, z: desk.z - from.z }, al = Math.hypot(aim.x, aim.y, aim.z);
out.hit = office.hitMeadowDesk(from, { x: aim.x / al, y: aim.y / al, z: aim.z / al }, 6);
check('a ray finds the meadow desk', !!out.hit && out.hit.distance > 0.5);
check('nothing of the island is left hidden', office.state.hidden === 0);
out.meadowDesk = { x: +desk.x.toFixed(2), y: desk.y, z: +desk.z.toFixed(2), yaw: +desk.yaw.toFixed(3), places: game.places && game.places.meadowDesk };
// ---- what building the office costs at boot: a second one, timed and thrown away
{
  const { createOffice } = await import('/src/office/officeWorld.js');
  const c0 = performance.now(), spare = createOffice(game);
  out.createMs = Math.round(performance.now() - c0);
  if (spare.root && spare.root.parent) spare.root.parent.remove(spare.root);
}
out.failed = Object.keys(out.checks).filter(k => !out.checks[k]);
hideUi(false);
return out;
