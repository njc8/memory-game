// Smoke eval for lane H (body of an async function: game, sleep, shot): the five arrivals as the story's own
// director plays them (lane S's debug.arrival(n)), with the computer's page (lane D) over the canvas and the
// room's own lights (lane R), seen from the chair every few seconds and once from behind it.
//   node tests/smoke.mjs --lane H4 --port 8402 --out /private/tmp/claude-501/gallery-H4/story --eval tests/haunt-story.eval.js
// Nothing is held still here: this is what a player sitting at the desk gets, and what the haunt costs then.
const story = game.story, office = game.office, haunt = office && office.haunt, R = game.renderer, cam = R.camera;
if (!story || !story.debug || typeof story.debug.arrival !== 'function') return { failed: 'the story has no debug.arrival()' };
if (!haunt || haunt.isStub || !office.seat) return { failed: 'no haunt in the office' };
const out = { arrivals: {}, notes: [] };
const room = haunt.room, F = room.floorY, round = (v, d = 3) => +Number(v).toFixed(d);
const P = (f, r, y) => ({ x: room.chair.x + room.fwd.x * f + room.right.x * r, y: F + y, z: room.chair.z + room.fwd.z * f + room.right.z * r });
// one frame-true look from somewhere else: the cinema is asked to stand aside while the picture is taken
const wide = async (name, from, to, fov = 70) => {
  const real = game.cinema.update, ui = document.getElementById('ui');
  const pose = () => { const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z; cam.position.set(from.x, from.y, from.z); cam.rotation.set(Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(-dx, -dz), 0); cam.fov = fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); };
  const fov0 = cam.fov;
  game.cinema.update = pose; game.controller.placeCamera = pose;
  if (ui) ui.style.visibility = 'hidden';
  await sleep(180);
  await shot(name);
  game.cinema.update = real; delete game.controller.placeCamera;
  cam.fov = fov0; cam.updateProjectionMatrix();
  if (ui) ui.style.visibility = '';
  await sleep(60);
};
const B = room.bounds, inRoom = p => ({ x: Math.min(B.x1 - 0.35, Math.max(B.x0 + 0.35, p.x)), y: p.y, z: Math.min(B.z1 - 0.35, Math.max(B.z0 + 0.35, p.z)) });

for (let n = 1; n <= 5; n++) {
  let played = null, frames = 0, counting = true;
  (function count() { if (!counting) return; frames++; requestAnimationFrame(count); })();
  haunt.stats.maxMs = 0;
  const t0 = performance.now(), events = {};
  const offs = ['office:printer', 'office:page', 'office:sheep'].map(name => game.bus.on(name, () => { events[name] = (events[name] || 0) + 1; }));
  const p = story.debug.arrival(n).then(v => { played = v; });
  let k = 0;
  while (played === null && performance.now() - t0 < 45000) {
    await sleep(2400);
    if (played !== null) break;
    await shot('s-' + n + '-' + String(++k).padStart(2, '0') + '-chair-' + Math.round((performance.now() - t0) / 1000) + 's');
    if (k === 2 || k === 5) await wide('s-' + n + '-' + String(k).padStart(2, '0') + '-behind', inRoom(P(-3.3, 1.7, 1.75)), P(0.7, -0.3, 0.5), 68);
    if (n >= 3 && k === 4) await wide('s-' + n + '-04-room', inRoom(P(-9.5, 8.5, 2.72)), P(1.5, -2.5, 0.4), 78);
  }
  await Promise.race([p, sleep(500)]);
  const seconds = (performance.now() - t0) / 1000;
  counting = false;
  await sleep(700);
  await shot('s-' + n + '-99-window-open');
  await wide('s-' + n + '-99-behind', inRoom(P(-3.3, 1.7, 1.75)), P(0.7, -0.3, 0.5), 68);
  offs.forEach(off => typeof off === 'function' && off());
  out.arrivals[n] = {
    played, seconds: round(seconds, 1), fps: round(frames / seconds, 1), hauntMs: round(haunt.stats.ms), hauntWorstMs: round(haunt.stats.maxMs, 2),
    viewMs: round(R.stats.view.ms), viewMaxMs: round(R.stats.view.maxMs), events, state: haunt.state, room: (() => { try { const s = office.state; return { stage: s.stage, rows: s.rows, blackout: s.blackout }; } catch (e) { return null; } })(),
  };
}
return out;
