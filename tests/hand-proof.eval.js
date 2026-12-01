// Smoke eval for lane N, the hand (body of an async function: game, sleep, shot). Proof shots of the
// first-person arm at 1280 x 800 by day and at night (empty, a block, a pickaxe, a sword, a torch, mid-swing),
// a contact sheet of every kind of thing it can hold, and the numbers behind "it costs and covers no more
// than the mitten did":
//   node tests/smoke.mjs --lane N4 --port 8412 --query 'mode=host&relay=loopback' \
//     --out /private/tmp/claude-501/gallery-N4/proof --eval tests/hand-proof.eval.js
// The hand is stepped by this script, not by the frame loop, so every run draws the same poses. At the end
// the frame loop gets it back and a real mouse press breaks, mines and places, to see the arm swing live.
const THREE = await import('three');
const R = game.renderer, gl = R.gl, me = game.localPlayer, cam = R.camera, hand = game.hand, D = hand.debug;
const W = gl.domElement.width, H = gl.domElement.height, eye = game.config.player.eye;

// The mitten this arm replaced, measured by this same script at 1280 x 800 before it went (commit f49f270):
// pixels covered with nothing held, the highest and leftmost pixel it reached, how close it came to the
// crosshair at rest and at any point of a swing, and what it cost to draw.
const MITTEN = {
  area: 26684, left: 918, top: 637, crosshair: 376, calls: 6, tris: 1368, updateMs: 0.0004,
  sweep: { area: 29439, crosshair: 324, top: 598 },                 // an empty-handed swing
  toolSweep: { area: 30475, crosshair: 342, top: 600 },             // the mitten alone through a pickaxe swing
  held: { block: 39128, pickaxe: 34273, sword: 30670, torch: 29755 },   // mitten and item together
};

const keep = { ctrl: game.controller.update, inter: game.interaction.update, hand: hand.update, speed: game.time.speed, t: game.time.t };
game.controller.update = () => { cam.position.set(me.body.pos.x, me.body.pos.y + eye, me.body.pos.z); cam.rotation.set(-0.1, me.yaw, 0); };
game.interaction.update = () => {};
hand.update = () => {};
game.time.speed = 0;
const step = dt => keep.hand(dt);
const rest = () => { step(1); step(1); D.clock = 0; step(0); };
const hold = key => {
  if (key) me.unlocked.add(key);
  game.authority.setSlot(me.id, 0, key);
  game.authority.selectSlot(me.id, 0);
  rest();
  return hand.held === (key || null);
};
const SWING_PEAK = 0.24 * (1 - Math.SQRT1_2);          // seconds into a swing at which it is fully out

// ---------------------------------------------------------------- the hand alone, into a probe target
const probeRT = new THREE.WebGLRenderTarget(W, H, { samples: 4 });
const px = new Uint8Array(W * H * 4), was = new THREE.Color();
function probe(withItem = true) {
  D.slot.visible = withItem;
  const rt = gl.getRenderTarget(), alpha = gl.getClearAlpha();
  gl.getClearColor(was);
  gl.setRenderTarget(probeRT); gl.setClearColor(0x000000, 0); gl.clear();
  gl.render(R.handScene, R.handCamera);
  const calls = gl.info.render.calls, tris = gl.info.render.triangles;
  gl.readRenderTargetPixels(probeRT, 0, 0, W, H, px);
  gl.setRenderTarget(rt); gl.setClearColor(was, alpha);
  D.slot.visible = true;
  let area = 0, x0 = W, y0 = H, x1 = -1, y1 = -1, near = Infinity;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (px[((H - 1 - y) * W + x) * 4 + 3] < 128) continue;      // rows come back bottom-up
    area++;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    const d = Math.hypot(x - W / 2, y - H / 2); if (d < near) near = d;
  }
  return { area, pct: +(area / (W * H) * 100).toFixed(2), left: x0, top: y0, right: x1, bottom: y1, crosshair: Math.round(near), calls, tris };
}

// The worst of a whole swing: the most it covers and the nearest it comes to the crosshair.
function swingSweep(withItem) {
  rest();
  hand.swing();
  let area = 0, near = Infinity, top = H;
  for (let i = 0; i < 12; i++) { step(0.02); const p = probe(withItem); area = Math.max(area, p.area); near = Math.min(near, p.crosshair); top = Math.min(top, p.top); }
  step(1);
  return { area, crosshair: near, top };
}

