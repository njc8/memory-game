// Smoke eval for lane H (body of an async function: game, sleep, shot). Proof of the haunt: every effect
// that crosses over from the island, each stage at rest, and what each costs.
//   node tests/smoke.mjs --lane H4 --port 8402 --out /private/tmp/claude-501/gallery-H4/proof --eval tests/haunt-proof.eval.js
// It uses main.js's haunt (or, before that is wired, imports haunt.js itself and drives it from a frame
// hook), holds the story, the cinema and the walker still, poses the camera itself, and hides the page
// over the canvas so the room is what you see.
const R = game.renderer, cam = R.camera, out = { shots: {}, notes: [], checks: {} };
const office = game.office;
if (!office || office.isStub || !office.seat) return { failed: 'no office to haunt (lane R\'s room did not load)' };
let haunt = office.haunt;
if (!haunt || haunt.isStub || typeof haunt.setStage !== 'function') {
  const { createHaunt } = await import('/src/office/haunt.js');
  haunt = createHaunt(game, office); office.haunt = haunt;
  let last = performance.now();
  (function tick(now) { const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now; try { haunt.update(dt); } catch (e) { console.error('[haunt-proof] update threw', e); } requestAnimationFrame(tick); })(last);
  out.notes.push('created the haunt and drove it from a frame hook');
} else out.notes.push('used main.js\'s haunt');

// ---- hold everything else still; the camera is ours
const pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fov: game.config.render.fov };
const place = () => { cam.position.set(pose.x, pose.y, pose.z); cam.rotation.set(pose.pitch, pose.yaw, 0); if (cam.fov !== pose.fov) { cam.fov = pose.fov; cam.updateProjectionMatrix(); } cam.updateMatrixWorld(); };
if (game.story) game.story.update = () => {};
if (game.cinema) game.cinema.update = place;
if (game.walker) game.walker.update = () => {};
game.controller.update = place; game.controller.placeCamera = place;
if (game.interaction) game.interaction.update = () => {};
// What the computer says it is showing is this proof's to say (lane D's page is held still and hidden):
// 'island' wherever the live view is turned on, until the part that walks through the modes.
let screenMode = 'island';
{
  const held = Object.create(game.desktop || {});
  Object.defineProperty(held, 'screenMode', { get: () => screenMode, enumerable: true });
  held.update = () => {};
  game.desktop = held;
}
const say = mode => { screenMode = mode; game.bus.emit('desktop:screen', { mode }); };
R.setLayer('office');
try { if (game.layer !== 'office') game.layer = 'office'; } catch (e) { /* main.js may not have it */ }
if (game.time) game.time.speed = 0;
const ui = document.getElementById('ui');
if (ui) ui.style.visibility = 'hidden';

