// Chapter 5's way to the right cave (docs/STORY.md "Help that is always there", lane cave of phase 5), in a
// real page:
//   node tests/smoke.mjs --lane cave5 --port 8147 --out /private/tmp/claude-501/gallery-cave5/<run> --eval tests/cave.eval.js
// Chapter 5 begins the way a player comes to it: back in the island where chapter 4 left you, inside the
// little house you built in the yard (built here block by block with world.set, a torch inside: your
// home), loaded as a save of the start of chapter 5 would be. Then it is played with real input (smoke.mjs
// __input): the view turned only by real drags of the mouse (a smoke page has no pointer lock, so the game
// is in drag-look), and walked only with a held W (Space when the controller cannot step up), steering by
// the crayon trail on the ground, all the way into the mine's doorway. Checked on the way: the trail is
// drawn and on screen ahead of you, it never shows through a wall, the edge arrow points at its next
// stretch when you face away and is gone when that stretch is in view, the ring sits on the mouth of the
// right cave (the mine's, not the nearest cave) and then on the doorway, straying off the trail finds the
// way again from where you are, and the trail ends at the mine's doorway, where the step line turns to the
// rubble. Every check is PASS or FAIL with what it saw.
// Screenshots: cave5-<n>-<what>.png (start facing the way, facing away, half way, at the cave's mouth, at
// the doorway).
const log = [], hooks = [];
const check = (name, ok, extra) => log.push((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? ' ' + JSON.stringify(extra) : ''));
const hook = (what, why) => { if (!hooks.some(h => h.startsWith(what + ':'))) hooks.push(what + ': ' + why); };
const until = async (fn, ms = 10000, every = 50) => {
  const t0 = performance.now();
  for (;;) {
    let v = null;
    try { v = fn(); } catch (e) { v = null; }
    if (v) return v;
    if (performance.now() - t0 > ms) return null;
    await sleep(every);
  }
};
const S = game.story, D = game.desktop, C = game.cinema, W = game.world, p = game.localPlayer, UI = game.storyUi;
const st = () => S.state;
const info = W.genInfo, Y = info.cabin, M = game.places.mine;
const r2 = v => +Number(v).toFixed(2);
const { BLOCKS, BLOCK } = await import('/src/world/blocks.js');
const TR = await import('/src/ui/story-trail.js');
const cv = document.getElementById('game');
const frame = () => new Promise(r => requestAnimationFrame(() => r()));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const opaque = (x, y, z) => { const b = BLOCKS[W.get(x, y, z)]; return !!b && !!b.solid && !!b.opaque; };
const lineText = () => [...document.querySelectorAll('.st-steps:not([hidden]) .st-step:not([hidden]) .st-step-words')].map(el => el.textContent.replace(/\s+/g, ' ').trim()).join(' | ');
const shown = sel => { const el = document.querySelector(sel); return !!el && getComputedStyle(el).display !== 'none' && (!el.closest('.st-ring') || el.closest('.st-ring').style.display !== 'none'); };
const ringBox = () => { const el = document.querySelector('.st-ring-loop > g:not([style*="none"])'); return el && shown('.st-ring-loop') ? el.getBoundingClientRect() : null; };
const arrowTurn = () => { const m = /rotate\(([-\d.]+)\)/.exec(document.querySelector('.st-ring-arrow').getAttribute('transform') || ''); return m ? +m[1] : null; };

