// Smoke eval for lane O (body of an async function: game, sleep, shot). Proof of the office and its five
// interruptions:
//   node tests/smoke.mjs --lane O --port 8301 --out /private/tmp/claude-501/gallery-O/shots --eval tests/office-stages.eval.js
// It uses the office main.js made (or makes one), puts the renderer in the office layer itself, holds the
// story and the cinema still and poses the camera, then walks the stages: the grey room, the blinds
// glowing with a leaf drifting in, the flower in the pencil cup, the lamp out and the paint dripping, the
// walls peeling away, and the desk left standing in the meadow.
const { createOffice } = await import('/src/office/officeWorld.js');
const R = game.renderer, cam = R.camera, out = { shots: {}, notes: [] };
const ui = document.getElementById('ui');
let office = game.office;
if (!office || typeof office.setStage !== 'function' || !office.root) { office = createOffice(game); game.office = office; out.notes.push('created the office'); }
else out.notes.push('used main.js\'s office');

// hold everything else still: the story, the cinema, the player's controls; the camera is ours
const pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fov: game.config.render.fov };
const place = () => { cam.position.set(pose.x, pose.y, pose.z); cam.rotation.set(pose.pitch, pose.yaw, 0); if (cam.fov !== pose.fov) { cam.fov = pose.fov; cam.updateProjectionMatrix(); } cam.updateMatrixWorld(); };
if (game.story) game.story.update = () => {};
if (game.cinema) { game.cinema.update = place; }
game.controller.update = place; game.controller.placeCamera = place;
if (game.interaction) game.interaction.update = () => {};
if (game.desktop && game.desktop.close) { try { game.desktop.close(); } catch (e) { /* not there yet */ } }
const setLayer = l => { R.setLayer(l); try { if (game.layer !== l) game.layer = l; } catch (e) { /* main.js may not have it */ } };
setLayer('office');
game.time.speed = 0;
const hideUi = on => { if (ui) ui.style.visibility = on ? 'hidden' : ''; for (const el of document.querySelectorAll('.desktop, .office-desktop, [data-desktop]')) el.style.visibility = on ? 'hidden' : ''; };
hideUi(true);

const fps = ms => new Promise(res => { let n = 0; const t0 = performance.now(); (function f() { n++; if (performance.now() - t0 < ms) requestAnimationFrame(f); else res(Math.round(n / (ms / 1000))); })(); });
// time office.update
let upd = [];
const realUpdate = office.update;
office.update = dt => { const t0 = performance.now(); realUpdate(dt); upd.push(performance.now() - t0); };
const stats = a => { const s = [...a].sort((x, y) => x - y); return s.length ? { median: +s[Math.floor(s.length / 2)].toFixed(3), p95: +s[Math.floor(s.length * 0.95)].toFixed(3), max: +s[s.length - 1].toFixed(3) } : null; };

const at = (p, dy = 0) => ({ x: p.x, y: p.y + dy, z: p.z });
const lookAt = (from, to) => { const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z; return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) }; };
const go = (from, to, fov = game.config.render.fov) => { Object.assign(pose, from, to ? lookAt(from, to) : {}, { fov }); place(); };
const seat = office.seat;
const rest = () => go({ x: seat.x, y: seat.y, z: seat.z, yaw: seat.yaw, pitch: seat.pitch });
const snap = async (name, wait = 500) => {
  upd = [];
  await sleep(wait);
  const f = await fps(700);
  await shot(name);
  out.shots[name] = { fps: f, calls: R.stats.calls, tris: R.stats.triangles, update: stats(upd), state: office.state, layer: R.layer };
};
const W = p => office.placement.toWorld(p);

// ---- 0: the grey office
office.setStage(0, { instant: true });
rest();
await sleep(1200);
await snap('o-0-desk', 300);
go(at(seat), W({ x: 2.6, y: 2.0, z: 3.6 }));
await snap('o-0-left');
go(at(seat), W({ x: 8.6, y: 1.9, z: 5.0 }));
await snap('o-0-door');
go(at(seat), office.blinds);
await snap('o-0-blinds');
go(at(seat), W({ x: 5.5, y: 1.3, z: 3.0 }));
await snap('o-0-down');