const room = haunt.room, B = room.bounds, F = room.floorY, seat = office.seat;
// a point `f` metres ahead of the chair, `r` to its right, `y` above the floor
const P = (f, r, y) => ({ x: room.chair.x + room.fwd.x * f + room.right.x * r, y: F + y, z: room.chair.z + room.fwd.z * f + room.right.z * r });
const lookAt = (from, to) => { const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z; return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) }; };
const go = (from, to, fov = game.config.render.fov) => { Object.assign(pose, from, to ? lookAt(from, to) : {}, { fov }); place(); };
const inRoom = p => ({ x: Math.min(B.x1 - 0.35, Math.max(B.x0 + 0.35, p.x)), y: Math.min(B.ceilY - 0.2, p.y), z: Math.min(B.z1 - 0.35, Math.max(B.z0 + 0.35, p.z)) });
const seated = () => go({ x: seat.x, y: seat.y, z: seat.z, yaw: seat.yaw, pitch: seat.pitch });
const deskMid = { x: room.monitor.x, y: room.deskTop, z: room.monitor.z };
// the views: over the room from the back corner on the right; standing behind the chair; from the aisle
const overview = (fov = 78) => go(inRoom(P(-9.5, 8.5, 2.72)), P(1.5, -2.5, 0.4), fov);
const behind = (fov = 62) => go(inRoom(P(-3.1, 1.5, 1.7)), P(0.6, 0, 0.55), fov);
const HR = await import('/src/office/haunt-room.js');
// somewhere to stand `d` metres from p with nothing in the way: the first clear spot round it
const clearOf = (p, d) => {
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2 + 0.6, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
    if (HR.blockedAt(B, room.boxes, x, z, 0.75, 0.5)) continue;
    // and nothing between the two
    let ok = true;
    for (let t = 0.15; t < 0.95 && ok; t += 0.1) ok = !HR.blockedAt(B, room.boxes, p.x + (x - p.x) * t, p.z + (z - p.z) * t, 0.3, 0.1);
    if (ok) return { x, z };
  }
  return inRoom({ x: p.x + d, y: 0, z: p.z });
};
const fps = ms => new Promise(res => { let n = 0; const t0 = performance.now(); (function f() { n++; if (performance.now() - t0 < ms) requestAnimationFrame(f); else res(Math.round(n / (ms / 1000))); })(); });
const round = (v, d = 3) => +Number(v).toFixed(d);
const snap = async (name, wait = 350, measure = false) => {
  await sleep(wait);
  const f = measure ? await fps(600) : null;
  await shot(name);
  out.shots[name] = { ...(f == null ? {} : { fps: f }), hauntMs: round(haunt.stats.ms), calls: R.stats.calls, state: haunt.state };
};
// the worst single haunt.update of each part of the proof
out.worst = {};
let part = 'boot';
const phase = name => { out.worst[part] = round(haunt.stats.maxMs, 2); haunt.stats.maxMs = 0; part = name; };
const rest = n => { office.setStage(n, { instant: true }); return haunt.setStage(n, { instant: true }); };
// the room lit as its stage has it, whatever the story's opening had done to the lights
const lights = () => { try { office.props.blackout(false); if (office.state.rows === 0 && office.stage < 4) office.props.lightsOn(0.05); } catch (e) { out.notes.push('lights: ' + e.message); } };

// ---- 0: the grey office, nothing of the island in it
await rest(0); lights();
await sleep(900);
overview(); await snap('h-00-grey-room', 600, true);
seated(); await snap('h-00-grey-desk');
out.checks.greyIsBlank = haunt.paint.at(room.chair.x, room.chair.z) === 0 && haunt.state.pages === 0 && !haunt.state.grass && !haunt.state.sheep;

phase('stamps');
// ---- the paint map by itself: one stamp that stays, one that fades
haunt.paint.stamp(P(-2.5, 2.5, 0).x, P(-2.5, 2.5, 0).z, 1.6, 1, true);
haunt.paint.stamp(P(-2.5, -1.5, 0).x, P(-2.5, -1.5, 0).z, 1.6, 1, false);
go(inRoom(P(-6.5, 0.5, 2.3)), P(-2.2, 0.5, 0), 70);
await snap('h-01-stamps', 250);
await sleep(4200);
await snap('h-01-stamps-after-4s', 0);
out.checks.stampFades = haunt.paint.at(P(-2.5, -1.5, 0).x, P(-2.5, -1.5, 0).z) === 0 && haunt.paint.at(P(-2.5, 2.5, 0).x, P(-2.5, 2.5, 0).z) > 0.9;
await rest(0);