// ---------------------------------------------------------------- the eye, and the trail on screen
const EYE = game.config.player.eye;
const eye = () => ({ x: p.body.pos.x, y: p.body.pos.y + EYE, z: p.body.pos.z });
function seenFrom(e, q) {
  const dx = q.x - e.x, dy = q.y - e.y, dz = q.z - e.z, n = Math.ceil(Math.hypot(dx, dy, dz) / 0.2);
  for (let i = 1; i < n - 1; i++) { const k = i / n; if (opaque(Math.floor(e.x + dx * k), Math.floor(e.y + dy * k), Math.floor(e.z + dz * k))) return false; }
  return true;
}
// How much of the trail ahead of you is on screen and in plain sight: points every half metre from 1 to
// 12 m ahead, projected with the game's own camera, inside the view and with nothing opaque in front.
function trailOnScreen() {
  const T = UI.trail, line = T && T.line, sh = T && T.shown;
  if (!line || !sh) return { on: 0, of: 0 };
  const at = TR.nearestAlong(line, p.body.pos).s, e = eye();
  let on = 0, of = 0;
  for (let d = 1; d <= 12 && at + d <= sh.to; d += 0.5) {
    const q = TR.pointAt(line, at + d), v = game.renderer.project({ x: q.x, y: q.y + 0.02, z: q.z });
    of++;
    if (v.visible && v.x > 0 && v.x < innerWidth && v.y > 0 && v.y < innerHeight && seenFrom(e, q)) on++;
  }
  return { on, of };
}
// The line never shows through anything: every one of its points stands on a floor, with a body's room over it.
function lineOnTheGround() {
  const line = UI.trail && UI.trail.line;
  if (!line) return { ok: false, why: 'no line' };
  for (const q of line.pts) {
    if (q.rise) continue;
    const x = Math.floor(q.x), y = Math.round(q.y - TR.TRAIL.lift), z = Math.floor(q.z);
    if (!(BLOCKS[W.get(x, y - 1, z)].solid) || opaque(x, y, z) || opaque(x, y + 1, z)) return { ok: false, at: [x, y, z] };
  }
  return { ok: true, n: line.pts.length };
}

// ---------------------------------------------------------------- real input: drags to turn, W to walk
const DRAG_Y = 640;
async function drag(dx) {
  const x0 = Math.round(640 - dx / 2);
  if (document.elementFromPoint(x0, DRAG_Y) !== cv) return false;
  await __input('move', x0, DRAG_Y); await __input('down');
  // the first step is well past the 5 px a press may wander before it is a drag (a still press held is a
  // held left button: it would break what is under the crosshair)
  await __input('move', x0 + Math.round(dx), DRAG_Y, Math.max(1, Math.round(Math.abs(dx) / 30)));
  await __input('up'); await frame();
  return true;
}
let radPerPx = null;
async function turn(dyaw) {
  let px = dyaw / radPerPx;
  while (Math.abs(px) >= 7) { const step = Math.max(-560, Math.min(560, px)); await drag(step); px -= step; }
}
async function faceYaw(yaw) { await turn(wrap(yaw - p.yaw)); }
// the view's pitch by a real vertical drag (the same gain as across)
async function tilt(dpitch) {
  const px = dpitch / radPerPx;
  if (Math.abs(px) < 7) return;
  if (document.elementFromPoint(640, 420) !== cv) return;
  await __input('move', 640, Math.round(420 - px / 2)); await __input('down');
  await __input('move', 640, Math.round(420 + px / 2), Math.max(1, Math.round(Math.abs(px) / 30)));
  await __input('up'); await frame();
}
async function faceAt(q) {
  await faceYaw(yawTo(q));
  const e = eye();
  await tilt(Math.atan2(q.y - e.y, Math.hypot(q.x - e.x, q.z - e.z)) - p.pitch);
}
const yawTo = q => Math.atan2(-(q.x - p.body.pos.x), -(q.z - p.body.pos.z));
function steerFor(line, s) {
  const o = p.body.pos;
  let best = TR.pointAt(line, s + 0.8);
  for (let d = 1; d <= 3; d += 0.25) {
    const q = TR.pointAt(line, s + d), ex = q.x - o.x, ez = q.z - o.z, ee = ex * ex + ez * ez || 1;
    let ok = true;
    for (let k = 0.25; k < d && ok; k += 0.25) {
      const m = TR.pointAt(line, s + k), t = Math.max(0, Math.min(1, ((m.x - o.x) * ex + (m.z - o.z) * ez) / ee));
      if (Math.hypot(o.x + ex * t - m.x, o.z + ez * t - m.z) > 0.15) ok = false;
    }
    if (!ok) break;
    best = q;
  }
  return best;
}

// ---------------------------------------------------------------- the frame cost
const costs = [];
const realUi = UI.update.bind(UI);
UI.update = dt => { const t0 = performance.now(); realUi(dt); costs.push(performance.now() - t0); };
const costOf = a => { a = a.slice().sort((x, y) => x - y); return a.length ? { frames: a.length, median: r2(a[a.length >> 1]), p95: r2(a[Math.floor(a.length * 0.95)]), max: r2(a[a.length - 1]) } : null; };
let frames = 0, counting = true;
(function count() { frames++; if (counting) requestAnimationFrame(count); })();

