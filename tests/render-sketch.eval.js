// Smoke eval for the sketched cells of the old house (src/render/sketch.js; body of an async function: game,
// sleep, shot). It takes the story to chapter 3's play with the director's own hooks, holds the camera, and
// looks at the ruin by day and at night: every outline from the yard, from 12 blocks, from inside looking up
// at the hole in the roof, mid draw-in, one cell under the crosshair, and after a few are filled.
//   node tests/smoke.mjs --lane H4 --port 8402 --out /private/tmp/claude-501/gallery-H4/sketch --eval tests/render-sketch.eval.js
const R = game.renderer, cam = R.camera, story = game.story, out = { checks: {}, notes: [] };
if (!story || !story.debug || !R.sketch) return { failed: 'no story to reach chapter 3 with, or no sketch in the renderer' };
const house = game.places && game.places.house;
if (!house || !Array.isArray(house.sketch)) return { failed: 'this island has no old house to mend' };

// ---- to chapter 3's play: the office stretch and its arrival skipped, Play pressed
story.debug.goto(3);
{
  const t0 = performance.now();
  while (!(story.state.step === 'play' && game.layer === 'game' && game.sketch) && performance.now() - t0 < 45000) {
    if (story.state.step === 'window') story.debug.play(); else if (story.state.step !== 'play') story.debug.skip();
    await sleep(200);
  }
  out.reached = { step: story.state.step, layer: game.layer, seconds: +((performance.now() - t0) / 1000).toFixed(1) };
}
if (!game.sketch) return { failed: 'chapter 3\'s play never set game.sketch', ...out };
game.debugPlay();

// ---- the camera is ours; the story and lane P's targeting go on
const pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fov: game.config.render.fov };
const place = () => { cam.position.set(pose.x, pose.y, pose.z); cam.rotation.set(pose.pitch, pose.yaw, 0); if (cam.fov !== pose.fov) { cam.fov = pose.fov; cam.updateProjectionMatrix(); } cam.updateMatrixWorld(); };
// (the cinema is left to finish its dive first: frozen mid-move it stays "active", and lane P's targeting
// stands down while it is)
{ const t0 = performance.now(); while (game.cinema && (game.cinema.active || game.cinema.drivesCamera) && performance.now() - t0 < 8000) await sleep(150); out.cinemaSettled = !(game.cinema && (game.cinema.active || game.cinema.drivesCamera)); }
game.controller.update = place; game.controller.placeCamera = place;
if (game.cinema && !out.cinemaSettled) game.cinema.update = place;
const ui = document.getElementById('ui');
if (ui) ui.style.visibility = 'hidden';
const go = (from, to, fov = game.config.render.fov) => { const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z; Object.assign(pose, from, { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)), fov }); place(); };
const snap = async (name, wait = 250) => { await sleep(wait); await shot(name); };
const mid = { x: (house.x0 + house.x1 + 1) / 2, y: house.floorY + 1.6, z: (house.z0 + house.z1 + 1) / 2 }, F = house.floorY;
const cells = game.sketch.cells();
out.cells = cells.length;
// the views: from the yard beyond the door (the east side), from 12 blocks, from inside looking up
const yard = { x: house.door.x + 6.5, y: F + 2.6, z: house.door.z + 3.5 }, far = { x: mid.x + 9.5, y: F + 4.5, z: mid.z + 7.5 }, other = { x: house.x0 - 5.5, y: F + 4.2, z: house.z0 - 4.5 };
const top = cells.reduce((a, c) => (c.y > a.y ? c : a), cells[0]), inside = { x: (house.inside.x0 + house.inside.x1 + 1) / 2 + 0.6, y: F + 0.9, z: (house.inside.z0 + house.inside.z1 + 1) / 2 + 0.6 };
if (game.time) { game.time.t = 0.3; game.time.speed = 0; }
await sleep(1600);                                   // the draw-in is over, the dive's paint has cleared