phase('arrival 1');
// ---- arrival 1: the live screen, the bleed, the path, the leaves
haunt.live(true);
seated(); await snap('h-10-live-screen', 1500, true);
out.live = { ...R.stats.view, ms: round(R.stats.view.ms), maxMs: round(R.stats.view.maxMs), fpsWithLive: out.shots['h-10-live-screen'].fps, gpuMsLive: round(R.stats.gpuMs) };
go({ x: seat.x, y: seat.y, z: seat.z }, { x: room.monitor.x, y: room.monitor.y, z: room.monitor.z }, 34); await snap('h-10-live-screen-close', 300);
{
  // live(on, view): the same screen from an eye it is given (the chair's own, looking the way the desk faces,
  // as the ending does), then back to the island player's
  const me = game.localPlayer, vc = R.islandView.camera, eye = { x: seat.x, y: seat.y + 0.4, z: seat.z, yaw: seat.yaw, pitch: -0.05 };
  haunt.live(true, eye);
  seated(); await snap('h-10-live-screen-from-a-given-eye', 1300);
  const given = Math.hypot(vc.position.x - eye.x, vc.position.y - eye.y, vc.position.z - eye.z) < 1e-6 && Math.abs(vc.rotation.y - eye.yaw) < 1e-6 && Math.abs(vc.rotation.x - eye.pitch) < 1e-6;
  haunt.live(true);
  await sleep(250);
  const back = Math.hypot(vc.position.x - me.body.pos.x, vc.position.y - (me.body.pos.y + game.config.player.eye), vc.position.z - me.body.pos.z) < 1e-6 && haunt.state.liveEye === null;
  out.checks.liveFromAGivenEye = given && back;
}
{
  const b = haunt.bleed(4);
  seated(); await snap('h-11-bleed-seated-1s', 1000);
  behind(); await snap('h-11-bleed-behind-2s', 800);
  go(inRoom(P(-1.6, 2.4, 1.25)), P(0.9, 0.2, 0.35), 58); await snap('h-11-bleed-threads-3s', 700);
  await b;
  out.checks.bleedSettles = true;
  behind(); await snap('h-11-bleed-done', 300);
  seated(); await snap('h-11-bleed-done-seated', 200);
  await sleep(1800);
  go(inRoom(P(-1.6, 2.4, 1.25)), P(0.9, 0.2, 0.35), 58); await snap('h-11-stain-at-rest', 100);
}
{
  // the cooler's corner (or the far back corner), with your back to your desk: the path comes to your feet
  const feet = office.spots.cooler ? { x: office.spots.cooler.x + room.right.x * 0.9 + room.fwd.x * 0.9, z: office.spots.cooler.z + room.right.z * 0.9 + room.fwd.z * 0.9 } : inRoom(P(-3.2, -2.6, 0));
  const eye = { x: feet.x, y: F + 1.62, z: feet.z };
  const p = haunt.pathTo(feet, 3);
  go(eye, P(0, 0, 0.3), 70); await snap('h-12-path-growing', 1500);
  await p;
  await snap('h-12-path-from-your-feet', 200, true);
  overview(); await snap('h-12-path-overview', 200);
  out.checks.pathReachesFeet = haunt.paint.at(feet.x, feet.z) > 0.6;
  // a new target re-routes it
  const other = office.spots.door ? { x: office.spots.door.x - room.right.x * 1.2, z: office.spots.door.z } : inRoom(P(-3, 2.5, 0));
  await haunt.pathTo(other, 1.5);
  await sleep(600);
  await snap('h-12-path-rerouted', 100);
  haunt.clearPath();
  await sleep(4300);
  out.checks.pathFades = haunt.paint.at(other.x, other.z) < 0.05 && haunt.paint.at(room.chair.x - room.fwd.x * 0.3, room.chair.z - room.fwd.z * 0.3) > 0.4;
  await snap('h-12-path-cleared', 0);
}
haunt.leaves(3);
seated(); await snap('h-13-leaves-seated', 2600, true);
behind(60); await snap('h-13-leaves-behind', 1500);
haunt.leaves(0);
{
  const r = haunt.rush(1.1);
  seated(); await snap('h-14-rush', 480);
  await r;
}
haunt.live(false);