// ---------------------------------------------------------------- a contact sheet of held things
const SHEET = ['', 'grass', 'oak_planks', 'glass', 'torch', 'lantern', 'sign', 'flower_red', 'tall_grass', 'chest', 'wood_pickaxe', 'stone_axe',
  'iron_shovel', 'wood_sword', 'diamond_sword', 'gold_pickaxe', 'stick', 'coal', 'raw_iron', 'iron_ingot', 'diamond', 'leather', 'crafting_table', 'cobblestone'];
async function sheet(name, keys, paper, ink) {
  const cols = 4, rows = 3, cw = Math.floor(W / cols), ch = Math.floor(H / rows);
  const cx0 = Math.floor(W * 0.58), cy0 = Math.floor(H * 0.5), sw = W - cx0, sh = H - cy0;      // the lower right of the view
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  c.style.cssText = 'position:fixed;left:0;top:0;width:' + W + 'px;height:' + H + 'px;z-index:99999';
  const g = c.getContext('2d'); g.fillStyle = paper; g.fillRect(0, 0, W, H);
  const tmp = document.createElement('canvas'); tmp.width = sw; tmp.height = sh;
  const tg = tmp.getContext('2d'), img = tg.createImageData(sw, sh);
  const missing = [];
  keys.forEach((key, i) => {
    if (!hold(key || null)) missing.push(key);
    probe(true);
    for (let y = 0; y < sh; y++) { const from = ((H - 1 - (cy0 + y)) * W + cx0) * 4; img.data.set(px.subarray(from, from + sw * 4), y * sw * 4); }
    tg.putImageData(img, 0, 0);
    const x = (i % cols) * cw, y = Math.floor(i / cols) * ch, k = Math.min(cw / sw, (ch - 16) / sh);
    g.drawImage(tmp, x + (cw - sw * k) / 2, y + 16, sw * k, sh * k);
    g.fillStyle = ink; g.font = '13px sans-serif'; g.fillText(key || '(empty)', x + 6, y + 14);
  });
  document.body.appendChild(c);
  await sleep(150); await shot(name);
  c.remove();
  return missing;
}

// ---------------------------------------------------------------- the shots
const out = { size: [W, H], shots: [], measures: {} };
const snap = async name => { await sleep(220); await shot(name); out.shots.push(name); };
const SHOTS = [['empty', null], ['block', 'oak_planks'], ['pickaxe', 'wood_pickaxe'], ['sword', 'wood_sword'], ['torch', 'torch']];
for (const [when, t, n0] of [['day', 0.3, 1], ['night', 0.8, 11]]) {
  game.time.t = t;
  await sleep(600);                                             // the palette and the sky follow the hour
  const m = out.measures[when] = {};
  let n = n0;
  for (const [label, key] of SHOTS) {
    out['held_' + label] = hold(key);
    m[label] = probe(true);
    if (!key) m.arm = probe(false);
    await snap(String(n++).padStart(2, '0') + '-' + when + '-' + label);
  }
  // mid-swing: mining with the pickaxe, a cut with the sword, then an empty-handed swing
  for (const [label, key] of [['pickaxe', 'wood_pickaxe'], ['sword', 'wood_sword'], ['empty', null]]) {
    hold(key); hand.swing(); step(SWING_PEAK);
    m['swing' + label[0].toUpperCase() + label.slice(1)] = probe(true);
    await snap(String(n++).padStart(2, '0') + '-' + when + '-swing-' + label);
    step(1);
  }
  m.sweepEmpty = swingSweep(true);
  hold('wood_pickaxe'); m.sweepArmWithPickaxe = swingSweep(false);
  const paper = when === 'day' ? '#efe6d6' : '#2a2c44', pen = when === 'day' ? '#4f3f35' : '#d8d2c4';
  const page = when === 'day' ? 21 : 23;
  out['sheetMissing_' + when] = (await sheet(page + '-sheet-' + when + '-a', SHEET.slice(0, 12), paper, pen)).concat(await sheet((page + 1) + '-sheet-' + when + '-b', SHEET.slice(12), paper, pen));
}