// the page's own frame rate before any of this (on battery Chrome holds about 30; the bar is relative to it)
const fpsOver = ms => new Promise(res => { let n = 0; const t0 = performance.now(); (function f() { n++; if (performance.now() - t0 < ms) requestAnimationFrame(f); else res(r2((n * 1000) / ms)); })(); });
const baseline = await fpsOver(2000);

// ================================================================ chapter 5, as a player comes to it
// Your house in the yard (as house.eval.js builds it: walls two high round a 3 x 3 floor, a doorway in the
// south wall, a roof), its torch in a corner: home. You are inside it, as the night left you.
const G = Y.y, X0 = Y.x + 1, Z0 = Y.z + 3, X1 = X0 + 4, Z1 = Z0 + 4, DOOR = { x: X0 + 2, z: Z1 };
const PL = BLOCK.oak_planks.id;
for (let y = G + 1; y <= G + 3; y++) for (let z = Z0; z <= Z1; z++) for (let x = X0; x <= X1; x++) {
  const edge = x === X0 || x === X1 || z === Z0 || z === Z1;
  if (y === G + 3 || (edge && !(x === DOOR.x && z === DOOR.z && y <= G + 2))) W.set(x, y, z, PL, { by: p.id });
}
const home = { x: X0 + 2, y: G + 1, z: Z0 + 1 };
W.set(home.x, home.y, home.z, BLOCK.torch.id, { by: p.id });
const inside = { x: X0 + 2.5, y: G + 1, z: Z0 + 2.5, yaw: 0, pitch: 0 };
hook('the house is built with world.set and the chapter loaded as a save (story.fromJSON) with you inside it', 'building is house.eval.js\'s to prove and chapter 4 is the fight\'s; this run starts where they leave you');
S.fromJSON({ v: 3, chapter: 5, items: {}, track: { gamePos: inside, home } });
await until(() => st().chapter === 5 && st().step === 'office', 8000);
await sleep(400);
S.debug.office();
hook('story.debug.office() and desktop.debug.pressPlay()', 'the office stretch and Play are lane pace\'s to prove');
await until(() => S.debug.arrived, 40000);
if (D && D.debug && D.debug.pressPlay) D.debug.pressPlay(); else S.debug.play();
await until(() => st().step === 'play' && game.layer === 'game' && !(C && C.active), 20000);
if (game.mode !== 'play') { game.debugPlay(); hook('debugPlay() after the dive', 'the game was in mode ' + game.mode); }
await until(() => st().trail && UI.trail.shown && UI.trail.shown.alpha >= 1, 6000);
await sleep(1200);

// where everything is: the mine's mouth and doorway, and every other cave mouth near the meadow
const start = { x: r2(p.body.pos.x), y: r2(p.body.pos.y), z: r2(p.body.pos.z) };
const dist = c => r2(Math.hypot(c.x + 0.5 - p.body.pos.x, c.z + 0.5 - p.body.pos.z));
const others = info.mouths.filter(m => !(m.x === M.mouth.x && m.z === M.mouth.z)).map(m => ({ x: m.x, z: m.z, kind: m.kind, d: dist(m) })).sort((a, b) => a.d - b.d);
const where = { seed: game.seed, start, home, mouth: { ...M.mouth, d: dist(M.mouth) }, doorway: { ...M.entrance, d: dist(M.entrance) }, closerCaves: others.filter(o => o.d < dist(M.mouth)) };
const tr = st().trail, end = tr && tr.cells[tr.end];
check('ch5 begins inside your house with the line "Follow the red line to the cave." and the crayon trail drawn from your feet',
  Math.hypot(p.body.pos.x - inside.x, p.body.pos.z - inside.z) < 1 && lineText() === 'Follow the red line to the cave.' && !!tr && UI.trail.mesh.visible && UI.trail.stats.quads > 50,
  { ...where, line: lineText(), trail: tr && { cells: tr.cells.length, end: tr.end }, quads: UI.trail.stats.quads, buildMs: r2(UI.trail.stats.buildMs) });