phase('standing at the cooler');
// ---- arrival 1 as someone standing at the water cooler sees it. Lane D does not draw its page for a player
// on their feet (it would cover the chairs and screens in between), so the screen itself shows what the
// computer is doing: lane R's mesh the dot, then the haunt's quad the island, blooming from the soak.
{
  await rest(0);
  try { office.props.lightsOut(0.05); } catch (e) { out.notes.push('lightsOut: ' + e.message); }
  let posture = 'standing';
  const realWalker = game.walker, onFeet = Object.create(realWalker || {});
  Object.defineProperty(onFeet, 'posture', { get: () => posture, enumerable: true });
  onFeet.update = () => {};
  game.walker = onFeet;
  game.bus.emit('office:posture', { posture });
  const c = office.spots.cooler, feet = c ? { x: c.x + room.right.x * 0.9 + room.fwd.x * 0.9, z: c.z + room.right.z * 0.9 + room.fwd.z * 0.9 } : inRoom(P(-3.2, -2.6, 0));
  const eye = { x: feet.x, y: F + 1.62, z: feet.z }, mon = { x: room.monitor.x, y: room.monitor.y, z: room.monitor.z };
  out.cooler = { metres: round(Math.hypot(eye.x - mon.x, eye.z - mon.z), 1) };
  const look = async (name, wait, zoom) => { go(eye, mon, zoom ? 13 : 70); await snap(name, wait); return haunt.state.screen; };
  const scr = () => haunt.state.screen;
  say('dot'); haunt.live(true);
  await sleep(900);
  await look('h-15-cooler-1-dot', 200); await look('h-15-cooler-1-dot-close', 120, true);
  out.checks.screenHiddenWhileDot = scr().shown === false && haunt.state.live === true && !!haunt.texture;
  // the dot blooms: the island soaks through from the middle of the screen
  say('island'); game.bus.emit('desktop:soak', { seconds: 4.5, u: 0.5, v: 0.5 });
  const b1 = await look('h-15-cooler-2-bloom-a-close', 700, true);
  const b2 = await look('h-15-cooler-2-bloom-b', 500); await look('h-15-cooler-2-bloom-b-close', 60, true);
  const b3 = await look('h-15-cooler-2-bloom-c-close', 700, true);
  out.cooler.reveals = [b1, b2, b3].map(q => round(q.reveal, 2));
  out.checks.screenBlooms = b1.shown && b1.reveal > 0.05 && b1.reveal < b2.reveal && b2.reveal < b3.reveal && b3.reveal < 1;
  await sleep(2400);
  const open = await look('h-15-cooler-3-open', 100); await look('h-15-cooler-3-open-close', 60, true);
  out.checks.screenOpensWhole = open.shown && open.reveal === 1 && open.blooming === false;
  // sitting down mid-bloom finishes it at once (the page does the masking from the chair)
  game.bus.emit('desktop:soak', { seconds: 4, u: 0.15, v: 0.85 });
  await sleep(700);
  const mid = scr().reveal;
  posture = 'seated';
  await sleep(120);
  out.checks.sittingFinishesTheBloom = mid < 0.6 && scr().reveal === 1 && scr().shown;
  posture = 'standing';
  await sleep(4000);
  // the mode leaves 'island': on your feet it fades in about 0.3 s, at the desk it is gone at once
  say('work');
  await sleep(110);
  const fading = scr().alpha;
  await sleep(380);
  out.checks.fadesWhenStanding = fading > 0.2 && fading < 0.95 && scr().shown === false;
  say('island'); await sleep(120);
  posture = 'seated'; await sleep(80);
  say('dark'); await sleep(60);
  out.checks.goesAtOnceWhenSeated = scr().shown === false && scr().alpha === 0;
  game.walker = realWalker;
  game.bus.emit('office:posture', { posture: 'seated' });
  haunt.live(false);
  say('island');
}