// ---- 2: light at the blinds (driven the way the story does: the glow rises, the head turns to look)
office.setStage(1);
const glowStart = performance.now();
while (performance.now() - glowStart < 2600) { office.props.blindsGlow((performance.now() - glowStart) / 2600); await sleep(30); }
office.props.blindsGlow(1);
go(at(seat), office.blinds);
await snap('o-2-blinds', 1800);
await snap('o-2-blinds-leaf', 1600);
go(at(seat), { x: office.blinds.x, y: office.blinds.y - 0.5, z: office.blinds.z }, 38);
await snap('o-2-leaf-close', 900);
rest();
await snap('o-2-desk');
office.setStage(2);

// ---- 3: the flower in the pencil cup
office.props.cupFlower(true);
go(at(seat), office.spots.cup, 46);
await snap('o-3-cup-growing', 650);
await snap('o-3-cup', 1400);
rest();
await snap('o-3-desk');
office.setStage(3);

// ---- 4: the lamp goes out, paint drips onto the keyboard (the story's flicker, then the drips)
let on = false;
for (const s of [0.12, 0.22, 0.1, 0.45]) { office.props.lamp(on); on = !on; await sleep(s * 1000); }
office.props.lamp(false);
const dStart = performance.now();
while (performance.now() - dStart < 4000) { office.props.drips((performance.now() - dStart) / 4000); await sleep(30); }
office.props.drips(1);
rest();
await snap('o-4-dark');
go(at(seat), office.spots.keyboard, 40);
await snap('o-4-drips');
go(at(seat), office.blinds);
await snap('o-4-blinds');
office.setStage(4);

// ---- 5: the walls peel away, the island all around (golden hour, full colour)
office.setStage(5);
game.time.t = 0.55; game.time.speed = 0;
if (R.setColorLevel) R.setColorLevel(1, { instant: true });
rest();
await sleep(2500);   // the story's pull-out back to the chair: the island builds behind the walls meanwhile
const wide = { x: seat.x, y: seat.y + 0.05, z: seat.z, yaw: seat.yaw, pitch: 0.18 };
// the peel as the story plays it (a tween over 6 s): what one animating frame costs
{
  Object.assign(pose, wide, { fov: 80 }); place();
  upd = [];
  const t0 = performance.now(), frames0 = R.stats.calls;
  let n = 0;
  await new Promise(res => { (function f() { const k = (performance.now() - t0) / 4000; office.props.peel(Math.min(0.9, k * 0.9)); n++; if (k < 1) requestAnimationFrame(f); else res(); })(); });
  out.peelAnimating = { frames: n, fps: Math.round(n / 4), update: stats(upd) };
  office.props.peel(0);
  await sleep(300);
}
for (const t of [0.08, 0.16, 0.24, 0.32, 0.42, 0.55, 0.7, 0.85]) {
  office.props.peel(t);
  Object.assign(pose, wide, { fov: 80 }); place();
  await snap('o-5-peel-' + Math.round(t * 100), 700);
}
go(at(seat), office.blinds, 80);
office.props.peel(0.6);
await snap('o-5-peel-back-60', 600);
office.props.peel(0.93);
rest();
await snap('o-5-peel-93', 700);
office.props.peel(1);
out.placed = office.placed;

// ---- after: the desk standing in the meadow (the game layer)
setLayer('game');
const desk = office.meadowDesk;
const behind = W({ x: 5.5, y: 1 + 1.62, z: 5.4 });
go(behind, { x: desk.x, y: desk.y + 0.7, z: desk.z });
await sleep(1500);
await snap('o-meadow-behind', 800);
go(W({ x: 8.3, y: 2.9, z: 0.6 }), { x: desk.x, y: desk.y + 0.6, z: desk.z });
await snap('o-meadow-side', 800);
go(W({ x: 4.0, y: 2.45, z: 3.9 }), { x: desk.x, y: desk.y + 0.8, z: desk.z });
await snap('o-meadow-close', 800);
out.hit = office.hitMeadowDesk({ x: behind.x, y: behind.y, z: behind.z }, (() => { const d = { x: desk.x - behind.x, y: desk.y + 1.0 - behind.y, z: desk.z - behind.z }, l = Math.hypot(d.x, d.y, d.z); return { x: d.x / l, y: d.y / l, z: d.z / l }; })(), 6);
out.meadowDesk = { x: +desk.x.toFixed(2), y: desk.y, z: +desk.z.toFixed(2), yaw: +desk.yaw.toFixed(3), places: game.places && game.places.meadowDesk };
out.seat = { x: +seat.x.toFixed(2), y: +seat.y.toFixed(2), z: +seat.z.toFixed(2), yaw: +seat.yaw.toFixed(3) };
hideUi(false);
return out;