check('the trail ends in front of the mine\'s own doorway (its rubble), not at another cave',
  !!end && Math.abs(end.x - M.entrance.x) + Math.abs(end.z - M.entrance.z) <= 1 && Math.abs(end.y - M.entrance.y) <= 1, { end, doorway: M.entrance });
check('the trail lies on the ground the whole way: every point on a floor, never inside a block', lineOnTheGround().ok, lineOnTheGround());
const firstCells = tr ? tr.cells.slice(0, 6) : [];
check('out of your house by its doorway (the walk was found from where you are, not through your wall)',
  firstCells.some(c => c.x === DOOR.x && c.z === DOOR.z) && tr.cells.slice(0, tr.end + 1).every(c => !opaque(c.x, c.y, c.z) && !opaque(c.x, c.y + 1, c.z)),
  { first: firstCells, door: DOOR });
const s0 = trailOnScreen();
check('you come back in facing the way: the trail ahead is on screen, out through your doorway, and no arrow', s0.on >= 4 && !shown('.st-ring-arrow'), { ...s0, yaw: r2(p.yaw), arrow: shown('.st-ring-arrow') });
await shot('cave5-01-start-facing-the-way');

// ---------------------------------------------------------------- turning, with real drags
const y0 = p.yaw;
await drag(220);
radPerPx = wrap(p.yaw - y0) / 220;
check('a real drag turns the view', Math.abs(radPerPx) > 0.001, { radPerPx });
await faceYaw(y0 + Math.PI);
await sleep(500);
const mid = () => UI.trail.ahead && UI.trail.ahead[1];
const rel = mid() ? wrap(yawTo(mid()) - p.yaw) : null;
// the arrow's angle on screen: 0 points right, 180 left. The trail's next stretch is to your left when rel > 0
// (almost straight behind you either way round is the shorter one).
const turnShown = arrowTurn();
const pointsLeft = turnShown !== null && Math.abs(turnShown) > 90;
check('facing away, the edge arrow shows and points the shorter way round to the trail\'s next stretch',
  shown('.st-ring-arrow') && rel !== null && (Math.abs(rel) > 0.85 * Math.PI || pointsLeft === rel > 0) && trailOnScreen().on === 0,
  { yaw: r2(p.yaw), toStretch: r2(rel), arrow: turnShown, ring: shown('.st-ring-loop') });
await shot('cave5-02-start-facing-away');
await faceYaw(yawTo(mid()));
await sleep(500);
check('turned back toward it, the arrow goes: the line on the ground is the way', !shown('.st-ring-arrow') && trailOnScreen().on >= 3, { ...trailOnScreen() });

// the frame rate standing still with the trail and the ring showing, nothing else going on
const quiet = await fpsOver(3000);

// ---------------------------------------------------------------- the walk, steering by the trail
const line0 = () => UI.trail.line;
const doorS = (() => { const l = line0(); return l ? l.length : 0; })();
// the mouth's place along the line: the line's point nearest the mine's mouth
const mouthS = (() => { const l = line0(); let b = 0, bd = Infinity; for (const q of l.pts) { const d = Math.hypot(q.x - M.mouth.x - 0.5, q.z - M.mouth.z - 0.5); if (d < bd) { bd = d; b = q.s; } } return b; })();
const ringAtStart = st().ring;
check('the ring is on the mouth of the right cave (the mine\'s, near lane W\'s mouth), big and read from afar',
  !!ringAtStart && ringAtStart.kind === 'point' && ringAtStart.r >= 2 && ringAtStart.min >= 30 && ringAtStart.sight === true && Math.hypot(ringAtStart.x - M.mouth.x - 0.5, ringAtStart.z - M.mouth.z - 0.5) <= 4,
  { ring: ringAtStart, mouth: M.mouth });