phase('arrival 2 (pages)');
// ---- stage 1 at rest, then arrival 2: the printer's pages
await rest(1); lights();
overview(); await snap('h-20-stage-1', 500);
{
  const events = { printer: [], page: 0, slap: 0, land: 0 };
  const offP = game.bus.on('office:printer', e => events.printer.push(e.on)), offG = game.bus.on('office:page', e => { events.page++; if (e.kind === 'slap') events.slap++; if (e.kind === 'land') events.land++; });
  const t0 = performance.now(), tray = room.tray;
  const done = haunt.pages(8).then(() => { out.pagesTook = round((performance.now() - t0) / 1000, 2); });
  go(inRoom({ x: tray.x - room.right.x * 2.2 + room.fwd.x * 2.0, y: F + 1.5, z: tray.z - room.right.z * 2.2 + room.fwd.z * 2.0 }), { x: tray.x, y: F + 0.5, z: tray.z }, 62);
  await snap('h-21-pages-printing-2s', 2000);
  overview(); await snap('h-21-pages-flying-4s', 1700, true);
  go(inRoom(P(-7.5, 3.5, 1.6)), P(-1, 1, 0.9), 72); await snap('h-21-pages-flying-5s', 900);
  seated(); go({ x: seat.x, y: seat.y, z: seat.z }, inRoom(P(-0.5, 4, 1.0)), 80); await snap('h-21-pages-past-you-6s', 700);
  seated(); await snap('h-21-pages-last-coming-7s', 700);
  await done;
  await snap('h-21-pages-last-on-your-screen', 60);
  await sleep(3200);
  overview(); await snap('h-21-pages-landed', 300);
  out.pages = { events, left: haunt.state.pages };
  if (typeof offP === 'function') offP(); if (typeof offG === 'function') offG();
  // close on two that stay: one on the carpet, one on a wall
  const stay = (await import('/src/office/haunt-room.js')).restingPages(room);
  const fl = stay.find(p => p.on === 'floor'), wl = stay.filter(p => p.on === 'wall').pop();
  go(inRoom({ x: fl.x - room.fwd.x * 1.3, y: F + 1.1, z: fl.z - room.fwd.z * 1.3 }), fl, 50); await snap('h-21-page-on-the-carpet', 200);
  go(inRoom({ x: wl.x + wl.nx * 1.8 + room.fwd.x * 0.4, y: wl.y + 0.2, z: wl.z + wl.nz * 1.8 + room.fwd.z * 0.4 }), wl, 50); await snap('h-21-page-on-the-wall', 200);
}

phase('arrival 3 (grass, sheep)');
// ---- stage 2 at rest, then arrival 3: the grass and the sheep
await rest(2); lights();
overview(); await snap('h-30-stage-2', 500);
{
  const g = haunt.grass(5);
  behind(70); await snap('h-31-grass-coming-up-2s', 2000, true);
  await g;
  out.checks.grassGrown = haunt.state.grass && haunt.state.tufts > 100;
  behind(70); await snap('h-31-grass-grown', 400);
  seated(); go({ x: seat.x, y: seat.y, z: seat.z }, P(-0.4, -1.6, 0.05), 74); await snap('h-31-grass-from-the-chair', 150);
  go(inRoom(P(-1.2, 0.8, 0.5)), P(0.2, -0.3, 0.12), 46); await snap('h-31-grass-close', 150);
  overview(); await snap('h-31-grass-down-the-aisle', 150);
}
{
  const steps = { bleat: 0, step: 0 };
  const off = game.bus.on('office:sheep', e => { steps[e.kind] = (steps[e.kind] || 0) + 1; });
  const t0 = performance.now();
  let stopped = false;
  const w = haunt.sheep('walk').then(() => { stopped = true; out.sheepWalked = round((performance.now() - t0) / 1000, 2); });
  const follow = async (name, wait, dist = 3.2, fov = 52) => {
    await sleep(wait);
    const s = haunt.state.sheepAt; if (!s) return;
    const c = clearOf(s, dist);
    go({ x: c.x, y: F + 1.3, z: c.z }, { x: s.x, y: F + 0.65, z: s.z }, fov);
    await snap(name, 60);
  };
  await follow('h-32-sheep-steps-out', 900);
  await follow('h-32-sheep-walking', 2200, 2.6, 48);
  overview(); await snap('h-32-sheep-crossing', 1500, true);
  await Promise.race([w, sleep(20000)]);
  out.checks.sheepStops = stopped;
  const s = haunt.state.sheepAt;
  out.sheepStops = s ? round(Math.hypot(s.x - room.chair.x, s.z - room.chair.z), 2) : null;
  await sleep(900);
  go({ x: seat.x, y: seat.y, z: seat.z }, { x: s.x, y: F + 0.85, z: s.z }, 60); await snap('h-32-sheep-looks-at-you', 500);
  await follow('h-32-sheep-stopped-close', 100, 2.0, 44);
  haunt.sheep('idle');
  await follow('h-32-sheep-idle', 5200, 2.8, 50);
  overview(); await snap('h-32-sheep-idle-room', 2500);
  out.sheep = steps;
  if (typeof off === 'function') off();
}