async function tour(tag) {
  go(yard, mid); await snap('k-' + tag + '-1-from-the-yard');
  go(other, mid); await snap('k-' + tag + '-1-from-the-other-side', 150);
  go(far, mid); await snap('k-' + tag + '-2-from-12-blocks', 150);
  out['metres' + tag] = +Math.hypot(far.x - mid.x, far.y - mid.y, far.z - mid.z).toFixed(1);
  go(inside, { x: top.x + 0.5, y: top.y + 0.5, z: top.z + 0.5 }, 78); await snap('k-' + tag + '-3-inside-looking-up', 150);
}
// ---- by day
await tour('day');
out.checks.everyCellIsDrawn = R.sketch.stats.cells === house.sketch.length && R.sketch.mesh.visible && R.sketch.cells.length === cells.length;
// mid draw-in: the story sets game.sketch again the next frame, so the set appears anew and sketches itself in
game.sketch = null;
go(yard, mid);
await sleep(300);
out.checks.sketchesItselfInAgain = R.sketch.stats.cells === cells.length && R.sketch.cells.every((c, k) => k === 0 || c.start > R.sketch.cells[k - 1].start);
// held at 0.42 s after the first cell began, so the picture does not depend on how long a screenshot takes:
// the first cells are nearly done, the middle ones part drawn, the last not begun
if (R.sketch.cells.length) R.sketch.hold(R.sketch.cells[0].start + 0.42);
await snap('k-day-4-mid-draw-in', 200);
go(other, mid); await snap('k-day-4-mid-draw-in-other-side', 120);
R.sketch.hold(null);
await sleep(1500);
// one cell under the crosshair: lane P's highlight box on top of the outline, which is drawn firmer
{
  const low = cells.find(c => c.y <= F + 1 && (c.x >= house.x1 || c.x <= house.x0 || c.z >= house.z1 || c.z <= house.z0)) || cells[0];
  const cx = low.x + 0.5, cz = low.z + 0.5, ox = cx - mid.x, oz = cz - mid.z, l = Math.hypot(ox, oz) || 1;
  go({ x: cx + ox / l * 2.6 + oz / l * 1.1, y: low.y + 1.5, z: cz + oz / l * 2.6 - ox / l * 1.1 }, { x: cx, y: low.y + 0.5, z: cz }, 60);
  await sleep(500);
  let t = game.interaction && game.interaction.target;
  // if lane P's targeting is standing down here, ask for the highlight the way it does
  if (!t || t.kind !== 'sketch') { out.notes.push('lane P gave no sketch target; the highlight was asked for directly'); R.effects.setHighlight({ x: low.x, y: low.y, z: low.z }); t = { kind: 'asked', x: low.x, y: low.y, z: low.z }; }
  await snap('k-day-5-under-the-crosshair', 200);
  const m = R.sketch.mesh.material.uniforms.uMark.value;
  out.target = { kind: t.kind, x: t.x, y: t.y, z: t.z };
  out.checks.theTargetedCellIsMarked = m.w === 1 && m.x === t.x && m.y === t.y && m.z === t.z;
  if (t.kind === 'asked') R.effects.setHighlight(null);
}
// a few are filled (the story's own fill, from inside the house, as a click does)
{
  const me = game.localPlayer;
  me.body.pos.x = inside.x - 0.6; me.body.pos.y = F; me.body.pos.z = inside.z - 0.6;
  let filled = 0;
  for (const c of cells) { if (filled >= 4) break; try { if (game.sketch && game.sketch.fill(c.x, c.y, c.z, me.id)) filled++; } catch (e) { out.notes.push('fill: ' + e.message); } }
  go(yard, mid);
  await snap('k-day-6-a-few-filled-fading', 110);
  await snap('k-day-6-a-few-filled', 900);
  out.filled = filled;
  out.checks.filledCellsGo = filled > 0 && R.sketch.stats.cells === cells.length - filled && R.sketch.leaving.length === 0;
  go(other, mid); await snap('k-day-6-a-few-filled-other-side', 150);
}
out.cost = { ms: +R.sketch.stats.ms.toFixed(4), worstMs: +R.sketch.stats.maxMs.toFixed(3), builds: R.sketch.stats.builds, verts: R.sketch.cells.length * 312, calls: R.stats.calls };
// ---- at night: the same outlines in chalk
if (game.time) { game.time.t = 0.82; game.time.speed = 0; }
await sleep(900);
out.night = game.time ? game.time.isNight() : null;
await tour('night');
{
  const left = game.sketch ? game.sketch.cells() : [], low = left[0];
  if (low) { const cx = low.x + 0.5, cz = low.z + 0.5, ox = cx - mid.x, oz = cz - mid.z, l = Math.hypot(ox, oz) || 1; go({ x: cx + ox / l * 2.6 + oz / l * 1.1, y: low.y + 1.5, z: cz + oz / l * 2.6 - ox / l * 1.1 }, { x: cx, y: low.y + 0.5, z: cz }, 60); await snap('k-night-5-under-the-crosshair', 350); }
}
// ---- the story lets go of the sketch: they all go, and then nothing is drawn or done
{
  const real = story.update;
  story.update = () => {};
  game.sketch = null;
  await sleep(500);
  out.checks.allGoWhenTheStoryLetsGo = R.sketch.mesh.visible === false && R.sketch.cells.length === 0;
  story.update = real;
}
if (ui) ui.style.visibility = '';
return out;