const seen = { half: null, mouth: null, ringOnMouth: 0, ringOnScreen: 0, arrowWhileOnScreen: 0, samples: 0, onScreen: [], maxOff: 0, jumps: 0, strayed: null, wall: 0, recovers: 0 };
costs.length = 0; frames = 0;
const tWalk = performance.now();
let lastPos = { x: p.body.pos.x, z: p.body.pos.z, t: performance.now() }, hint = 0, strayDone = false, straying = false, recoverUntil = -1e9;
const flatTo = c => Math.hypot(c.x + 0.5 - p.body.pos.x, c.z + 0.5 - p.body.pos.z);
const doorFrom = flatTo(M.entrance);
await __input('keydown', 'KeyW');
try {
  for (;;) {
    const now = performance.now();
    if (now - tWalk > 150000) break;
    if (st().stepLine && st().stepLine.id === 'rubble') break;
    const line = line0();
    if (!line) { await sleep(100); continue; }
    const n = TR.nearestAlong(line, p.body.pos, hint);
    hint = n.i;
    seen.maxOff = Math.max(seen.maxOff, n.d);
    // steer for the furthest point up to 3 m on whose straight way from you keeps to the line (no cutting
    // the corner of a doorway or a step)
    const q = now < recoverUntil ? TR.pointAt(line, n.s + 0.6) : steerFor(line, n.s);
    const diff = wrap(yawTo(q) - p.yaw);
    if (Math.abs(diff) > 0.06) await turn(diff);
    // and look where you walk: the line four metres on a little under the middle of the view
    const q4 = TR.pointAt(line, n.s + 4), e4 = eye(), want = Math.max(-0.7, Math.min(0.3, Math.atan2(q4.y - e4.y, Math.hypot(q4.x - e4.x, q4.z - e4.z)) + 0.12));
    if (Math.abs(want - p.pitch) > 0.14) await tilt(want - p.pitch);
    // stuck: caught on a corner (back onto the line, close in, for a moment), or on a step the controller
    // does not take by itself (a jump)
    if (now - lastPos.t > 1400) {
      if (Math.hypot(p.body.pos.x - lastPos.x, p.body.pos.z - lastPos.z) < 0.3) {
        if (n.d > 0.12 && now > recoverUntil + 1500) { recoverUntil = now + 900; seen.recovers++; }
        else { await __input('keydown', 'Space'); await sleep(120); await __input('keyup', 'Space'); seen.jumps++; }
      }
      lastPos = { x: p.body.pos.x, z: p.body.pos.z, t: now };
    }
    // what a player sees on the way
    seen.samples++;
    const sc = trailOnScreen();
    if (straying && n.d < 1.5) straying = false;
    if (!straying) seen.onScreen.push(sc.on);
    const ring = st().ring, box = ringBox();
    if (ring && ring.kind === 'point') seen.ringOnMouth++;
    if (box) seen.ringOnScreen++;
    if (sc.on >= 3 && shown('.st-ring-arrow')) seen.arrowWhileOnScreen++;
    if (!lineOnTheGround().ok) seen.wall++;
    // half way: a picture; then a stray off the trail, and back
    if (!seen.half && !straying && flatTo(M.entrance) <= doorFrom * 0.55) {
      seen.half = { s: r2(n.s), toDoor: r2(flatTo(M.entrance)), from: r2(doorFrom), ...sc, ring: ring && ring.kind, ringOnScreen: !!box };
      await shot('cave5-03-half-way');
    }
    // a way off the trail over open, walkable ground (no step of more than one, no hole), at an angle to it
    const offWay = () => {
      const fy0 = Math.floor(p.body.pos.y + 0.01), dir = TR.pointAt(line, n.s + 2), base = Math.atan2(-(dir.x - p.body.pos.x), -(dir.z - p.body.pos.z));
      for (const deg of [90, -90, 65, -65, 115, -115]) {
        const yaw = base + (deg * Math.PI) / 180, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
        let y = fy0, ok = true;
        for (let d = 1; d <= 8 && ok; d++) {
          const x = Math.floor(p.body.pos.x + fx * d), z = Math.floor(p.body.pos.z + fz * d);
          const fits = [y, y + 1, y - 1].find(h => BLOCKS[W.get(x, h - 1, z)].solid && !opaque(x, h, z) && !opaque(x, h + 1, z));
          if (fits === undefined) ok = false; else y = fits;
        }
        if (ok) return yaw;
      }
      return null;
    };
    // (out of your doorway, and well short of the cave, so straying never takes you into it)
    const wayOff = !strayDone && n.s >= 4 && flatTo(M.entrance) >= 13 ? offWay() : null;
    if (wayOff !== null) {
      strayDone = true; straying = true;
      const id = st().trail.id;
      await faceYaw(wayOff);
      const t0 = performance.now();
      await until(() => TR.nearestAlong(line0(), p.body.pos).d > 5.5, 6000, 30);
      // off it now, a lost player stops and looks: the way is found again from where they stand
      await __input('keyup', 'KeyW');
      const away = r2(TR.nearestAlong(line0(), p.body.pos).d);
      const again = await until(() => st().trail && st().trail.id !== id, 8000, 50);
      await sleep(300);
      await __input('keydown', 'KeyW');
      const t = st().trail, first = t && t.cells[0];
      seen.strayed = { away, again: !!again, after: r2((performance.now() - t0) / 1000), first, at: { x: r2(p.body.pos.x), z: r2(p.body.pos.z) }, firstD: first ? r2(Math.hypot(first.x + 0.5 - p.body.pos.x, first.z + 0.5 - p.body.pos.z)) : null };
      lastPos = { x: p.body.pos.x, z: p.body.pos.z, t: performance.now() };
      hint = 0;
    }
    const nearMouth = ring && ring.kind === 'point' && !!box && Math.hypot(ring.x - p.body.pos.x, ring.z - p.body.pos.z) <= 11;
    if (!seen.mouth && !straying && (nearMouth || (ring && ring.kind !== 'point'))) {
      seen.mouth = { s: r2(n.s), mouthS: r2(mouthS), ...sc, ring: ring && { kind: ring.kind, x: ring.x, y: ring.y, z: ring.z }, ringOnScreen: !!box, ringBox: box && { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.width), h: Math.round(box.height) } };
      await shot('cave5-04-at-the-cave-mouth');
    }
    await sleep(90);
  }
} finally { await __input('keyup', 'KeyW'); }
counting = false;
const walkS = (performance.now() - tWalk) / 1000;
const fps = r2(frames / walkS);
const onScreen = seen.onScreen.filter(v => v >= 3).length / Math.max(1, seen.onScreen.length);
check('walked with W and real drags along the trail into the mine\'s doorway: the step line turns to the rubble',
  !!st().stepLine && st().stepLine.id === 'rubble' && S.debug.facts.mineStage === 'rubble',
  { line: lineText(), took: r2(walkS), jumps: seen.jumps, recovers: seen.recovers, at: { x: r2(p.body.pos.x), y: r2(p.body.pos.y), z: r2(p.body.pos.z) }, doorway: M.entrance });