phase('arrival 4 (fireflies, wall)');
// ---- stage 3 at rest, then arrival 4: the dark, the fireflies, the far wall
await rest(3); lights();
overview(); await snap('h-40-stage-3', 600);
office.setStage(4, { instant: true });
await sleep(400);
haunt.fireflies(1); haunt.wallGlow(1);
go({ x: seat.x, y: seat.y + 0.1, z: seat.z }, { x: room.farWall.x, y: F + 1.3, z: room.farWall.z }, 76); await snap('h-41-wall-and-fireflies-rising-1s', 1000);
await snap('h-41-wall-and-fireflies', 2600, true);
go(inRoom({ x: room.farWall.x + room.farWall.nx * 5.5, y: F + 1.5, z: room.farWall.z }), { x: room.farWall.x, y: F + 1.2, z: room.farWall.z }, 70); await snap('h-41-far-wall', 200);
overview(); await snap('h-41-dark-room', 300);
behind(70); await snap('h-41-fireflies-over-the-grass', 300);
// what the map painted still reads with the lights out: the desk, the carpet under the grass, a path
{
  const U = R.officeUniforms;
  out.checks.paintStopsBelowTheCeiling = U.uMemTop.value.x > F + 0.8 && U.uMemTop.value.y < F + 1.9 && U.uMemTop.value.y < B.ceilY - 1;
  out.checks.paintedLightsItself = U.uMemLit.value > 0.5;
  go(inRoom(P(-3.3, 1.7, 1.75)), P(0.7, -0.3, 0.5), 68); await snap('h-42-painted-in-the-dark', 300);
  seated(); await snap('h-42-painted-in-the-dark-seated', 200);
  const feet = office.spots.cooler ? { x: office.spots.cooler.x + room.right.x * 0.9 + room.fwd.x * 0.9, z: office.spots.cooler.z + room.right.z * 0.9 + room.fwd.z * 0.9 } : inRoom(P(-3.2, -2.6, 0));
  await haunt.pathTo(feet, 0.6);
  go({ x: feet.x, y: F + 1.62, z: feet.z }, P(0, 0, 0.3), 70); await snap('h-42-path-in-the-dark', 500);
  haunt.clearPath();
}
// lane R's blackout hides everything painted for as long as it lasts
if (office.props.blackout) { office.props.blackout(true); await snap('h-41-blackout', 300); office.props.blackout(false); await sleep(200); }

phase('arrival 5 (sunlight)');
// ---- stage 4 at rest, then arrival 5: the morning
await rest(4);
overview(); await snap('h-50-stage-4', 700);
if (office.props.dawn) office.props.dawn(1);
haunt.sunlight(1);
const bedded = haunt.sheep('sleep');
go(inRoom({ x: room.blinds.x + room.blinds.nx * 7.5 + room.blinds.tx * 2.5, y: F + 1.9, z: room.blinds.z + room.blinds.nz * 7.5 + room.blinds.tz * 2.5 }), { x: room.blinds.x + room.blinds.nx * 2, y: F, z: room.blinds.z + room.blinds.nz * 2 }, 74);
await snap('h-51-sunlight', 1600, true);
overview(); await snap('h-51-sunlight-room', 200);
await Promise.race([bedded, sleep(15000)]);
out.checks.sheepSleeps = haunt.state.sheep === 'sleep';
go(inRoom(P(-2.6, -2.2, 1.3)), P(-0.2, -0.9, 0.3), 54); await snap('h-51-sheep-asleep', 500);
seated(); go({ x: seat.x, y: seat.y, z: seat.z }, P(-0.3, -1.2, 0.25), 74); await snap('h-51-sheep-asleep-from-the-chair', 150);

phase('stages at rest');
// ---- every stage at rest, from the same place, and from the chair
for (let n = 0; n <= 5; n++) {
  await rest(n); lights();
  if (n === 5 && office.props.dawn) office.props.dawn(1);
  overview(); await snap('h-6' + n + '-rest-stage-' + n, 700, n === 3 || n === 5);
  seated(); await snap('h-6' + n + '-rest-stage-' + n + '-seated', 250);
}
// a stage restored is the stage played: the same pages, the same lawn
out.checks.restIsSteady = (() => { const a = haunt.state; haunt.setStage(5, { instant: true }); const b = haunt.state; return a.pages === b.pages && a.tufts === b.tufts && b.sheep === 'sleep' && b.sunlight === 1; })();