// ---------------------------------------------------------------- cost
hold('wood_pickaxe');
{
  const t0 = performance.now();
  for (let i = 0; i < 40000; i++) { if (i % 60 === 0) hand.swing(); step(1 / 60); }
  out.updateMs = +((performance.now() - t0) / 40000).toFixed(5);
}
hold(null);
const arm = out.measures.day.arm;
out.cost = { calls: { was: MITTEN.calls, now: arm.calls }, tris: { was: MITTEN.tris, now: arm.tris }, updateMs: { was: MITTEN.updateMs, now: out.updateMs },
  withPickaxe: { calls: out.measures.day.pickaxe.calls, tris: out.measures.day.pickaxe.tris } };
{
  const d = out.measures.day, sweep = d.sweepEmpty, tool = d.sweepArmWithPickaxe;
  out.checks = {
    coversNoMore: arm.area <= MITTEN.area,
    noHigher: arm.top >= MITTEN.top,
    noNearerTheCrosshair: arm.crosshair >= MITTEN.crosshair && sweep.crosshair >= MITTEN.sweep.crosshair && tool.crosshair >= MITTEN.toolSweep.crosshair,
    swingCoversNoMore: sweep.area <= MITTEN.sweep.area && tool.area <= MITTEN.toolSweep.area,
    costsNoMore: arm.calls <= MITTEN.calls && arm.tris <= MITTEN.tris,
  };
  // not a check: a square fist has corners where the mitten was round, so mid-chop one corner can sit a few pixels higher
  out.swingTops = { empty: { was: MITTEN.sweep.top, now: sweep.top }, pickaxe: { was: MITTEN.toolSweep.top, now: tool.top } };
  out.heldAgainstMitten = Object.fromEntries(Object.entries(MITTEN.held).map(([k, was]) => [k, { was, now: d[k].area }]));
  out.ok = Object.values(out.checks).every(Boolean);
}

game.controller.update = keep.ctrl; game.interaction.update = keep.inter; hand.update = keep.hand;
game.time.speed = keep.speed; game.time.t = keep.t;
probeRT.dispose();

// ---------------------------------------------------------------- live: the frame loop and a real mouse
// Nothing is stepped by hand from here on. Look at the ground, hold the left button, and watch the arm.
{
  const { REST_ROT } = await import('/src/player/hand.js');
  const realSwing = hand.swing;
  let swings = 0;
  hand.swing = () => { swings++; realSwing(); };
  const watch = async ms => {                                   // the furthest the fist and the wrist turn, frame by frame
    const t0 = performance.now(), fore = D.forearm;
    let turn = 0, bend = 0, finite = true, frames = 0;
    const rest = fore.quaternion.clone();
    while (performance.now() - t0 < ms) {
      await new Promise(requestAnimationFrame);
      frames++;
      turn = Math.max(turn, Math.abs(D.rig.rotation.x - REST_ROT[0]));
      bend = Math.max(bend, fore.quaternion.angleTo(rest));
      finite = finite && [fore.quaternion.x, fore.quaternion.y, fore.quaternion.z, fore.quaternion.w, D.rig.position.x, D.rig.position.y].every(Number.isFinite);
    }
    return { frames, turn: +turn.toFixed(2), bend: +bend.toFixed(2), finite };
  };
  const live = out.live = {};
  me.pitch = -1.1;
  game.authority.setSlot(me.id, 0, null); game.authority.selectSlot(me.id, 0);
  await sleep(700);
  live.emptyShown = hand.held === null;
  await window.__input('move', W / 2, H / 2 + 20);
  await window.__input('down');
  live.breaking = await watch(900);
  await window.__input('up');
  live.breakingSwings = swings; swings = 0;
  await sleep(400);
  // change to the pickaxe through the inventory, as the hotbar does, and let the dip swap it
  me.unlocked.add('wood_pickaxe');
  game.authority.setSlot(me.id, 1, 'wood_pickaxe'); game.authority.selectSlot(me.id, 1);
  live.dip = await watch(700);
  live.pickaxeShown = hand.held === 'wood_pickaxe';
  await window.__input('down');
  live.mining = await watch(900);
  await window.__input('up');
  live.miningSwings = swings; swings = 0;
  // a held block is placed by a left press, with a swing
  me.unlocked.add('oak_planks');
  game.authority.setSlot(me.id, 2, 'oak_planks'); game.authority.selectSlot(me.id, 2);
  await sleep(700);
  live.blockShown = hand.held === 'oak_planks';
  await window.__input('down'); await sleep(60); await window.__input('up');
  live.placing = await watch(400);
  live.placingSwings = swings;
  hand.swing = realSwing;
  me.pitch = 0;
  live.ok = live.emptyShown && live.pickaxeShown && live.blockShown && live.breakingSwings > 0 && live.miningSwings > 0 && live.placingSwings > 0
    && live.mining.turn > 0.5 && live.mining.bend > 0.2 && live.breaking.finite && live.mining.finite && live.dip.finite;
  out.ok = out.ok && live.ok;
}
if (!out.ok) console.error('[hand-proof] failed: ' + JSON.stringify({ checks: out.checks, live: out.live }));   // fails the smoke run
return out;