// (a sample mid-turn, or where the line drops over the lip of a pit, has fewer: three in four is the bar)
check('the trail was on screen ahead of you while you followed it (three or more of its points in plain sight)', onScreen >= 0.75, { share: r2(onScreen), samples: seen.samples, half: seen.half });
check('the line never ran through a wall or floated on the way (looked at every step)', seen.wall === 0, { bad: seen.wall });
check('no edge arrow while the trail ahead was in view', seen.arrowWhileOnScreen <= 2, { times: seen.arrowWhileOnScreen });
check('the ring on the cave\'s mouth was on screen for a good part of the walk, then moved on to the doorway',
  seen.ringOnScreen >= 1 && !!seen.mouth, { ringOnScreen: seen.ringOnScreen, onMouth: seen.ringOnMouth, mouth: seen.mouth });
check('wandered off the trail (a quarter turn and on with W), it was found again from where you are',
  !!seen.strayed && seen.strayed.again && seen.strayed.firstD <= 2.5, seen.strayed);
await sleep(600);
const rub = st().ring;
check('at the doorway the trail has done its work and the ring is on the rubble', !st().trail && !!rub && rub.kind === 'block' && M.rubble.some(c => c.x === rub.x && c.y === rub.y && c.z === rub.z),
  { trail: st().trail, ring: rub });