phase('cost');
// ---- what it costs: the haunt's own update at rest and with an arrival playing, the live view
{
  await rest(5); haunt.live(true); seated();
  await sleep(1500);
  const f1 = await fps(1500);
  out.cost = { stage5Live: { fps: f1, hauntMs: round(haunt.stats.ms), viewMs: round(R.stats.view.ms), viewMaxMs: round(R.stats.view.maxMs), viewCalls: R.stats.view.calls, viewTris: R.stats.view.triangles, gpuMs: round(R.stats.gpuMs), calls: R.stats.calls } };
  haunt.live(false);
  await sleep(1200);
  const f0 = await fps(1200);
  out.cost.stage5NoLive = { fps: f0, hauntMs: round(haunt.stats.ms), gpuMs: round(R.stats.gpuMs), calls: R.stats.calls };
  out.cost.hauntMaxMs = round(haunt.stats.maxMs);
}

phase('the ending');
// ---- the ending: the walls peel, the pages blow away, the fireflies fade, the grass stays; the sheep leaves
await rest(5); haunt.live(true);
if (game.time) game.time.t = 0.55;
go({ x: seat.x, y: seat.y + 0.05, z: seat.z, yaw: seat.yaw, pitch: 0.12 }, null, 80);
await sleep(2200);
{
  const t0 = performance.now();
  await new Promise(res => { (function f() { const k = Math.min(1, (performance.now() - t0) / 5000); office.props.peel(k * 0.93); if (k < 1) requestAnimationFrame(f); else res(); })(); });
  office.props.peel(0.35);
}
for (const t of [0.12, 0.3, 0.55, 0.8]) {
  office.props.peel(t);
  go({ x: seat.x, y: seat.y + 0.05, z: seat.z, yaw: seat.yaw, pitch: 0.12 }, null, 80);
  await snap('h-70-peel-' + Math.round(t * 100), 900, t === 0.55);
  if (t === 0.3) { overview(86); await snap('h-70-peel-30-room', 200); }
}
office.props.peel(1);
await sleep(400);
out.checks.grassJoinsTheMeadow = haunt.state.inMeadow === true;
out.checks.sheepStillYours = haunt.state.sheep === 'sleep';
// the story: the walls are gone, the sheep gets up and walks out onto the grass, then the cut to the island
const before = game.entities.list.filter(e => e.type === 'sheep').length;
const leaving = haunt.sheep('leave');
go({ x: P(-3.4, 2.4, 0).x, y: F + 1.75, z: P(-3.4, 2.4, 0).z }, P(2.5, -1, 0.5), 78);
await snap('h-71-sheep-getting-up', 1500);
await snap('h-71-sheep-leaving', 2600);
go({ x: P(-1.5, -3.5, 0).x, y: F + 1.7, z: P(-1.5, -3.5, 0).z }, P(6, 0, 0.6), 70);
await snap('h-71-sheep-out-on-the-meadow', 2400);
const last = haunt.state.sheepAt;
R.setLayer('game'); try { game.layer = 'game'; } catch (e) { /* held */ }
// at the cut the haunt's sheep is gone and one of the island's stands where it was
out.sheepJoined = { mode: haunt.state.sheep, was: last && { x: round(last.x, 1), z: round(last.z, 1) }, there: !!last && game.entities.list.some(e => e.type === 'sheep' && Math.hypot(e.body.pos.x - last.x, e.body.pos.z - last.z) < 1.5), sheepBefore: before, sheepNow: game.entities.list.filter(e => e.type === 'sheep').length };
await Promise.race([leaving, sleep(3000)]);
await snap('h-72-sheep-one-of-the-flock', 900);
go({ x: P(-3.2, 1.8, 0).x, y: F + 1.7, z: P(-3.2, 1.8, 0).z }, P(1.5, -0.5, 0.3), 76); await snap('h-72-grass-in-the-meadow', 900);
out.checks.sheepJoinsTheFlock = out.sheepJoined.mode === 'gone' && out.sheepJoined.there;
phase('end');
if (ui) ui.style.visibility = '';
return out;