// on to the rubble along the rest of the way (the painted path's walk; the trail has stopped), then face it
const rest = S.route, upTo = rest ? rest.findIndex(c => c.x === M.entrance.x && c.y === M.entrance.y && c.z === M.entrance.z) : -1;
if (rest && upTo > 0) {
  const last = TR.trailLine(rest, upTo - 1);
  await __input('keydown', 'KeyW');
  const t0 = performance.now();
  try {
    while (performance.now() - t0 < 15000 && flatTo(M.entrance) > 3.2) {
      const n = TR.nearestAlong(last, p.body.pos);
      if (n.s >= last.length - 0.3) break;
      const q = steerFor(last, n.s), diff = wrap(yawTo(q) - p.yaw);
      if (Math.abs(diff) > 0.14) await turn(diff);
      await sleep(80);
    }
  } finally { await __input('keyup', 'KeyW'); }
}
// face the rubble for the picture (real drags)
await faceAt({ x: M.entrance.x + 0.5, y: M.entrance.y + 0.6, z: M.entrance.z + 0.5 });
await sleep(700);
await shot('cave5-05-at-the-doorway');

const cost = costOf(costs);
check('cheap per frame: the story UI with the trail showing (p95 under 0.5 ms), and the page keeps its frame rate', !!cost && cost.p95 < 0.5 && quiet >= baseline * 0.9, { storyUi: cost, baseline, quiet, walking: fps, gpuMs: game.renderer.stats.gpuMs != null ? r2(game.renderer.stats.gpuMs) : null, trail: { buildMs: r2(UI.trail.stats.buildMs), maxUpdateMs: r2(UI.trail.stats.maxMs), quads: UI.trail.stats.quads }, calls: game.renderer.stats.calls });
// ================================================================ the same help at night: chapter 4's way home
// Far from your house in the night the way back is drawn the same way (put out there: the fight is not
// this lane's), and it reads in the dark.
const { STORY } = await import('/src/story/chapters.js');
S.debug.goto(4);
await until(() => st().chapter === 4 && st().step === 'office', 8000);
await sleep(300);
S.debug.office();
await until(() => S.debug.arrived, 40000);
if (D && D.debug && D.debug.pressPlay) D.debug.pressPlay(); else S.debug.play();
await until(() => st().step === 'play' && game.layer === 'game' && !(C && C.active), 20000);
if (game.mode !== 'play') game.debugPlay();
if (game.time) game.time.t = 0.85;                 // deep in the night (the horde is the fight's to prove)
hook('chapter 4 is entered with story.debug.goto(4), its clock put at night and you put far from home', 'the fight and the night\'s timing are other lanes\' to prove; this is the way home drawn at night');
const standAt = (x, z) => { for (let y = W.sy - 3; y > 1; y--) if (BLOCKS[W.get(x, y - 1, z)].solid && W.get(x, y, z) === 0 && W.get(x, y + 1, z) === 0) return y; return -1; };
let farAt = null;
for (let r = STORY.houseCall + 5; r <= STORY.houseCall + 14 && !farAt; r += 3) for (let a = 0; a < 16 && !farAt; a++) {
  const x = Math.floor(home.x + Math.cos(a * Math.PI / 8) * r), z = Math.floor(home.z + Math.sin(a * Math.PI / 8) * r), y = standAt(x, z);
  if (y > 0 && BLOCKS[W.get(x, y - 1, z)].key !== 'water' && Math.abs(y - home.y) <= 4) farAt = { x: x + 0.5, y, z: z + 0.5 };
}
p.body.pos.x = farAt.x; p.body.pos.y = farAt.y; p.body.pos.z = farAt.z; p.body.vel.x = p.body.vel.y = p.body.vel.z = 0;
const homeTrail = await until(() => st().trail && UI.trail.shown && UI.trail.shown.alpha >= 1 && st().trail, 8000);
await sleep(300);
if (mid()) await faceAt({ ...mid(), y: mid().y });
await tilt(-0.25 - p.pitch);
await sleep(900);
const night = trailOnScreen();
check('at night, far from your house, the way home is the same red line, on screen and ending at your house',
  !!homeTrail && S.debug.route && S.debug.route.key === 'house' && night.on >= 3 && (() => { const e = homeTrail.cells[homeTrail.end]; return Math.hypot(e.x - home.x, e.z - home.z) <= 3; })(),
  { far: farAt, route: S.debug.route && S.debug.route.key, ...night, night: game.time && game.time.isNight ? game.time.isNight() : null });
await shot('cave5-06-night-the-way-home');

return { log, hooks, where, baseline, quiet, fps, cost, fails: log.filter(l => l.startsWith('FAIL')).length };
